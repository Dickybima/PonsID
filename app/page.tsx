"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NameSearch } from "@/components/NameSearch";
import { Avatar } from "@/components/Avatar";
import { useStore } from "@/lib/store";
import { config } from "@/lib/config";
import { formatUsd, fullName } from "@/lib/names";

const S = config.suffix;
const T = config.burnToken;
const N = config.chain.nativeSymbol;

const COLORS = ["mint", "lilac", "sky", "pink", "butter", "peach"] as const;
type Color = (typeof COLORS)[number];

const FAQ = [
  {
    q: `What is a .${S} name?`,
    a: `A readable name on ${config.chain.name}, like gm.${S}, owned as an NFT. It points to your wallet and carries a profile: avatar, bio and links.`,
  },
  {
    q: "How much does a name cost?",
    a: `Names are priced per year in USD and paid in ${N} at the live price. Short names cost more: 3 characters ${formatUsd(config.pricing.byLength[3])}, 4 characters ${formatUsd(config.pricing.byLength[4])}, 5 characters ${formatUsd(config.pricing.byLength[5])}, 6 or more ${formatUsd(config.pricing.default)}. A wallet's first two names cost just that; from the third, each new one costs ${formatUsd(config.pricing.extraPerNameAfterTwo)} more, up to ${config.pricing.maxNamesPerWallet} names. The exact ${N} amount is shown before you sign.`,
  },
  {
    q: "Can I sell my name?",
    a: `Yes. Open your name and choose List for sale with a price in ${N}. It stays in your wallet until someone buys it, and you can stop selling any time. When it sells, the name moves to the buyer and you're paid in the same transaction, minus a 2.5% market fee.`,
  },
  {
    q: "Where do the fees go?",
    a: `Name fees and market fees go to a splitter contract: half to the team and half to a buyback contract that will buy and burn $${T}. That contract has no withdraw function.`,
  },
  {
    q: "What is a primary name?",
    a: "The name apps show for your address. You can own several names but only one is primary. Set it when you register or later from your dashboard.",
  },
  {
    q: "How do I keep my name?",
    a: "Extend it before it expires, from its profile or your dashboard. The extra years are added to the current expiry date.",
  },
];

