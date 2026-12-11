"use client";

import { cn } from "@/lib/utils";
import { FeltDie } from "@/components/games/casino/craps-table";

/**
 * ไฮโลไทย, drawn flat.
 *
 * The board used to be a brown panel tilted with `rotateX`, which turned a woven mat into a
 * ramp. This is the mat as the player actually sees it: looking straight down at the cloth,
 * the brass bowl parked at the head, and the three dice laid out in the triangle the real
 * cups use once the lid comes off. Every line is vector — no photo, no generated image.
 */

/** The cloth: maroon ground, cream print, gold trim, woven rattan texture in the ground. */
export function HiLoMat({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("relative w-full overflow-hidden", className)}>
      {/* stretchable cloth: the rows set the height, the print follows */}
      <svg viewBox="0 0 900 730" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="hmGround" x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0%" stopColor="#6d1d1b" />
            <stop offset="40%" stopColor="#551414" />
            <stop offset="100%" stopColor="#2c0a0a" />
          </linearGradient>
          <linearGradient id="hmTrim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f5d98f" />
            <stop offset="42%" stopColor="#c9a24e" />
            <stop offset="100%" stopColor="#8a6524" />
          </linearGradient>
          <radialGradient id="hmGlow" cx="50%" cy="18%" r="60%">
            <stop offset="0%" stopColor="#ffd79a" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#ffd79a" stopOpacity="0" />
          </radialGradient>
          <pattern id="hmWeave" width="14" height="14" patternUnits="userSpaceOnUse">
            <rect width="14" height="14" fill="none" />
            <path d="M0 7 H14" stroke="#ffd9a8" strokeOpacity="0.045" strokeWidth="2" />
            <path d="M7 0 V14" stroke="#000000" strokeOpacity="0.10" strokeWidth="2" />
          </pattern>
          <filter id="hmGrain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="5" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <pattern id="hmLattice" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0 H26" stroke="#f5d98f" strokeOpacity="0.05" strokeWidth="1" />
            <path d="M0 0 V26" stroke="#f5d98f" strokeOpacity="0.05" strokeWidth="1" />
          </pattern>
        </defs>

        {/* ground */}
        <rect x="0" y="0" width="900" height="730" rx="46" fill="url(#hmGround)" />
        <rect x="0" y="0" width="900" height="730" rx="46" fill="url(#hmWeave)" />
        <rect x="0" y="0" width="900" height="730" rx="46" fill="url(#hmLattice)" />
        <rect x="0" y="0" width="900" height="730" rx="46" fill="url(#hmGlow)" />
        <rect x="0" y="0" width="900" height="730" rx="46" filter="url(#hmGrain)" opacity="0.055" style={{ mixBlendMode: "overlay" }} />
        {/* the cushion: the cloth falls into shadow where it wraps the rail */}
        <rect x="14" y="14" width="872" height="702" rx="40" fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="14" />
        <rect x="0" y="0" width="900" height="730" rx="46" fill="none" stroke="#000" strokeOpacity="0.45" strokeWidth="3" />
        {/* sheen sweeping across the weave from the top-left */}
        <path d="M0 0 L520 0 L120 730 L0 730 Z" fill="#ffffff" opacity="0.022" />

        {/* gold frame, double ruled like a printed cloth */}
        <rect x="8" y="8" width="884" height="714" rx="42" fill="none" stroke="url(#hmTrim)" strokeWidth="4" />
        <rect x="20" y="20" width="860" height="690" rx="34" fill="none" stroke="#f0d9a4" strokeOpacity="0.28" strokeWidth="1.5" />
        <rect x="26" y="26" width="848" height="678" rx="30" fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="2" />

        {/* head band: the house name, printed across the top of the cloth */}
        <path d="M40 92 H860" stroke="#f0d9a4" strokeOpacity="0.22" strokeWidth="1.5" />
        <text x="450" y="58" textAnchor="middle" fill="#ffe3ae" fillOpacity="0.75" fontFamily="ui-sans-serif, system-ui" fontSize="30" fontWeight="800" letterSpacing="14">
          HI-LO
        </text>
        {/* the bowl dock: a printed ring where the cup sits between rounds */}
        <ellipse cx="450" cy="196" rx="150" ry="96" fill="#000" opacity="0.22" />
        <ellipse cx="450" cy="196" rx="150" ry="96" fill="none" stroke="#f0d9a4" strokeOpacity="0.20" strokeWidth="2" strokeDasharray="10 12" />
        <ellipse cx="450" cy="196" rx="124" ry="76" fill="none" stroke="#f0d9a4" strokeOpacity="0.10" strokeWidth="1" />

      </svg>
      {children}
    </div>
  );
}

