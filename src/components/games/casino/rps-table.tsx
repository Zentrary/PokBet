"use client";

import { cn } from "@/lib/utils";

export type RpsHand = "rock" | "paper" | "scissors";

/**
 * The three hands, drawn properly.
 *
 * The old glyphs were a few rounded rectangles with a 2px stroke — at 54px they read as
 * blobs. These are built the way a sign-painter would block them: a palm mass, separate
 * fingers with knuckle creases, a thumb that actually overlaps, and a warm ivory gradient
 * with a darker crease tone so the shape reads even at 32px.
 */

const SKIN = { light: "#fbe8cb", base: "#f2d2a8", shade: "#d9b184", crease: "#a87e55", ink: "#6a4728" };

function Fist() {
  return (
    <g>
      {/* a fist is a rounded block: four folded fingers, a thumb tucked under */}
      <rect x="11" y="18" width="42" height="36" rx="13" fill="url(#rpsSkin)" stroke={SKIN.ink} strokeWidth="2.6" />
      {/* finger separations, the marks that make it a fist and not a stone */}
      <g stroke={SKIN.ink} strokeWidth="2.2" strokeLinecap="round" opacity="0.9">
        <path d="M21.5 22v11" />
        <path d="M32 21v12" />
        <path d="M42.5 22v11" />
      </g>
      {/* knuckle band */}
      <path d="M13 38h38" stroke={SKIN.crease} strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
      {/* thumb across the lower left */}
      <path
        d="M14 44c-3.6-.4-5.6 2.6-3.8 5.2 1.9 2.7 6 3 9.4 1.8 2.6-.9 4-2.6 3.8-4.6"
        fill="url(#rpsSkin)"
        stroke={SKIN.ink}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M18 22c-3 3-4 8-3.4 12 2-5 5.6-8 10.4-9-2.4-1.8-5-2.6-7-3z" fill={SKIN.light} opacity="0.45" />
    </g>
  );
}

function OpenPalm() {
  const fingers = [
    { x: 21, top: 13, w: 7, tilt: -6 },
    { x: 28.6, top: 8, w: 7.4, tilt: -1 },
    { x: 36.4, top: 10, w: 7.2, tilt: 3 },
    { x: 43.2, top: 16, w: 6.6, tilt: 8 },
  ];
  return (
    <g>
      {/* thumb out to the side */}
      <path
        d="M19 34c-4-3.6-8.6-2-9 1.8-.4 3.6 3 6 6.6 6.6 2.4.4 4-.6 4.6-2.4z"
        fill="url(#rpsSkin)"
        stroke={SKIN.ink}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {/* palm */}
      <path
        d="M18 33c0-3 2-5 5-5h20c3 0 5 2 5 5v10c0 6-5 10-13 10H31c-8 0-13-4-13-10z"
        fill="url(#rpsSkin)"
        stroke={SKIN.ink}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {fingers.map((f) => (
        <g key={f.x} transform={`rotate(${f.tilt} ${f.x + f.w / 2} 34)`}>
          <rect
            x={f.x}
            y={f.top}
            width={f.w}
            height={36 - f.top}
            rx={f.w / 2}
            fill="url(#rpsSkin)"
            stroke={SKIN.ink}
            strokeWidth="2.4"
          />
        </g>
      ))}
      <g stroke={SKIN.crease} strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.55">
        <path d="M26 38c5-2 11-1.6 15 0.4" />
        <path d="M26 45c5-1.4 10-1.2 14 0.4" opacity="0.8" />
      </g>
    </g>
  );
}

