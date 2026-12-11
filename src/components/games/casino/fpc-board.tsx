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
          <filter id="fpGrain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="3" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <pattern id="fpWeave" width="8" height="8" patternUnits="userSpaceOnUse">
            <path d="M0 4 H8" stroke="#ffffff" strokeOpacity="0.03" strokeWidth="1" />
            <path d="M4 0 V8" stroke="#000000" strokeOpacity="0.07" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="900" height="720" rx="40" fill="url(#fpCloth)" />
        <rect width="900" height="720" rx="40" fill="url(#fpWeave)" />
        <rect width="900" height="720" rx="40" fill="url(#fpGlow)" />
        <rect width="900" height="720" rx="40" filter="url(#fpGrain)" opacity="0.055" style={{ mixBlendMode: "overlay" }} />
        <rect x="14" y="14" width="872" height="692" rx="32" fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="14" />
        <path d="M0 0 L500 0 L120 720 L0 720 Z" fill="#ffffff" opacity="0.022" />
        <rect x="8" y="8" width="884" height="704" rx="36" fill="none" stroke="url(#fpTrim)" strokeWidth="4" />
        <rect x="20" y="20" width="860" height="680" rx="28" fill="none" stroke="#ffe9ae" strokeOpacity="0.22" strokeWidth="1.5" />
        <rect x="26" y="26" width="848" height="668" rx="24" fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="2" />

        {/* header band */}
        <path d="M46 96 H854" stroke="#ffe9ae" strokeOpacity="0.2" strokeWidth="1.5" />

        <text x="450" y="62" textAnchor="middle" fill="#fff3d2" fillOpacity="0.9" fontFamily="ui-sans-serif, system-ui" fontSize="28" fontWeight="800" letterSpacing="10">
          FISH · PRAWN · CRAB
        </text>

        {/* the tray dock */}
        <ellipse cx="450" cy="176" rx="150" ry="76" fill="#052018" opacity="0.55" />
        <ellipse cx="450" cy="176" rx="150" ry="76" fill="none" stroke="#ffe9ae" strokeOpacity="0.22" strokeWidth="2" strokeDasharray="9 11" />
        <ellipse cx="450" cy="176" rx="124" ry="60" fill="none" stroke="#ffe9ae" strokeOpacity="0.1" strokeWidth="1" />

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
          {/* a lid, not a ball: cast shadow under the rim, a spun brass band round the
              edge with knurling, and only a soft sheen across the dome */}
          <ellipse cx="166" cy="152" rx="98" ry="34" fill="#000" opacity="0.42" />
          <circle cx="160" cy="118" r="94" fill="#3f2a09" />
          <circle cx="160" cy="116" r="92" fill="url(#fpDome)" />
          {/* the rim band */}
          <circle cx="160" cy="116" r="92" fill="none" stroke="#2f1e06" strokeOpacity="0.55" strokeWidth="3" />
          <circle cx="160" cy="116" r="85" fill="none" stroke="#ffeec4" strokeOpacity="0.30" strokeWidth="5" />
          <circle cx="160" cy="116" r="79" fill="none" stroke="#5f3d10" strokeOpacity="0.45" strokeWidth="1.6" />
          {/* knurling round the band */}
          <g stroke="#4a3009" strokeOpacity="0.45" strokeWidth="1.2">
            {Array.from({ length: 72 }, (_, i) => {
              const a = (i / 72) * Math.PI * 2;
              const x1 = 160 + Math.cos(a) * 80;
              const y1 = 116 + Math.sin(a) * 80;
              const x2 = 160 + Math.cos(a) * 85;
              const y2 = 116 + Math.sin(a) * 85;
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
            })}
          </g>
          {/* dome sheen: a wide soft sweep, not a specular dot */}
          <ellipse cx="128" cy="86" rx="58" ry="40" fill="#fff8e4" opacity="0.16" transform="rotate(-24 128 86)" />
          <ellipse cx="146" cy="72" rx="34" ry="18" fill="#fffdf2" opacity="0.26" transform="rotate(-24 146 72)" />
          <circle cx="160" cy="116" r="74" fill="none" stroke="#fff6dc" strokeOpacity="0.10" />
          {/* the handle */}
          <circle cx="160" cy="116" r="22" fill="url(#fpDome)" stroke="#4a3009" strokeOpacity="0.75" strokeWidth="2" />
          <circle cx="160" cy="116" r="15" fill="none" stroke="#fff8e4" strokeOpacity="0.3" strokeWidth="1.2" />
          <circle cx="152" cy="108" r="6" fill="#fff8e4" opacity="0.55" />
        </>
      )}
    </svg>
  );
}
