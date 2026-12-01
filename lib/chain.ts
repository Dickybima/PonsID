// On-chain reads and writes for PonsID on Robinhood Chain mainnet (used when config.contracts is set).

import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  encodeFunctionData,
  parseEther,
  fallback,
  http,
  parseAbi,
  type Abi,
  type Address,
  type EIP1193Provider,
} from "viem";
import { config, type Contracts } from "./config";
import type { NameRecord } from "./sample";

export const robinhood = defineChain({
  id: config.chain.chainId,
  name: "Robinhood Chain",
  nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: config.chain.rpc } },
  blockExplorers: { default: { name: "Robinhood Chain Explorer", url: config.chain.explorer } },
});

// Reads are grouped with JSON-RPC batching rather than Multicall3, so the site doesn't depend on a
// Multicall3 contract being deployed on the chain.
export const publicClient = createPublicClient({
  chain: robinhood,
  transport: fallback(config.chain.rpc.map((u) => http(u, { batch: { batchSize: 50, wait: 16 } }))),
});

export const abi = {
  registrar: parseAbi([
    "event NameRegistered(uint256 indexed id, string label, address indexed owner, uint256 expires)",
    "function ownerOf(uint256 id) view returns (address)",
    "function expiries(uint256 id) view returns (uint256)",
    "function isActive(uint256 id) view returns (bool)",
    "function idOf(string label) pure returns (uint256)",
  ]),
  resolver: parseAbi([
    "function text(uint256 id, string key) view returns (string)",
    "function primaryId(address account) view returns (uint256)",
    "function setPrimary(uint256 id)",
    "function setTexts(uint256 id, string[] keys, string[] values)",
  ]),
  controller: parseAbi([
    "function registerPrice(string label, uint256 duration, address buyer) view returns (uint256 usd, uint256 eth)",
    "function renewPrice(string label, uint256 duration) view returns (uint256 usd, uint256 eth)",
    "function registeredBy(address) view returns (uint256)",
    "function registerPriceUsd(string label, uint256 duration, address buyer) view returns (uint256)",
    "function yearlyUsd(string label) view returns (uint256)",
    "function registerWithToken(string label, uint256 duration, bool makePrimary) returns (uint256)",
    "function renewWithToken(string label, uint256 duration)",
    "function register(string label, uint256 duration, bool makePrimary) payable returns (uint256)",
    "function renew(string label, uint256 duration) payable",
    "function available(string label) view returns (bool)",
  ]),
  erc20: parseAbi([
    "function allowance(address owner, address spender) view returns (uint256)",
    "function approve(address spender, uint256 amount) returns (bool)",
    "function balanceOf(address) view returns (uint256)",
  ]),
  launchpad: parseAbi([
    "event Launched(uint256 indexed id, string label, address indexed token, address indexed vault, address launcher)",
    "function tokenOf(uint256 id) view returns (address)",
    "function vaultOf(uint256 id) view returns (address)",
    "function claimFees(uint256 id)",
    "function launch(string label, (string tokenName, string image, string description, string website, string x, uint256 minTokensOut) input) payable returns (address token, address vault)",
  ]),
  vault: parseAbi(["function withdraw(address token, address to, uint256 amount)"]),
  burner: parseAbi(["function totalBurned() view returns (uint256)", "function totalSpent() view returns (uint256)"]),
  market: parseAbi([
    "event Listed(uint256 indexed id, address indexed seller, uint256 price)",
    "event Cancelled(uint256 indexed id, address indexed seller)",
    "event Sold(uint256 indexed id, address indexed seller, address indexed buyer, uint256 price, uint256 fee)",
    "function listings(uint256 id) view returns (address seller, uint256 price)",
    "function isValid(uint256 id) view returns (bool)",
    "function feeBps() view returns (uint256)",
    "function list(uint256 id, uint256 price)",
    "function cancel(uint256 id)",
    "function buy(uint256 id) payable",
  ]),
  erc721: parseAbi([
    "function getApproved(uint256 id) view returns (address)",
    "function approve(address to, uint256 id)",
  ]),
};

export const YEAR = 365n * 24n * 3600n;

