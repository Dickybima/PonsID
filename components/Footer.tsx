import Link from "next/link";
import { Logo } from "./Logo";
import { TokenBadge } from "./TokenBadge";
import { USD_TOKEN_SYMBOL, config, usdPayments } from "@/lib/config";

const LINKS = [
  { href: "/", label: "Search" },
  { href: "/explore", label: "Explore" },
  { href: "/market", label: "Market" },
  { href: "/burn", label: "Analytics" },
  { href: "/dashboard", label: "My names" },
  { href: "/#faq", label: "FAQ" },
];

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line bg-card">
      <div className="mx-auto max-w-6xl px-5 py-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <Logo />
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {LINKS.map((l) => (
              <Link key={l.href} className="text-ink-2 hover:text-ink" href={l.href}>
                {l.label}
              </Link>
            ))}
            {config.x.handle && (
              <a className="flex items-center gap-1.5 text-ink-2 hover:text-ink" href={config.x.url} target="_blank" rel="noreferrer">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.8-6.3L6.4 22H3.3l7.3-8.3L1 2h6.3l4.4 5.8L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20Z"/></svg>
                @{config.x.handle}
              </a>
            )}
          </nav>
        </div>
        <div className="mt-8 flex flex-col gap-4 border-t border-line pt-6 text-xs text-ink-3 md:flex-row md:items-center md:justify-between">
          <p className="max-w-2xl">
            .{config.suffix} names on {config.chain.name}, paid in {usdPayments ? `${USD_TOKEN_SYMBOL} or ${config.chain.nativeSymbol}` : config.chain.nativeSymbol} and owned as NFTs. An independent
            project, not affiliated with Robinhood or Robinhood Chain. Nothing here is financial advice.
          </p>
          <div className="flex flex-wrap items-center gap-2">
          <TokenBadge />
          <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-line px-3 py-1 font-mono">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" />
            {config.chain.name} · {config.chain.chainId}
          </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
