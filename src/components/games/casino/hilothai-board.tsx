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

/**
 * The board, printed the way the cloth boards in Thai tables are printed: cream paper
 * with a dark red frame, dice faces in red and black, and a big HI–LO head. Looking
 * straight down at it, the betting cells are what tell a player where to put a chip.
 */
export function HiLoMat({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("relative w-full overflow-hidden", className)}>
      <svg viewBox="0 0 900 730" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="hmPaper" x1="0.1" y1="0" x2="0.9" y2="1">
            <stop offset="0%" stopColor="#f6efdd" />
            <stop offset="38%" stopColor="#efe5cf" />
            <stop offset="78%" stopColor="#e3d7bd" />
            <stop offset="100%" stopColor="#cfc0a0" />
          </linearGradient>
          <radialGradient id="hmPaperGlow" cx="46%" cy="16%" r="72%">
            <stop offset="0%" stopColor="#fffdf4" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#fffdf4" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="hmPaperShade" cx="50%" cy="44%" r="66%">
            <stop offset="62%" stopColor="#6b5330" stopOpacity="0" />
            <stop offset="100%" stopColor="#6b5330" stopOpacity="0.22" />
          </radialGradient>
          <linearGradient id="hmFrame" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stopColor="#c2402f" />
            <stop offset="45%" stopColor="#9c2b20" />
            <stop offset="100%" stopColor="#6d1a12" />
          </linearGradient>
          <filter id="hmGrain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="9" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <pattern id="hmFibre" width="9" height="9" patternUnits="userSpaceOnUse">
            <path d="M0 4.5 H9" stroke="#7d5a2a" strokeOpacity="0.05" strokeWidth="1" />
            <path d="M4.5 0 V9" stroke="#7d5a2a" strokeOpacity="0.04" strokeWidth="1" />
          </pattern>
        </defs>

        {/* the paper */}
        <rect x="0" y="0" width="900" height="730" rx="20" fill="url(#hmPaper)" />
        <rect x="0" y="0" width="900" height="730" rx="20" fill="url(#hmFibre)" />
        <rect x="0" y="0" width="900" height="730" rx="20" filter="url(#hmGrain)" opacity="0.05" style={{ mixBlendMode: "multiply" }} />
        <rect x="0" y="0" width="900" height="730" rx="20" fill="url(#hmPaperGlow)" />
        <rect x="0" y="0" width="900" height="730" rx="20" fill="url(#hmPaperShade)" />

        {/* the frame: a thick red band with a hairline inside it, like the printed boards */}
        <rect x="0" y="0" width="900" height="730" rx="20" fill="none" stroke="url(#hmFrame)" strokeWidth="16" />
        <rect x="16.5" y="16.5" width="867" height="697" rx="14" fill="none" stroke="#5f1710" strokeOpacity="0.75" strokeWidth="1.5" />
        <rect x="23" y="23" width="854" height="684" rx="11" fill="none" stroke="#f6efdd" strokeOpacity="0.5" strokeWidth="1" />

        {/* the corner pips, printed as open rings in the four corners */}
        {[
          [70, 70],
          [830, 70],
          [70, 660],
          [830, 660],
        ].map(([cx, cy], i) => (
          <g key={i} opacity="0.5">
            <circle cx={cx} cy={cy} r="13" fill="none" stroke="#8e2418" strokeWidth="2" />
            <circle cx={cx} cy={cy} r="5" fill="#8e2418" />
          </g>
        ))}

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