function c(): Contracts {
  if (!config.contracts) throw new Error("contracts not configured");
  return config.contracts;
}

const dateOf = (secs: bigint) => new Date(Number(secs) * 1000).toISOString().slice(0, 10);

/** Scans logs from the deploy block in chunks (public RPCs cap the range per request). */
async function scanLogs<T>(fetchRange: (from: bigint, to: bigint) => Promise<T[]>): Promise<T[]> {
  const head = await publicClient.getBlockNumber({ cacheTime: 0 }); // no cache: must include the block of a tx we just sent
  const out: T[] = [];
  const step = 100_000n;
  for (let from = BigInt(c().deployBlock); from <= head; from += step) {
    const to = from + step - 1n > head ? head : from + step - 1n;
    out.push(...(await fetchRange(from, to)));
  }
  return out;
}

/** Every registered, still-active name with its profile and token. */
export async function loadNames(): Promise<NameRecord[]> {
  const k = c();
  const [regs, launches] = await Promise.all([
    scanLogs((fromBlock, toBlock) =>
      publicClient.getContractEvents({ address: k.registrar, abi: abi.registrar, eventName: "NameRegistered", fromBlock, toBlock }),
    ),
    k.launchpad
      ? scanLogs((fromBlock, toBlock) =>
          publicClient.getContractEvents({ address: k.launchpad!, abi: abi.launchpad, eventName: "Launched", fromBlock, toBlock }),
        )
      : Promise.resolve([]),
  ]);

  // Latest registration per label (a lapsed name can be registered again).
  const byId = new Map<bigint, { label: string; registeredAt: bigint }>();
  for (const l of regs) byId.set(l.args.id!, { label: l.args.label!, registeredAt: l.blockNumber });
  const tokens = new Map<bigint, { token: Address; block: bigint }>();
  for (const l of launches) tokens.set(l.args.id!, { token: l.args.token!, block: l.blockNumber });

  const ids = [...byId.keys()];
  const blockTimes = new Map<bigint, bigint>();
  const blocks = new Set([...byId.values()].map((v) => v.registeredAt).concat([...tokens.values()].map((t) => t.block)));
  await Promise.all([...blocks].map(async (b) => blockTimes.set(b, (await publicClient.getBlock({ blockNumber: b })).timestamp)));

  const rows = await Promise.all(
    ids.map(async (id) => {
      const [active, expires] = await Promise.all([
        publicClient.readContract({ address: k.registrar, abi: abi.registrar, functionName: "isActive", args: [id] }),
        publicClient.readContract({ address: k.registrar, abi: abi.registrar, functionName: "expiries", args: [id] }),
      ]);
      if (!active) return null;
      const keys = ["description", "com.x", "com.github", "url"] as const;
      const [owner, ...texts] = await Promise.all([
        publicClient.readContract({ address: k.registrar, abi: abi.registrar, functionName: "ownerOf", args: [id] }),
        ...keys.map((key) => publicClient.readContract({ address: k.resolver, abi: abi.resolver, functionName: "text", args: [id, key] })),
      ]);
      const meta = byId.get(id)!;
      const t = tokens.get(id);
      const links: NameRecord["links"] = [];
      if (texts[1]) links.push({ kind: "x", value: texts[1] });
      if (texts[2]) links.push({ kind: "github", value: texts[2] });
      if (texts[3]) links.push({ kind: "web", value: texts[3].replace(/^https?:\/\//, "") });
      const rec: NameRecord = {
        id: id.toString(),
        label: meta.label,
        owner,
        registeredAt: dateOf(blockTimes.get(meta.registeredAt) ?? 0n),
        expiresAt: dateOf(expires),
        bio: texts[0],
        links,
        token: t
          ? { ticker: meta.label.replace(/-/g, "").toUpperCase().slice(0, 12), launchedAt: dateOf(blockTimes.get(t.block) ?? 0n), address: t.token }
          : undefined,
      };
      return rec;
    }),
  );
  return rows.filter((r): r is NameRecord => r !== null);
}

export async function quote(label: string, years: number, buyer?: Address): Promise<{ usd: number; eth: bigint | null }> {
  if (c().usdToken) {
    const who = buyer ?? "0x0000000000000000000000000000000000000000";
    const usd = await registerUsd(label, years, who);
    const eth = await quoteEth(label, years, who).then((q) => q.eth).catch(() => null);
    return { usd: Number(usd) / 1e18, eth };
  }
  return quoteEth(label, years, buyer).then((q) => ({ usd: q.usd, eth: q.eth }));
}

async function quoteEth(label: string, years: number, buyer?: Address) {
  const [usd, eth] = await publicClient.readContract({
    address: c().controller,
    abi: abi.controller,
    functionName: "registerPrice",
    args: [label, BigInt(years) * YEAR, buyer ?? "0x0000000000000000000000000000000000000000"],
  });
  return { usd: Number(usd) / 1e18, eth };
}

/** USD price of a registration (18 decimals) without needing the ETH price, for USDG payments. */
async function registerUsd(label: string, years: number, buyer: Address) {
  return publicClient.readContract({
    address: c().controller,
    abi: abi.controller,
    functionName: "registerPriceUsd",
    args: [label, BigInt(years) * YEAR, buyer],
  });
}

/** Stablecoin units for a USD amount with 18 decimals, rounded up like the contract. */
function toToken(usd: bigint) {
  const unit = 10n ** BigInt(18 - (c().usdTokenDecimals ?? 6));
  return (usd + unit - 1n) / unit;
}

export async function renewQuote(label: string, years: number) {
  const [usd, eth] = await publicClient.readContract({
    address: c().controller,
    abi: abi.controller,
    functionName: "renewPrice",
    args: [label, BigInt(years) * YEAR],
  });
  return { usd: Number(usd) / 1e18, eth };
}

export async function primaryLabel(account: Address, names: NameRecord[]) {
  const id = await publicClient.readContract({ address: c().resolver, abi: abi.resolver, functionName: "primaryId", args: [account] });
  return id === 0n ? null : (names.find((n) => n.id === id.toString())?.label ?? null);
}

// ------------------------------------------------------------------ market

export const marketEnabled = () => !!config.contracts?.market;

export type ListingInfo = { price: number; priceWei: string; seller: string };
export type SaleInfo = { id: string; price: number; seller: string; buyer: string; block: string };

/** Active, still-valid listings by name id, plus recent sales. */
export async function loadMarket(): Promise<{ listings: Map<string, ListingInfo>; sales: SaleInfo[] }> {
  const listings = new Map<string, ListingInfo>();
  const k = c();
  if (!k.market) return { listings, sales: [] };
  const market = k.market;
  const [listed, sold] = await Promise.all([
    scanLogs((fromBlock, toBlock) => publicClient.getContractEvents({ address: market, abi: abi.market, eventName: "Listed", fromBlock, toBlock })),
    scanLogs((fromBlock, toBlock) => publicClient.getContractEvents({ address: market, abi: abi.market, eventName: "Sold", fromBlock, toBlock })),
  ]);
  const ids = [...new Set(listed.map((l) => l.args.id!))];
  await Promise.all(
    ids.map(async (id) => {
      const [valid, [seller, price]] = await Promise.all([
        publicClient.readContract({ address: market, abi: abi.market, functionName: "isValid", args: [id] }),
        publicClient.readContract({ address: market, abi: abi.market, functionName: "listings", args: [id] }),
      ]);
      if (valid) listings.set(id.toString(), { price: Number(price) / 1e18, priceWei: price.toString(), seller });
    }),
  );
  const sales = sold
    .map((s) => ({ id: s.args.id!.toString(), price: Number(s.args.price!) / 1e18, seller: s.args.seller!, buyer: s.args.buyer!, block: s.blockNumber.toString() }))
    .reverse();
  return { listings, sales };
}

/** Approves the market for this one name (if needed), then lists it. Two wallet prompts the first time. */
export async function listName(account: Address, id: string, priceEth: string) {
  const k = c();
  const price = parseEther(priceEth);
  if (price <= 0n) throw new Error("Enter a price above 0");
  const approved = await publicClient.readContract({ address: k.registrar, abi: abi.erc721, functionName: "getApproved", args: [BigInt(id)] });
  if (approved.toLowerCase() !== k.market!.toLowerCase()) {
    await send(account, { address: k.registrar, abi: abi.erc721, functionName: "approve", args: [k.market!, BigInt(id)] });
  }
  return send(account, { address: k.market!, abi: abi.market, functionName: "list", args: [BigInt(id), price] });
}

export async function cancelListing(account: Address, id: string) {
  return send(account, { address: c().market!, abi: abi.market, functionName: "cancel", args: [BigInt(id)] });
}

export async function buyName(account: Address, id: string) {
  const [, price] = await publicClient.readContract({ address: c().market!, abi: abi.market, functionName: "listings", args: [BigInt(id)] });
  return send(account, { address: c().market!, abi: abi.market, functionName: "buy", args: [BigInt(id)], value: price });
}

export async function burnStats() {
  const k = c();
  if (!k.burner) return null;
  const [burned, spent] = await Promise.all([
    publicClient.readContract({ address: k.burner!, abi: abi.burner, functionName: "totalBurned" }),
    publicClient.readContract({ address: k.burner!, abi: abi.burner, functionName: "totalSpent" }),
  ]);
  return { burned: Number(burned) / 1e18, spent: Number(spent) / 1e18 };
}

// ------------------------------------------------------------------ wallet

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

/** The wallet the user picked in the wallet modal. All signing goes through it. */
let active: EIP1193Provider | null = null;

export function activeProvider() {
  return active;
}

export async function connectWallet(provider: EIP1193Provider): Promise<Address> {
  const [account] = (await provider.request({ method: "eth_requestAccounts" })) as Address[];
  if (!account) throw new Error("The wallet returned no account");
  active = provider;
  await ensureChain();
  return account;
}

/** Silent reconnect: returns the account if the wallet already authorised this site. */
export async function resumeWallet(provider: EIP1193Provider): Promise<Address | null> {
  const [account] = (await provider.request({ method: "eth_accounts" })) as Address[];
  if (!account) return null;
  active = provider;
  return account;
}

export function disconnectWallet() {
  active = null;
}

function eth() {
  if (!active) throw new Error("Connect a wallet first");
  return active;
}

async function ensureChain() {
  const provider = eth();
  const hex = `0x${config.chain.chainId.toString(16)}` as const;
  if ((await provider.request({ method: "eth_chainId" })) === hex) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch {
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: hex,
          chainName: "Robinhood Chain",
          nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
          rpcUrls: config.chain.rpc,
          blockExplorerUrls: [config.chain.explorer],
        },
      ],
    });
  }
}

