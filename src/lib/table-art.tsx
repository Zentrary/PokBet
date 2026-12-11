"use client";

/**
 * Table art — every game object drawn as a vector, not an emoji or an icon.
 *
 * Lucide icons are 24×24 monochrome line drawings: fine for a settings panel,
 * wrong for a board a player is staring at for a minute. A mole is a mound of
 * dirt with a face, a snake has scales, eyes and a forked tongue, a ladder has
 * rails and rungs you can count. None of that survives an icon set, so the
 * shapes live here and each game composes them.
 *
 * Everything is pure SVG with no external files: it scales to any density,
 * themes from CSS custom properties, and costs no network round trip.
 *
 * Colour comes from `currentColor` or explicit props so a game can tint a
 * shared shape without duplicating the geometry.
 */

import { useMemo } from "react";

import * as React from "react";
/* ================================================================== */
/* SNAKES                                                              */
/* ================================================================== */

export type Pt = { x: number; y: number };

/**
 * Sample a snake body between two points as a sine wave.
 *
 * This is the technique from the best open snakes-and-ladders boards: walk the
 * straight line between head and tail, push each sample perpendicular by a
 * sine, and envelope the amplitude with sqrt(sin(πt)) so the head and tail sit
 * exactly on their tile centres while the middle wanders.
 *
 * `unit` is the board's coordinate size (a board drawn in a 0..100 viewBox
 * passes 100).
 */
export function snakePath(
  from: Pt,
  to: Pt,
  unit: number,
  opts: { waves?: number; amp?: number; samples?: number } = {},
): { points: Pt[]; d: string } {
  const samples = opts.samples ?? 44;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return { points: [from], d: `M${from.x} ${from.y}` };
  const waves = opts.waves ?? Math.max(2, Math.round(len / (unit * 0.13)));
  const amp = opts.amp ?? Math.min(unit * 0.04, len * 0.16);
  // perpendicular unit vector
  const px = -dy / len;
  const py = dx / len;

  const points: Pt[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const env = Math.sqrt(Math.sin(Math.PI * t));
    const offset = Math.sin(t * Math.PI * waves * 2) * amp * env;
    points.push({
      x: from.x + dx * t + px * offset,
      y: from.y + dy * t + py * offset,
    });
  }
  // Catmull-Rom through the samples, so the body curves instead of kinking.
  return { points, d: catmullRom(points) };
}

