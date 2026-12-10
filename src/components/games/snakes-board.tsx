"use client";

/**
 * The board: a printed tabletop game sheet, not a widget.
 *
 * Our rules walk a wrapping circuit of eleven tiles and roll two dice, so the
 * board is drawn as a ring — the shape every board game with a loop uses —
 * rather than pretending to be the original's hundred-square race.
 *
 * Layout, outside in:
 *   · the ring of printed tiles, each showing its number and what it pays
 *   · ladders rising from three of those tiles into the middle
 *   · snakes crossing the ring between tiles, tails tapered, heads raised
 *   · the medallion, which shows the live multiplier and roll state
 *
 * Snakes are the hazards: land on one and the round dies. The ladders are
 * ornament that points at the medallion, where the real ladder lives — the
 * multiplier that climbs every time you land safely.
 *
 * Positions come from one function in a 0..100 space shared by the SVG and the
 * DOM overlay, so the token sits on its tile at any board size.
 */

import { useMemo } from "react";
import { Snake, type Pt } from "@/lib/table-art";
import { cn } from "@/lib/utils";

const UNIT = 100;
const TILES = 11;
const CX = 50;
const CY = 50;
/** Ring radius in board units. */
const R = 35;
/** Tile half-size. */
const TILE_R = 4.6;
/** Where the snakes swim, between the medallion and the tiles. */
const SNAKE_R = 24.5;
/** Medallion radius. */
const MEDAL_R = 17;

/** Tile 1 sits low-left; the circuit runs clockwise. */
const START_ANGLE = -125;

export type TileSpot = Pt & { tile: number; angle: number };

export function tileSpot(index1: number): TileSpot {
  const i = (((index1 - 1) % TILES) + TILES) % TILES;
  const angle = START_ANGLE + (i * 360) / TILES;
  const rad = (angle * Math.PI) / 180;
  return { tile: i + 1, angle, x: CX + R * Math.cos(rad), y: CY + R * Math.sin(rad) };
}

function polar(r: number, deg: number): Pt {
  const rad = (deg * Math.PI) / 180;
  return { x: CX + r * Math.cos(rad), y: CY + r * Math.sin(rad) };
}

/**
 * A wooden ladder drawn as two rails plus rungs with bolts.
 *
 * Deliberately thin-stroked: at board scale a thick ladder reads as a stick,
 * and the rails have to stay inside the band between the medallion and the
 * tiles or the rungs vanish behind them.
 */
function Ladder({ from, to }: { from: Pt; to: Pt }) {
  const { rails, rungs, lit, bolts } = useMemo(() => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const gap = 0.016 * UNIT;
    const rails = [1, -1].map((s) => ({
      x1: from.x + px * gap * s,
      y1: from.y + py * gap * s,
      x2: to.x + px * gap * s,
      y2: to.y + py * gap * s,
    }));
    const n = 7;
    const rungs = Array.from({ length: n + 1 }, (_, k) => {
      const t = 0.09 + (0.82 * k) / n;
      const mx = from.x + dx * t;
      const my = from.y + dy * t;
      return {
        x1: mx + px * gap,
        y1: my + py * gap,
        x2: mx - px * gap,
        y2: my - py * gap,
        // bolts at both ends
        bolts: [
          { x: mx + px * gap, y: my + py * gap },
          { x: mx - px * gap, y: my - py * gap },
        ],
      };
    });
    const lit = rails.map((r) => ({
      x1: r.x1 - px * 0.28,
      y1: r.y1 - py * 0.28,
      x2: r.x2 - px * 0.28,
      y2: r.y2 - py * 0.28,
    }));
    return { rails, rungs, lit, bolts: rungs.flatMap((r) => r.bolts) };
  }, [from, to]);

  return (
    <g pointerEvents="none">
      {/* contact shadow */}
      {rails.map((r, i) => (
        <line key={`sh${i}`} x1={r.x1 + 0.4} y1={r.y1 + 0.5} x2={r.x2 + 0.4} y2={r.y2 + 0.5} stroke="#000" strokeOpacity="0.42" strokeWidth="0.8" strokeLinecap="round" />
      ))}
      {/* rails: dark core, timber, lit edge */}
      {rails.map((r, i) => (
        <line key={`a${i}`} {...r} stroke="#2e1d0c" strokeWidth="1.25" strokeLinecap="round" />
      ))}
      {rails.map((r, i) => (
        <line key={`b${i}`} {...r} stroke="#9e6d2b" strokeWidth="0.85" strokeLinecap="round" />
      ))}
      {lit.map((r, i) => (
        <line key={`c${i}`} {...r} stroke="#e7bb70" strokeOpacity="0.75" strokeWidth="0.22" strokeLinecap="round" />
      ))}
      {/* rungs */}
      {rungs.map((r, i) => (
        <line key={`r${i}`} x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke="#54330e" strokeWidth="1.05" strokeLinecap="round" />
      ))}
      {rungs.map((r, i) => (
        <line key={`r2${i}`} x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke="#ba873d" strokeWidth="0.68" strokeLinecap="round" />
      ))}
      {/* bolts */}
      {bolts.map((b, i) => (
        <g key={`bo${i}`}>
          <circle cx={b.x} cy={b.y} r="0.58" fill="#ffecc0" />
          <circle cx={b.x} cy={b.y} r="0.26" fill="#6e4a1d" />
        </g>
      ))}
    </g>
  );
}

