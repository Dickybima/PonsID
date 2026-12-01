"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NameSearch } from "@/components/NameSearch";
import { Avatar } from "@/components/Avatar";
import { LogoMark } from "@/components/Logo";
import { useStore } from "@/lib/store";
import { USD_TOKEN_SYMBOL, burnLive, config, usdPayments } from "@/lib/config";
import { formatUsd, fullName } from "@/lib/names";

const S = config.suffix;
const T = config.burnToken;
const N = config.chain.nativeSymbol;
/** How names are paid: "USDG or ETH" once stablecoin payments are on. */
const PAY = usdPayments ? `${USD_TOKEN_SYMBOL} or ${config.chain.nativeSymbol}` : config.chain.nativeSymbol;

const COLORS = ["mint", "lilac", "sky", "pink", "butter", "peach"] as const;
type Color = (typeof COLORS)[number];

const FAQ = [
  {
    q: `What is a .${S} name?`,
    a: `A readable name on ${config.chain.name}, like gm.${S}, owned as an NFT. It points to your wallet and carries a profile: avatar, bio and links.`,
  },
  {
    q: "How much does a name cost?",
    a: `Names are priced per year in USD and paid in ${PAY}${usdPayments ? ` (1 ${USD_TOKEN_SYMBOL} = $1; ${N} at the live price)` : " at the live price"}. Short names cost more: 3 characters ${formatUsd(config.pricing.byLength[3])}, 4 characters ${formatUsd(config.pricing.byLength[4])}, 5 characters ${formatUsd(config.pricing.byLength[5])}, 6 or more ${config.pricing.default === 0 ? "free" : formatUsd(config.pricing.default)}. A wallet's first two names cost just that; from the third, each new one costs ${formatUsd(config.pricing.extraPerNameAfterTwo)} more, up to ${config.pricing.maxNamesPerWallet} names. The exact ${N} amount is shown before you sign.`,
  },
  {
    q: "Can I sell my name?",
    a: `Yes. Open your name and choose List for sale with a price in ${N}. It stays in your wallet until someone buys it, and you can stop selling any time. When it sells, the name moves to the buyer and you're paid in the same transaction, minus a 2.5% market fee.`,
  },
  {
    q: "Where do the fees go?",
    a: burnLive
      ? `Name fees and market fees go to a splitter contract: half to the team and half to a buyback contract that will buy and burn $${T}. That contract has no withdraw function.`
      : `For now, name fees and the 2.5% market fee go to the PonsID team wallet through a fee contract. A buyback & burn of $${T} is planned once the token exists; it will be announced before it starts.`,
  },
  ...(config.token
    ? [
        {
          q: `What is $${config.token.symbol}?`,
          a: `$${config.token.symbol} is the official PonsID token on ${config.chain.name}. The only official contract is ${config.token.address}. Any other token using the $${config.token.symbol} ticker is not ours. You don't need $${config.token.symbol} to claim or use a .${S} name.`,
        },
      ]
    : []),
  {
    q: "What is a primary name?",
    a: "The name apps show for your address. You can own several names but only one is primary. Set it when you register or later from your dashboard.",
  },
  {
    q: "How do I keep my name?",
    a: "Extend it before it expires, from its profile or your dashboard. The extra years are added to the current expiry date.",
  },
];

const FALLBACK = ["gm", "legend", "anon", "wagmi", "nova", "eth", "pixel", "agent", "satoshi", "robinhood"];

function Tag({ label, color, className = "" }: { label: string; color: Color; className?: string }) {
  return (
    <span className={`tag tag-${color} ${className}`}>
      {label}
      <span>.{S}</span>
    </span>
  );
}

const LINES = ["Sell it on the market", `Get paid to nova.${S}`, "Make it your primary name", `Owned as an NFT on ${config.chain.name}`];