/** Smooth cubic path through points (Catmull-Rom → Bézier). */
export function catmullRom(points: Pt[], tension = 1): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0].x} ${points[0].y}`;
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + ((p2.x - p0.x) / 6) * tension;
    const c1y = p1.y + ((p2.y - p0.y) / 6) * tension;
    const c2x = p2.x - ((p3.x - p1.x) / 6) * tension;
    const c2y = p2.y - ((p3.y - p1.y) / 6) * tension;
    d += ` C${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`;
  }
  return d;
}

const SNAKE_SKINS = [
  { body: "#2f7d4f", belly: "#8fd6a4", spot: "#1b4a2e", scale: "#4c9c69" },
  { body: "#7a3b8f", belly: "#d9a8e8", spot: "#4a1f59", scale: "#9d58b3" },
  { body: "#a8541f", belly: "#f0b184", spot: "#63290a", scale: "#c97636" },
  { body: "#1f5f8f", belly: "#8fc4e8", spot: "#0d3552", scale: "#3d84b8" },
];

/**
 * A full snake: tapered body, belly stripe, dorsal spots, a tapered tail tip
 * and a head with eyes and a forked tongue.
 *
 * Drawn head-first so the head sits at the biting tile and the body thins all
 * the way to the tail — a constant-width tube reads as a hose, not a snake.
 */
export function Snake({
  from,
  to,
  unit,
  variant = 0,
}: {
  from: Pt;
  to: Pt;
  unit: number;
  variant?: number;
}) {
  const skin = SNAKE_SKINS[variant % SNAKE_SKINS.length];
  const { points, d } = useMemo(() => {
    const waves = 2 + (variant % 2);
    const body = snakePath(from, to, unit, { waves, amp: unit * 0.028 });
    return { points: body.points, d: body.d };
  }, [from, to, unit, variant]);

  const n = points.length;
  const head = points[0];
  const neck = points[Math.min(4, n - 1)];
  const angle = (Math.atan2(neck.y - head.y, neck.x - head.x) * 180) / Math.PI;
  const headR = unit * 0.032;

  // Body width tapers from just behind the head to a point at the tail.
  const segments = useMemo(() => {
    const out: Array<{ x1: number; y1: number; x2: number; y2: number; w: number }> = [];
    for (let i = 0; i < n - 1; i++) {
      const t = i / (n - 1);
      // 0 at the neck, 1 at the tail
      const w = unit * 0.021 * (1 - t * 0.92) + 0.22;
      out.push({ x1: points[i].x, y1: points[i].y, x2: points[i + 1].x, y2: points[i + 1].y, w });
    }
    return out;
  }, [points, n, unit]);

  const tailTip = points[n - 1];

  return (
    <g pointerEvents="none">
      {/* cast shadow on the cloth */}
      <path
        d={d}
        fill="none"
        stroke="#000"
        strokeOpacity="0.34"
        strokeWidth={unit * 0.03}
        strokeLinecap="round"
        transform={`translate(${unit * 0.035} ${unit * 0.042})`}
      />
      {/* tapered body */}
      {segments.map((s, i) => (
        <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={skin.body} strokeWidth={s.w} strokeLinecap="round" />
      ))}
      {/* join the segments so the taper has no notches */}
      {points.map((p, i) => {
        const t = i / (n - 1);
        return <circle key={`j${i}`} cx={p.x} cy={p.y} r={Math.max(0.16, (unit * 0.021 * (1 - t * 0.92)) / 2)} fill={skin.body} />;
      })}
      {/* belly highlight */}
      <path d={d} fill="none" stroke={skin.belly} strokeOpacity="0.42" strokeWidth={unit * 0.0055} strokeLinecap="round" />
      {/* dorsal diamonds */}
      {points
        .filter((_, i) => i > 3 && i < n - 4 && i % 4 === 0)
        .map((p, i) => {
          const t = (i * 4 + 4) / (n - 1);
          const r = Math.max(0.28, unit * 0.021 * (1 - t * 0.92) * 0.3);
          return <circle key={`d${i}`} cx={p.x} cy={p.y} r={r} fill={skin.spot} opacity={0.8} />;
        })}
      {/* the tail tapers to a point */}
      <circle cx={tailTip.x} cy={tailTip.y} r={Math.max(0.16, unit * 0.021 * 0.08)} fill={skin.body} />

      {/* head */}
      <g transform={`translate(${head.x} ${head.y}) rotate(${angle})`}>
        <ellipse cx={headR * 0.55} cy={0} rx={headR * 1.05} ry={headR * 0.66} fill={skin.scale} />
        <ellipse cx={headR * 0.42} cy={0} rx={headR * 0.86} ry={headR * 0.5} fill={skin.body} opacity={0.55} />
        {/* eyes on either side of the head */}
        <circle cx={headR * 0.5} cy={-headR * 0.36} r={headR * 0.26} fill="#f8fafc" />
        <circle cx={headR * 0.5} cy={headR * 0.36} r={headR * 0.26} fill="#f8fafc" />
        <circle cx={headR * 0.6} cy={-headR * 0.36} r={headR * 0.125} fill="#0f172a" />
        <circle cx={headR * 0.6} cy={headR * 0.36} r={headR * 0.125} fill="#0f172a" />
        {/* forked tongue */}
        <path
          d={`M${headR * 1.45} 0 l${headR * 0.55} 0 M${headR * 2.0} 0 l${headR * 0.42} ${-headR * 0.26} M${headR * 2.0} 0 l${headR * 0.42} ${headR * 0.26}`}
          stroke="#d9194b"
          strokeWidth={headR * 0.14}
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </g>
  );
}

/* ================================================================== */
/* LADDERS                                                             */
/* ================================================================== */

/** A wooden ladder: two rails and a rung every `rungEvery` units. */
export function Ladder({ from, to, unit }: { from: Pt; to: Pt; unit: number }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  const railGap = unit * 0.028;
  const rungEvery = len / Math.max(2, Math.round(len / (unit * 0.055)));
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;

  const rails: Array<[Pt, Pt]> = [
    [
      { x: from.x + px * railGap, y: from.y + py * railGap },
      { x: to.x + px * railGap, y: to.y + py * railGap },
    ],
    [
      { x: from.x - px * railGap, y: from.y - py * railGap },
      { x: to.x - px * railGap, y: to.y - py * railGap },
    ],
  ];

  const rungCount = Math.max(2, Math.floor(len / rungEvery));
  const rungs = Array.from({ length: rungCount + 1 }, (_, i) => {
    const t = i / rungCount;
    const cx = from.x + dx * t;
    const cy = from.y + dy * t;
    return {
      a: { x: cx + px * railGap, y: cy + py * railGap },
      b: { x: cx - px * railGap, y: cy - py * railGap },
    };
  });

  return (
    <g pointerEvents="none">
      {/* shadow */}
      <g transform={`translate(${unit * 0.012} ${unit * 0.014})`} opacity="0.4">
        {rails.map(([a, b], i) => (
          <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#000" strokeWidth={unit * 0.012} strokeLinecap="round" />
        ))}
      </g>
      {/* dark outline layer */}
      {rails.map(([a, b], i) => (
        <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#3f2a14" strokeWidth={unit * 0.018} strokeLinecap="round" />
      ))}
      {/* rungs */}
      {rungs.map((r, i) => (
        <line key={i} x1={r.a.x} y1={r.a.y} x2={r.b.x} y2={r.b.y} stroke="#5b3d1e" strokeWidth={unit * 0.013} strokeLinecap="round" />
      ))}
      {/* timber rails */}
      {rails.map(([a, b], i) => (
        <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#a9762f" strokeWidth={unit * 0.012} strokeLinecap="round" />
      ))}
      {/* lit edge */}
      {rails.map(([a, b], i) => (
        <line
          key={i}
          x1={a.x + px * railGap * 0.3}
          y1={a.y + py * railGap * 0.3}
          x2={b.x + px * railGap * 0.3}
          y2={b.y + py * railGap * 0.3}
          stroke="#e0b061"
          strokeWidth={unit * 0.004}
          strokeLinecap="round"
          opacity={0.8}
        />
      ))}
      {/* bolts */}
      {rungs.map((r, i) => (
        <g key={i}>
          <circle cx={r.a.x} cy={r.a.y} r={unit * 0.006} fill="#f5d89b" opacity={0.9} />
          <circle cx={r.b.x} cy={r.b.y} r={unit * 0.006} fill="#f5d89b" opacity={0.9} />
        </g>
      ))}
      <title>{`ladder ${Math.round(angle)}°`}</title>
    </g>
  );
}

/* ================================================================== */
/* DICE                                                                */
/* ================================================================== */

const PIPS_BY_FACE: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.28, 0.28],
    [0.72, 0.72],
  ],
  3: [
    [0.26, 0.26],
    [0.5, 0.5],
    [0.74, 0.74],
  ],
  4: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  5: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.5, 0.5],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  6: [
    [0.28, 0.24],
    [0.72, 0.24],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.76],
    [0.72, 0.76],
  ],
};

/** One die face, top-down. `size` is the square edge in px. */
export function DieFace({ face, size = 44, rolling = false }: { face: number; size?: number; rolling?: boolean }) {
  const pips = PIPS_BY_FACE[Math.min(6, Math.max(1, face))] ?? PIPS_BY_FACE[1];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className="overflow-visible">
      <defs>
        <linearGradient id={`dieface-${face}`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#fdfdfb" />
          <stop offset="62%" stopColor="#eeeae0" />
          <stop offset="100%" stopColor="#d8d2c4" />
        </linearGradient>
      </defs>
      <rect x="6" y="6" width="88" height="88" rx="18" fill={`url(#dieface-${face})`} stroke="#b9b2a1" strokeWidth="2" />
      <rect x="6" y="6" width="88" height="44" rx="18" fill="#ffffff" opacity="0.45" />
      {pips.map(([px, py], i) => (
        <g key={i}>
          <circle cx={px * 100} cy={py * 100} r="8.6" fill="#26221c" />
          <circle cx={px * 100 - 2.2} cy={py * 100 - 2.6} r="3" fill="#5c554a" opacity="0.7" />
        </g>
      ))}
      {rolling ? (
        <rect x="6" y="6" width="88" height="88" rx="18" fill="#ffffff" opacity="0.18" />
      ) : null}
    </svg>
  );
}

