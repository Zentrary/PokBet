"use client";

import type { FpcSymbol } from "@/lib/fpc";
import { cn } from "@/lib/utils";

/**
 * Original art for น้ำเต้า ปู ปลา — six hand-drawn symbols, no emoji and no
 * borrowed provider art. Every mark is a plain SVG path so a symbol stays crisp
 * from a 20px chip badge up to the 96px dice face on the table, and the palette
 * is shared with the felt so the tiles look printed for this table.
 */

const PALETTE: Record<FpcSymbol, { base: string; shade: string; light: string; ink: string }> = {
  prawn: { base: "#ff7a59", shade: "#d0462a", light: "#ffb9a3", ink: "#5c1a0c" },
  crab: { base: "#ff5d73", shade: "#c31f3d", light: "#ffabb8", ink: "#59101f" },
  fish: { base: "#4fc3f7", shade: "#1f7fb8", light: "#aee9ff", ink: "#0b3c5c" },
  rooster: { base: "#ffb648", shade: "#cc7a10", light: "#ffe2a6", ink: "#5a3404" },
  gourd: { base: "#8bd46b", shade: "#4f9a3a", light: "#d8f6ba", ink: "#234a17" },
  tiger: { base: "#ffc457", shade: "#c9880f", light: "#fff0c2", ink: "#3f2606" },
};

function Gourd(p: (typeof PALETTE)["gourd"]) {
  return (
    <g>
      {/* stem + vine */}
      <path d="M32 15c0-3 0-5-1-7" stroke={p.ink} strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M31 9c-4-3-8-2-9 1 3 2 6 2 9 0z" fill={p.shade} />
      <path d="M33 12c4-2 8 0 8 3-3 1-6 0-8-3z" fill={p.base} />
      {/* upper bulb */}
      <ellipse cx="32" cy="23" rx="9.5" ry="10" fill={p.base} />
      {/* waist */}
      <path d="M25 29c0 4 2 6 7 6s7-2 7-6c-1 3-3 4-7 4s-6-1-7-4z" fill={p.shade} opacity="0.65" />
      {/* lower bulb */}
      <ellipse cx="32" cy="45" rx="16" ry="14.5" fill={p.base} />
      <path d="M16 45c0 8 7 14.5 16 14.5s16-6.5 16-14.5c-3 6-8 9-16 9s-13-3-16-9z" fill={p.shade} opacity="0.7" />
      {/* ribs + highlight */}
      <path d="M32 17v6M32 32v6" stroke={p.shade} strokeWidth="1.4" strokeLinecap="round" opacity="0.5" />
      <path d="M23 40c-1 4 0 9 3 12M41 40c1 4 0 9-3 12" stroke={p.shade} strokeWidth="1.3" fill="none" strokeLinecap="round" opacity="0.4" />
      <ellipse cx="25" cy="41" rx="4" ry="5.5" fill={p.light} opacity="0.6" transform="rotate(-16 25 41)" />
      <ellipse cx="29" cy="19.5" rx="2.6" ry="3.4" fill={p.light} opacity="0.5" transform="rotate(-18 29 19.5)" />
    </g>
  );
}

