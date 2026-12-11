"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Craps, seen from above.
 *
 * The old stage tilted the felt with `rotateX` and stood two 3D cubes on top of it. Two
 * problems came with that: the tumble animation ended on a fixed rotation (so the cube
 * always came to rest showing six, then snapped to the real number), and the perspective
 * made the table read as a wall rather than a table.
 *
 * Everything here is drawn flat, looking down: an oval rail, printed felt, and dice whose
 * top face *is* the number. A die tumbles by cycling faces while it flies and settling on
 * the resolved value, so the face you see land is the value the hand was paid on.
 */

const PIPS: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.25, 0.25],
    [0.5, 0.5],
    [0.75, 0.75],
  ],
  4: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  5: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.5, 0.5],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  6: [
    [0.27, 0.23],
    [0.73, 0.23],
    [0.27, 0.5],
    [0.73, 0.5],
    [0.27, 0.77],
    [0.73, 0.77],
  ],
};

/** One ivory die lying on the felt, with a short extruded edge for the 2.5D read. */
export function FeltDie({ value, size = 56, tilt = 0 }: { value: number; size?: number; tilt?: number }) {
  const face = Math.min(6, Math.max(1, Math.round(value)));
  const pips = PIPS[face];
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className="block overflow-visible"
      style={{ transform: `rotate(${tilt}deg)` }}
      aria-label={String(face)}
      role="img"
    >
      <defs>
        <linearGradient id="cdTop" x1="0.12" y1="0" x2="0.86" y2="1">
          <stop offset="0%" stopColor="#fffef9" />
          <stop offset="42%" stopColor="#f6efdd" />
          <stop offset="78%" stopColor="#e6dbc2" />
          <stop offset="100%" stopColor="#cfc2a3" />
        </linearGradient>
        <linearGradient id="cdBevel" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#d9cdaf" />
          <stop offset="55%" stopColor="#b8a988" />
          <stop offset="100%" stopColor="#8f8060" />
        </linearGradient>
        <radialGradient id="cdShade" cx="46%" cy="52%" r="52%">
          <stop offset="0%" stopColor="#000" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cdGloss" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="cdPip" cx="34%" cy="28%" r="78%">
          <stop offset="0%" stopColor="#2b3540" />
          <stop offset="55%" stopColor="#121a21" />
          <stop offset="100%" stopColor="#05090c" />
        </radialGradient>
      </defs>

      {/* contact shadow */}
      <ellipse cx="52" cy="80" rx="45" ry="13" fill="url(#cdShade)" />

      {/* the bevel: one rounded slab offset down-right, so the die sits on the cloth */}
      <rect x="16" y="16" width="72" height="72" rx="16" fill="url(#cdBevel)" stroke="#6f6349" strokeWidth="1" />

      {/* top face */}
      <rect x="9" y="9" width="72" height="72" rx="16" fill="url(#cdTop)" stroke="#b3a482" strokeWidth="1.1" />
      <rect x="12.5" y="12.5" width="65" height="65" rx="13" fill="none" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="1.3" />
      <rect x="9" y="9" width="72" height="72" rx="16" fill="url(#cdGloss)" opacity="0.5" />

      {pips.map(([px, py], i) => {
        const cx = 13 + px * 64;
        const cy = 13 + py * 64;
        const r = face === 1 ? 8.4 : 6.1;
        return (
          <g key={i}>
            <circle cx={cx} cy={cy + 0.6} r={r} fill="#ffffff" opacity="0.65" />
            <circle cx={cx} cy={cy} r={r} fill="url(#cdPip)" />
            <circle cx={cx - r * 0.28} cy={cy - r * 0.34} r={r * 0.34} fill="#8b98a4" opacity="0.5" />
          </g>
        );
      })}
      {face === 1 && <circle cx="44.6" cy="44.6" r="10.4" fill="none" stroke="#b23a2a" strokeWidth="2.4" opacity="0.9" />}
    </svg>
  );
}

/**
 * Two dice in the throw zone. While `rolling` they cycle faces; when the hand resolves they
 * settle on the real pair. `faces` is the source of truth — the animation never decides.
 */