/* ================================================================== */
/* MOLES                                                               */
/* ================================================================== */

/**
 * A mole in its hole, or just the hole. The interesting beat in a whack-a-mole
 * board is the *absence*: a hole with nothing in it has to read as a miss at a
 * glance, so the empty version keeps the rim, the shadow and a dark throat.
 */
export function MoleHole({
  state,
  size = 96,
  uid = "m",
  className,
}: {
  /** idle = nothing popping, mole = target showing, hit = struck, miss = struck an empty hole */
  state: "idle" | "mole" | "hit" | "miss" | "revealed";
  size?: number;
  /** unique suffix so several holes on one page keep separate gradients */
  uid?: string;
  /** extra classes on the svg (e.g. `h-auto w-full` to size it from its parent) */
  className?: string;
}) {
  const showMole = state === "mole" || state === "hit" || state === "revealed";
  const dimmed = state === "revealed";
  const g = (n: string) => `mh-${n}-${uid}`;
  return (
    <svg
      width={size}
      height={size * 0.86}
      viewBox="0 0 120 103"
      aria-hidden
      className={className ? `overflow-visible ${className}` : "overflow-visible"}
    >
      <defs>
        <radialGradient id={g("throat")} cx="0.5" cy="0.3" r="0.72">
          <stop offset="0%" stopColor="#0a0603" />
          <stop offset="62%" stopColor="#1d140c" />
          <stop offset="100%" stopColor="#33220f" />
        </radialGradient>
        <linearGradient id={g("dirt")} x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor="#7b5730" />
          <stop offset="60%" stopColor="#553a1d" />
          <stop offset="100%" stopColor="#33210f" />
        </linearGradient>
        <linearGradient id={g("fur")} x1="0.2" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#a08a74" />
          <stop offset="55%" stopColor="#7d6853" />
          <stop offset="100%" stopColor="#4e3c2c" />
        </linearGradient>
        <radialGradient id={g("snout")} cx="0.5" cy="0.35" r="0.7">
          <stop offset="0%" stopColor="#e5d2b8" />
          <stop offset="100%" stopColor="#b79c7d" />
        </radialGradient>
        <radialGradient id={g("glow")} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#f5c24b" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#f5c24b" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* the mound of spoil around the shaft */}
      <ellipse cx="60" cy="78" rx="57" ry="22" fill={`url(#${g("dirt")})`} />
      <ellipse cx="60" cy="76" rx="57" ry="21" fill="none" stroke="#9a7042" strokeWidth="1.4" opacity="0.5" />
      {[...Array(9)].map((_, i) => {
        const a = (i / 9) * Math.PI * 2;
        return (
          <ellipse
            key={i}
            cx={60 + Math.cos(a) * 46}
            cy={76 + Math.sin(a) * 16}
            rx={1.6 + (i % 3) * 0.8}
            ry={1 + (i % 2) * 0.6}
            fill="#2a1c0e"
            opacity="0.45"
          />
        );
      })}
      {/* the dark shaft */}
      <ellipse cx="60" cy="72" rx="36" ry="17" fill={`url(#${g("throat")})`} />
      <ellipse cx="60" cy="72" rx="36" ry="17" fill="none" stroke="#150e07" strokeWidth="2.4" />

      {showMole ? (
        <g opacity={dimmed ? 0.5 : 1}>
          {/* the "whack me" halo behind the mole */}
          {state === "mole" ? <ellipse cx="60" cy="42" rx="40" ry="34" fill={`url(#${g("glow")})`} /> : null}
          <g className={state === "mole" ? "animate-[mole-rise_380ms_cubic-bezier(0.34,1.56,0.64,1)_both]" : undefined}>
            {/* head + body rising out of the shaft */}
            <ellipse cx="60" cy="50" rx="26" ry="30" fill={`url(#${g("fur")})`} />
            {/* rim light down the left side */}
            <path d="M40 34 q-6 16 2 34" stroke="#d8c4ab" strokeWidth="2.4" opacity="0.35" fill="none" strokeLinecap="round" />
            {/* ears */}
            <circle cx="34" cy="30" r="9" fill="#6f5d4d" />
            <circle cx="86" cy="30" r="9" fill="#6f5d4d" />
            <circle cx="34" cy="30" r="4.6" fill="#a8907c" />
            <circle cx="86" cy="30" r="4.6" fill="#a8907c" />
            {/* snout */}
            <ellipse cx="60" cy="56" rx="16" ry="11.5" fill={`url(#${g("snout")})`} />
            <ellipse cx="60" cy="50.5" rx="6.4" ry="4.6" fill="#2b2118" />
            <ellipse cx="58" cy="49.4" rx="1.8" ry="1.2" fill="#6b5a49" />
            {/* eyes */}
            {state === "hit" ? (
              <>
                <path d="M40 36 l10 7 M50 36 l-10 7" stroke="#241a10" strokeWidth="2.8" strokeLinecap="round" />
                <path d="M70 36 l10 7 M80 36 l-10 7" stroke="#241a10" strokeWidth="2.8" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="47" cy="38" r="5.2" fill="#1b1410" />
                <circle cx="73" cy="38" r="5.2" fill="#1b1410" />
                <circle cx="48.8" cy="36.2" r="1.8" fill="#ffffff" opacity="0.9" />
                <circle cx="74.8" cy="36.2" r="1.8" fill="#ffffff" opacity="0.9" />
              </>
            )}
            {/* whiskers */}
            <path d="M44 58 l-15 -3 M44 62 l-15 3 M76 58 l15 -3 M76 62 l15 3" stroke="#efe2d0" strokeWidth="1" opacity="0.5" />
            {/* buck teeth */}
            <path d="M57 62.5 h2.4 v4 h-2.4 z M60.6 62.5 h2.4 v4 h-2.4 z" fill="#f7efe0" opacity="0.9" />
            {/* a clawed paw gripping the rim */}
            <ellipse cx="30" cy="68" rx="8" ry="5" fill="#8a7359" />
            <ellipse cx="90" cy="68" rx="8" ry="5" fill="#8a7359" />
            <path d="M24 66 l-3 -3 M27 64.5 l-2 -3.4 M31 64.5 l-1 -3.4" stroke="#3c2d1f" strokeWidth="1.1" strokeLinecap="round" />
            <path d="M96 66 l3 -3 M93 64.5 l2 -3.4 M89 64.5 l1 -3.4" stroke="#3c2d1f" strokeWidth="1.1" strokeLinecap="round" />
          </g>
        </g>
      ) : null}

      {/* the near lip is drawn last so the mole sits *inside* the hole */}
      <path d="M22 74 a38 18 0 0 0 76 0 a38 10 0 0 1 -76 0 z" fill={`url(#${g("dirt")})`} />
      <path d="M23 73 a37 17 0 0 0 74 0" fill="none" stroke="#a37a48" strokeWidth="1.2" opacity="0.45" />

      {/* a struck-but-empty hole kicks up dust */}
      {state === "miss" ? (
        <g>
          <circle cx="40" cy="64" r="8" fill="#b09069" opacity="0.55" />
          <circle cx="82" cy="66" r="6" fill="#b09069" opacity="0.45" />
          <circle cx="60" cy="56" r="5" fill="#b09069" opacity="0.4" />
          <circle cx="50" cy="52" r="3" fill="#c9ab84" opacity="0.35" />
          <circle cx="72" cy="50" r="2.6" fill="#c9ab84" opacity="0.3" />
        </g>
      ) : null}
      {/* a whacked mole is knocked flat */}
      {state === "hit" ? (
        <path d="M30 38 l14 -10 M42 28 l-2 -8 M86 40 l10 -12" stroke="#f5c24b" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
      ) : null}
    </svg>
  );
}

