"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { config } from "@/lib/config";
import { useStore } from "@/lib/store";
import { formatNative, fullName, shortAddr } from "@/lib/names";

type Sort = "low" | "high" | "az";

export default function Market() {
  const { names, marketEnabled, sales, loading, wallet, mine } = useStore();
  const [sort, setSort] = useState<Sort>("low");
  const [q, setQ] = useState("");

  const listed = useMemo(() => {
    let l = names.filter((n) => n.listing);
    if (q) l = l.filter((n) => n.label.includes(q.toLowerCase()));
    return [...l].sort((a, b) =>
      sort === "az" ? a.label.localeCompare(b.label) : sort === "low" ? a.listing!.price - b.listing!.price : b.listing!.price - a.listing!.price,
    );
  }, [names, sort, q]);

  if (!marketEnabled) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-24 text-center">
        <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-ink">Coming soon</span>
        <h1 className="display mt-5 text-5xl sm:text-6xl">.{config.suffix} market</h1>
        <p className="mx-auto mt-4 max-w-lg text-ink-2">Buy and sell names with {config.chain.nativeSymbol}, straight from your wallet. Opening soon.</p>
        <Link href="/" className="btn btn-brand mt-8">Claim a .{config.suffix} name</Link>
      </div>
    );
  }

  const unlisted = mine.filter((n) => !n.listing);

  return (
    <div className="mx-auto max-w-6xl px-5 py-10">
      <p className="font-mono text-xs uppercase tracking-wider text-brand">Market</p>
      <h1 className="display mt-2 text-5xl sm:text-6xl">Buy and sell .{config.suffix} names</h1>
      <p className="mt-3 max-w-2xl text-ink-2">
        Names for sale by their owners, priced in {config.chain.nativeSymbol}. The name moves to the buyer and the seller is paid in one
        transaction. A 2.5% fee on each sale goes to the protocol.
      </p>

      {wallet && unlisted.length > 0 && (
        <div className="card mt-6 flex flex-wrap items-center gap-3 p-4 text-sm">
          <span className="text-ink-2">Sell one of yours:</span>
          {unlisted.map((n) => (
            <Link key={n.label} href={`/${fullName(n.label)}`} className="btn btn-ghost !py-1.5">
              <Avatar label={n.label} size={18} /> {fullName(n.label)}
            </Link>
          ))}
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-3">{listed.length} for sale</span>
        <div className="ml-auto flex w-full gap-2 sm:w-auto">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter"
            className="min-w-0 flex-1 rounded-xl border border-line-2 bg-card px-3 py-1.5 text-sm outline-none focus:border-brand sm:w-40"
          />
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-xl border border-line-2 bg-card px-2 py-1.5 text-sm">
            <option value="low">Price: low to high</option>
            <option value="high">Price: high to low</option>
            <option value="az">A → Z</option>
          </select>
        </div>
      </div>

      {loading ? (
        <p className="mt-6 text-ink-3">Loading…</p>
      ) : listed.length === 0 ? (
        <div className="card mt-4 p-10 text-center text-ink-2">
          No names for sale yet. Own one? Open it and choose <b>List for sale</b>.
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {listed.map((n) => (
            <Link key={n.label} href={`/${fullName(n.label)}`} className="card flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-brand">
              <Avatar label={n.label} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{fullName(n.label)}</p>
                <p className="text-xs text-ink-3">by {shortAddr(n.owner)}</p>
              </div>
              <span className="font-mono text-sm font-semibold text-brand">{formatNative(n.listing!.price)}</span>
            </Link>
          ))}
        </div>
      )}

      {sales.length > 0 && (
        <>
          <h2 className="mt-12 text-xl font-semibold">Recent sales</h2>
          <div className="card mt-4 divide-y divide-line overflow-hidden">
            {sales.slice(0, 10).map((s, i) => (
              <Link key={i} href={`/${fullName(s.label)}`} className="flex items-center gap-3 p-4 text-sm hover:bg-card-2">
                <Avatar label={s.label} size={28} />
                <span className="flex-1 font-medium">{fullName(s.label)}</span>
                <span className="hidden text-ink-3 sm:inline">{shortAddr(s.seller)} → {shortAddr(s.buyer)}</span>
                <span className="font-mono font-semibold">{formatNative(s.price)}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