export function DiceTray({
  faces,
  rolling,
  size = 54,
}: {
  faces: [number, number];
  rolling: boolean;
  size?: number;
}) {
  const [tumble, setTumble] = useState(0);

  useEffect(() => {
    if (!rolling) return;
    const id = window.setInterval(() => setTumble((n) => n + 1), 85);
    return () => window.clearInterval(id);
  }, [rolling]);

  const shown = (offset: number): number => {
    if (!rolling) return faces[offset];
    // a different value each tick, never the value it will land on until it does
    return ((tumble * 7 + offset * 3 + 1) % 6) + 1;
  };

  return (
    <div className="relative flex items-center gap-3">
      {[0, 1].map((i) => (
        <div
          key={i}
          className={cn("relative", rolling && "craps-die-fly")}
          style={rolling ? { animationDelay: `${i * 70}ms` } : undefined}
        >
          <FeltDie value={shown(i)} size={size} tilt={rolling ? 0 : i === 0 ? -7 : 9} />
        </div>
      ))}
    </div>
  );
}

/** The felt: rail, print, chip tray and the mirror the real tables have. Decorative only. */
export function CrapsFelt({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("relative w-full overflow-hidden", className)}>
      {/* the cloth is a background: it stretches to whatever the layout needs, so the felt
          never clips the betting rows on a phone */}
      <svg viewBox="0 0 900 560" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="cfRail" x1="0" y1="0" x2="0.2" y2="1">
            <stop offset="0%" stopColor="#7d2b2b" />
            <stop offset="45%" stopColor="#4d1414" />
            <stop offset="100%" stopColor="#250a0a" />
          </linearGradient>
          <linearGradient id="cfRailTop" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a4473f" />
            <stop offset="100%" stopColor="#6d1f1c" />
          </linearGradient>
          <radialGradient id="cfCloth" cx="50%" cy="34%" r="78%">
            <stop offset="0%" stopColor="#126b4f" />
            <stop offset="46%" stopColor="#0d5740" />
            <stop offset="78%" stopColor="#083b2c" />
            <stop offset="100%" stopColor="#04241a" />
          </radialGradient>
          <radialGradient id="cfVignette" cx="50%" cy="46%" r="62%">
            <stop offset="60%" stopColor="#000" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.6" />
          </radialGradient>
          <pattern id="cfWeave" width="6" height="6" patternUnits="userSpaceOnUse">
            <path d="M0 3 H6 M3 0 V6" stroke="#ffffff" strokeOpacity="0.022" strokeWidth="1" />
          </pattern>
          <filter id="cfGrain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="11" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </defs>

        {/* rail */}
        <rect x="2" y="2" width="896" height="556" rx="86" fill="url(#cfRail)" />
        <rect x="10" y="10" width="880" height="540" rx="80" fill="url(#cfRailTop)" opacity="0.5" />
        <rect x="18" y="18" width="864" height="524" rx="74" fill="none" stroke="#e0b7a4" strokeOpacity="0.20" strokeWidth="1.3" strokeDasharray="3 7" />
        <rect x="30" y="30" width="840" height="500" rx="66" fill="#2a0d0d" />
        <rect x="38" y="38" width="824" height="484" rx="60" fill="url(#cfCloth)" />
        <rect x="38" y="38" width="824" height="484" rx="60" fill="url(#cfWeave)" />
        <rect x="38" y="38" width="824" height="484" rx="60" filter="url(#cfGrain)" opacity="0.05" style={{ mixBlendMode: "overlay" }} />
        <rect x="38" y="38" width="824" height="484" rx="60" fill="url(#cfVignette)" />
        <rect x="44" y="44" width="812" height="472" rx="56" fill="none" stroke="#000" strokeOpacity="0.45" strokeWidth="9" />
        <rect x="38" y="38" width="824" height="484" rx="60" fill="none" stroke="#d9c98f" strokeOpacity="0.28" strokeWidth="2" />

        {/* printed layout: a printed hairline that only runs in the open felt at the head
            and foot, plus the house mark — it never shows through the bet boxes */}
        <text x="450" y="96" textAnchor="middle" fill="#e9d9a8" fillOpacity="0.22" fontFamily="ui-sans-serif, system-ui" fontSize="11" fontWeight="700" letterSpacing="10">
          CRAPS · TWO DICE
        </text>
        <path d="M60 130 H228 M672 130 H840" stroke="#e9d9a8" strokeOpacity="0.22" strokeWidth="1.2" />
        <path d="M60 520 H228 M672 520 H840" stroke="#e9d9a8" strokeOpacity="0.16" strokeWidth="1.2" />
      </svg>
      {children}
    </div>
  );
}