async function wallet(account: Address) {
  await ensureChain();
  return createWalletClient({ account, chain: robinhood, transport: custom(eth()) });
}

type WriteReq = { address: Address; abi: Abi; functionName: string; args?: readonly unknown[]; value?: bigint };

/** Simulates first (so reverts show a reason before the wallet opens), then sends and waits. */
async function send(account: Address, req: WriteReq) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { request } = await publicClient.simulateContract({ ...(req as any), account });
  // Fill in gas and fees from the Robinhood Chain RPC: some wallets (e.g. OKX) fail to estimate on Robinhood Chain
  // and then refuse to confirm. With everything filled in, the wallet only has to sign.
  const data = encodeFunctionData({ abi: req.abi, functionName: req.functionName, args: req.args } as never);
  const gas = await publicClient.estimateGas({ account, to: req.address, data, value: req.value });
  const block = await publicClient.getBlock();
  const base = block.baseFeePerGas ?? (await publicClient.getGasPrice());
  const maxPriorityFeePerGas = 1_000_000n; // 0.001 gwei
  const hash = await (await wallet(account)).writeContract({
    ...request,
    gas: (gas * 13n) / 10n,
    maxFeePerGas: base * 2n + maxPriorityFeePerGas,
    maxPriorityFeePerGas,
  } as never);
  const r = await publicClient.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("Transaction reverted");
  return hash;
}

