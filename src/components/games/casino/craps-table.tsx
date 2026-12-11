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
  const depth = 9;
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
        <linearGradient id="cdTop" x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#fffdf6" />
          <stop offset="58%" stopColor="#f4edda" />
          <stop offset="100%" stopColor="#ddd2b8" />
        </linearGradient>
        <linearGradient id="cdSideR" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#c9bda0" />
          <stop offset="100%" stopColor="#a89a7c" />
        </linearGradient>
        <linearGradient id="cdSideB" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b3a688" />
          <stop offset="100%" stopColor="#8e8065" />
        </linearGradient>
        <radialGradient id="cdShade" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#000" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="50" cy="88" rx="44" ry="11" fill="url(#cdShade)" />

      {/* extruded sides */}
      <path d="M14 78 L14 86 Q50 96 86 86 L86 78 Q50 88 14 78 Z" fill="url(#cdSideB)" />
      <path d="M80 14 L88 14 Q94 50 88 86 L80 86 Q86 50 80 14 Z" fill="url(#cdSideR)" opacity="0.9" />

      {/* top face */}
      <rect x="10" y="10" width="72" height="72" rx="15" fill="url(#cdTop)" stroke="#c6b997" strokeWidth="1.2" />
      <rect x="14" y="14" width="64" height="64" rx="12" fill="none" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="1.4" />
      <rect x="10" y="10" width="72" height="72" rx="15" fill="none" stroke="#8d7f60" strokeOpacity="0.35" strokeWidth="0.8" />

      {pips.map(([px, py], i) => (
        <g key={i}>
          <circle cx={12 + px * 68} cy={12 + py * 68} r={face === 1 ? 8.2 : 6.4} fill="#10151a" />
          <circle cx={12 + px * 68 - 1.4} cy={12 + py * 68 - 1.6} r={face === 1 ? 2.6 : 1.9} fill="#4b5560" opacity="0.85" />
        </g>
      ))}
      {face === 1 && <circle cx="46" cy="46" r="9.4" fill="none" stroke="#b23a2a" strokeWidth="2.4" opacity="0.95" />}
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
        </defs>

        {/* rail */}
        <rect x="2" y="2" width="896" height="556" rx="86" fill="url(#cfRail)" />
        <rect x="10" y="10" width="880" height="540" rx="80" fill="url(#cfRailTop)" opacity="0.5" />
        <rect x="30" y="30" width="840" height="500" rx="66" fill="#2a0d0d" />
        <rect x="38" y="38" width="824" height="484" rx="60" fill="url(#cfCloth)" />
        <rect x="38" y="38" width="824" height="484" rx="60" fill="url(#cfWeave)" />
        <rect x="38" y="38" width="824" height="484" rx="60" fill="url(#cfVignette)" />
        <rect x="38" y="38" width="824" height="484" rx="60" fill="none" stroke="#d9c98f" strokeOpacity="0.28" strokeWidth="2" />

        {/* printed arcs, like the two betting ends of a real table */}
        <g fill="none" stroke="#e9d9a8" strokeOpacity="0.22">
          <path d="M120 150 C260 54 640 54 780 150" strokeWidth="2" />
          <path d="M132 168 C268 80 632 80 768 168" strokeWidth="1" strokeDasharray="7 9" />
          <path d="M120 410 C260 506 640 506 780 410" strokeWidth="2" />
          <path d="M132 392 C268 480 632 480 768 392" strokeWidth="1" strokeDasharray="7 9" />
        </g>

        {/* monogram + house rules strip */}
        <text x="450" y="292" textAnchor="middle" fill="#e9d9a8" fillOpacity="0.13" fontFamily="ui-sans-serif, system-ui" fontSize="86" fontWeight="800" letterSpacing="10">
          CRAPS
        </text>
        <text x="450" y="320" textAnchor="middle" fill="#e9d9a8" fillOpacity="0.16" fontFamily="ui-sans-serif, system-ui" fontSize="11" fontWeight="600" letterSpacing="7">
          TWO DICE · PASS · DON&apos;T PASS · FIELD
        </text>

        {/* chip tray along the near rail */}
        <g opacity="0.75">
          <rect x="330" y="512" width="240" height="22" rx="11" fill="#0a1f17" stroke="#d9c98f" strokeOpacity="0.25" />
          {[0, 1, 2, 3, 4].map((i) => (
            <circle key={i} cx={356 + i * 46} cy={523} r="7.5" fill="none" stroke="#cfe9d8" strokeOpacity="0.22" />
          ))}
        </g>
      </svg>
      {children}
    </div>
  );
}
