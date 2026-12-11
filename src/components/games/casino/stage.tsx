"use client";

import { useMemo, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { mulberry32 } from "@/lib/shell";
import { cn, fmt } from "@/lib/utils";

/**
 * Shared 2.5D furniture for the 2026-12-13 casino tables (FPC, Thai Hi-Lo, shell
 * shuffle, craps, penalty shootout).
 *
 * Each game gets its own scene — a felt table, a rattan mat, a magician's tray, a
 * stadium — but the objects sitting on those scenes (casino chips, printed betting
 * plaques, the lamp glow, the coin splash) are the same physical props everywhere.
 * Building them once keeps the five tables feeling like one casino instead of five
 * unrelated web forms, and keeps the depth cues (contact shadows, specular rims,
 * foreshortening) consistent.
 */

/* ------------------------------------------------------------------ */
/* CHIPS                                                               */
/* ------------------------------------------------------------------ */

type ChipTone = { face: string; edge: string; ring: string; text: string };

const TONES: Record<number, ChipTone> = {
  1: { face: "#e8e4d8", edge: "#b9b3a1", ring: "#8d8674", text: "#2a2620" },
  5: { face: "#e05a5a", edge: "#a83b3b", ring: "#f2a4a4", text: "#fff3f0" },
  25: { face: "#2f9e6b", edge: "#1d6b47", ring: "#8ee0b6", text: "#f2fff7" },
  50: { face: "#3f6fd6", edge: "#2a4c9b", ring: "#9db9ff", text: "#f3f6ff" },
  100: { face: "#20242c", edge: "#0c0e13", ring: "#6d7686", text: "#f4f6fa" },
  500: { face: "#8a5cd6", edge: "#5c37a0", ring: "#c9a9ff", text: "#fbf6ff" },
  1000: { face: "#d8a13c", edge: "#9c6c14", ring: "#ffe3a0", text: "#22180a" },
};

const TONE_KEYS = [1000, 500, 100, 50, 25, 5, 1];

/** Nearest standard chip colour for any stake — custom chips still read as chips. */
function toneFor(value: number): ChipTone {
  for (const key of TONE_KEYS) if (value >= key) return TONES[key];
  return TONES[1];
}

/**
 * A clay casino chip drawn in SVG: bevelled rim, six edge spots, recessed label
 * and a specular sweep. `lift` adds a contact shadow gap so a stack reads as a
 * pile of objects, not a flat icon.
 */
export function Chip({
  value,
  size = 34,
  className,
  style,
}: {
  value: number;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const tone = toneFor(value);
  const r = 50;
  const spots = [0, 60, 120, 180, 240, 300];
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={cn("select-none", className)}
      style={style}
      role="img"
      aria-label={`${value}`}
    >
      <defs>
        <radialGradient id={`chipG-${value}`} cx="34%" cy="26%" r="78%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="42%" stopColor={tone.face} stopOpacity="1" />
          <stop offset="100%" stopColor={tone.edge} stopOpacity="1" />
        </radialGradient>
        <linearGradient id={`chipS-${value}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
          <stop offset="52%" stopColor="#ffffff" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.28" />
        </linearGradient>
      </defs>
      <circle cx={r} cy={r} r={r} fill={tone.edge} />
      <g opacity="0.95">
        {spots.map((a) => (
          <rect
            key={a}
            x="46"
            y="2"
            width="8"
            height="17"
            rx="3"
            fill={tone.ring}
            transform={`rotate(${a} 50 50)`}
          />
        ))}
      </g>
      <circle cx={r} cy={r} r="38" fill={`url(#chipG-${value})`} />
      <circle cx={r} cy={r} r="30" fill="none" stroke={tone.ring} strokeOpacity="0.55" strokeWidth="2" strokeDasharray="3 5" />
      <circle cx={r} cy={r} r={r - 1} fill={`url(#chipS-${value})`} />
      <text
        x="50"
        y="50"
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
        fontSize={value >= 1000 ? 22 : 26}
        fontWeight="800"
        fill={tone.text}
        style={{ paintOrder: "stroke" }}
        stroke="rgba(0,0,0,0.18)"
        strokeWidth="0.6"
      >
        {value >= 1000 ? `${value / 1000}k` : value}
      </text>
    </svg>
  );
}

/**
 * A pile of chips for an amount. The top chip shows the running total's own
 * denomination and the layers below are offset a couple of pixels so the pile has
 * thickness; a coloured felt shadow sits under all of them.
 */
export function ChipStack({ amount, size = 30, max = 5, className }: { amount: number; size?: number; max?: number; className?: string }) {
  if (!amount) return null;
  const layers = Math.min(max, 1 + Math.floor(Math.log10(Math.max(10, amount)) / 0.55));
  return (
    <span className={cn("pointer-events-none relative inline-flex items-end justify-center", className)} style={{ width: size, height: size + layers * 3 }}>
      <span
        aria-hidden
        className="absolute left-1/2 -translate-x-1/2 rounded-full bg-black/45 blur-[3px]"
        style={{ width: size * 0.9, height: size * 0.26, bottom: -2 }}
      />
      {Array.from({ length: layers }, (_, i) => (
        <Chip
          key={i}
          value={i === layers - 1 ? amount : amount}
          size={size}
          className="absolute left-0"
          style={{ bottom: i * 3, filter: i === layers - 1 ? undefined : `brightness(${0.72 + i * 0.05})` }}
        />
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* PLAQUES                                                             */
/* ------------------------------------------------------------------ */

/**
 * A printed betting area on a felt: lacquered gold border, engraved label, and a
 * chip pile once money is down. `state` drives the win/lose wash after a roll.
 */
export function BetPlaque({
  children,
  amount = 0,
  onClick,
  onContextMenu,
  disabled,
  state = "idle",
  className,
  hint,
  ariaLabel,
}: {
  children: ReactNode;
  amount?: number;
  onClick?: () => void;
  onContextMenu?: (e: MouseEvent) => void;
  disabled?: boolean;
  state?: "idle" | "hot" | "win" | "lose" | "selected";
  className?: string;
  hint?: ReactNode;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={cn(
        "group relative flex flex-col items-center justify-center gap-0.5 rounded-[10px] px-2 py-2 text-center",
        "border border-[#d8b25c]/40 bg-[#0a2019]/55 text-[#f3ead2] backdrop-blur-[1px]",
        "shadow-[inset_0_1px_0_rgba(255,240,200,0.22),inset_0_-6px_14px_rgba(0,0,0,0.45),0_6px_14px_-8px_rgba(0,0,0,0.8)]",
        "transition-[transform,box-shadow,border-color,background-color] duration-150",
        "hover:-translate-y-[1px] hover:border-[#ffd166]/80 hover:bg-[#0d2a20]/75",
        "disabled:cursor-not-allowed disabled:opacity-60",
        state === "selected" && "border-[#ffd166] bg-[#12352a] shadow-[inset_0_0_0_1px_rgba(255,209,102,0.55),0_0_22px_-6px_rgba(255,209,102,0.55)]",
        state === "win" && "border-[#5cf2a8]/80 bg-[#12402c] shadow-[0_0_26px_-4px_rgba(92,242,168,0.65)]",
        state === "lose" && "opacity-55 saturate-50",
        state === "hot" && "border-[#ffd166]/70",
        className,
      )}
    >
      <span className="pointer-events-none absolute inset-0 rounded-[10px] opacity-0 transition group-hover:opacity-100"
        style={{ background: "radial-gradient(120% 80% at 50% 0%, rgba(255,209,102,0.16), transparent 65%)" }}
      />
      {children}
      {hint && <span className="relative mt-0.5 font-mono text-[10px] font-semibold text-[#f0cf85]/85">{hint}</span>}
      {amount > 0 && (
        <span className="absolute -right-2 -top-2 z-20 rounded-full border border-[#0a1a12] bg-[#f5c24b] px-1.5 py-[1px] font-mono text-[10px] font-black leading-none text-[#0a1a12] shadow-[0_4px_12px_rgba(0,0,0,0.55)]">
          {fmt(amount)}
        </span>
      )}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* SCENERY                                                             */
/* ------------------------------------------------------------------ */

/**
 * The room around every table: warm lamp falloff from above, a cool fill from the
 * sides, and a vignette that keeps the eye on the felt. Sits behind the scene so
 * each game only has to describe what is *on* the table.
 */
export function RoomGlow({
  children,
  className,
  warm = "#ffb35c",
  cool = "#2b6f8f",
  vignette = 0.72,
}: {
  children: ReactNode;
  className?: string;
  warm?: string;
  cool?: string;
  vignette?: number;
}) {
  return (
    <div className={cn("relative isolate overflow-hidden", className)}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background: `radial-gradient(85% 55% at 50% -8%, ${warm}33 0%, transparent 62%),
                       radial-gradient(60% 60% at 8% 20%, ${cool}26 0%, transparent 60%),
                       radial-gradient(60% 60% at 92% 24%, ${cool}1f 0%, transparent 58%),
                       linear-gradient(180deg, #0b1114 0%, #0a0e12 55%, #070a0d 100%)`,
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{ boxShadow: `inset 0 0 130px 24px rgba(0,0,0,${vignette})` }}
      />
      {children}
    </div>
  );
}

/**
 * Hanging lamp: a soft cone of light and the pool it makes on the felt. Used as a
 * depth cue — nothing in these games is lit evenly.
 */
export function LampCone({ x = "50%", width = 62, intensity = 0.5 }: { x?: string; width?: number; intensity?: number }) {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute -top-6 h-[62%] -translate-x-1/2"
        style={{
          left: x,
          width: `${width}%`,
          background: `linear-gradient(180deg, rgba(255,224,168,${0.24 * intensity}) 0%, rgba(255,210,140,${0.07 * intensity}) 42%, transparent 100%)`,
          clipPath: "polygon(38% 0%, 62% 0%, 100% 100%, 0% 100%)",
          filter: "blur(6px)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-[8%] h-[46%] w-[70%] -translate-x-1/2 rounded-[50%]"
        style={{
          left: x,
          background: `radial-gradient(ellipse at center, rgba(255,236,190,${0.16 * intensity}) 0%, transparent 68%)`,
        }}
      />
    </>
  );
}

/** A single brass nail / rivet used to stud table rims. */
export function Rivet({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("pointer-events-none absolute h-[7px] w-[7px] rounded-full", className)}
      style={{
        background: "radial-gradient(circle at 32% 28%, #ffe9ac 0%, #c79b46 46%, #6c4a12 100%)",
        boxShadow: "0 1px 2px rgba(0,0,0,0.75)",
      }}
    />
  );
}

type TableStatusState = "ready" | "active" | "won" | "lost";

const TABLE_STATUS_TONES: Record<TableStatusState, { border: string; dot: string; label: string }> = {
  ready: { border: "border-[#d8b25c]/20", dot: "bg-[#ffd166] shadow-[0_0_10px_rgba(255,209,102,0.65)]", label: "text-[#ffe0a3]" },
  active: { border: "border-sky-300/25", dot: "bg-sky-300 shadow-[0_0_10px_rgba(125,211,252,0.7)]", label: "text-sky-100" },
  won: { border: "border-emerald-300/25", dot: "bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.7)]", label: "text-emerald-100" },
  lost: { border: "border-rose-300/25", dot: "bg-rose-300 shadow-[0_0_10px_rgba(253,164,175,0.65)]", label: "text-rose-100" },
};

/** Consistent, high-contrast status strip for the five themed casino tables. */
export function TableStatus({
  state,
  label,
  icon,
  children,
  className,
}: {
  state: TableStatusState;
  label: string;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const tone = TABLE_STATUS_TONES[state];
  return (
    <div
      className={cn(
        "relative z-30 flex min-h-11 w-full max-w-[47rem] flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border bg-[#050b09]/70 px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_24px_-18px_#000] backdrop-blur-sm",
        tone.border,
        className,
      )}
    >
      <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center rounded-full">
        {state === "active" && (
          <span className="absolute inset-0 rounded-full bg-sky-300/45 motion-safe:animate-ping" />
        )}
        <span className={cn("relative h-2 w-2 rounded-full", tone.dot)} />
      </span>
      <span className={cn("shrink-0 text-[9px] font-black uppercase tracking-[0.16em]", tone.label)}>
        {label}
      </span>
      <span aria-hidden className="hidden h-4 w-px bg-white/10 sm:block" />
      <span className="min-w-0 flex-1 text-[11px] font-medium leading-snug text-white/70">{children}</span>
      <span className="ml-auto flex shrink-0 items-center text-white/50" aria-hidden="true">{icon}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* FX                                                                  */
/* ------------------------------------------------------------------ */

/**
 * Coins splashing up from the felt on a win. Deterministic from `seed` so a
 * re-render cannot change the spray, and pointer-events-free so it never blocks
 * a bet. Runs once per key change.
 */
export function CoinSplash({ seed, count = 16, className }: { seed: number; count?: number; className?: string }) {
  const coins = useMemo(() => {
    const rand = mulberry32(seed || 1);
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + rand() * 0.5;
      const dist = 60 + rand() * 120;
      return {
        dx: Math.cos(angle) * dist,
        dy: -40 - rand() * 110,
        rot: rand() * 720 - 360,
        delay: rand() * 0.18,
        size: 8 + rand() * 9,
      };
    });
  }, [seed, count]);

  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden", className)}>
      {coins.map((c, i) => (
        <span
          key={i}
          className="absolute rounded-full"
          style={
            {
              width: c.size,
              height: c.size * 0.82,
              background: "radial-gradient(circle at 34% 28%, #fff3c4 0%, #ffd166 40%, #b9822a 100%)",
              boxShadow: "0 2px 5px rgba(0,0,0,0.5), inset 0 -1px 2px rgba(0,0,0,0.35)",
              animation: `coin-splash 900ms cubic-bezier(0.22,0.9,0.32,1) ${c.delay}s both`,
              ["--dx" as string]: `${c.dx}px`,
              ["--dy" as string]: `${c.dy}px`,
              ["--rot" as string]: `${c.rot}deg`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
