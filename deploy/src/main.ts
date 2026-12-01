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
type Live = {
  registrar: Address;
  resolver: Address;
  controller: Address;
  splitter: Address;
  priceSource: Address;
  owner?: Address;
  team?: Address;
  market?: Address;
  usdToken?: Address;
};

// USDG (Global Dollar, Paxos) on Robinhood Chain mainnet: names can be paid in it, 1 USDG = $1.
// `?usdg=` overrides it (used for testing against a local chain).
const USDG = (new URLSearchParams(location.search).get("usdg") || "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168") as Address;
const ERC20_ABI = [
  { type: "function", name: "decimals", inputs: [], outputs: [{ type: "uint8" }], stateMutability: "view" },
] as const;
const usdgDecimals = () => pub().readContract({ address: USDG, abi: ERC20_ABI, functionName: "decimals" });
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
      checkUsdg();
      showNamePrices();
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
    const decimals = await usdgDecimals();
    s.usdTokenDecimals = String(decimals);
    await step("controller", () =>
      deployOne("PonsController", [owner, s.registrar, s.resolver, s.priceSource, s.splitter, USDG, decimals, getAddress(team), ZERO]),
    );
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
    usdToken: USDG,
    usdTokenDecimals: Number(s.usdTokenDecimals ?? 6),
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

// ------------------------------------------------- USDG upgrade (live sites)

// Replaces the live ETH-only controller with one that also takes USDG: deploy it (it keeps counting
// the old controller's names per wallet), allow it on the registrar, then switch the old one off.
const ZERO = "0x0000000000000000000000000000000000000000" as Address;
const usdgKey = () => `ponsid-usdg-${account}`;
function usdgSaved(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(usdgKey()) || "{}");
  } catch {
    return {};
  }
}
const USDG_STEPS = [
  ["controller", "Controller baru (ETH + USDG)"],
  ["enable", "Izinkan controller baru mendaftarkan nama"],
  ["disable", "Matikan controller lama"],
] as const;
function renderUsdg(active?: string) {
  const s = usdgSaved();
  $("usdg-progress").innerHTML = USDG_STEPS.map(([k, label], i) => {
    const done = !!s[k];
    const cls = done ? "done" : k === active ? "active" : "";
    return `<li class="${cls}"><span class="mark">${done ? "✓" : k === active ? "…" : i + 1}</span><span>${label}</span></li>`;
  }).join("");
}

function usdgResult() {
  const s = usdgSaved();
  return {
    ...live,
    controller: s.controller,
    usdToken: USDG,
    usdTokenDecimals: Number(s.decimals ?? 6),
    previousController: live!.controller,
    usdgEnabledAt: new Date().toISOString(),
  };
}

function showUsdgDone() {
  show("usdg-btn", false);
  $("usdg-status").textContent = "Selesai.";
  $<HTMLTextAreaElement>("usdg-result").value = JSON.stringify(usdgResult(), null, 2);
  show("usdg-done");
}

async function checkUsdg() {
  if (!live) return;
  show("step-usdg");
  renderUsdg();
  if (live.usdToken) {
    $("usdg-status").textContent = "Pembayaran USDG sudah aktif di website.";
    return;
  }
  if (usdgSaved().disable) return showUsdgDone();
  if (live.owner && live.owner.toLowerCase() !== account!.toLowerCase()) {
    $("usdg-status").textContent = `Hubungkan wallet admin (${live.owner.slice(0, 6)}…${live.owner.slice(-4)}) untuk mengaktifkan USDG.`;
    return;
  }
  $("usdg-status").textContent =
    "Pengguna bisa membayar nama dengan USDG (1 USDG = $1), langsung ke wallet tim. ETH tetap bisa dipakai. Nama yang sudah terdaftar tidak berubah.";
  show("usdg-btn");
}

async function enableUsdg() {
  setError(null);
  const btn = $<HTMLButtonElement>("usdg-btn");
  btn.disabled = true;
  try {
    await ensureChain();
    const s = usdgSaved();
    const save2 = () => {
      try {
        localStorage.setItem(usdgKey(), JSON.stringify(s));
      } catch {}
    };
    const team = (live!.team ?? live!.owner ?? account) as Address;
    const regAbi = artifacts.PonsRegistrar.abi;
    const tx = async (k: string, data: Hex) => {
      renderUsdg(k);
      const hash = await sendTx({ to: live!.registrar, data });
      const r = await pub().waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error(`${k} gagal`);
      s[k] = "done";
      save2();
    };
    if (!s.controller || !(await exists(s.controller))) {
      renderUsdg("controller");
      const decimals = await usdgDecimals();
      s.decimals = String(decimals);
      const r = await deployOne("PonsController", [
        account, live!.registrar, live!.resolver, live!.priceSource, live!.splitter, USDG, decimals, team, live!.controller,
      ]);
      s.controller = r.address;
      save2();
    }
    if (!s.enable) await tx("enable", encodeFunctionData({ abi: regAbi, functionName: "setController", args: [s.controller, true] }));
    if (!s.disable) await tx("disable", encodeFunctionData({ abi: regAbi, functionName: "setController", args: [live!.controller, false] }));
    renderUsdg();
    showUsdgDone();
  } catch (e) {
    setError(errText(e) + " — klik tombolnya lagi untuk melanjutkan; langkah yang sudah selesai tidak diulang.");
  } finally {
    btn.disabled = false;
  }
}

