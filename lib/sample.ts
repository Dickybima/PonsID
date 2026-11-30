// Sample registry used in preview mode. Replace with reads from the registrar once deployed.

export type NameRecord = {
  id?: string; // token id (on-chain mode)
  label: string;
  owner: string;
  registeredAt: string; // ISO date
  expiresAt: string;
  bio: string;
  links: { kind: "x" | "github" | "web" | "farcaster"; value: string }[];
  token?: { ticker: string; launchedAt: string; address?: string; marketCapUsd?: number; change24h?: number };
  /** Set when the name is listed for sale (price in ETH). */
  listing?: { price: number; seller: string };
};

const A = "0x7a3F9b21C4e0D5a6B8f1e2D3c4B5a69788c1D2e3";
const B = "0x2b91D0eF8a7C6b5A4f3E2d1C0b9A8f7E6d5C4b3A";
const C = "0x90F7c3bA1e2D3f4C5b6A7e8D9f0A1b2C3d4E5f60";
const D = "0x4c1E2d3F4a5B6c7D8e9F0a1B2c3D4e5F6a7B8c9D";

export const SAMPLE_NAMES: NameRecord[] = [
  {
    label: "gm", owner: A, registeredAt: "2026-11-12", expiresAt: "2027-11-12",
    bio: "First post of the day, every day, on Robinhood Chain.",
    links: [{ kind: "x", value: "gm_pons" }],
    token: { ticker: "GM", launchedAt: "2026-11-13", marketCapUsd: 412_300, change24h: 12.4 },
  },
  {
    label: "eth", owner: B, registeredAt: "2026-11-12", expiresAt: "2028-11-12",
    bio: "Gas, collateral and vibes.",
    links: [{ kind: "x", value: "eth_pons" }, { kind: "web", value: "eth.example" }],
    token: { ticker: "ETH", launchedAt: "2026-11-14", marketCapUsd: 1_284_000, change24h: -4.1 },
  },
  {
    label: "kinetic", owner: C, registeredAt: "2026-11-15", expiresAt: "2027-11-15",
    bio: "Staking maxi. Always moving.",
    links: [{ kind: "github", value: "kinetic-dev" }],
    token: { ticker: "KINETIC", launchedAt: "2026-11-16", marketCapUsd: 96_800, change24h: 31.9 },
  },
  {
    label: "builder", owner: D, registeredAt: "2026-11-17", expiresAt: "2027-11-17",
    bio: "Ships daily. Commits speak louder.",
    links: [{ kind: "github", value: "builder-pons" }, { kind: "farcaster", value: "builder" }],
    token: { ticker: "BUILDER", launchedAt: "2026-11-18", marketCapUsd: 58_100, change24h: 2.2 },
  },
  {
    label: "satoshi", owner: A, registeredAt: "2026-11-18", expiresAt: "2027-11-18",
    bio: "Not that one.",
    links: [],
    token: { ticker: "SATOSHI", launchedAt: "2026-11-19", marketCapUsd: 230_400, change24h: -12.7 },
  },
  {
    label: "pixel", owner: B, registeredAt: "2026-11-20", expiresAt: "2027-11-20",
    bio: "Draws one square at a time.",
    links: [{ kind: "x", value: "pixel_pons" }],
    listing: { price: 25, seller: B },
  },
  {
    label: "robinhood", owner: C, registeredAt: "2026-11-21", expiresAt: "2029-11-21",
    bio: "Home chain.",
    links: [],
    token: { ticker: "ROBINHOOD", launchedAt: "2026-11-21", marketCapUsd: 742_000, change24h: 6.3 },
  },
  {
    label: "anon", owner: D, registeredAt: "2026-11-23", expiresAt: "2027-11-23",
    bio: "",
    links: [],
    listing: { price: 8.5, seller: D },
  },
  {
    label: "wagmi", owner: A, registeredAt: "2026-11-25", expiresAt: "2027-11-25",
    bio: "We are, in fact, going to make it.",
    links: [{ kind: "x", value: "wagmi_pons" }],
    token: { ticker: "WAGMI", launchedAt: "2026-11-26", marketCapUsd: 31_500, change24h: 48.0 },
  },
  {
    label: "agent", owner: B, registeredAt: "2026-11-27", expiresAt: "2027-11-27",
    bio: "An onchain agent with a name instead of a hex string.",
    links: [{ kind: "web", value: "agent.example" }],
    listing: { price: 3, seller: B },
  },
  {
    label: "nova", owner: C, registeredAt: "2026-11-28", expiresAt: "2027-11-28",
    bio: "Builder by day, collector by night.",
    links: [{ kind: "x", value: "nova_pons" }],
  },
];

export const SAMPLE_STATS = {
  burned: 4_281_930,
  burnedNative: 12.84,
  feesNative: 25.68,
};

export function findName(label: string) {
  return SAMPLE_NAMES.find((n) => n.label === label);
}

export function namesOf(owner: string) {
  return SAMPLE_NAMES.filter((n) => n.owner.toLowerCase() === owner.toLowerCase());
}

export const PREVIEW_WALLET = C;