function Prawn(p: (typeof PALETTE)["prawn"]) {
  return (
    <g>
      {/* antennae */}
      <path d="M50 15c4-4 8-5 11-4M51 18c4-1 8 0 10 3" stroke={p.ink} strokeWidth="1.3" fill="none" strokeLinecap="round" opacity="0.7" />
      {/* legs under the belly */}
      <path d="M33 33l-4 7M38 30l-5 7M28 37l-4 6M23 41l-4 6" stroke={p.shade} strokeWidth="2" strokeLinecap="round" fill="none" opacity="0.9" />
      {/* body: a fat curve from the head down to the tail */}
      <path d="M45 21c0 10-5 18-12 23-4 3-8 5-11 8" stroke={p.base} strokeWidth="15" strokeLinecap="round" fill="none" />
      <path d="M45 21c0 10-5 18-12 23-4 3-8 5-11 8" stroke={p.light} strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.5" transform="translate(-2 -2)" />
      {/* shell segments crossing the body */}
      {[0, 1, 2, 3].map((i) => {
        const x = 39 - i * 6.4;
        const y = 25 + i * 5.4;
        return <path key={i} d={`M${x} ${y}l-4.6 9.2`} stroke={p.shade} strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />;
      })}
      {/* tail fan */}
      <path d="M18 47c-5-2-9 0-11 4 4 2 8 2 11 0z" fill={p.shade} />
      <path d="M19 49c-4-3-9-3-12 0 3 3 7 4 11 3z" fill={p.base} />
      <path d="M20 46c-3-4-3-8 0-10 3 2 4 6 3 10z" fill={p.light} opacity="0.85" />
      {/* head shell + eye */}
      <ellipse cx="45" cy="18" rx="9" ry="8" fill={p.base} />
      <path d="M45 10a8 8 0 0 0 0 16 8 8 0 0 1 0-16z" fill={p.shade} opacity="0.4" />
      <circle cx="48.5" cy="15.5" r="2.6" fill="#fff" opacity="0.95" />
      <circle cx="49.2" cy="15.8" r="1.3" fill={p.ink} />
      {/* head spike */}
      <path d="M53 12l7-3-5 7z" fill={p.shade} />
    </g>
  );
}

