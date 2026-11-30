"use client";

import { useEffect, useState } from "react";
import { errorText } from "@/lib/store";
import { suggestions, useWallets, type DetectedWallet } from "@/lib/wallets";

/** Lists the wallets installed in this browser (EIP-6963) and lets the user pick one. */
export function WalletModal({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (w: DetectedWallet) => Promise<void>;
}) {
  const wallets = useWallets();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPending(null);
    setUrl(window.location.href);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const choose = async (w: DetectedWallet) => {
    setPending(w.info.rdns);
    setError(null);
    try {
      await onPick(w);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 px-3 pb-3 backdrop-blur-sm sm:items-center sm:pb-0" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Connect a wallet"
        className="card fade-up w-full max-w-sm p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Connect a wallet</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-ink-3 hover:bg-bg-sunk hover:text-ink">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        {wallets.length > 0 ? (
          <>
            <p className="mt-1 text-sm text-ink-3">Wallets found in this browser</p>
            <ul className="mt-4 space-y-2">
              {wallets.map((w) => (
                <li key={w.info.rdns}>
                  <button
                    onClick={() => choose(w)}
                    disabled={pending !== null}
                    className="flex w-full items-center gap-3 rounded-xl border border-line bg-card-2 px-3 py-3 text-left transition hover:border-brand disabled:opacity-60"
                  >
                    {w.info.icon ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={w.info.icon} alt="" width={32} height={32} className="h-8 w-8 rounded-lg" />
                    ) : (
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-soft text-brand-ink">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M16 12h2" /></svg>
                      </span>
                    )}
                    <span className="flex-1 font-medium">{w.info.name}</span>
                    <span className="text-xs text-ink-3">{pending === w.info.rdns ? "Check your wallet…" : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-ink-2">No wallet found in this browser. Install one, or open this page inside a wallet app on your phone.</p>
            <ul className="mt-4 space-y-2">
              {suggestions(url).map((s) => (
                <li key={s.name} className="flex items-center gap-2 rounded-xl border border-line bg-card-2 px-3 py-2.5">
                  <span className="flex-1 font-medium">{s.name}</span>
                  {s.openInApp && (
                    <a href={s.openInApp} className="rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-ink">
                      Open in app
                    </a>
                  )}
                  <a href={s.install} target="_blank" rel="noreferrer" className="rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-ink-2">
                    Install
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}

        {error && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
        <p className="mt-4 text-xs text-ink-3">PonsID runs on Robinhood Chain. Your wallet will be asked to switch to it.</p>
      </div>
    </div>
  );
}
