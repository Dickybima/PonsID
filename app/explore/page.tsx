"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { NameSearch } from "@/components/NameSearch";
import { config } from "@/lib/config";
import { useStore } from "@/lib/store";
import { formatNative, fullName, shortAddr } from "@/lib/names";

type Filter = "all" | "sale" | "none";
type Sort = "new" | "old" | "az";

export default function Explore() {
  const { names } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("new");
  const [q, setQ] = useState("");

  const owners = new Set(names.map((n) => n.owner.toLowerCase())).size;
  const forSale = names.filter((n) => n.listing).length;

  const list = useMemo(() => {
    let l = names.filter((n) => (filter === "all" ? true : filter === "sale" ? !!n.listing : !n.listing));
    if (q) l = l.filter((n) => n.label.includes(q.toLowerCase()));
    return [...l].sort((a, b) =>
      sort === "az" ? a.label.localeCompare(b.label) : sort === "new" ? b.registeredAt.localeCompare(a.registeredAt) : a.registeredAt.localeCompare(b.registeredAt),
    );
  }, [names, filter, sort, q]);

  const tabs: [Filter, string, number][] = [
    ["all", "All names", names.length],
    ["sale", "For sale", forSale],
    ["none", "Not for sale", names.length - forSale],
  ];

  // Registered names are not listed publicly: offer search instead.
  if (!config.showRegisteredNames)
    return (
      <div className="mx-auto max-w-2xl px-5 py-16 text-center">
        <p className="font-mono text-xs uppercase tracking-wider text-brand">Explore</p>
        <h1 className="display mt-2 text-5xl sm:text-6xl">Find a .{config.suffix} name</h1>
        <p className="mx-auto mt-3 max-w-md text-ink-2">Type any name to see if it is free and what it costs.</p>
        <div className="mt-8 text-left">
          <NameSearch large />
        </div>
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl px-5 py-10">
      <p className="font-mono text-xs uppercase tracking-wider text-brand">Explorer</p>
      <h1 className="display mt-2 text-5xl sm:text-6xl">Every .{config.suffix} name</h1>
      <p className="mt-3 max-w-2xl text-ink-2">
        All names registered on PonsID. Names marked for sale can be bought on the spot.
      </p>

      <div className="mt-8 grid grid-cols-3 gap-3">
        {[["Names registered", names.length], ["For sale", forSale], ["Owners", owners]].map(([k, v]) => (
          <div key={k} className="card p-4">
            <p className="text-xs text-ink-3 sm:text-sm">{k}</p>
            <p className="mt-1 text-2xl font-bold">{v}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-2">
        {tabs.map(([k, l, c]) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={`rounded-full border px-3 py-1.5 text-sm ${filter === k ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2"}`}
          >
            {l} <span className="text-ink-3">{c}</span>
          </button>
        ))}
        <div className="ml-auto flex w-full gap-2 sm:w-auto">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter"
            className="min-w-0 flex-1 rounded-xl border border-line-2 bg-card px-3 py-1.5 text-sm outline-none focus:border-brand sm:w-40"
          />
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-xl border border-line-2 bg-card px-2 py-1.5 text-sm">
            <option value="new">Newest</option>
            <option value="old">Oldest</option>
            <option value="az">A → Z</option>
          </select>
        </div>
      </div>

      <div className="card mt-4 divide-y divide-line overflow-hidden">
        {list.length === 0 && <p className="p-6 text-center text-ink-3">No names match.</p>}
        {list.map((n) => (
          <Link key={n.label} href={`/${fullName(n.label)}`} className="flex items-center gap-3 p-4 hover:bg-card-2">
            <Avatar label={n.label} size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{fullName(n.label)}</p>
              <p className="text-xs text-ink-3">{shortAddr(n.owner)} · {n.registeredAt}</p>
            </div>
            {n.listing ? (
              <span className="rounded-full bg-brand-soft px-2.5 py-1 font-mono text-xs font-semibold text-brand-ink">{formatNative(n.listing.price)}</span>
            ) : (
              <span className="text-xs text-ink-3">expires {n.expiresAt}</span>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