function VSign() {
  return (
    <g>
      {/* the two raised fingers */}
      <g transform="rotate(-13 25 40)">
        <rect x="20.5" y="5" width="8.4" height="38" rx="4.2" fill="url(#rpsSkin)" stroke={SKIN.ink} strokeWidth="2.5" />
      </g>
      <g transform="rotate(14 39 40)">
        <rect x="35" y="3.5" width="8.6" height="39" rx="4.3" fill="url(#rpsSkin)" stroke={SKIN.ink} strokeWidth="2.5" />
      </g>
      {/* the closed hand */}
      <rect x="15" y="34" width="34" height="20" rx="9" fill="url(#rpsSkin)" stroke={SKIN.ink} strokeWidth="2.6" />
      {/* folded fingers marked with one line, not two "eyes" */}
      <g stroke={SKIN.crease} strokeWidth="1.8" strokeLinecap="round" opacity="0.6">
        <path d="M24 40h16" />
        <path d="M22 46h20" opacity="0.8" />
      </g>
      {/* thumb */}
      <path
        d="M18 45c-3.6-.2-5.4 2.8-3.4 5.2 1.8 2.2 5.4 2.2 8 .8"
        fill="url(#rpsSkin)"
        stroke={SKIN.ink}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </g>
  );
}

export function RpsHandArt({
  hand,
  size = 58,
  dim = false,
  className,
}: {
  hand?: RpsHand;
  size?: number;
  dim?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn("block", className)}
      style={dim ? { opacity: 0.45, filter: "grayscale(0.5)" } : undefined}
      aria-hidden
    >
      <defs>
        <linearGradient id="rpsSkin" x1="0.15" y1="0" x2="0.75" y2="1">
          <stop offset="0%" stopColor="#fff7ea" />
          <stop offset="30%" stopColor="#f8dfbe" />
          <stop offset="62%" stopColor={SKIN.base} />
          <stop offset="100%" stopColor="#c99b6d" />
        </linearGradient>
        <radialGradient id="rpsSheen" cx="0.34" cy="0.22" r="0.6">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="60%" stopColor="#ffffff" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rpsCuff" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3d4b55" />
          <stop offset="55%" stopColor="#26333c" />
          <stop offset="100%" stopColor="#141d24" />
        </linearGradient>
        <filter id="rpsHandShadow" x="-30%" y="-20%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3.4" stdDeviation="3" floodColor="#000" floodOpacity="0.5" />
        </filter>
      </defs>
      <g filter="url(#rpsHandShadow)">
        {hand === "rock" ? <Fist /> : hand === "scissors" ? <VSign /> : <OpenPalm />}
      </g>
    </svg>
  );
}

