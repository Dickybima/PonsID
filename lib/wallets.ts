"use client";

// Wallet discovery via EIP-6963: every installed wallet extension announces itself, so we can show
// a picker (OKX, MetaMask, Rabby, Coinbase, Phantom, …) instead of grabbing whichever one won
// `window.ethereum`. Falls back to `window.ethereum` for wallets that don't announce.

import { useEffect, useState } from "react";
import type { EIP1193Provider } from "viem";

export type WalletInfo = { uuid: string; name: string; icon: string; rdns: string };
export type DetectedWallet = { info: WalletInfo; provider: EIP1193Provider };

type AnnounceEvent = CustomEvent<DetectedWallet>;

const found = new Map<string, DetectedWallet>();
const subscribers = new Set<() => void>();
let started = false;

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("eip6963:announceProvider", (e) => {
    const d = (e as AnnounceEvent).detail;
    if (!d?.info?.rdns || !d.provider) return;
    found.set(d.info.rdns, d);
    subscribers.forEach((f) => f());
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}

/** All wallets found so far, plus a generic entry for `window.ethereum` if nothing announced. */
export function detectedWallets(): DetectedWallet[] {
  start();
  const list = [...found.values()];
  if (list.length === 0 && typeof window !== "undefined" && window.ethereum) {
    list.push({
      info: { uuid: "injected", name: "Browser wallet", icon: "", rdns: "injected" },
      provider: window.ethereum,
    });
  }
  return list;
}

export function useWallets() {
  const [list, setList] = useState<DetectedWallet[]>([]);
  useEffect(() => {
    const update = () => setList(detectedWallets());
    subscribers.add(update);
    update();
    // Some wallets inject a little after page load.
    const t = setTimeout(update, 600);
    return () => {
      subscribers.delete(update);
      clearTimeout(t);
    };
  }, []);
  return list;
}

/** Finds a wallet by its rdns, waiting briefly for late announcements. */
export async function findWallet(rdns: string, waitMs = 800): Promise<DetectedWallet | undefined> {
  start();
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    const w = detectedWallets().find((x) => x.info.rdns === rdns);
    if (w) return w;
    await new Promise((r) => setTimeout(r, 100));
  }
  return detectedWallets().find((x) => x.info.rdns === rdns);
}

/** Shown when no wallet is installed: install links, and on phones, "open in the wallet app" links. */
export function suggestions(currentUrl: string) {
  const noScheme = currentUrl.replace(/^https?:\/\//, "");
  return [
    {
      name: "OKX Wallet",
      install: "https://www.okx.com/web3",
      openInApp: `okx://wallet/dapp/url?dappUrl=${encodeURIComponent(currentUrl)}`,
    },
    { name: "MetaMask", install: "https://metamask.io/download/", openInApp: `https://metamask.app.link/dapp/${noScheme}` },
    { name: "Rabby", install: "https://rabby.io/", openInApp: null },
  ];
}
