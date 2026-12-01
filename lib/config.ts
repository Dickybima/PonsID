// PonsID site configuration.
//
// `contracts: null` runs the site as a preview: search, pricing and every page work with sample
// data, and nothing is sent on-chain. After `npm run deploy` in /contracts, either paste the
// addresses from contracts/deployments/robinhood.json into `deployed` below, or pass that file's
// contents in the NEXT_PUBLIC_PONSID_CONTRACTS environment variable at build time.

export type Contracts = {
  registrar: `0x${string}`;
  resolver: `0x${string}`;
  controller: `0x${string}`;
  priceSource: `0x${string}`;
  splitter: `0x${string}`;
  /** Buyback & burn and the Pons launchpad are added later; absent until then. */
  burner?: `0x${string}`;
  launchpad?: `0x${string}`;
  /** USD stablecoin names can be paid in (USDG), and its decimals. Absent = ETH only. */
  usdToken?: `0x${string}`;
  usdTokenDecimals?: number;
  /** NameMarket (buy/sell names). Optional: the market page says coming soon until it's set. */
  market?: `0x${string}`;
  deployBlock: number;
};

// Written by the deploy script (contracts/scripts/deploy.ts) and the "Deploy contracts" GitHub
// workflow. `null` until the contracts are on Robinhood Chain.
import deployment from "./deployment.json";
const deployed = deployment as Contracts | null;

const fromEnv = process.env.NEXT_PUBLIC_PONSID_CONTRACTS
  ? (JSON.parse(process.env.NEXT_PUBLIC_PONSID_CONTRACTS) as Contracts)
  : null;

export const config = {
  appName: "PonsID",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.ponsid.xyz",
  // Official X account (NEXT_PUBLIC_X_HANDLE overrides it, without @).
  x: { handle: process.env.NEXT_PUBLIC_X_HANDLE ?? "PonsIDxyz", url: `https://x.com/${process.env.NEXT_PUBLIC_X_HANDLE ?? "PonsIDxyz"}` },
  suffix: "pons",
  // Privy app (wallet connection). The app ID is public; allowed domains are set in the Privy dashboard.
  privyAppId: process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "cmx3mpawv023k0hjxppzpllat",
  // Token bought back and burned with half of every name fee. Placeholder ticker until it launches.
  burnToken: "PID",
  // false = registered names are not listed publicly (home ticker and profiles, Explore page).
  // A name's own page and search still say whether it is taken.
  showRegisteredNames: false,
  // Official token shown on the site (footer badge, FAQ, analytics). null = not shown.
  token: null as
    | { symbol: string; name: string; address: `0x${string}`; decimals: number }
    | null,

  chain: {
    name: "Robinhood Chain",
    chainId: 4663, // Robinhood Chain mainnet (Arbitrum Orbit L2), gas in ETH
    nativeSymbol: "ETH",
    // Public RPC is shared and rate-limited: put a provider endpoint first for production.
    rpc: process.env.NEXT_PUBLIC_ROBINHOOD_RPC ? [process.env.NEXT_PUBLIC_ROBINHOOD_RPC] : ["https://rpc.mainnet.chain.robinhood.com"],
    explorer: "https://robinhoodchain.blockscout.com",
  },

  launchpad: {
    name: "Pons",
    // Pons's page in the Robinhood Chain ecosystem directory. Replace with the launchpad's own app URL.
    // Pons launchpad app URL. Set it to the official link before launch.
    url: process.env.NEXT_PUBLIC_PONS_URL ?? "",
  },

  pricing: {
    // Yearly price in USD by name length. Mirrors PonsController's defaults (used in preview).
    byLength: { 3: 5, 4: 3, 5: 1 } as Record<number, number>,
    default: 0, // 6+ letters are free
    extraPerNameAfterTwo: 100,
    maxNamesPerWallet: 5,
    previewEthUsd: 3500,
  },

  burnShare: 0.5,
  burnAddress: "0x000000000000000000000000000000000000dEaD",

  contracts: fromEnv ?? deployed,
};

export const isPreview = config.contracts === null;
/** Whether name fees are split with a buyback & burn contract. In preview the site shows the full design. */
export const burnLive = isPreview || !!config.contracts?.burner;
/** Ticker of the stablecoin names can be paid in. */
export const USD_TOKEN_SYMBOL = "USDG";
/** Whether names can be paid in USDG as well as ETH (the preview shows it too). */
export const usdPayments = isPreview || !!config.contracts?.usdToken;
