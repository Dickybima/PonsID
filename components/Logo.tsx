import { useId } from "react";

/** Italic serif P with a lime dot, as in ".pons", on a near-black tile. Same art as public/icon.svg. */
const P_PATH = "M19 0L-2.20 0Q-3.60 0-3.60-1L-3.60-1Q-3.60-2.10-1.60-2.40L-1.60-2.40L0.40-2.70Q2.60-3 3.45-3.75Q4.30-4.50 4.70-6.60L4.70-6.60L18.30-65.40Q18.70-67.10 18.40-68Q18.10-68.90 15.80-69.30L15.80-69.30L13.80-69.70Q12.50-70 12.50-70.80L12.50-70.80Q12.50-72 14.30-72L14.30-72L33.80-72Q42.10-72 46.50-67.50Q50.90-63 50.90-56.20L50.90-56.20Q50.90-49.90 47.65-44.55Q44.40-39.20 38.65-35.90Q32.90-32.60 25.20-32.60L25.20-32.60L19.30-32.60Q17.70-32.60 17.20-30.90L17.20-30.90L11.60-7Q11.10-4.80 11.85-4Q12.60-3.20 15.10-2.90L15.10-2.90L19.90-2.30Q20.80-2.20 20.80-1.30L20.80-1.30Q20.80 0 19 0L19 0ZM25.20-65.50L19.50-40.60Q18.90-38 20.05-36.55Q21.20-35.10 24.90-35.10L24.90-35.10Q29.90-35.10 33.45-37.20Q37-39.30 39.25-42.65Q41.50-46 42.55-49.85Q43.60-53.70 43.60-57.20L43.60-57.20Q43.60-62.70 40.70-66.10Q37.80-69.50 32.20-69.50L32.20-69.50Q26.10-69.50 25.20-65.50L25.20-65.50Z";

export function LogoMark({ size = 30 }: { size?: number }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2a2516" />
          <stop offset="1" stopColor="#110e08" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill={`url(#${id})`} />
      <rect x=".75" y=".75" width="62.5" height="62.5" rx="16.25" fill="none" stroke="#ccff00" strokeOpacity=".35" strokeWidth="1.5" />
      <path transform="translate(17.2 48.5) scale(0.4583)" d={P_PATH} fill="#fff" />
      <circle cx="47.5" cy="44.25" r="4.25" fill="#ccff00" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="display text-[23px] leading-none">
        Pons<span className="display-i">ID</span>
      </span>
    </span>
  );
}
