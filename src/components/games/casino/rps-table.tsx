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
        <linearGradient id="rpsSkin" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#fff4e2" />
          <stop offset="42%" stopColor={SKIN.base} />
          <stop offset="100%" stopColor={SKIN.shade} />
        </linearGradient>
      </defs>
      {hand === "rock" ? <Fist /> : hand === "scissors" ? <VSign /> : <OpenPalm />}
    </svg>
  );
}

/** The table: green felt, brass rail, a printed medallion between the two cards. */
export function RpsTable({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("relative w-full overflow-hidden", className)}>
      <svg viewBox="0 0 900 620" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="rpsRail" x1="0" y1="0" x2="0.2" y2="1">
            <stop offset="0%" stopColor="#d7c590" />
            <stop offset="45%" stopColor="#a5822f" />
            <stop offset="100%" stopColor="#6d4d12" />
          </linearGradient>
          <radialGradient id="rpsFelt" cx="50%" cy="36%" r="74%">
            <stop offset="0%" stopColor="#14705a" />
            <stop offset="42%" stopColor="#0e5744" />
            <stop offset="76%" stopColor="#083c2e" />
            <stop offset="100%" stopColor="#04241b" />
          </radialGradient>
          <radialGradient id="rpsVig" cx="50%" cy="46%" r="64%">
            <stop offset="58%" stopColor="#000" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.55" />
          </radialGradient>
          <pattern id="rpsWeave" width="7" height="7" patternUnits="userSpaceOnUse">
            <path d="M0 3.5 H7" stroke="#ffffff" strokeOpacity="0.026" strokeWidth="1" />
            <path d="M3.5 0 V7" stroke="#000000" strokeOpacity="0.06" strokeWidth="1" />
          </pattern>
        </defs>
        <rect x="1" y="1" width="898" height="618" rx="54" fill="url(#rpsRail)" />
        <rect x="14" y="14" width="872" height="592" rx="44" fill="#231a08" />
        <rect x="22" y="22" width="856" height="576" rx="38" fill="url(#rpsFelt)" />
        <rect x="22" y="22" width="856" height="576" rx="38" fill="url(#rpsWeave)" />
        <rect x="22" y="22" width="856" height="576" rx="38" fill="url(#rpsVig)" />
        <rect x="22" y="22" width="856" height="576" rx="38" fill="none" stroke="#ffe9ae" strokeOpacity="0.2" strokeWidth="2" />

        {/* printed arc + house lettering */}
        <path d="M150 128 C300 48 600 48 750 128" fill="none" stroke="#ffe9ae" strokeOpacity="0.16" strokeWidth="1.6" strokeDasharray="8 10" />
        <text x="450" y="432" textAnchor="middle" fill="#ffe9ae" fillOpacity="0.1" fontFamily="ui-sans-serif, system-ui" fontSize="86" fontWeight="800" letterSpacing="8">
          RPS
        </text>
        <text x="450" y="462" textAnchor="middle" fill="#ffe9ae" fillOpacity="0.2" fontFamily="ui-sans-serif, system-ui" fontSize="11" fontWeight="600" letterSpacing="8">
          ROCK · PAPER · SCISSORS
        </text>

        {/* corner studs */}
        {[
          [56, 56],
          [844, 56],
          [56, 564],
          [844, 564],
        ].map(([cx, cy], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r="9" fill="#1a1206" />
            <circle cx={cx} cy={cy} r="5.5" fill="#c8a95f" opacity="0.75" />
            <circle cx={cx - 1.6} cy={cy - 1.6} r="1.8" fill="#fff4d6" opacity="0.7" />
          </g>
        ))}
      </svg>
      {children}
    </div>
  );
}