export function Board({
  snakeTiles,
  revealed,
  position,
  tileFactor,
  highlightTile,
  dangerTile,
  medallion,
  className,
}: {
  /** 0-based indices of the tiles hiding a snake. */
  snakeTiles: number[] | null;
  /** Show the hidden snake layout (round over). */
  revealed: boolean;
  /** Absolute walk position: 0 = start, 1..11 = a tile, 12+ wraps. */
  position: number;
  tileFactor: (tile: number) => number;
  highlightTile?: number | null;
  dangerTile?: number | null;
  /** Live readout drawn in the middle of the board. */
  medallion?: React.ReactNode;
  className?: string;
}) {
  const here = position === 0 ? null : ((position - 1) % TILES) + 1;

  // A snake runs from the tile that bites backwards two tiles, drawn at a
  // radius that keeps it clear of both the tile squares and the medallion.
  const snakes = useMemo(() => {
    if (!revealed || !snakeTiles) return [];
    return snakeTiles.map((idx, n) => {
      const bite = idx + 1;
      const headAngle = START_ANGLE + ((bite - 1) * 360) / TILES;
      const tailAngle = headAngle - (2 * 360) / TILES;
      return {
        n,
        head: polar(SNAKE_R, headAngle),
        tail: polar(SNAKE_R, tailAngle),
      };
    });
  }, [revealed, snakeTiles]);

  const ladders = useMemo(
    () =>
      [2, 6, 9].map((t) => {
        const a = START_ANGLE + ((t - 1) * 360) / TILES;
        return { t, from: polar(31, a), to: polar(15.5, a) };
      }),
    [],
  );

  const snakeSet = new Set((snakeTiles ?? []).map((i) => i + 1));
  const token = position === 0 ? { x: 12.5, y: 30 } : tileSpot(here ?? 1);
  const startSpot = polar(42.5, START_ANGLE - 0.5 * (360 / TILES));

  return (
    <div className={cn("relative w-full select-none", className)}>
      <svg
        viewBox={`0 0 ${UNIT} ${UNIT}`}
        className="block w-full"
        role="img"
        aria-label={`Snakes and ladders board — eleven tiles, token ${here ? `on tile ${here}` : "at the start"}`}
      >
        <defs>
          <radialGradient id="sb-felt" cx="0.5" cy="0.44" r="0.84">
            <stop offset="0%" stopColor="#1c6250" />
            <stop offset="46%" stopColor="#125038" />
            <stop offset="100%" stopColor="#0b3324" />
          </radialGradient>
          <pattern id="sb-grain" width="2.5" height="2.5" patternUnits="userSpaceOnUse">
            <circle cx="0.5" cy="0.6" r="0.13" fill="#ffffff" opacity="0.045" />
            <circle cx="1.8" cy="1.7" r="0.11" fill="#000000" opacity="0.12" />
          </pattern>
          <linearGradient id="sb-tile" x1="0" y1="0" x2="0.25" y2="1">
            <stop offset="0%" stopColor="#18543a" />
            <stop offset="100%" stopColor="#123f2b" />
          </linearGradient>
          <linearGradient id="sb-tile-hot" x1="0" y1="0" x2="0.2" y2="1">
            <stop offset="0%" stopColor="#ffe4a0" />
            <stop offset="100%" stopColor="#2fdf7a" />
          </linearGradient>
          <linearGradient id="sb-tile-dead" x1="0" y1="0" x2="0.2" y2="1">
            <stop offset="0%" stopColor="#8f2f2f" />
            <stop offset="100%" stopColor="#4d1717" />
          </linearGradient>
          <radialGradient id="sb-medal" cx="0.5" cy="0.4" r="0.8">
            <stop offset="0%" stopColor="#0d3727" />
            <stop offset="100%" stopColor="#072117" />
          </radialGradient>
          <filter id="sb-drop" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0.22" dy="0.38" stdDeviation="0.34" floodColor="#000" floodOpacity="0.62" />
          </filter>
          <filter id="sb-token" x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation="1.05" result="bl" />
            <feMerge>
              <feMergeNode in="bl" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* cloth */}
        <rect x="0" y="0" width={UNIT} height={UNIT} rx="2" fill="url(#sb-felt)" />
        <rect x="0" y="0" width={UNIT} height={UNIT} rx="2" fill="url(#sb-grain)" />

        {/* printed rules border */}
        <rect x="3" y="3" width={UNIT - 6} height={UNIT - 6} rx="1.6" fill="none" stroke="#3f8f6b" strokeOpacity="0.28" strokeWidth="0.28" />
        <rect x="4.3" y="4.3" width={UNIT - 8.6} height={UNIT - 8.6} rx="1.2" fill="none" stroke="#3f8f6b" strokeOpacity="0.13" strokeWidth="0.18" />

        {/* the worn track */}
        <circle cx={CX} cy={CY} r={R} fill="none" stroke="#f5f5f4" strokeOpacity="0.055" strokeWidth="5.2" />

        {/* ladders inside the ring, pointing at the medallion */}
        {ladders.map((l) => (
          <Ladder key={`lad-${l.t}`} from={l.from} to={l.to} />
        ))}

        {/* snakes */}
        {snakes.map((s) => (
          <Snake key={`snk-${s.n}`} from={s.head} to={s.tail} unit={UNIT} variant={s.n} />
        ))}

        {/* medallion */}
        <circle cx={CX} cy={CY} r={MEDAL_R} fill="url(#sb-medal)" stroke="#6ee7b7" strokeOpacity="0.34" strokeWidth="0.42" />
        <circle cx={CX} cy={CY} r={MEDAL_R * 0.9} fill="none" stroke="#6ee7b7" strokeOpacity="0.14" strokeWidth="0.2" />
        {[0, 45, 90, 135].map((a) => {
          const p1 = polar(MEDAL_R * 0.82, a);
          const p2 = polar(MEDAL_R * 0.82, a + 180);
          return <line key={a} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#7dd3a8" strokeOpacity="0.07" strokeWidth="0.26" />;
        })}

        {/* tiles */}
        {Array.from({ length: TILES }, (_, i) => {
          const t = i + 1;
          const s = tileSpot(t);
          const isSnake = revealed && snakeSet.has(t);
          const isHere = here === t;
          const isDanger = dangerTile === t;
          const fill = isDanger ? "url(#sb-tile-dead)" : isHere ? "url(#sb-tile-hot)" : "url(#sb-tile)";
          return (
            <g key={t} filter="url(#sb-drop)">
              <rect
                x={s.x - TILE_R}
                y={s.y - TILE_R}
                width={TILE_R * 2}
                height={TILE_R * 2}
                rx="1.5"
                fill={fill}
                stroke={isHere ? "#fff8dd" : isSnake ? "#fca5a5" : "#6ee7b7"}
                strokeOpacity={isHere ? 1 : isSnake ? 0.7 : 0.3}
                strokeWidth={isHere ? 0.62 : 0.34}
              />
              <rect
                x={s.x - TILE_R + 0.42}
                y={s.y - TILE_R + 0.42}
                width={TILE_R * 2 - 0.84}
                height={TILE_R * 2 - 0.84}
                rx="1.2"
                fill="none"
                stroke="#ffffff"
                strokeOpacity={isHere ? 0.28 : 0.075}
                strokeWidth="0.18"
              />
              <text
                x={s.x}
                y={s.y - 1.35}
                textAnchor="middle"
                fontSize="3.45"
                fontWeight="800"
                fill={isHere ? "#231705" : "#eefff8"}
                fillOpacity={isHere ? 1 : 0.72}
                fontFamily="ui-monospace, monospace"
              >
                {t}
              </text>
              <text
                x={s.x}
                y={s.y + 3.35}
                textAnchor="middle"
                fontSize="2.35"
                fontWeight="800"
                fill={isHere ? "#3d2909" : "#fde68a"}
                fillOpacity={isHere ? 0.95 : 0.88}
                fontFamily="ui-monospace, monospace"
              >
                ×{tileFactor(t).toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* start marker sits just before tile 1 on the ring */}
        <text
          x={startSpot.x}
          y={startSpot.y}
          textAnchor="middle"
          fontSize="1.9"
          letterSpacing="0.18"
          fill="#a7f3d0"
          fillOpacity="0.42"
          fontFamily="ui-monospace, monospace"
        >
          START
        </text>

        {/* the token */}
        <g transform={`translate(${token.x} ${token.y})`} filter="url(#sb-token)">
          <ellipse cx="0" cy="1.4" rx="2.05" ry="0.7" fill="#000" opacity="0.5" />
          <circle r="2.0" fill="#f5c24b" stroke="#fffbe8" strokeWidth="0.4" />
          <circle r="0.74" fill="#fffbe8" opacity="0.95" />
        </g>
      </svg>

      {/* the live readout sits above the SVG so it can use real type and motion */}
      {medallion ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex w-[36%] flex-col items-center justify-center text-center">{medallion}</div>
        </div>
      ) : null}
    </div>
  );
}
