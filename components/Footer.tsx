import Link from "next/link";
import { Logo } from "./Logo";
import { config } from "@/lib/config";

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:grid-cols-[2fr_1fr_1fr]">
        <div className="max-w-sm space-y-3">
          <Logo />
          <p className="text-sm text-ink-3">
            .{config.suffix} names on {config.chain.name}, paid in {config.chain.nativeSymbol} and owned as NFTs.
            Buy and sell them on the market. An independent project, not affiliated with Robinhood or
            Robinhood Chain. Nothing here is financial advice.
          </p>
        </div>
        <nav className="space-y-2 text-sm">
          <p className="font-mono text-[11px] uppercase tracking-wider text-ink-3">App</p>
          <Link className="block text-ink-2 hover:text-ink" href="/">Search</Link>
          <Link className="block text-ink-2 hover:text-ink" href="/explore">Explore</Link>
          <Link className="block text-ink-2 hover:text-ink" href="/market">Market</Link>
          <Link className="block text-ink-2 hover:text-ink" href="/burn">Analytics</Link>
        </nav>
        <nav className="space-y-2 text-sm">
          <p className="font-mono text-[11px] uppercase tracking-wider text-ink-3">Account</p>
          <Link className="block text-ink-2 hover:text-ink" href="/dashboard">My names</Link>
          <Link className="block text-ink-2 hover:text-ink" href="/#faq">FAQ</Link>
          {config.x.handle && <a className="flex items-center gap-2 text-ink-2 hover:text-ink" href={config.x.url} target="_blank" rel="noreferrer">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.8-6.3L6.4 22H3.3l7.3-8.3L1 2h6.3l4.4 5.8L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20Z"/></svg>
            @{config.x.handle}
          </a>}
        </nav>
      </div>
    </footer>
  );
}