/* ================================================================== */
/* CARDS                                                               */
/* ================================================================== */

const SUITS = {
  clubs: { glyph: "♣", ink: "#1f2937" },
  diamonds: { glyph: "♦", ink: "#c0392b" },
  hearts: { glyph: "♥", ink: "#c0392b" },
  spades: { glyph: "♠", ink: "#1f2937" },
} as const;

export type SuitName = keyof typeof SUITS;

/**
 * A playing card with a corner index and a pip/suit face, drawn rather than
 * set in text so it keeps its shape at any size and never reflows.
 */
export function PlayingCard({
  rank,
  suit,
  faceDown = false,
  width = 62,
}: {
  rank: string;
  suit: SuitName;
  faceDown?: boolean;
  width?: number;
}) {
  const height = width * 1.45;
  const s = SUITS[suit];
  return (
    <svg width={width} height={height} viewBox="0 0 100 145" aria-hidden className="overflow-visible">
      <defs>
        <linearGradient id="card-face" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#ece7dc" />
        </linearGradient>
        <linearGradient id="card-back" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#5b21b6" />
          <stop offset="100%" stopColor="#1e1b4b" />
        </linearGradient>
        <pattern id="card-back-pattern" width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M6 0 L12 6 L6 12 L0 6 Z" fill="none" stroke="#a78bfa" strokeWidth="0.9" opacity="0.65" />
        </pattern>
      </defs>
      <rect x="2" y="2" width="96" height="141" rx="10" fill={faceDown ? "url(#card-back)" : "url(#card-face)"} stroke="#c9c2b4" strokeWidth="1.5" />
      {faceDown ? (
        <>
          <rect x="8" y="8" width="84" height="129" rx="6" fill="url(#card-back-pattern)" />
          <rect x="8" y="8" width="84" height="129" rx="6" fill="none" stroke="#c4b5fd" strokeWidth="1" opacity="0.7" />
        </>
      ) : (
        <>
          <text x="12" y="26" fontFamily="ui-monospace, monospace" fontSize="19" fontWeight="800" fill={s.ink}>
            {rank}
          </text>
          <text x="12" y="42" fontFamily="ui-serif, Georgia, serif" fontSize="15" fill={s.ink}>
            {s.glyph}
          </text>
          <text
            x="50"
            y="100"
            textAnchor="middle"
            fontFamily="ui-serif, Georgia, serif"
            fontSize="52"
            fill={s.ink}
            opacity="0.92"
          >
            {s.glyph}
          </text>
          <text
            x="88"
            y="132"
            textAnchor="end"
            fontFamily="ui-monospace, monospace"
            fontSize="19"
            fontWeight="800"
            fill={s.ink}
            transform="rotate(180 88 126)"
          >
            {rank}
          </text>
        </>
      )}
    </svg>
  );
}

