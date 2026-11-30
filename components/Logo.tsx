/**
 * PonsID mark: "pons" is Latin for bridge. A bridge arch over a single dot (you, your ID) on a
 * Robinhood-lime tile. Same art as public/icon.svg.
 */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="shrink-0">
      <rect width="64" height="64" rx="18" fill="#ccff00" />
      <path d="M14 48V36a18 18 0 0 1 36 0v12" fill="none" stroke="#110e08" strokeWidth="8" strokeLinecap="round" />
      <circle cx="32" cy="42.5" r="5.5" fill="#110e08" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="flex items-center gap-1 text-[21px] font-semibold leading-none tracking-[-0.04em]">
        pons
        <span className="rounded-md bg-ink px-1.5 py-[3px] font-mono text-[11px] font-semibold tracking-normal text-bg dark:bg-[var(--lime)] dark:text-[#110e08]">ID</span>
      </span>
    </span>
  );
}
