"use client";

import { cn } from "@/lib/utils";

/**
 * น้ำเต้า ปู ปลา, seen from above.
 *
 * The old stage tilted the felt with `rotateX` and floated a dome over the plaques, so the
 * board read as a ramp with a shell hovering in mid-air. This is the cloth as it is dealt
 * on: flat, gold-trimmed, the tray with its three dice at the head and the six symbol cards
 * laid out two-by-three underneath — the way the paper boards in a temple fair are printed.
 */

export function FpcCloth({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("relative w-full overflow-hidden", className)}>
      <svg viewBox="0 0 900 720" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
        <defs>
          <radialGradient id="fpCloth" cx="50%" cy="34%" r="76%">
            <stop offset="0%" stopColor="#1b8a62" />
            <stop offset="38%" stopColor="#126d4c" />
            <stop offset="72%" stopColor="#0a4c35" />
            <stop offset="100%" stopColor="#052a1d" />
          </radialGradient>
          <linearGradient id="fpTrim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffe9ae" />
            <stop offset="40%" stopColor="#d4ab55" />
            <stop offset="100%" stopColor="#8c6722" />
          </linearGradient>
          <radialGradient id="fpGlow" cx="50%" cy="16%" r="58%">
            <stop offset="0%" stopColor="#ffe6b0" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#ffe6b0" stopOpacity="0" />
          </radialGradient>
          <pattern id="fpWeave" width="8" height="8" patternUnits="userSpaceOnUse">
            <path d="M0 4 H8" stroke="#ffffff" strokeOpacity="0.03" strokeWidth="1" />
            <path d="M4 0 V8" stroke="#000000" strokeOpacity="0.07" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="900" height="720" rx="40" fill="url(#fpCloth)" />
        <rect width="900" height="720" rx="40" fill="url(#fpWeave)" />
        <rect width="900" height="720" rx="40" fill="url(#fpGlow)" />
        <rect x="8" y="8" width="884" height="704" rx="36" fill="none" stroke="url(#fpTrim)" strokeWidth="4" />
        <rect x="20" y="20" width="860" height="680" rx="28" fill="none" stroke="#ffe9ae" strokeOpacity="0.22" strokeWidth="1.5" />
        <rect x="26" y="26" width="848" height="668" rx="24" fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="2" />

        {/* header band */}
        <path d="M46 96 H854" stroke="#ffe9ae" strokeOpacity="0.2" strokeWidth="1.5" />
        <text x="450" y="60" textAnchor="middle" fill="#fff3d2" fillOpacity="0.9" fontFamily="ui-sans-serif, system-ui" fontSize="28" fontWeight="800" letterSpacing="10">
          FISH · PRAWN · CRAB
        </text>
        <text x="450" y="80" textAnchor="middle" fill="#fff3d2" fillOpacity="0.4" fontFamily="ui-sans-serif, system-ui" fontSize="11" fontWeight="600" letterSpacing="7">
          THREE DICE · SIX FACES · PAYS 1 : 2 : 3
        </text>

        {/* the tray dock */}
        <ellipse cx="450" cy="176" rx="150" ry="76" fill="#052018" opacity="0.55" />
        <ellipse cx="450" cy="176" rx="150" ry="76" fill="none" stroke="#ffe9ae" strokeOpacity="0.22" strokeWidth="2" strokeDasharray="9 11" />
        <ellipse cx="450" cy="176" rx="124" ry="60" fill="none" stroke="#ffe9ae" strokeOpacity="0.1" strokeWidth="1" />

        {/* corner ornaments */}
        {[
          [58, 58, 1, 1],
          [842, 58, -1, 1],
          [58, 662, 1, -1],
          [842, 662, -1, -1],
        ].map(([x, y, sx, sy], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${sx} ${sy})`} stroke="#ffe9ae" strokeOpacity="0.35" fill="none" strokeWidth="2">
            <path d="M0 0 H24 M0 0 V24" strokeLinecap="round" />
            <circle cx="32" cy="0" r="2.6" fill="#ffe9ae" stroke="none" />
            <circle cx="0" cy="32" r="2.6" fill="#ffe9ae" stroke="none" />
          </g>
        ))}
      </svg>
      {children}
    </div>
  );
}

/** The brass tray and its dome, drawn from above. */
export function FpcTray({
  shaking,
  lifted,
  className,
}: {
  shaking: boolean;
  lifted: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 320 250" className={cn("block", shaking && "fpc-dome-shake", lifted && "fpc-dome-lift", className)} aria-hidden>
      <defs>
        <radialGradient id="fpTray" cx="50%" cy="40%" r="62%">
          <stop offset="0%" stopColor="#4a3520" />
          <stop offset="62%" stopColor="#2c1e11" />
          <stop offset="100%" stopColor="#150d06" />
        </radialGradient>
        <radialGradient id="fpDome" cx="36%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#fff6de" />
          <stop offset="30%" stopColor="#eccd90" />
          <stop offset="62%" stopColor="#b0823a" />
          <stop offset="88%" stopColor="#77521b" />
          <stop offset="100%" stopColor="#4a310b" />
        </radialGradient>
      </defs>
      <ellipse cx="160" cy="196" rx="126" ry="26" fill="#000" opacity="0.5" />
      <ellipse cx="160" cy="188" rx="124" ry="28" fill="url(#fpTray)" stroke="#c9a155" strokeOpacity="0.45" />
      <ellipse cx="160" cy="188" rx="104" ry="20" fill="none" stroke="#ffe9ae" strokeOpacity="0.14" />
      {!lifted && (
        <>
          {/* straight down on a brass cup: a disc, not a ball */}
          <circle cx="160" cy="120" r="94" fill="#5c3c10" opacity="0.55" />
          <circle cx="160" cy="116" r="92" fill="url(#fpDome)" />
          <circle cx="160" cy="116" r="92" fill="none" stroke="#5f3d10" strokeOpacity="0.6" strokeWidth="2" />
          <circle cx="160" cy="116" r="74" fill="none" stroke="#fff6dc" strokeOpacity="0.18" strokeWidth="1.5" />
          <circle cx="160" cy="116" r="52" fill="none" stroke="#fff6dc" strokeOpacity="0.12" />
          <path d="M96 70 A 84 84 0 0 1 214 52 L226 74 A 72 72 0 0 0 108 92 Z" fill="#fff8e4" opacity="0.22" />
          <circle cx="160" cy="116" r="19" fill="url(#fpDome)" stroke="#6b4713" strokeOpacity="0.7" strokeWidth="2" />
          <circle cx="154" cy="110" r="6" fill="#fff8e4" opacity="0.5" />
        </>
      )}
    </svg>
  );
}