/* ================================================================== */
/* BOARD CHROME                                                        */
/* ================================================================== */

/** Wooden frame around a board — the difference between a grid and a game. */
export function BoardFrame({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`relative rounded-[1.4rem] p-[10px] shadow-[0_30px_70px_-30px_rgba(0,0,0,0.9)] ${className}`}
      style={{
        background:
          "linear-gradient(145deg, #6b4423 0%, #8a5a2e 18%, #5c3a1c 46%, #7b4d26 72%, #4a2f16 100%)",
        boxShadow:
          "inset 0 1px 0 rgba(255,220,160,0.35), inset 0 -2px 6px rgba(0,0,0,0.6), 0 30px 70px -30px rgba(0,0,0,0.9)",
      }}
    >
      <div
        className="pointer-events-none absolute inset-0 rounded-[1.4rem] opacity-30"
        style={{
          background:
            "repeating-linear-gradient(96deg, rgba(0,0,0,0.14) 0px, rgba(0,0,0,0.14) 1px, transparent 1px, transparent 7px)",
        }}
      />
      <div className="relative overflow-hidden rounded-[0.9rem]">{children}</div>
    </div>
  );
}

/* ================================================================== */
/* 3D DIE                                                              */
/* ================================================================== */

/**
 * A real six-sided die built from six CSS faces in a preserve-3d box.
 *
 * The flat `DieFace` SVG reads as a sticker. This one has a body: the cube
 * tumbles on all three axes and settles showing the face the settlement
 * actually rolled, so the throw and the maths agree.
 *
 * Faces are laid out the way a real die is drilled: 1 opposite 6, 2 opposite 5,
 * 3 opposite 4, and every pair sums to seven.
 */
