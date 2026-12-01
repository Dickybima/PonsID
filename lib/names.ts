import { config } from "./config";

export const MIN_LEN = 3;
export const MAX_LEN = 63;

/** Lowercases input and strips a trailing ".pons" so "Budi.PONS" and "budi" match. */
export function normalize(input: string): string {
  let s = input.trim().toLowerCase();
  const tail = "." + config.suffix;
  if (s.endsWith(tail)) s = s.slice(0, -tail.length);
  return s;
}

export type Validity = { ok: true } | { ok: false; reason: string };

export function validate(label: string): Validity {
  if (label.length < MIN_LEN) return { ok: false, reason: `At least ${MIN_LEN} characters` };
  if (label.length > MAX_LEN) return { ok: false, reason: `At most ${MAX_LEN} characters` };
  if (!/^[a-z0-9-]+$/.test(label)) return { ok: false, reason: "Only a-z, 0-9 and hyphens" };
  if (label.startsWith("-") || label.endsWith("-")) return { ok: false, reason: "Can't start or end with a hyphen" };
  if (label.includes("--")) return { ok: false, reason: "No double hyphens" };
  return { ok: true };
}

export function fullName(label: string) {
  return `${label}.${config.suffix}`;
}

/** Ticker launched from a name: budi.pons -> $BUDI */
export function tickerOf(label: string) {
  return label.replace(/-/g, "").toUpperCase().slice(0, 12);
}

export function yearlyUsd(label: string): number {
  const p = config.pricing;
  return p.byLength[label.length] ?? p.default;
}

/** USD price for registering `label` for `years`, given how many names the wallet already owns. */
export function priceUsd(label: string, years: number, ownedCount = 0): number {
  const extra = ownedCount >= 2 ? config.pricing.extraPerNameAfterTwo : 0;
  return yearlyUsd(label) * years + extra;
}

export function usdToNative(usd: number, nativeUsd = config.pricing.previewEthUsd) {
  return usd / nativeUsd;
}

export function formatNative(n: number) {
  const digits = n < 0.01 ? 5 : n < 1 ? 4 : 3;
  return `${n.toFixed(digits)} ${config.chain.nativeSymbol}`;
}

/** A yearly or total price for display: "Free" when it costs nothing. */
export function formatPrice(n: number) {
  return n === 0 ? "Free" : formatUsd(n);
}

export function formatUsd(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 10 ? 2 : 0 });
}

export function shortAddr(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

/** Small deterministic hash, used for avatars and sample data. */
export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function isAddress(s: string) {
  return /^0x[0-9a-fA-F]{40}$/.test(s.trim());
}
