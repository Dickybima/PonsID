import { useId } from "react";
import { hash } from "@/lib/names";

const HUES = [160, 172, 190, 210, 38, 12, 280, 330];

/** Deterministic geometric badge: the same name always draws the same avatar. */
export function Avatar({ label, size = 48 }: { label: string; size?: number }) {
  const gid = `g${useId().replace(/:/g, "")}`; // unique per instance: a shared id breaks when the first copy is hidden
  const h = hash(label);
  const hue = HUES[h % HUES.length];
  const hue2 = HUES[(h >> 3) % HUES.length];
  const cells: boolean[] = [];
  for (let i = 0; i < 15; i++) cells.push(((h >> (i + 5)) & 1) === 1);
  // 5x5 grid mirrored around the middle column.
  const rects = [];
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 3; x++)
      if (cells[y * 3 + x]) {
        rects.push(<rect key={`${x}-${y}`} x={4 + x * 4.8} y={4 + y * 4.8} width="4.8" height="4.8" rx="1.2" />);
        if (x < 2) rects.push(<rect key={`m${x}-${y}`} x={4 + (4 - x) * 4.8} y={4 + y * 4.8} width="4.8" height="4.8" rx="1.2" />);
      }
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} role="img" aria-label={`${label} avatar`} className="shrink-0 rounded-[28%]">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={`hsl(${hue} 70% 55%)`} />
          <stop offset="1" stopColor={`hsl(${hue2} 70% 42%)`} />
        </linearGradient>
      </defs>
      <rect width="32" height="32" fill={`url(#${gid})`} />
      <g fill="#ffffffd9">{rects}</g>
    </svg>
  );
}