/** Types out a rotating line, character by character. */
function useTypewriter(lines: string[]) {
  const [text, setText] = useState("");
  useEffect(() => {
    let line = 0;
    let i = 0;
    let deleting = false;
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const full = lines[line];
      if (!deleting) {
        i++;
        setText(full.slice(0, i));
        if (i === full.length) {
          deleting = true;
          t = setTimeout(tick, 1800);
          return;
        }
      } else {
        i--;
        setText(full.slice(0, i));
        if (i === 0) {
          deleting = false;
          line = (line + 1) % lines.length;
        }
      }
      t = setTimeout(tick, deleting ? 28 : 55);
    };
    t = setTimeout(tick, 600);
    return () => clearTimeout(t);
  }, [lines]);
  return text;
}

/** Isolated so its 55 ms updates repaint only this line, never the hero around it. Fixed height and
 *  width so a changing line can never push the layout. */
function Typewriter() {
  const typed = useTypewriter(LINES);
  return (
    <span className="relative hidden h-5 min-w-0 flex-1 overflow-hidden text-right sm:block" style={{ contain: "strict" }}>
      <span className="caret absolute right-0 top-0 whitespace-nowrap font-mono text-xs leading-5 text-ink-2">{typed}</span>
    </span>
  );
}

/** Counts up to `to` once the element scrolls into view. */
function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / 1200);
        setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to]);
  return (
    <span ref={ref} className="display-i">
      {v.toLocaleString("en-US")}
    </span>
  );
}

// ---------------------------------------------------------------- features

const PANELS: { color: Color; title: string; body: React.ReactNode; visual: React.ReactNode }[] = [
  {
    color: "mint",
    title: "Buy and sell names.",
    body: (
      <>
        Set a price in {N} and your name is for sale, while it stays in your wallet. A buyer pays, and the name moves to them in the
        same transaction. No escrow, no middleman.
      </>
    ),
    visual: (
      <div className="w-full max-w-xs rounded-2xl border border-line bg-card p-4 text-ink shadow-[var(--shadow)]">
        <div className="flex items-center gap-3">
          <Avatar label="gm" size={40} />
          <Tag label="gm" color="mint" />
          <span className="ml-auto rounded-full bg-ok-soft px-2 py-0.5 font-mono text-xs text-ok">for sale</span>
        </div>
        <p className="mt-4 text-xs text-ink-3">Price</p>
        <p className="font-mono text-2xl font-semibold">12 {N}</p>
        <div className="btn btn-dark mt-4 w-full">Buy for 12 {N}</div>
        <p className="mt-3 text-center text-[11px] text-ink-3">name and payment swap in one transaction</p>
      </div>
    ),
  },
  {
    color: "sky",
    title: "Get paid by name.",
    body: (
      <>
        Your name points to your wallet, so friends send to <b>nova.{S}</b> instead of 42 characters of hex.
      </>
    ),
    visual: (
      <div className="w-full max-w-xs space-y-2 text-sm text-ink">
        <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm bg-card px-4 py-2.5 shadow-[var(--shadow-sm)]">Where do I send the money?</p>
        <p className="ml-auto w-fit max-w-[85%] break-all rounded-2xl rounded-br-sm bg-card px-4 py-2.5 font-mono text-xs text-ink-2 shadow-[var(--shadow-sm)]">
          0x90F7c3bA1e2D3f4C5b6A7e8D9f0A1b2C3d4E5f60
        </p>
        <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm bg-card px-4 py-2.5 shadow-[var(--shadow-sm)]">…come again? 😵‍💫</p>
        <p className="ml-auto w-fit rounded-2xl rounded-br-sm px-4 py-2.5 font-semibold text-white" style={{ background: "#00a805" }}>
          nova.{S} 😌
        </p>
      </div>
    ),
  },
  {
    color: "pink",
    title: "A face for your wallet.",
    body: <>Every .{S} name gets its own avatar, a bio and links, the same in every app that reads it.</>,
    visual: (
      <div className="w-full max-w-xs rounded-2xl border border-line bg-card p-4 text-ink shadow-[var(--shadow)]">
        <div className="flex items-center gap-3">
          <Avatar label="nova" size={48} />
          <div>
            <Tag label="nova" color="pink" />
            <p className="mt-1 text-xs text-ink-3">primary name</p>
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-2">Builder by day, collector by night. Living on Robinhood Chain.</p>
        <div className="mt-3 flex gap-2 text-xs">
          <span className="rounded-full border border-line px-2.5 py-1">@nova</span>
          <span className="rounded-full border border-line px-2.5 py-1">nova.xyz</span>
        </div>
      </div>
    ),
  },
];