/** Brass cup, seen from above. Rattles while it is shaken and lifts off on the reveal. */
export function BrassBowl({
  rattling,
  lifting,
  className,
}: {
  rattling: boolean;
  lifting: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 320 320"
      className={cn("block", rattling && "hilo-rattle", lifting && "hilo-lift", className)}
      aria-hidden
    >
      <defs>
        <radialGradient id="bbBody" cx="38%" cy="30%" r="76%">
          <stop offset="0%" stopColor="#ffe6a8" />
          <stop offset="34%" stopColor="#e3b463" />
          <stop offset="62%" stopColor="#a9772b" />
          <stop offset="86%" stopColor="#6f4713" />
          <stop offset="100%" stopColor="#3f2608" />
        </radialGradient>
        <radialGradient id="bbDome" cx="42%" cy="34%" r="66%">
          <stop offset="0%" stopColor="#fff2cd" />
          <stop offset="38%" stopColor="#e8c179" />
          <stop offset="72%" stopColor="#ab7a2c" />
          <stop offset="100%" stopColor="#5d3b0f" />
        </radialGradient>
        <linearGradient id="bbRim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffeec2" />
          <stop offset="50%" stopColor="#c79a45" />
          <stop offset="100%" stopColor="#7b5216" />
        </linearGradient>
      </defs>

      <ellipse cx="160" cy="286" rx="140" ry="22" fill="#000" opacity="0.5" />
      <circle cx="160" cy="160" r="142" fill="url(#bbRim)" />
      <circle cx="160" cy="160" r="126" fill="url(#bbBody)" />
      <circle cx="160" cy="160" r="126" fill="none" stroke="#5d3b0f" strokeOpacity="0.7" strokeWidth="2" />
      <circle cx="160" cy="160" r="112" fill="url(#bbDome)" />
      {/* brushed rings */}
      <g fill="none" stroke="#fff3d0" strokeOpacity="0.22" strokeWidth="1.4">
        <circle cx="160" cy="160" r="118" />
        <circle cx="160" cy="160" r="98" />
        <circle cx="160" cy="160" r="74" />
      </g>
      {/* highlight sweep */}
      <path d="M70 108 A112 112 0 0 1 190 52 L206 82 A82 82 0 0 0 100 128 Z" fill="#fff6dc" opacity="0.16" />
      {/* knob */}
      <circle cx="160" cy="160" r="30" fill="url(#bbDome)" stroke="#6f4713" strokeOpacity="0.8" strokeWidth="2" />
      <circle cx="152" cy="152" r="10" fill="#fff8e2" opacity="0.4" />
      <circle cx="160" cy="160" r="30" fill="none" stroke="#fff3d0" strokeOpacity="0.22" />
    </svg>
  );
}

/** Three dice laid out the way the cup leaves them: two behind, one forward. */
export function TriangleDice({
  faces,
  rolling,
  size = 54,
}: {
  faces: number[];
  rolling: boolean;
  size?: number;
}) {
  const [a, b, c] = [faces[0] ?? 1, faces[1] ?? 1, faces[2] ?? 1];
  const rest = rolling ? 0 : 1;
  return (
    <div className="relative" style={{ width: size * 2.5, height: size * 2.1 }}>
      <div className="absolute left-1/2 top-0 -translate-x-1/2">
        <FeltDie value={a} size={size} tilt={rolling ? 0 : -8} />
      </div>
      <div className="absolute bottom-0 left-0" style={{ opacity: rest ? 1 : 0.9 }}>
        <FeltDie value={b} size={size} tilt={rolling ? 0 : 6} />
      </div>
      <div className="absolute bottom-0 right-0" style={{ opacity: rest ? 1 : 0.9 }}>
        <FeltDie value={c} size={size} tilt={rolling ? 0 : -4} />
      </div>
    </div>
  );
}