export async function register(account: Address, label: string, years: number, makePrimary: boolean) {
  const { eth } = await quoteEth(label, years, account);
  // 1% headroom for a price update between quote and inclusion; the contract refunds the excess.
  const value = eth + eth / 100n;
  return send(account, {
    address: c().controller,
    abi: abi.controller,
    functionName: "register",
    args: [label, BigInt(years) * YEAR, makePrimary],
    value,
  });
}

/** Approves the controller for `amount` of the stablecoin when the current allowance is short. */
async function ensureAllowance(account: Address, amount: bigint) {
  const token = c().usdToken!;
  const allowance = await publicClient.readContract({ address: token, abi: abi.erc20, functionName: "allowance", args: [account, c().controller] });
  if (allowance >= amount) return;
  const balance = await publicClient.readContract({ address: token, abi: abi.erc20, functionName: "balanceOf", args: [account] });
  if (balance < amount) throw new Error(`Not enough USDG: this costs ${Number(amount) / 10 ** (c().usdTokenDecimals ?? 6)} USDG.`);
  await send(account, { address: token, abi: abi.erc20, functionName: "approve", args: [c().controller, amount] });
}

/** Registers paying in USDG: an approval (when needed), then the registration. */
export async function registerWithUsd(account: Address, label: string, years: number, makePrimary: boolean) {
  const amount = toToken(await registerUsd(label, years, account));
  if (amount === 0n) return register(account, label, years, makePrimary); // free: no token transfer
  await ensureAllowance(account, amount);
  return send(account, {
    address: c().controller,
    abi: abi.controller,
    functionName: "registerWithToken",
    args: [label, BigInt(years) * YEAR, makePrimary],
  });
}

