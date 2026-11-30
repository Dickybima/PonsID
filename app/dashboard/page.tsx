"use client";

import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { USD_TOKEN_SYMBOL, config, usdPayments } from "@/lib/config";
import { useStore } from "@/lib/store";
import { formatNative, fullName, shortAddr } from "@/lib/names";
import { useAction } from "@/components/useAction";

export default function Dashboard() {
  const { wallet, connect, mine, primary, setPrimary, extend, loading } = useStore();
  const { run, pending, error } = useAction();

  if (!wallet) {
    return (
      <div className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="display text-5xl">My <span className="display-i">names</span></h1>
        <p className="mt-2 text-ink-2">Connect a wallet to see and manage your .{config.suffix} names.</p>
        <button className="btn btn-brand mt-6" disabled={pending !== null} onClick={() => run("connect", connect)}>Connect wallet</button>
        {error && <p className="mt-3 text-sm text-bad">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl sm:text-6xl">My <span className="display-i">names</span></h1>
          <p className="mt-1 font-mono text-sm text-ink-3">{shortAddr(wallet)}</p>
        </div>
        <p className="text-sm text-ink-3">
          {mine.length} / {config.pricing.maxNamesPerWallet} names
        </p>
      </div>

      {error && <p className="mt-6 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
      {loading ? (
        <p className="mt-8 text-ink-3">Loading…</p>
      ) : mine.length === 0 ? (
        <div className="card mt-8 p-8 text-center">
          <p className="text-ink-2">No names yet.</p>
          <Link href="/" className="btn btn-brand mt-4">Find a name</Link>
        </div>
      ) : (
        <div className="mt-8 space-y-3">
          {mine.map((n) => (
            <div key={n.label} className="card flex flex-wrap items-center gap-4 p-4">
              <Avatar label={n.label} size={44} />
              <div className="min-w-0 flex-1">
                <Link href={`/${fullName(n.label)}`} className="font-semibold hover:underline">{fullName(n.label)}</Link>
                <p className="text-xs text-ink-3">
                  Expires {n.expiresAt}
                  {n.listing && <> · <span className="font-mono text-brand">for sale {formatNative(n.listing.price)}</span></>}
                </p>
              </div>
              <div className="flex gap-2">
                {usdPayments && (
                  <button className="btn btn-ghost !py-1.5 text-sm" disabled={pending !== null} onClick={() => run("extendUsd" + n.label, () => extend(n.label, 1, "USDG"))}>
                    {pending === "extendUsd" + n.label ? "…" : `Extend · ${USD_TOKEN_SYMBOL}`}
                  </button>
                )}
                <button className="btn btn-ghost !py-1.5 text-sm" disabled={pending !== null} onClick={() => run("extend" + n.label, () => extend(n.label, 1))}>
                  {pending === "extend" + n.label ? "…" : usdPayments ? `Extend · ${config.chain.nativeSymbol}` : "Extend"}
                </button>
                <button className="btn btn-ghost !py-1.5 text-sm" disabled={primary === n.label || pending !== null} onClick={() => run("primary" + n.label, () => setPrimary(n.label))}>
                  {primary === n.label ? "Primary" : "Make primary"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