// Where the floating name tags sit around the hero (percent of the hero box).
const SPOTS = [
  { x: 6, y: 14, s: 1.15, r: -2, sm: true },
  { x: 30, y: 12, s: 0.85, r: 2 },
  { x: 72, y: 12, s: 0.95, r: -1 },
  { x: 86, y: 30, s: 1.1, r: 2, sm: true },
  { x: 15, y: 38, s: 0.9, r: 1 },
  { x: 78, y: 55, s: 0.85, r: -2 },
  { x: 4, y: 60, s: 0.95, r: 2, sm: true },
  { x: 86, y: 76, s: 0.95, r: -1, sm: true },
  { x: 14, y: 84, s: 1.1, r: -1 },
  { x: 62, y: 88, s: 0.85, r: 1 },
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
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setActive((a) => (a + 1) % PANELS.length), 7000);
    return () => clearInterval(t);
  }, [paused]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-5" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {/* Phones: panels stacked */}
      <div className="space-y-4 md:hidden">
        {PANELS.map((p, i) => (
          <div key={p.title} className="rounded-3xl p-6" style={{ background: `var(--${p.color})`, color: `var(--${p.color}-ink)` }}>
            <p className="font-mono text-xs">0{i + 1}</p>
            <h2 className="display mt-2 text-4xl">{p.title}</h2>
            <p className="mt-3 text-sm leading-relaxed">{p.body}</p>
            <div className="dots mt-6 flex justify-center rounded-2xl bg-card/60 p-5">{p.visual}</div>
          </div>
        ))}
      </div>

      {/* Desktop: accordion carousel */}
      <div className="hidden h-[460px] gap-2 md:flex">
        {PANELS.map((p, i) => {
          const on = i === active;
          return (
            <div
              key={p.title}
              onClick={() => setActive(i)}
              className={`relative overflow-hidden rounded-3xl transition-all duration-500 ease-out ${on ? "flex-[12]" : "flex-1 cursor-pointer hover:brightness-[.98]"}`}
              style={{ background: `var(--${p.color})`, color: `var(--${p.color}-ink)` }}
            >
              {!on && <span className="absolute left-1/2 top-5 -translate-x-1/2 font-mono text-xs">0{i + 1}</span>}
              <div className={`grid h-full grid-cols-2 gap-6 p-8 transition-opacity duration-300 ${on ? "opacity-100" : "pointer-events-none opacity-0"}`}>
                <div>
                  <p className="font-mono text-xs">0{i + 1}</p>
                  <h2 className="display mt-3 text-5xl">{p.title}</h2>
                  <p className="mt-4 max-w-sm text-[15px] leading-relaxed">{p.body}</p>
                </div>
                <div className="dots flex items-center justify-center rounded-2xl bg-card/55 p-6">{p.visual}</div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-5 hidden items-center justify-center gap-3 md:flex">
        <button aria-label="Previous" onClick={() => setActive((a) => (a + PANELS.length - 1) % PANELS.length)} className="rounded-lg p-1.5 text-ink-2 hover:bg-bg-sunk">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        {PANELS.map((p, i) => (
          <button
            key={p.title}
            aria-label={`Show ${p.title}`}
            onClick={() => setActive(i)}
            className="h-3 w-3 rounded-[3px] border-2 transition"
            style={{ borderColor: `var(--${p.color}-ink)`, background: i === active ? `var(--${p.color}-ink)` : "transparent" }}
          />
        ))}
        <button aria-label="Next" onClick={() => setActive((a) => (a + 1) % PANELS.length)} className="rounded-lg p-1.5 text-ink-2 hover:bg-bg-sunk">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 18 6-6-6-6" /></svg>
        </button>
      </div>
    </section>
  );
}

// -------------------------------------------------------------------- page

export default function Home() {
  const { names } = useStore();
  const labels = [...names.map((n) => n.label), ...FALLBACK].filter((l, i, a) => a.indexOf(l) === i).slice(0, SPOTS.length);
  const forSale = names.filter((n) => n.listing).length;
  const owners = new Set(names.map((n) => n.owner.toLowerCase())).size;
  const [open, setOpen] = useState(0);

  return (
    <div className="-mt-28 sm:-mt-24">
      {/* Hero */}
      <section className="dots relative flex min-h-[100svh] items-center overflow-hidden px-4 pb-20 pt-32">
        {labels.map((l, i) => {
          const s = SPOTS[i];
          const color = COLORS[i % COLORS.length];
          return (
            <Link
              key={l}
              href={`/${fullName(l)}`}
              className={`float absolute z-0 ${s.sm ? "" : "hidden md:block"}`}
              style={{ left: `${s.x}%`, top: `${s.y}%`, fontSize: `${s.s * (s.sm ? 13 : 16)}px`, animationDelay: `${-i * 0.9}s`, ["--r" as string]: `${s.r}deg` }}
            >
              <span className="relative inline-block">
                <Tag label={l} color={color} className="shadow-[var(--shadow-sm)] transition hover:scale-105" />
                <span
                  className="absolute h-2 w-2 rounded-[2px]"
                  style={{ background: `var(--${color}-ink)`, [i % 2 ? "right" : "left"]: -6, [i % 3 ? "bottom" : "top"]: -6 } as React.CSSProperties}
                />
              </span>
            </Link>
          );
        })}

        <div className="relative z-10 mx-auto w-full max-w-2xl text-center">
          <h1 className="display fade-up text-[3.6rem] sm:text-[6.5rem]">
            <span className="display-i">Claim</span> your name
          </h1>
          <p className="fade-up mx-auto mt-5 max-w-md text-[17px] leading-relaxed text-ink-2">
            A <span className="font-mono text-ink">.{S}</span> name you own on {config.chain.name}, that you can keep, use, or sell.
          </p>

          <div className="fade-up mx-auto mt-10 max-w-xl text-left">
            <div className="mb-3 flex items-center justify-between gap-3 px-1 text-sm">
              <span className="flex shrink-0 items-center gap-2 font-medium">
                <span className="h-2 w-2 rounded-full bg-brand" /> PonsID names
              </span>
              <Typewriter />
            </div>
            <NameSearch large />
            <p className="mt-3 px-1 text-sm text-ink-3">Start typing to check if a name is free. Paste an address to see its names.</p>
          </div>
        </div>

        <a href="#features" className="absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 text-sm text-ink-2 hover:text-ink">
          Scroll to explore
          <span className="grid h-6 w-6 place-items-center rounded-md border border-line bg-card">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m6 9 6 6 6-6" /></svg>
          </span>
        </a>
      </section>

      <div id="features" className="scroll-mt-20">
        <Features />
      </div>

      {/* Profiles */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="display max-w-xl text-5xl sm:text-6xl">
          A profile that <span className="display-i">follows</span> your name
        </h2>
        <p className="mt-4 max-w-xl text-ink-2">Every .{S} name gets its own avatar, a bio and links. Same name, same face, in every app that reads it.</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {names.slice(0, 6).map((n, i) => (
            <Link key={n.label} href={`/${fullName(n.label)}`} className="card block p-5 transition hover:-translate-y-1 hover:shadow-[var(--shadow)]">
              <div className="flex items-center gap-3">
                <Avatar label={n.label} size={44} />
                <div className="min-w-0">
                  <Tag label={n.label} color={COLORS[i % COLORS.length]} className="text-sm" />
                  <p className="mt-1 text-xs text-ink-3">
                    Since {new Date(n.registeredAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  </p>
                </div>
                {n.listing && <span className="ml-auto rounded-full bg-ok-soft px-2 py-0.5 font-mono text-[11px] text-ok">for sale</span>}
              </div>
              <p className="mt-4 line-clamp-2 min-h-[2.5rem] text-sm text-ink-2">{n.bio || "No bio yet."}</p>
            </Link>
          ))}
          {names.length === 0 && <p className="text-ink-3">The first profiles appear here as names are claimed.</p>}
        </div>
      </section>

      {/* Steps */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="display text-center text-5xl sm:text-6xl">
          Three steps, <span className="display-i">all onchain</span>
        </h2>
        <p className="mt-4 text-center text-ink-2">On {config.chain.name}. No accounts, no forms, no waiting list.</p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            { c: "mint" as Color, t: "Search", d: "Check any name instantly. 3 to 63 characters: a-z, 0-9 and hyphens.", tag: <Tag label="pons" color="mint" /> },
            { c: "lilac" as Color, t: "Claim", d: `Pay in ${N} at the live price. The name lands in your wallet as an NFT and can be your primary name.`, tag: <span className="font-mono text-sm">{formatUsd(config.pricing.default)} / year</span> },
            { c: "peach" as Color, t: "Keep or sell", d: `Use it as your name, or list it for sale in ${N}. Buy other names straight from their owners.`, tag: <span className="font-mono text-sm">for sale · 5 {N}</span> },
          ].map((s, i) => (
            <div key={s.t} className="rounded-3xl p-6" style={{ background: `var(--${s.c})`, color: `var(--${s.c}-ink)` }}>
              <p className="font-mono text-xs">0{i + 1}</p>
              <h3 className="display mt-3 text-4xl">{s.t}</h3>
              <p className="mt-3 min-h-[3rem] text-sm leading-relaxed">{s.d}</p>
              <div className="mt-6 inline-block rounded-xl bg-card/70 px-3 py-2">{s.tag}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Big sentence */}
      <section className="mx-auto max-w-4xl px-5 py-20 text-center">
        <p className="display text-4xl sm:text-6xl">
          The naming layer for {config.chain.name}, with <CountUp to={names.length} /> {names.length === 1 ? "name" : "names"},{" "}
          <CountUp to={forSale} /> for sale and <CountUp to={owners} /> {owners === 1 ? "owner" : "owners"}.
        </p>
      </section>

      {/* Find yours */}
      <section className="mx-auto max-w-xl px-5 pb-20 text-center">
        <h2 className="display text-6xl sm:text-7xl">
          Find <span className="display-i">yours</span>
        </h2>
        <div className="mt-8 text-left">
          <NameSearch large placeholder={`Register your .${S}`} />
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-28 px-5 pt-8">
        <div className="card overflow-hidden p-0">
          <h2 className="px-6 pb-2 pt-6 text-xl font-semibold">Frequently asked questions</h2>
          {FAQ.map((f, i) => (
            <div key={f.q} className="border-t border-line first-of-type:border-t-0">
              <button onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left font-medium" aria-expanded={open === i}>
                {f.q}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`shrink-0 text-ink-3 transition ${open === i ? "rotate-180" : ""}`}>
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              <div className={`grid transition-all duration-300 ${open === i ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                <div className="overflow-hidden">
                  <p className="px-6 pb-5 text-[15px] leading-relaxed text-ink-2">{f.a}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