export async function renewWithUsd(account: Address, label: string, years: number) {
  const yearly = await publicClient.readContract({ address: c().controller, abi: abi.controller, functionName: "yearlyUsd", args: [label] });
  if (yearly === 0n) return renew(account, label, years); // free: no token transfer
  await ensureAllowance(account, toToken(yearly * BigInt(years)));
  return send(account, { address: c().controller, abi: abi.controller, functionName: "renewWithToken", args: [label, BigInt(years) * YEAR] });
}

export async function renew(account: Address, label: string, years: number) {
  const { eth } = await renewQuote(label, years);
  return send(account, {
    address: c().controller,
    abi: abi.controller,
    functionName: "renew",
    args: [label, BigInt(years) * YEAR],
    value: eth + eth / 100n,
  });
}

export async function setPrimary(account: Address, id: string) {
  return send(account, { address: c().resolver, abi: abi.resolver, functionName: "setPrimary", args: [BigInt(id)] });
}

export async function setBio(account: Address, id: string, bio: string) {
  return send(account, { address: c().resolver, abi: abi.resolver, functionName: "setTexts", args: [BigInt(id), ["description"], [bio]] });
}

export type LaunchOptions = { image: string; description: string; x: string; website: string; firstBuyEth: bigint };

function launchpad() {
  const a = c().launchpad;
  if (!a) throw new Error("Launching on Pons isn't available yet.");
  return a;
}

export async function launch(account: Address, label: string, o: LaunchOptions) {
  return send(account, {
    address: launchpad(),
    abi: abi.launchpad,
    functionName: "launch",
    args: [label, { tokenName: label, image: o.image, description: o.description, website: o.website, x: o.x, minTokensOut: 0n }],
    value: o.firstBuyEth,
  });
}

export async function claimFees(account: Address, id: string) {
  return send(account, { address: launchpad(), abi: abi.launchpad, functionName: "claimFees", args: [BigInt(id)] });
}

export async function vaultOf(id: string) {
  return publicClient.readContract({ address: launchpad(), abi: abi.launchpad, functionName: "vaultOf", args: [BigInt(id)] });
}

export async function withdrawVaultEth(account: Address, id: string) {
  const vault = await vaultOf(id);
  const bal = await publicClient.getBalance({ address: vault });
  if (bal === 0n) throw new Error("Nothing to withdraw yet");
  return send(account, { address: vault, abi: abi.vault, functionName: "withdraw", args: ["0x0000000000000000000000000000000000000000", account, bal] });
}