/** The table: deep green felt under a brass rail, with a printed medallion. */
export function RpsTable({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div
      className={cn("relative w-full overflow-hidden rounded-[2.2rem]", className)}
      style={{ boxShadow: "0 34px 60px -30px rgba(0,0,0,0.95), 0 2px 0 rgba(255,255,255,0.04) inset" }}
    >
      <svg viewBox="0 0 900 640" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="rpsRail" x1="0" y1="0" x2="0.15" y2="1">
            <stop offset="0%" stopColor="#f0dfae" />
            <stop offset="18%" stopColor="#c2a256" />
            <stop offset="52%" stopColor="#8e6c22" />
            <stop offset="82%" stopColor="#6a4c11" />
            <stop offset="100%" stopColor="#3d2a06" />
          </linearGradient>
          <linearGradient id="rpsRailEdge" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2a1d05" />
            <stop offset="100%" stopColor="#120c02" />
          </linearGradient>
          <radialGradient id="rpsFelt" cx="50%" cy="30%" r="82%">
            <stop offset="0%" stopColor="#12604c" />
            <stop offset="34%" stopColor="#0c4a39" />
            <stop offset="68%" stopColor="#073427" />
            <stop offset="100%" stopColor="#031f18" />
          </radialGradient>
          <radialGradient id="rpsVig" cx="50%" cy="42%" r="62%">
            <stop offset="48%" stopColor="#000" stopOpacity="0" />
            <stop offset="82%" stopColor="#000" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.72" />
          </radialGradient>
          <pattern id="rpsWeave" width="6" height="6" patternUnits="userSpaceOnUse">
            <path d="M0 3 H6" stroke="#ffffff" strokeOpacity="0.022" strokeWidth="1" />
            <path d="M3 0 V6" stroke="#000000" strokeOpacity="0.07" strokeWidth="1" />
          </pattern>
          <filter id="rpsGrain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="7" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </defs>

        {/* the padded rail: bright top bevel, dark underside, stitched seam */}
        <rect x="1" y="1" width="898" height="638" rx="56" fill="url(#rpsRail)" />
        <rect x="1" y="1" width="898" height="638" rx="56" fill="none" stroke="#f7e7bd" strokeOpacity="0.5" strokeWidth="2" />
        <rect x="10" y="10" width="880" height="620" rx="48" fill="none" stroke="#2a1c04" strokeOpacity="0.75" strokeWidth="3" />
        <rect x="20" y="20" width="860" height="600" rx="40" fill="url(#rpsRailEdge)" />
        <rect x="26" y="26" width="848" height="588" rx="36" fill="#0d1b14" />

        {/* felt */}
        <rect x="30" y="30" width="840" height="580" rx="32" fill="url(#rpsFelt)" />
        <rect x="30" y="30" width="840" height="580" rx="32" fill="url(#rpsWeave)" />
        <rect x="30" y="30" width="840" height="580" rx="32" filter="url(#rpsGrain)" opacity="0.055" style={{ mixBlendMode: "overlay" }} />
        <rect x="30" y="30" width="840" height="580" rx="32" fill="url(#rpsVig)" />
        <rect x="30" y="30" width="840" height="580" rx="32" fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="6" />
        <rect x="36" y="36" width="828" height="568" rx="28" fill="none" stroke="#ffe9ae" strokeOpacity="0.12" strokeWidth="1.5" />

        {/* stitched seam on the rail */}
        <rect x="14" y="14" width="872" height="612" rx="46" fill="none" stroke="#ffe9ae" strokeOpacity="0.22" strokeWidth="1.4" strokeDasharray="3 7" />

        {/* printed arcs and house lettering */}
        <path d="M170 132 C310 54 590 54 730 132" fill="none" stroke="#ffe9ae" strokeOpacity="0.14" strokeWidth="1.4" strokeDasharray="7 9" />
        <path d="M170 148 C310 70 590 70 730 148" fill="none" stroke="#ffe9ae" strokeOpacity="0.07" strokeWidth="1" />
        {/* the house wordmark, printed faintly along the foot of the cloth */}
        <g opacity="0.10">
          <text x="450" y="606" textAnchor="middle" fill="#ffe9ae" fontFamily="ui-sans-serif, system-ui" fontSize="30" fontWeight="800" letterSpacing="16">
            ROCK · PAPER · SCISSORS
          </text>
        </g>
        <g opacity="0.55">
          <text x="450" y="118" textAnchor="middle" fill="#ffe9ae" fillOpacity="0.34" fontFamily="ui-sans-serif, system-ui" fontSize="9.5" fontWeight="700" letterSpacing="6">
            BEST OF TWENTY · ×1.96 PER WIN
          </text>
        </g>

        {/* arcs at the foot */}
        <path d="M210 566 C330 610 570 610 690 566" fill="none" stroke="#ffe9ae" strokeOpacity="0.10" strokeWidth="1.4" strokeDasharray="6 8" />

        {/* corner studs */}
        {[
          [58, 58],
          [842, 58],
          [58, 582],
          [842, 582],
        ].map(([cx, cy], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r="10" fill="#0a0703" opacity="0.8" />
            <circle cx={cx} cy={cy} r="7.5" fill="none" stroke="#c8a95f" strokeOpacity="0.45" strokeWidth="1" />
            <circle cx={cx} cy={cy} r="5.5" fill="#c8a95f" opacity="0.8" />
            <circle cx={cx - 1.8} cy={cy - 1.8} r="1.8" fill="#fff4d6" opacity="0.75" />
          </g>
        ))}
      </svg>
      {children}
    </div>
  );
}
