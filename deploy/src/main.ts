// Browser deploy page for PonsID: deploys every contract from the connected wallet.
// Bundled into deploy/app.js with `npm run deploy-page` (esbuild).

import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  encodeDeployData,
  encodeFunctionData,
  formatEther,
  http,
  getAddress,
  isAddress,
  parseEther,
  type Abi,
  type Address,
  type EIP1193Provider,
  type Hex,
} from "viem";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

type Artifact = { abi: Abi; bytecode: Hex };
type Artifacts = Record<string, Artifact>;

const CHAIN_ID = 4663;
const RPC = "https://rpc.mainnet.chain.robinhood.com";
const EXPLORER = "https://robinhoodchain.blockscout.com";
const PRICE_MAX_AGE = 30n * 24n * 3600n; // a posted price stays valid 30 days
const PRICE_MAX_MOVE_BPS = 2000n; // keepers may move it 20% per update (the owner may override)

const robinhood = defineChain({
  id: CHAIN_ID,
  name: "Robinhood Chain",
  nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
  blockExplorers: { default: { name: "Robinhood Chain Explorer", url: EXPLORER } },
});

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on = true) => $(id).classList.toggle("hidden", !on);

let account: Address | null = null;
let artifacts: Artifacts;

/** The live deployment the website uses (lib/deployment.json in the repo), if any. */
type Live = { registrar: Address; splitter: Address; priceSource: Address; owner?: Address; market?: Address };
let live: Live | null = null;

function provider() {
  if (!window.ethereum) throw new Error("Wallet tidak ditemukan. Buka halaman ini di browser yang ada MetaMask/Rabby, atau di browser bawaan aplikasi MetaMask.");
  return window.ethereum;
}
// Reads, gas estimates and receipts go straight to the Robinhood Chain RPC: some wallets (e.g. OKX) can't
// estimate gas on Robinhood Chain themselves, so every transaction is sent with gas and fees filled in.
// `?rpc=` overrides the RPC (used for testing against a local fork).
const RPC_URL = new URLSearchParams(location.search).get("rpc") || RPC;
const rpcClient = createPublicClient({ chain: robinhood, transport: http(RPC_URL), pollingInterval: 1000 });
const pub = () => rpcClient;
const wal = () => createWalletClient({ account: account!, chain: robinhood, transport: custom(provider()) });

/** Sends a fully specified transaction (gas + EIP-1559 fees), so the wallet only has to sign. */
async function sendTx(tx: { to?: Address; data: Hex }) {
  const gasEstimate = await rpcClient.estimateGas({ account: account!, to: tx.to, data: tx.data });
  const block = await rpcClient.getBlock();
  const base = block.baseFeePerGas ?? (await rpcClient.getGasPrice());
  const maxPriorityFeePerGas = 1_000_000n; // 0.001 gwei
  const maxFeePerGas = base * 2n + maxPriorityFeePerGas;
  return wal().sendTransaction({
    account: account!,
    chain: robinhood,
    to: tx.to ?? null,
    data: tx.data,
    gas: (gasEstimate * 13n) / 10n,
    maxFeePerGas,
    maxPriorityFeePerGas,
  });
}

function setError(msg: string | null) {
  $("error").textContent = msg ?? "";
  show("error", !!msg);
}
function errText(e: unknown) {
  const x = e as { shortMessage?: string; message?: string };
  return (x?.shortMessage ?? x?.message ?? String(e)).split("\n")[0];
}

// ---------------------------------------------------------------- wallet

async function ensureChain() {
  const eth = provider();
  const hex = `0x${CHAIN_ID.toString(16)}`;
  if ((await eth.request({ method: "eth_chainId" })) === hex) return;
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch {
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: hex, chainName: "Robinhood Chain", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: [RPC], blockExplorerUrls: [EXPLORER] }],
    });
  }
}

async function connect() {
  setError(null);
  try {
    const [a] = (await provider().request({ method: "eth_requestAccounts" })) as Address[];
    account = getAddress(a);
    await ensureChain();
    const bal = await pub().getBalance({ address: account });
    $("account").textContent = account;
    $("balance").textContent = `${Number(formatEther(bal)).toFixed(4)} ETH`;
    show("low-balance", bal < parseEther("0.01"));
    const team = $<HTMLInputElement>("team");
    if (!team.value) team.value = account;
    show("step-connect", false);
    if (live) {
      show("step-live");
      show("step-price");
      checkMarket();
      showFees();
    } else {
      show("step-config");
      renderProgress();
    }
    loadPrice();
  } catch (e) {
    setError(errText(e));
  }
}

// ----------------------------------------------------------------- price

async function loadPrice() {
  const input = $<HTMLInputElement>("price");
  try {
    const r = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "allMids" }),
    });
    const mids = (await r.json()) as Record<string, string>;
    if (mids.ETH) {
      input.value = Number(mids.ETH).toFixed(2);
      $<HTMLInputElement>("price-update").value = input.value;
      $("price-note").textContent = "Harga live dari Hyperliquid.";
      return;
    }
  } catch {}
  $("price-note").textContent = "Tidak bisa mengambil harga otomatis. Isi harga ETH saat ini dalam USD.";
}