function Crab(p: (typeof PALETTE)["crab"]) {
  const leg = (side: 1 | -1, i: number) => {
    const x = 32 + side * 15;
    const y = 32 + i * 4;
    return `M${x} ${y}c${side * 6} ${1 + i * 1.5} ${side * 9} ${4 + i * 2} ${side * 10} ${8 + i * 2}`;
  };
  return (
    <g>
      {[0, 1, 2].map((i) => (
        <path key={`l${i}`} d={leg(-1, i)} stroke={p.shade} strokeWidth="3.6" fill="none" strokeLinecap="round" />
      ))}
      {[0, 1, 2].map((i) => (
        <path key={`r${i}`} d={leg(1, i)} stroke={p.shade} strokeWidth="3.6" fill="none" strokeLinecap="round" />
      ))}
      <ellipse cx="32" cy="35" rx="17.5" ry="12.5" fill={p.base} />
      <path d="M15 35c1 8 8 13 17 13s16-5 17-13c-4 5-10 8-17 8s-13-3-17-8z" fill={p.shade} opacity="0.6" />
      <ellipse cx="27" cy="29" rx="6" ry="4" fill={p.light} opacity="0.5" transform="rotate(-14 27 29)" />
      <path d="M32 22c-3 0-5-2-5-5 0-2 2-3 3-2l4 2 4-2c1-1 3 0 3 2 0 3-2 5-5 5z" fill={p.shade} />
      <path d="M26 19c-2-4-5-6-8-6 0 4 2 7 5 8M38 19c2-4 5-6 8-6 0 4-2 7-5 8" stroke={p.shade} strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="24.5" cy="17" r="2.6" fill="#fff" /><circle cx="24.8" cy="17.2" r="1.2" fill={p.ink} />
      <circle cx="39.5" cy="17" r="2.6" fill="#fff" /><circle cx="39.2" cy="17.2" r="1.2" fill={p.ink} />
      <path d="M22 39c3 2 6 3 10 3s7-1 10-3" stroke={p.ink} strokeWidth="1.5" fill="none" opacity="0.55" strokeLinecap="round" />
      <circle cx="18" cy="20" r="5.6" fill={p.shade} />
      <path d="M14 20c2-3 5-4 8-2" stroke={p.base} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="46" cy="20" r="5.6" fill={p.shade} />
      <path d="M50 20c-2-3-5-4-8-2" stroke={p.base} strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Fish(p: (typeof PALETTE)["fish"]) {
  return (
    <g>
      <path d="M17 32 6 21c6-1 10 2 13 6zM17 32 6 43c6 1 10-2 13-6z" fill={p.shade} />
      <path d="M15 32c5-9 15-14 25-12 7 1 12 6 14 12-2 6-7 11-14 12-10 2-20-3-25-12z" fill={p.base} />
      <path d="M15 32c5 9 15 14 25 12 6-1 10-4 12-9-6 5-15 7-24 4-6-2-10-6-13-7z" fill={p.shade} opacity="0.45" />
      <path d="M31 20c4-6 11-8 16-6-2 4-4 6-8 7z" fill={p.shade} />
      <path d="M30 45c4 5 9 6 13 4-2-3-4-5-7-5z" fill={p.shade} opacity="0.85" />
      <circle cx="46" cy="29" r="3.1" fill="#fff" />
      <circle cx="46.7" cy="29.2" r="1.5" fill={p.ink} />
      <path d="M41 24c2 3 2 8 0 11" stroke={p.ink} strokeWidth="1.5" fill="none" opacity="0.6" strokeLinecap="round" />
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M${28 + i * 5} ${30 + i * 1.5}a4 4 0 0 1 0 7`} stroke={p.light} strokeWidth="1.5" fill="none" opacity="0.75" strokeLinecap="round" />
      ))}
      <path d="M25 35c3 2 6 3 9 2" stroke={p.light} strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.8" />
    </g>
  );
}

function Rooster(p: (typeof PALETTE)["rooster"]) {
  return (
    <g>
      <path d="M20 36c-6-4-11-12-13-20 6 1 11 6 14 12M22 38c-7-2-13-8-16-15 7 0 12 4 16 9M24 41c-7 1-13-2-17-7 6-3 12-1 17 3" stroke={p.shade} strokeWidth="3.2" fill="none" strokeLinecap="round" />
      <ellipse cx="30" cy="40" rx="13" ry="11" fill={p.base} />
      <path d="M19 45c3 5 8 7 13 6 5-1 8-5 9-9-3 4-7 6-12 6-4 0-7-1-10-3z" fill={p.shade} opacity="0.5" />
      <circle cx="41" cy="25" r="8.4" fill={p.base} />
      <path d="M35 18c0-4 3-4 3.4-1 0-4 3.4-4 3.4 0 1-3 3.6-2.4 3.4.8 1.6-1.6 3.4-.4 2.6 1.8-3 2.6-9 3-12.8-1.6z" fill="#e0463a" />
      <path d="M49 25l7 3-7 3z" fill="#f0a022" />
      <path d="M48 31c2 1 3 3 2 5-2 0-3-1-3.4-3z" fill="#e0463a" />
      <circle cx="43" cy="23.4" r="1.7" fill="#2a1c06" />
      <circle cx="43.5" cy="23" r="0.6" fill="#fff" />
      <path d="M24 50v6M34 51v6M24 56l-3 3M24 56l3 3M34 57l-3 3M34 57l3 3" stroke="#e08a1c" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M27 34c3-2 6-2 8 0" stroke={p.light} strokeWidth="2" strokeLinecap="round" fill="none" />
    </g>
  );
}

function Tiger(p: (typeof PALETTE)["tiger"]) {
  return (
    <g>
      <circle cx="17.5" cy="21" r="7.6" fill={p.shade} />
      <circle cx="46.5" cy="21" r="7.6" fill={p.shade} />
      <circle cx="17.5" cy="21" r="3.6" fill="#e88f8f" opacity="0.85" />
      <circle cx="46.5" cy="21" r="3.6" fill="#e88f8f" opacity="0.85" />
      {/* head + cheek fur */}
      <path d="M32 11c10.5 0 18.5 8 18.5 20S42.5 54 32 54 13.5 43 13.5 31 21.5 11 32 11z" fill={p.base} />
      <path d="M14 27l-4 5 5 1-3 5 6-1-1 5 5-3zM50 27l4 5-5 1 3 5-6-1 1 5-5-3z" fill={p.light} opacity="0.55" />
      <path d="M32 11c-10.5 0-18.5 8-18.5 20S21.5 54 32 54c-7.5-3-12.5-12-12.5-23S24.5 14 32 11z" fill={p.light} opacity="0.45" />
      {/* forehead stripes */}
      <path d="M32 13v7M25 14l2.5 7M39 14l-2.5 7M19 21l6 3M45 21l-6 3" stroke="#2b1a05" strokeWidth="2.4" strokeLinecap="round" opacity="0.9" />
      <path d="M13 33c4 0 7 2 8 6M51 33c-4 0-7 2-8 6" stroke="#2b1a05" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.65" />
      {/* muzzle */}
      <ellipse cx="32" cy="43.5" rx="11.5" ry="8" fill="#fff6dd" />
      <path d="M32 39.5l-3.4 3.2h6.8z" fill="#cf5646" />
      <path d="M32 42.7v2.8M32 45.5c-1.8 1.8-4.4 1.5-5.4 0M32 45.5c1.8 1.8 4.4 1.5 5.4 0" stroke="#3a2408" strokeWidth="1.7" fill="none" strokeLinecap="round" />
      {/* eyes: narrow, angled */}
      <path d="M20.5 30.5c2.6-2.4 6.4-2 8 .8-2.6 2.2-6.6 1.8-8-.8z" fill="#fff9ea" />
      <path d="M43.5 30.5c-2.6-2.4-6.4-2-8 .8 2.6 2.2 6.6 1.8 8-.8z" fill="#fff9ea" />
      <ellipse cx="24.6" cy="31.4" rx="1.5" ry="2.6" fill="#2b1a05" />
      <ellipse cx="39.4" cy="31.4" rx="1.5" ry="2.6" fill="#2b1a05" />
      <path d="M10 38l9 2M11 43l8-1M54 38l-9 2M53 43l-8-1" stroke="#2b1a05" strokeWidth="1.2" opacity="0.5" strokeLinecap="round" />
    </g>
  );
}

const ART: Record<FpcSymbol, (p: (typeof PALETTE)[FpcSymbol]) => React.ReactElement> = {
  gourd: Gourd,
  prawn: Prawn,
  crab: Crab,
  fish: Fish,
  rooster: Rooster,
  tiger: Tiger,
};

/** Bare symbol art on transparent ground. */
export function FpcArt({ symbol, size = 44, className }: { symbol: FpcSymbol; size?: number; className?: string }) {
  const p = PALETTE[symbol];
  const Art = ART[symbol];
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={cn("select-none", className)} aria-hidden>
      {Art(p)}
    </svg>
  );
}

/**
 * The symbol as it sits on a die face: an ivory tile with a brass rim, a pressed
 * inner bevel and the art inset. `glow` lights the tile when the roll matched it.
 */
export function SymbolTile({
  symbol,
  size = 92,
  glow = false,
  dim = false,
  className,
}: {
  symbol: FpcSymbol;
  size?: number;
  glow?: boolean;
  dim?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn("relative inline-flex items-center justify-center rounded-[22%] transition duration-500", className)}
      style={{
        width: size,
        height: size,
        background: "linear-gradient(150deg, #fffdf4 0%, #f4ecd8 46%, #ddd0b2 100%)",
        boxShadow: glow
          ? "inset 0 0 0 2px rgba(255,209,102,0.95), inset 0 -8px 16px rgba(120,95,45,0.3), 0 0 34px -2px rgba(255,209,102,0.75), 0 12px 26px -12px rgba(0,0,0,0.85)"
          : "inset 0 0 0 2px rgba(198,152,72,0.85), inset 0 -8px 16px rgba(120,95,45,0.28), inset 0 6px 10px rgba(255,255,255,0.75), 0 10px 22px -12px rgba(0,0,0,0.9)",
        filter: dim ? "grayscale(0.55) brightness(0.62)" : undefined,
      }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-[7px] rounded-[18%]"
        style={{ boxShadow: "inset 0 1px 2px rgba(120,95,45,0.45), inset 0 -1px 1px rgba(255,255,255,0.8)" }}
      />
      <FpcArt symbol={symbol} size={size * 0.62} />
    </span>
  );
}

export const FPC_PALETTE = PALETTE;
