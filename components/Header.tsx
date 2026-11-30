"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { fullName, shortAddr } from "@/lib/names";
import { config } from "@/lib/config";
import { Logo } from "./Logo";
import { Avatar } from "./Avatar";
import { NameSearch } from "./NameSearch";

const NAV = [
  { href: "/explore", label: "Explore" },
  { href: "/market", label: "Market" },
  { href: "/burn", label: "Analytics" },
];

function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);
  const flip = () => {
    const t = dark ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem("ponsid-theme", t);
    } catch {}
    setDark(!dark);
  };
  return (
    <button onClick={flip} aria-label="Toggle theme" className="rounded-lg p-2 text-ink-2 hover:bg-bg-sunk hover:text-ink">
      {dark ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
      )}
    </button>
  );
}

export function Header() {
  const path = usePathname();
  const { wallet, connect, disconnect, primary } = useStore();
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
      if (e.key === "Escape") setPalette(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => setMenu(false), [path]);

  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-5">
        <div className="mx-auto flex max-w-6xl items-start justify-between gap-3">
          <div className="island pointer-events-auto flex items-center gap-1 p-1.5 pr-1.5">
            <Link href="/" className="rounded-lg px-1.5 py-1" aria-label="PonsID home">
              <Logo />
            </Link>
            <button
              onClick={() => setPalette(true)}
              className="ml-2 hidden w-72 items-center gap-2 rounded-xl border border-line bg-bg-sunk/60 px-3 py-2 text-sm text-ink-3 hover:text-ink md:flex"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <span className="flex-1 text-left">Search name, address…</span>
              <kbd className="key">Ctrl K</kbd>
            </button>
          </div>

          <div className="island pointer-events-auto flex items-center gap-1 p-1.5">
            <nav className="mr-1 hidden items-center sm:flex">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    path === n.href ? "bg-bg-sunk text-ink" : "text-ink-2 hover:text-ink"
                  }`}
                >
                  {n.label}
                </Link>
              ))}
            </nav>
            {config.x.handle && <a
              href={config.x.url}
              target="_blank"
              rel="noreferrer"
              aria-label="PonsID on X"
              className="hidden rounded-lg p-2 text-ink-2 hover:bg-bg-sunk hover:text-ink sm:block"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.8-6.3L6.4 22H3.3l7.3-8.3L1 2h6.3l4.4 5.8L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20Z"/></svg>
            </a>}
            <ThemeToggle />
            <button onClick={() => setPalette(true)} aria-label="Search" className="rounded-lg p-2 text-ink-2 md:hidden">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            </button>
            {wallet ? (
              <div className="relative">
                <button onClick={() => setMenu((m) => !m)} className="btn btn-ghost !py-1.5 !pl-1.5">
                  <Avatar label={primary ?? wallet} size={24} />
                  <span className="max-w-[9rem] truncate">{primary ? fullName(primary) : shortAddr(wallet)}</span>
                </button>
                {menu && (
                  <div className="card absolute right-0 mt-2 w-48 p-1.5 text-sm">
                    <Link href="/dashboard" className="block rounded-lg px-3 py-2 hover:bg-bg-sunk">My names</Link>
                    {NAV.map((n) => (
                      <Link key={n.href} href={n.href} className="block rounded-lg px-3 py-2 hover:bg-bg-sunk sm:hidden">{n.label}</Link>
                    ))}
                    <button onClick={disconnect} className="block w-full rounded-lg px-3 py-2 text-left text-bad hover:bg-bg-sunk">
                      Disconnect
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => connect()}
                className="btn btn-dark !py-2 !px-4"
              >
                Connect
              </button>
            )}
          </div>
        </div>
        <nav className="pointer-events-auto mx-auto mt-2 flex max-w-6xl gap-1 sm:hidden">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`island px-3 py-1.5 text-sm ${path === n.href ? "text-brand-ink" : "text-ink-2"}`}>
              {n.label}
            </Link>
          ))}
        </nav>
      </header>

      {palette && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-[14vh] backdrop-blur-sm" onClick={() => setPalette(false)}>
          <div className="w-full max-w-xl" onClick={(e) => e.stopPropagation()}>
            <NameSearch autoFocus onPick={() => setPalette(false)} />
          </div>
        </div>
      )}
    </>
  );
}