const DIE_FACE_ROT: Record<number, string> = {
  1: "rotateY(0deg) translateZ(var(--d))",
  6: "rotateY(180deg) translateZ(var(--d))",
  3: "rotateY(90deg) translateZ(var(--d))",
  4: "rotateY(-90deg) translateZ(var(--d))",
  2: "rotateX(-90deg) translateZ(var(--d))",
  5: "rotateX(90deg) translateZ(var(--d))",
};

/** The rotation that brings `face` to the front of the cube. */
function dieRestTo(face: number): string {
  switch (face) {
    case 1: return "rotateX(0deg) rotateY(0deg)";
    case 6: return "rotateX(0deg) rotateY(180deg)";
    case 3: return "rotateX(0deg) rotateY(-90deg)";
    case 4: return "rotateX(0deg) rotateY(90deg)";
    case 2: return "rotateX(90deg) rotateY(0deg)";
    default: return "rotateX(-90deg) rotateY(0deg)";
  }
}

export function Die3D({
  face,
  size = 44,
  rolling = false,
  spin = 0,
}: {
  face: number;
  size?: number;
  rolling?: boolean;
  /** Increment per throw so the resting rotation restarts cleanly. */
  spin?: number;
}) {
  const half = size / 2;
  const rest = dieRestTo(Math.min(6, Math.max(1, face)));
  return (
    <div
      aria-hidden
      className="die-3d relative"
      style={
        {
          width: size,
          height: size,
          perspective: size * 4.2,
          // the tumble is a one-shot CSS animation; the rest pose is the inline
          // transform so the die never sits on the wrong face after a reload
          ["--die-half" as string]: `${half}px`,
        } as React.CSSProperties
      }
    >
      <div
        key={spin}
        className={cn3d("die-3d-cube", rolling && "is-rolling")}
        style={{
          width: size,
          height: size,
          transform: rolling ? undefined : rest,
          ["--die-half" as string]: `${half}px`,
        } as React.CSSProperties}
      >
        {[1, 2, 3, 4, 5, 6].map((f) => (
          <div
            key={f}
            className="die-3d-face"
            style={
              {
                width: size,
                height: size,
                borderRadius: Math.max(5, size * 0.17),
                transform: DIE_FACE_ROT[f].replace("var(--d)", `${half}px`),
              } as React.CSSProperties
            }
          >
            {PIPS_BY_FACE[f].map(([px, py], i) => (
              <span
                key={i}
                className="die-3d-pip"
                style={{
                  left: `${px * 100}%`,
                  top: `${py * 100}%`,
                  width: Math.max(5, size * 0.155),
                  height: Math.max(5, size * 0.155),
                }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function cn3d(...parts: Array<string | false | undefined>) {
  return parts.filter(Boolean).join(" ");
}