// ---------------------------------------------------------------- deploy

type Saved = Record<string, string>; // step -> address (or "done"), plus "deployBlock"
const key = () => `ponsid-deploy-${account}`;
function saved(): Saved {
  try {
    return JSON.parse(localStorage.getItem(key()) || "{}");
  } catch {
    return {};
  }
}
function save(s: Saved) {
  try {
    localStorage.setItem(key(), JSON.stringify(s));
  } catch {}
}

const STEPS = [
  ["registrar", "Registrar (NFT nama .pons)"],
  ["resolver", "Resolver (alamat, bio, nama utama)"],
  ["priceSource", "Sumber harga ETH/USD"],
  ["splitter", "Penerima biaya (100% ke tim)"],
  ["controller", "Controller (pendaftaran & harga)"],
  ["market", "Marketplace jual-beli nama"],
  ["wire", "Izinkan controller mendaftarkan nama"],
] as const;

function renderProgress(active?: string) {
  const s = account ? saved() : {};
  $("progress").innerHTML = STEPS.map(([k, label], i) => {
    const done = !!s[k];
    const cls = done ? "done" : k === active ? "active" : "";
    const mark = done ? "✓" : k === active ? "…" : String(i + 1);
    return `<li class="${cls}"><span class="mark">${mark}</span><span>${label}</span></li>`;
  }).join("");
}

async function deployOne(name: string, args: unknown[]) {
  const a = artifacts[name];
  const hash = await sendTx({ data: encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args }) });
  const r = await pub().waitForTransactionReceipt({ hash });
  if (r.status !== "success" || !r.contractAddress) throw new Error(`Deploy ${name} gagal`);
  return { address: r.contractAddress, block: r.blockNumber };
}

async function exists(addr?: string) {
  if (!addr) return false;
  const code = await pub().getCode({ address: addr as Address });
  return !!code && code !== "0x";
}

async function deploy() {
  setError(null);
  const team = $<HTMLInputElement>("team").value.trim();
  const priceUsd = Number($<HTMLInputElement>("price").value);
  if (!isAddress(team)) return setError("Alamat tim tidak valid.");
  if (!(priceUsd > 0)) return setError("Isi harga ETH dalam USD, misalnya 3500.");
  const btn = $<HTMLButtonElement>("deploy");
  btn.disabled = true;

  try {
    await ensureChain();
    const s = saved();
    if (!s.team) {
      s.team = getAddress(team);
      save(s);
    }
    const owner = account!;
    const step = async (k: string, fn: () => Promise<{ address?: string; block?: bigint } | void>) => {
      if (s[k] && (k === "wire" || (await exists(s[k])))) return;
      renderProgress(k);
      const r = await fn();
      s[k] = r?.address ?? "done";
      if (r?.block && !s.deployBlock) s.deployBlock = r.block.toString();
      save(s);
      renderProgress();
    };

    await step("registrar", () => deployOne("PonsRegistrar", [owner]));
    await step("resolver", () => deployOne("PonsResolver", [s.registrar]));
    await step("priceSource", () =>
      deployOne("ManualPriceSource", [owner, parseEther(priceUsd.toFixed(6)), PRICE_MAX_AGE, PRICE_MAX_MOVE_BPS]),
    );
    // Buyback & burn and the Pons launchpad come later (see contracts/README.md). Until then the
    // splitter sends every fee to the team: burn share 0.
    await step("splitter", () => deployOne("FeeSplitter", [getAddress(team), getAddress(team), 0n]));
    await step("controller", () => deployOne("PonsController", [owner, s.registrar, s.resolver, s.priceSource, s.splitter]));
    await step("market", () => deployOne("NameMarket", [owner, s.registrar, s.splitter, 250n]));
    await step("wire", async () => {
      const hash = await sendTx({
        to: s.registrar as Address,
        data: encodeFunctionData({ abi: artifacts.PonsRegistrar.abi, functionName: "setController", args: [s.controller, true] }),
      });
      const r = await pub().waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error("setController gagal");
    });
    showResult();
  } catch (e) {
    setError(errText(e) + " — klik Deploy lagi untuk melanjutkan; kontrak yang sudah jadi tidak dibuat ulang.");
  } finally {
    btn.disabled = false;
  }
}

function result() {
  const s = saved();
  return {
    chainId: CHAIN_ID,
    deployBlock: Number(s.deployBlock),
    deployedAt: new Date().toISOString(),
    registrar: s.registrar,
    resolver: s.resolver,
    controller: s.controller,
    priceSource: s.priceSource,
    splitter: s.splitter,
    market: s.market,
    owner: account,
    team: s.team,
  };
}

function showResult() {
  show("step-config", false);
  show("step-done");
  show("step-price");
  showFees();
  const json = JSON.stringify(result(), null, 2);
  $<HTMLTextAreaElement>("result").value = json;
  $("registrar-link").setAttribute("href", `${EXPLORER}/address/${saved().registrar}`);
}

