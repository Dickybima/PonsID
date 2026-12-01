"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { USD_TOKEN_SYMBOL, config, isPreview, usdPayments } from "@/lib/config";
import { useStore, type PayWith, type Quote } from "@/lib/store";
import { formatNative, formatPrice, formatUsd, fullName, normalize, shortAddr, validate } from "@/lib/names";
import { Avatar } from "./Avatar";
import { useAction } from "./useAction";

const MARKET_FEE = 0.025;

const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

const LINK_URL: Record<string, (v: string) => string> = {
  x: (v) => (v.startsWith("http") ? v : `https://x.com/${v}`),
  github: (v) => (v.startsWith("http") ? v : `https://github.com/${v}`),
  farcaster: (v) => `https://warpcast.com/${v}`,
  web: (v) => (v.startsWith("http") ? v : `https://${v}`),
};

function ErrorLine({ error }: { error: string | null }) {
  return error ? <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p> : null;
}

export function NameView({ raw }: { raw: string }) {
  const label = normalize(raw);
  const v = validate(label);
  const { find, loading } = useStore();

  if (!raw.toLowerCase().endsWith(`.${config.suffix}`) || !v.ok) {
    return (
      <div className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="text-2xl font-bold">Not a valid .{config.suffix} name</h1>
        <p className="mt-2 text-ink-2">{v.ok ? `Names end in .${config.suffix}.` : v.reason}</p>
        <Link href="/" className="btn btn-brand mt-6">Back to search</Link>
      </div>
    );
  }

  const rec = find(label);
  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <Avatar label={label} size={88} />
        <div className="min-w-0">
          <h1 className="display break-all text-5xl sm:text-6xl">
            {label}
            <span className="text-ink-3">.{config.suffix}</span>
          </h1>
          <p className="mt-1 text-sm text-ink-3">
            {loading ? "Loading…" : rec ? `Registered ${fmtDate(rec.registeredAt)} · owned by ${shortAddr(rec.owner)}` : "Not registered yet"}
          </p>
        </div>
        {rec?.listing && (
          <span className="rounded-full bg-brand-soft px-3 py-1 text-sm font-semibold text-brand-ink sm:ml-auto">
            For sale · {formatNative(rec.listing.price)}
          </span>
        )}
      </div>
      <div className="mt-8">{loading ? null : rec ? <Profile label={label} /> : <Register label={label} />}</div>
    </div>
  );
}

