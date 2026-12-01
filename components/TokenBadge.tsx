"use client";

import { useState } from "react";
import { config } from "@/lib/config";

/** The official $PID contract address, with copy and explorer link, so people can check they hold the real token. */
export function TokenBadge({ className = "" }: { className?: string }) {
  const t = config.token;
  const [copied, setCopied] = useState(false);
  if (!t) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(t.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  return (
    <span className={`inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-card py-1 pl-1 pr-3 text-xs ${className}`}>
      <span className="rounded-full bg-[var(--lime)] px-2 py-0.5 font-mono font-semibold text-[#110e08]">${t.symbol}</span>
      <span className="text-ink-3">Official CA</span>
      <a
        href={`${config.chain.explorer}/token/${t.address}`}
        target="_blank"
        rel="noreferrer"
        className="truncate font-mono text-ink hover:underline"
        title={t.address}
      >
        {t.address.slice(0, 6)}…{t.address.slice(-4)}
      </a>
      <button onClick={copy} className="font-medium text-ink-2 hover:text-ink" aria-label="Copy contract address">
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}