async function copyResult() {
  const t = $<HTMLTextAreaElement>("result");
  try {
    await navigator.clipboard.writeText(t.value);
  } catch {
    t.select();
    document.execCommand("copy");
  }
  $("copy").textContent = "Tersalin ✓";
  setTimeout(() => ($("copy").textContent = "Salin"), 2000);
}

// ---------------------------------------------------------- price update

async function updatePrice() {
  setError(null);
  const s = saved();
  const priceUsd = Number($<HTMLInputElement>("price-update").value);
  const priceSource = s.priceSource ?? live?.priceSource;
  if (!priceSource) return setError("Belum ada deploy dari wallet ini.");
  if (!(priceUsd > 0)) return setError("Isi harga ETH dalam USD.");
  try {
    await ensureChain();
    const hash = await sendTx({
      to: priceSource as Address,
      data: encodeFunctionData({ abi: artifacts.ManualPriceSource.abi, functionName: "update", args: [parseEther(priceUsd.toFixed(6))] }),
    });
    await pub().waitForTransactionReceipt({ hash });
    $("price-update-note").textContent = `Harga diperbarui ke $${priceUsd}.`;
  } catch (e) {
    setError(errText(e));
  }
}

// ------------------------------------------------------------------ fees

const FEE_ABI = [{ type: "function", name: "distribute", inputs: [], outputs: [], stateMutability: "nonpayable" }] as const;
const splitterAddr = () => (saved().splitter ?? live?.splitter) as Address | undefined;

async function showFees() {
  const a = splitterAddr();
  if (!a) return;
  show("step-fees");
  const bal = await pub().getBalance({ address: a });
  $("fees-balance").textContent = `${Number(formatEther(bal)).toFixed(6)} ETH`;
  $<HTMLButtonElement>("fees-btn").disabled = bal === 0n;
}

async function distributeFees() {
  setError(null);
  const a = splitterAddr();
  if (!a) return;
  const btn = $<HTMLButtonElement>("fees-btn");
  btn.disabled = true;
  try {
    await ensureChain();
    const hash = await sendTx({ to: a, data: encodeFunctionData({ abi: FEE_ABI, functionName: "distribute" }) });
    await pub().waitForTransactionReceipt({ hash });
    $("fees-note").textContent = "Terkirim ke wallet tim.";
  } catch (e) {
    setError(errText(e));
  } finally {
    await showFees();
  }
}

// ------------------------------------------------------------------ boot

// ------------------------------------------------------------ marketplace

const marketKey = () => `ponsid-market-${account}`;

async function checkMarket() {
  const status = $("market-status");
  let addr = live?.market;
  try {
    addr = addr ?? (localStorage.getItem(marketKey()) as Address | null) ?? undefined;
  } catch {}
  if (addr && (await exists(addr))) {
    status.textContent = "Marketplace sudah terpasang.";
    $("market-address").textContent = addr;
    show("market-done", !live?.market);
    return;
  }
  if (live?.owner && live.owner.toLowerCase() !== account!.toLowerCase()) {
    status.textContent = `Hubungkan wallet admin (${live.owner.slice(0, 6)}…${live.owner.slice(-4)}) untuk memasang marketplace.`;
    return;
  }
  status.textContent =
    "Belum terpasang. Pemilik nama bisa menjual namanya dengan harga dalam ETH; 2,5% dari setiap penjualan masuk ke wallet tim.";
  show("deploy-market");
}

async function deployMarket() {
  setError(null);
  const btn = $<HTMLButtonElement>("deploy-market");
  btn.disabled = true;
  btn.textContent = "Konfirmasi di wallet…";
  try {
    await ensureChain();
    const a = artifacts.NameMarket;
    const hash = await sendTx({ data: encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args: [account, live!.registrar, live!.splitter, 250n] }) });
    const r = await pub().waitForTransactionReceipt({ hash });
    if (r.status !== "success" || !r.contractAddress) throw new Error("Deploy marketplace gagal");
    try {
      localStorage.setItem(marketKey(), r.contractAddress);
    } catch {}
    show("deploy-market", false);
    $("market-status").textContent = "Marketplace sudah terpasang.";
    $("market-address").textContent = r.contractAddress;
    show("market-done");
  } catch (e) {
    setError(errText(e));
  } finally {
    btn.disabled = false;
    btn.textContent = "Pasang marketplace (1 transaksi)";
  }
}

async function boot() {
  artifacts = await (await fetch("artifacts.json")).json();
  try {
    const params = new URLSearchParams(location.search);
    const url = params.get("deployment") || "deployment.json";
    const r = await fetch(url);
    if (r.ok) live = await r.json();
  } catch {}
  $("deploy-market").addEventListener("click", deployMarket);
  $("connect").addEventListener("click", connect);
  $("deploy").addEventListener("click", deploy);
  $("copy").addEventListener("click", copyResult);
  $("price-update-btn").addEventListener("click", updatePrice);
  $("fees-btn").addEventListener("click", distributeFees);
  $("show-done").addEventListener("click", (e) => {
    e.preventDefault();
    if (account && saved().wire) showResult();
  });
  $("connect").removeAttribute("disabled");
}

boot().catch((e) => setError(errText(e)));