function Register({ label }: { label: string }) {
  const { wallet, connect, register, mine, quote } = useStore();
  const [years, setYears] = useState(1);
  const [makePrimary, setMakePrimary] = useState(true);
  const [pay, setPay] = useState<PayWith>(usdPayments ? "USDG" : "ETH");
  const [q, setQ] = useState<Quote | null>(null);
  const [qErr, setQErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { run, pending, error } = useAction();
  const full = mine.length >= config.pricing.maxNamesPerWallet;

  useEffect(() => {
    let live = true;
    setQ(null);
    quote(label, years)
      .then((r) => live && (setQ(r), setQErr(null)))
      .catch((e) => live && setQErr(String(e?.shortMessage ?? e?.message ?? e)));
    return () => {
      live = false;
    };
  }, [label, years, quote, wallet, mine.length]);

  return (
    <div className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
      <div className="card p-6">
        <span className="rounded-full bg-ok-soft px-2.5 py-1 text-xs font-semibold text-ok">available</span>
        <h2 className="mt-4 text-xl font-semibold">Claim {fullName(label)}</h2>
        <p className="mt-1 text-sm text-ink-2">It becomes an NFT in your wallet. You can keep it, use it as your name, or sell it on the market.</p>

        <p className="mt-6 text-sm font-medium">Registration period</p>
        <div className="mt-2 flex items-center gap-2">
          <button className="btn btn-ghost !px-3" onClick={() => setYears((y) => Math.max(1, y - 1))} aria-label="Fewer years">−</button>
          <span className="w-24 text-center font-semibold">{years} year{years > 1 ? "s" : ""}</span>
          <button className="btn btn-ghost !px-3" onClick={() => setYears((y) => Math.min(10, y + 1))} aria-label="More years">+</button>
        </div>
        {usdPayments && !(q && q.usd === 0) && (
          <>
            <p className="mt-6 text-sm font-medium">Pay with</p>
            <div className="mt-2 inline-flex rounded-xl border border-line bg-bg-sunk p-1" role="radiogroup" aria-label="Pay with">
              {(["USDG", "ETH"] as const).map((p) => (
                <button
                  key={p}
                  role="radio"
                  aria-checked={pay === p}
                  onClick={() => setPay(p)}
                  className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${pay === p ? "bg-card text-ink shadow-[var(--shadow-sm)]" : "text-ink-3 hover:text-ink"}`}
                >
                  {p === "USDG" ? USD_TOKEN_SYMBOL : config.chain.nativeSymbol}
                </button>
              ))}
            </div>
            {pay === "USDG" && <p className="mt-2 text-xs text-ink-3">1 {USD_TOKEN_SYMBOL} = $1. Your wallet asks twice the first time: allow {USD_TOKEN_SYMBOL}, then claim.</p>}
          </>
        )}
        <label className="mt-4 flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={makePrimary} onChange={(e) => setMakePrimary(e.target.checked)} className="accent-[var(--brand)]" />
          Make it my primary name
        </label>

        <div className="mt-6">
          {done ? (
            <div className="rounded-xl bg-ok-soft p-4 text-sm text-ok">
              {fullName(label)} is yours{isPreview ? " (preview)" : ""}. <Link href="/dashboard" className="font-semibold underline">Open dashboard</Link>
            </div>
          ) : !wallet ? (
            <button className="btn btn-brand w-full" disabled={pending !== null} onClick={() => run("connect", connect)}>
              Connect wallet to claim
            </button>
          ) : full ? (
            <p className="text-sm text-bad">This wallet already holds {config.pricing.maxNamesPerWallet} names, the maximum.</p>
          ) : (
            <button
              className="btn btn-brand w-full"
              disabled={!q || (pay === "ETH" && q.eth === null) || pending !== null}
              onClick={() => run("register", () => register(label, years, makePrimary, pay)).then((ok) => ok && setDone(true))}
            >
              {pending === "register"
                ? "Confirm in your wallet…"
                : !q
                  ? "Getting price…"
                  : q.usd === 0
                    ? "Claim for free"
                    : pay === "USDG"
                    ? `Claim for ${q.usd.toFixed(2)} ${USD_TOKEN_SYMBOL}`
                    : q.eth === null
                      ? `${config.chain.nativeSymbol} price unavailable, pay with ${USD_TOKEN_SYMBOL}`
                      : `Claim for ${formatNative(q.eth)}`}
            </button>
          )}
          <ErrorLine error={error ?? qErr} />
        </div>
      </div>

      <div className="card h-fit p-6 text-sm">
        <p className="font-semibold">Price</p>
        <dl className="mt-3 space-y-2">
          <div className="flex justify-between"><dt className="text-ink-2">{years} year{years > 1 ? "s" : ""}</dt><dd>{q ? formatPrice(q.usd) : "…"}</dd></div>
          <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Total</dt><dd>{q ? formatPrice(q.usd) : "…"}</dd></div>
          {usdPayments && q?.usd !== 0 && (
            <div className={`flex justify-between ${pay === "USDG" ? "font-medium text-ink" : "text-ink-3"}`}><dt>In {USD_TOKEN_SYMBOL}</dt><dd className="font-mono">{q ? `${q.usd.toFixed(2)} ${USD_TOKEN_SYMBOL}` : "…"}</dd></div>
          )}
          {q?.usd !== 0 && <div className={`flex justify-between ${pay === "ETH" && usdPayments ? "font-medium text-ink" : "text-ink-3"}`}><dt>In {config.chain.nativeSymbol}</dt><dd className="font-mono">{q ? (q.eth === null ? "unavailable" : formatNative(q.eth)) : "…"}</dd></div>}
        </dl>
        <p className="mt-4 text-xs text-ink-3">
          From a wallet&apos;s third name, each new name costs ${config.pricing.extraPerNameAfterTwo} more (included above when it applies).
          Plus {config.chain.name} gas.
        </p>
      </div>
    </div>
  );
}

function Profile({ label }: { label: string }) {
  const { find, wallet, extend, setPrimary, primary, updateProfile } = useStore();
  const rec = find(label)!;
  const isOwner = !!wallet && wallet.toLowerCase() === rec.owner.toLowerCase();
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState(rec.bio);
  const { run, pending, error } = useAction();

  return (
    <div className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
      <div className="space-y-4">
        <div className="card p-6">
          <div className="flex items-center justify-between">
            <p className="font-semibold">Bio</p>
            {isOwner && !editing && <button className="text-sm text-brand" onClick={() => setEditing(true)}>Edit</button>}
          </div>
          {editing ? (
            <div className="mt-3 space-y-2">
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={160}
                rows={3}
                className="w-full rounded-xl border border-line-2 bg-card-2 p-3 text-sm outline-none focus:border-brand"
              />
              <div className="flex gap-2">
                <button
                  className="btn btn-brand !py-1.5"
                  disabled={pending !== null}
                  onClick={() => run("bio", () => updateProfile(label, bio)).then((ok) => ok && setEditing(false))}
                >
                  {pending === "bio" ? "Saving…" : "Save"}
                </button>
                <button className="btn btn-ghost !py-1.5" onClick={() => { setBio(rec.bio); setEditing(false); }}>Cancel</button>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-ink-2">{rec.bio || "No bio yet."}</p>
          )}
          {rec.links.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {rec.links.map((l) => (
                <a key={l.kind + l.value} href={LINK_URL[l.kind](l.value)} target="_blank" rel="noreferrer" className="rounded-full border border-line px-3 py-1 text-sm text-ink-2 hover:border-brand hover:text-ink">
                  {l.kind === "web" ? l.value : `@${l.value.replace(/^https?:\/\/[^/]+\//, "")}`} <span className="text-ink-3">· {l.kind}</span>
                </a>
              ))}
            </div>
          )}
        </div>

        <div className="card p-6 text-sm">
          <p className="font-semibold">Details</p>
          <dl className="mt-3 space-y-2">
            <div className="flex justify-between gap-4">
              <dt className="text-ink-2">Owner</dt>
              <dd className="font-mono">
                {isPreview ? shortAddr(rec.owner) : <a className="hover:underline" href={`${config.chain.explorer}/address/${rec.owner}`} target="_blank" rel="noreferrer">{shortAddr(rec.owner)}</a>}
              </dd>
            </div>
            <div className="flex justify-between gap-4"><dt className="text-ink-2">Registered</dt><dd>{fmtDate(rec.registeredAt)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-2">Expires</dt><dd>{fmtDate(rec.expiresAt)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-2">Network</dt><dd>{config.chain.name}</dd></div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            {wallet && (
              <>
                {usdPayments && (
                  <button className="btn btn-ghost !py-1.5" disabled={pending !== null} onClick={() => run("extendUsd", () => extend(label, 1, "USDG"))}>
                    {pending === "extendUsd" ? "Extending…" : `Extend 1 year · ${USD_TOKEN_SYMBOL}`}
                  </button>
                )}
                <button className="btn btn-ghost !py-1.5" disabled={pending !== null} onClick={() => run("extend", () => extend(label, 1))}>
                  {pending === "extend" ? "Extending…" : usdPayments ? `Extend 1 year · ${config.chain.nativeSymbol}` : "Extend 1 year"}
                </button>
              </>
            )}
            {isOwner && (
              <button className="btn btn-ghost !py-1.5" disabled={primary === label || pending !== null} onClick={() => run("primary", () => setPrimary(label))}>
                {primary === label ? "Primary name" : pending === "primary" ? "Setting…" : "Set as primary"}
              </button>
            )}
          </div>
          <ErrorLine error={error} />
        </div>
      </div>

      <MarketCard label={label} />
    </div>
  );
}

function MarketCard({ label }: { label: string }) {
  const { find, wallet, connect, marketEnabled, listForSale, cancelListing, buyName } = useStore();
  const rec = find(label)!;
  const isOwner = !!wallet && wallet.toLowerCase() === rec.owner.toLowerCase();
  const [price, setPrice] = useState(rec.listing ? String(rec.listing.price) : "");
  const [bought, setBought] = useState(false);
  const { run, pending, error } = useAction();
  const n = Number(price);
  const field = "w-full rounded-xl border border-line-2 bg-card-2 px-3 py-2 text-sm outline-none focus:border-brand";

  if (!marketEnabled) {
    return (
      <div className="card h-fit p-6">
        <p className="font-semibold">Market</p>
        <p className="mt-2 text-sm text-ink-2">Buying and selling names is coming soon.</p>
      </div>
    );
  }

  return (
    <div className="card h-fit p-6">
      <p className="font-semibold">Market</p>

      {bought ? (
        <div className="mt-3 rounded-xl bg-ok-soft p-4 text-sm text-ok">
          {fullName(label)} is yours now. <Link href="/dashboard" className="font-semibold underline">Open dashboard</Link>
        </div>
      ) : rec.listing ? (
        <>
          <p className="mt-3 text-sm text-ink-3">Listed for</p>
          <p className="font-mono text-3xl font-bold text-brand">{formatNative(rec.listing.price)}</p>
          {isOwner ? (
            <>
              <p className="mt-2 text-sm text-ink-2">You receive {formatNative(rec.listing.price * (1 - MARKET_FEE))} after the 2.5% market fee.</p>
              <label className="mt-4 block text-xs text-ink-3">
                New price ({config.chain.nativeSymbol})
                <input className={`${field} mt-1`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))} />
              </label>
              <div className="mt-3 flex gap-2">
                <button className="btn btn-brand flex-1 !py-2" disabled={!(n > 0) || pending !== null} onClick={() => run("list", () => listForSale(label, price))}>
                  {pending === "list" ? "Confirm in wallet…" : "Change price"}
                </button>
                <button className="btn btn-ghost flex-1 !py-2" disabled={pending !== null} onClick={() => run("cancel", () => cancelListing(label))}>
                  {pending === "cancel" ? "Cancelling…" : "Stop selling"}
                </button>
              </div>
            </>
          ) : !wallet ? (
            <button className="btn btn-brand mt-5 w-full" disabled={pending !== null} onClick={() => run("connect", connect)}>
              Connect wallet to buy
            </button>
          ) : (
            <button
              className="btn btn-brand mt-5 w-full"
              disabled={pending !== null}
              onClick={() => run("buy", () => buyName(label)).then((ok) => ok && setBought(true))}
            >
              {pending === "buy" ? "Confirm in your wallet…" : `Buy for ${formatNative(rec.listing.price)}`}
            </button>
          )}
          <p className="mt-3 text-xs text-ink-3">The name moves to the buyer and the seller is paid in the same transaction.</p>
        </>
      ) : isOwner ? (
        <>
          <p className="mt-2 text-sm text-ink-2">Sell this name. It stays in your wallet until someone buys it, and you can stop selling any time.</p>
          <label className="mt-4 block text-xs text-ink-3">
            Price ({config.chain.nativeSymbol})
            <input className={`${field} mt-1`} inputMode="decimal" placeholder="e.g. 5" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))} />
          </label>
          {n > 0 && <p className="mt-2 text-xs text-ink-3">You receive {formatNative(n * (1 - MARKET_FEE))} after the 2.5% market fee.</p>}
          <button className="btn btn-brand mt-4 w-full" disabled={!(n > 0) || pending !== null} onClick={() => run("list", () => listForSale(label, price))}>
            {pending === "list" ? "Confirm in your wallet…" : "List for sale"}
          </button>
          <p className="mt-2 text-xs text-ink-3">The first time, your wallet asks twice: once to allow the market to move this name, once to list it.</p>
        </>
      ) : (
        <p className="mt-2 text-sm text-ink-2">Not for sale right now.</p>
      )}
      <ErrorLine error={error} />
    </div>
  );
}