// ------------------------------------------------------------ name prices

const CTRL_ABI = [
  { type: "function", name: "yearlyUsdByLength", inputs: [{ type: "uint256" }], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "defaultYearlyUsd", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "extraUsdAfterTwo", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "maxPerWallet", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
  {
    type: "function", name: "setYearlyPrices", stateMutability: "nonpayable", outputs: [],
    inputs: [{ type: "uint256[]" }, { type: "uint256[]" }, { type: "uint256" }],
  },
  { type: "function", name: "setWalletRules", stateMutability: "nonpayable", outputs: [], inputs: [{ type: "uint256" }, { type: "uint256" }] },
] as const;
const controllerAddr = () => (live?.controller ?? saved().controller) as Address | undefined;
const usd = (v: bigint) => String(Number(formatEther(v)));
let current: { p: bigint[]; d: bigint; extra: bigint; max: bigint } | null = null;

async function showNamePrices() {
  const a = controllerAddr();
  if (!a) return;
  show("step-names");
  const read = (functionName: "yearlyUsdByLength" | "defaultYearlyUsd" | "extraUsdAfterTwo" | "maxPerWallet", args?: [bigint]) =>
    pub().readContract({ address: a, abi: CTRL_ABI, functionName, args } as never) as Promise<bigint>;
  const [p3, p4, p5, d, extra, max] = await Promise.all([read("yearlyUsdByLength", [3n]), read("yearlyUsdByLength", [4n]), read("yearlyUsdByLength", [5n]), read("defaultYearlyUsd"), read("extraUsdAfterTwo"), read("maxPerWallet")]);
  current = { p: [p3, p4, p5], d, extra, max };
  // A length priced at 0 falls back to the default (6+) price in the contract.
  $<HTMLInputElement>("p3").value = usd(p3 || d);
  $<HTMLInputElement>("p4").value = usd(p4 || d);
  $<HTMLInputElement>("p5").value = usd(p5 || d);
  $<HTMLInputElement>("p6").value = usd(d);
  $<HTMLInputElement>("pextra").value = usd(extra);
  $<HTMLInputElement>("pmax").value = String(max);
}

async function saveNamePrices() {
  setError(null);
  const a = controllerAddr();
  if (!a || !current) return;
  const num = (id: string) => {
    const v = Number($<HTMLInputElement>(id).value.replace(",", "."));
    if (!(v >= 0) || !Number.isFinite(v)) throw new Error("Isi harga dengan angka 0 atau lebih.");
    return parseEther(v.toFixed(6));
  };
  const btn = $<HTMLButtonElement>("names-btn");
  btn.disabled = true;
  try {
    const [p3, p4, p5, d, extra] = ["p3", "p4", "p5", "p6", "pextra"].map(num);
    const max = BigInt(Math.max(1, Math.floor(Number($<HTMLInputElement>("pmax").value) || 0)));
    // Lengths 3-5 must be > 0 to be their own price (0 means "use the 6+ price"); free ones take the default when it is 0.
    for (const v of [p3, p4, p5]) if (v === 0n && d !== 0n) throw new Error("Harga 0 untuk 3–5 huruf hanya bisa kalau 6+ huruf juga 0.");
    await ensureChain();
    const sent: string[] = [];
    if (p3 !== (current.p[0] || current.d) || p4 !== (current.p[1] || current.d) || p5 !== (current.p[2] || current.d) || d !== current.d) {
      const hash = await sendTx({ to: a, data: encodeFunctionData({ abi: CTRL_ABI, functionName: "setYearlyPrices", args: [[3n, 4n, 5n], [p3, p4, p5], d] }) });
      const r = await pub().waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error("Gagal menyimpan harga");
      sent.push("harga");
    }
    if (extra !== current.extra || max !== current.max) {
      const hash = await sendTx({ to: a, data: encodeFunctionData({ abi: CTRL_ABI, functionName: "setWalletRules", args: [extra, max] }) });
      const r = await pub().waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error("Gagal menyimpan aturan wallet");
      sent.push("aturan wallet");
    }
    $("names-note").textContent = sent.length ? `Tersimpan: ${sent.join(" dan ")}. Kabari Claude di chat supaya teks harga di website ikut disesuaikan.` : "Tidak ada perubahan.";
    await showNamePrices();
  } catch (e) {
    setError(errText(e));
  } finally {
    btn.disabled = false;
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
  $("usdg-btn").addEventListener("click", enableUsdg);
  $("names-btn").addEventListener("click", saveNamePrices);
  $("usdg-copy").addEventListener("click", async () => {
    const t = $<HTMLTextAreaElement>("usdg-result");
    try {
      await navigator.clipboard.writeText(t.value);
    } catch {
      t.select();
      document.execCommand("copy");
    }
    $("usdg-copy").textContent = "Tersalin ✓";
  });
  $("show-done").addEventListener("click", (e) => {
    e.preventDefault();
    if (account && saved().wire) showResult();
  });
  $("connect").removeAttribute("disabled");
}

boot().catch((e) => setError(errText(e)));