function Features() {
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-20 sm:px-5">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <h2 className="display max-w-lg text-5xl sm:text-6xl">
          One name, <span className="display-i">many jobs</span>
        </h2>
        <p className="max-w-sm text-ink-2">Trade it, get paid with it, and show up with the same face in every app on {config.chain.name}.</p>
      </div>
      <div className="mt-10 grid gap-4 md:grid-cols-5 md:grid-rows-2">
        {PANELS.map((p, i) => (
          <div
            key={p.title}
            className={`flex flex-col rounded-3xl p-6 sm:p-7 ${i === 0 ? "md:col-span-3 md:row-span-2" : "md:col-span-2"}`}
            style={{ background: `var(--${p.color})`, color: `var(--${p.color}-ink)` }}
          >
            <div className="flex items-center justify-between">
              <h3 className={`display ${i === 0 ? "text-5xl" : "text-4xl"}`}>{p.title}</h3>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-current font-mono text-xs">{i + 1}</span>
            </div>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed">{p.body}</p>
            <div className={`dots mt-6 flex flex-1 items-center justify-center rounded-2xl bg-card/55 ${i === 0 ? "p-8 md:min-h-[300px]" : "p-5"}`}>{p.visual}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The hero's right side: a stack of ID cards. */
function IdCards({ label }: { label: string }) {
  return (
    <div className="relative mx-auto h-[330px] w-full max-w-[400px] sm:h-[360px]">
      <div className="absolute inset-x-6 top-2 h-[270px] rotate-[7deg] rounded-[1.75rem] border border-line bg-[var(--mint)] shadow-[var(--shadow)]" />
      <div className="absolute inset-x-3 top-1 h-[270px] -rotate-[4deg] rounded-[1.75rem] border border-line bg-card shadow-[var(--shadow)]" />
      <div className="float absolute inset-x-0 top-6 rounded-[1.75rem] bg-[#110e08] p-6 text-[#f5f5ec] shadow-[var(--shadow-lg)]" style={{ ["--r" as string]: "0deg" }}>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#b7b5a5]">
            <LogoMark size={22} /> ID card
          </span>
          <span className="rounded-full border border-[#3a3526] px-2.5 py-1 font-mono text-[10px] text-[#ccff00]">chain {config.chain.chainId}</span>
        </div>
        <div className="mt-6 flex items-center gap-4">
          <Avatar label={label} size={64} />
          <div className="min-w-0">
            <p className="truncate font-mono text-2xl font-semibold">
              {label}
              <span className="text-[#ccff00]">.{S}</span>
            </p>
            <p className="mt-1 text-xs text-[#b7b5a5]">Primary name · owned as an NFT</p>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-[#1a1710] p-3">
            <dt className="text-[#7f7c6c]">Resolves to</dt>
            <dd className="mt-1 font-mono">0x90F7…5f60</dd>
          </div>
          <div className="rounded-xl bg-[#1a1710] p-3">
            <dt className="text-[#7f7c6c]">Paid in</dt>
            <dd className="mt-1 font-mono">{usdPayments ? `${USD_TOKEN_SYMBOL} / ${N}` : `${N} · yearly`}</dd>
          </div>
        </dl>
        <div className="mt-5 flex h-6 items-end gap-[3px]" aria-hidden="true">
          {Array.from({ length: 42 }, (_, i) => (
            <span key={i} className="w-[3px] rounded-sm bg-[#3a3526]" style={{ height: `${30 + ((i * 37) % 70)}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------- page

export default function Home() {
  const { names } = useStore();
  const listed = config.showRegisteredNames ? names : [];
  const labels = [...listed.map((n) => n.label), ...FALLBACK].filter((l, i, a) => a.indexOf(l) === i).slice(0, 12);
  const forSale = names.filter((n) => n.listing).length;
  const owners = new Set(names.map((n) => n.owner.toLowerCase())).size;
  const [open, setOpen] = useState(0);

  return (
    <div>
      {/* Hero: copy and search on the left, ID cards on the right */}
      <section className="relative overflow-hidden">
        <div className="dots absolute inset-y-0 right-0 hidden w-1/2 [mask-image:linear-gradient(to_left,black,transparent)] lg:block" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-5 lg:grid-cols-[1.15fr_.85fr] lg:py-24">
          <div>
            <span className="fade-up inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-ink-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--ok)]" /> Live on {config.chain.name}
            </span>
            <h1 className="display fade-up mt-6 text-[3.3rem] sm:text-[5.4rem]">
              Your name,
              <br />
              <span className="display-i">bridged</span> onchain.
            </h1>
            <p className="fade-up mt-5 max-w-md text-[17px] leading-relaxed text-ink-2">
              Swap a 42-character address for one <span className="font-mono text-ink">.{S}</span> name you own as an NFT. Use it
              everywhere, or sell it on the market.
            </p>

            <div className="fade-up mt-8 max-w-xl">
              <div className="mb-3 flex items-center justify-between gap-3 px-1 text-sm">
                <span className="shrink-0 font-mono text-xs uppercase tracking-wider text-ink-3">Check a name</span>
                <Typewriter />
              </div>
              <NameSearch large />
            </div>

            <dl className="mt-10 grid max-w-md grid-cols-3 divide-x divide-line border-y border-line">
              {[
                [names.length, names.length === 1 ? "name" : "names"],
                [forSale, "for sale"],
                [owners, owners === 1 ? "owner" : "owners"],
              ].map(([n, l]) => (
                <div key={l as string} className="px-4 py-3 first:pl-0">
                  <dd className="display text-4xl">
                    <CountUp to={n as number} />
                  </dd>
                  <dt className="mt-1 text-xs text-ink-3">{l}</dt>
                </div>
              ))}
            </dl>
          </div>
          <IdCards label={config.showRegisteredNames ? (labels[0] ?? "nova") : "nova"} />
        </div>
      </section>

      {/* Name ticker */}
      <div className="overflow-hidden border-y border-line bg-card py-3">
        <div className="marquee flex w-max gap-3">
          {[...labels, ...labels].map((l, i) => (
            <Link key={`${l}-${i}`} href={`/${fullName(l)}`} className="shrink-0">
              <Tag label={l} color={COLORS[i % COLORS.length]} className="text-sm transition hover:scale-105" />
            </Link>
          ))}
        </div>
      </div>

      <Features />

      {/* Steps: a horizontal timeline */}
      <section className="border-y border-line bg-card">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-5">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-3">How it works</p>
          <h2 className="display mt-3 text-5xl sm:text-6xl">
            Search, claim, <span className="display-i">keep</span>.
          </h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-6">
            {[
              { t: "Search", d: "Check any name instantly. 3 to 63 characters: a-z, 0-9 and hyphens.", tag: <Tag label={S} color="mint" /> },
              { t: "Claim", d: `Pay in ${PAY}. The name lands in your wallet as an NFT and can be your primary name.`, tag: <span className="font-mono text-sm">{config.pricing.default === 0 ? "6+ letters · free" : `${formatUsd(config.pricing.default)} / year`}</span> },
              { t: "Keep or sell", d: `Use it as your name, or list it for sale in ${N}. Buy other names straight from their owners.`, tag: <span className="font-mono text-sm">for sale · 5 {N}</span> },
            ].map((s, i) => (
              <li key={s.t} className="relative">
                <div className="flex items-center gap-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--lime)] font-mono text-sm font-semibold text-[#110e08]">
                    {i + 1}
                  </span>
                  {i < 2 && <span className="hidden h-px flex-1 border-t-2 border-dashed border-line-2 md:block" />}
                </div>
                <h3 className="display mt-5 text-4xl">{s.t}</h3>
                <p className="mt-2 max-w-xs text-sm leading-relaxed text-ink-2">{s.d}</p>
                <div className="mt-4 inline-block rounded-xl border border-line bg-bg px-3 py-2">{s.tag}</div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Profiles: heading on the left, a list on the right */}
      <section className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-5 lg:grid-cols-[2fr_3fr]">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <h2 className="display text-5xl sm:text-6xl">
            A profile that <span className="display-i">follows</span> your name
          </h2>
          <p className="mt-4 text-ink-2">Every .{S} name gets its own avatar, a bio and links. Same name, same face, in every app that reads it.</p>
          <Link href="/explore" className="btn btn-ghost mt-6 !rounded-full">
            {config.showRegisteredNames ? "Explore all names" : "Search a name"}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        </div>
        <div className="card divide-y divide-line overflow-hidden p-0">
          {listed.slice(0, 6).map((n, i) => (
            <Link key={n.label} href={`/${fullName(n.label)}`} className="flex items-center gap-4 px-5 py-4 transition hover:bg-bg-sunk">
              <Avatar label={n.label} size={44} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Tag label={n.label} color={COLORS[i % COLORS.length]} className="text-sm" />
                  {n.listing && <span className="rounded-full bg-ok-soft px-2 py-0.5 font-mono text-[11px] text-ok">for sale</span>}
                </div>
                <p className="mt-1 truncate text-sm text-ink-2">{n.bio || "No bio yet."}</p>
              </div>
              <span className="hidden shrink-0 text-xs text-ink-3 sm:block">
                {new Date(n.registeredAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
              </span>
            </Link>
          ))}
          {!config.showRegisteredNames && (
            <div className="p-6">
              <p className="font-mono text-[11px] uppercase tracking-wider text-ink-3">Example</p>
              <div className="mt-4 flex items-center gap-4">
                <Avatar label="nova" size={56} />
                <div>
                  <Tag label="nova" color="mint" className="text-base" />
                  <p className="mt-1 text-xs text-ink-3">primary name</p>
                </div>
              </div>
              <p className="mt-4 text-sm text-ink-2">Builder by day, collector by night. Living on {config.chain.name}.</p>
              <p className="mt-4 text-xs text-ink-3">Claim a name to set your own bio. Search any name to see if it is free.</p>
            </div>
          )}
          {config.showRegisteredNames && names.length === 0 && <p className="p-6 text-ink-3">The first profiles appear here as names are claimed.</p>}
        </div>
      </section>

      {/* FAQ: two columns */}
      <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-24 gap-10 px-4 py-12 sm:px-5 lg:grid-cols-[2fr_3fr]">
        <div>
          <h2 className="display text-5xl sm:text-6xl">
            Questions, <span className="display-i">answered</span>
          </h2>
          <p className="mt-4 max-w-sm text-ink-2">Everything about prices, selling, fees and keeping your name.</p>
        </div>
        <div className="space-y-3">
          {FAQ.map((f, i) => (
            <div key={f.q} className={`rounded-2xl border transition ${open === i ? "border-line-2 bg-card shadow-[var(--shadow-sm)]" : "border-line"}`}>
              <button onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-medium" aria-expanded={open === i}>
                {f.q}
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full transition ${open === i ? "rotate-45 bg-[var(--lime)] text-[#110e08]" : "bg-bg-sunk text-ink-2"}`}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 5v14M5 12h14" /></svg>
                </span>
              </button>
              <div className={`grid transition-all duration-300 ${open === i ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                <div className="overflow-hidden">
                  <p className="px-5 pb-5 text-[15px] leading-relaxed text-ink-2">{f.a}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Closing call to action on a lime banner */}
      <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-5">
        <div className="grid grid-cols-1 items-center gap-8 rounded-[2rem] bg-[var(--lime)] p-6 text-[#110e08] sm:p-12 md:grid-cols-2 [&>*]:min-w-0">
          <div>
            <h2 className="display text-5xl sm:text-6xl">
              Find yours <span className="italic">first.</span>
            </h2>
            <p className="mt-3 max-w-sm text-[#110e08]/75">Good names go fast. Check yours now{config.pricing.default === 0 ? ": 6+ letter names are free." : `, from ${formatUsd(config.pricing.default)} a year.`}</p>
          </div>
          <NameSearch large placeholder={`Register your .${S}`} />
        </div>
      </section>
    </div>
  );
}
