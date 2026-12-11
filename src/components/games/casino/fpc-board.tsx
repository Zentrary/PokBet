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
          <linearGradient id="fpPaper" x1="0.1" y1="0" x2="0.9" y2="1">
            <stop offset="0%" stopColor="#fbf6e9" />
            <stop offset="40%" stopColor="#f4ecda" />
            <stop offset="80%" stopColor="#e8dcc2" />
            <stop offset="100%" stopColor="#d3c3a2" />
          </linearGradient>
          <radialGradient id="fpPaperGlow" cx="46%" cy="14%" r="70%">
            <stop offset="0%" stopColor="#fffdf6" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#fffdf6" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="fpPaperShade" cx="50%" cy="46%" r="66%">
            <stop offset="62%" stopColor="#6b5330" stopOpacity="0" />
            <stop offset="100%" stopColor="#6b5330" stopOpacity="0.2" />
          </radialGradient>
          <linearGradient id="fpFrame" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stopColor="#cf4433" />
            <stop offset="45%" stopColor="#a52c1f" />
            <stop offset="100%" stopColor="#70190f" />
          </linearGradient>
          <filter id="fpGrain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="3" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <pattern id="fpFibre" width="9" height="9" patternUnits="userSpaceOnUse">
            <path d="M0 4.5 H9" stroke="#7d5a2a" strokeOpacity="0.05" strokeWidth="1" />
            <path d="M4.5 0 V9" stroke="#7d5a2a" strokeOpacity="0.04" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="900" height="720" rx="18" fill="url(#fpPaper)" />
        <rect width="900" height="720" rx="18" fill="url(#fpFibre)" />
        <rect width="900" height="720" rx="18" filter="url(#fpGrain)" opacity="0.05" style={{ mixBlendMode: "multiply" }} />
        <rect width="900" height="720" rx="18" fill="url(#fpPaperGlow)" />
        <rect width="900" height="720" rx="18" fill="url(#fpPaperShade)" />

        {/* the red printed frame */}
        <rect x="0" y="0" width="900" height="720" rx="18" fill="none" stroke="url(#fpFrame)" strokeWidth="16" />
        <rect x="16.5" y="16.5" width="867" height="687" rx="13" fill="none" stroke="#5f1710" strokeOpacity="0.7" strokeWidth="1.5" />
        <rect x="23" y="23" width="854" height="674" rx="10" fill="none" stroke="#fbf6e9" strokeOpacity="0.55" strokeWidth="1" />

        <path d="M60 40 H840" stroke="#a52c1f" strokeOpacity="0.18" strokeWidth="1.5" />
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
