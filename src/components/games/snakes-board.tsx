"use client";

/**
 * The board: a printed numbered board, laid out as a boustrophedon (snaking) path.
 *
 * CHANGED (item 6): this used to be an eleven-tile *ring* — pretty, but it read as a dial
 * rather than a board game, and nothing on it was numbered. It is now the shape every snakes
 * board actually has: rows of numbered squares that reverse direction each row, with the path
 * visibly running left→right, right→left, left→right. The token walks the squares, the snakes
 * sit between the square that bites and the square two back, and the ladders are drawn between
 * the three paying squares.
 *
 * The rules are unchanged — eleven squares plus a START square, two dice, five throws, one
 * snake bite ends the round — so this is a redraw, not a new game.
 *
 * Everything is positioned in one 0..100 space that both the DOM squares and the SVG overlay
 * share, so a snake always lands exactly on its square at any board size.
 */

import { Snake, type Pt } from "@/lib/table-art";
import { cn } from "@/lib/utils";

/** Squares 0 (start) .. 11. */
const TILES = 11;
const START = 0;

/** Grid geometry in the shared 0..100 space. */
const CELL_W = 22;
const CELL_H = 20;
const COL_GAP = 2;
const ROW_GAP = 3;
const GRID_TOP = 4;
/** Rows of the path, each four squares wide. */
const ROWS = 3;
const COLS = 4;

/** Square 0 is the START square; 1..11 are the played squares. */
function cellSlot(cell: number): { col: number; row: number } {
  const row = Math.floor(cell / COLS);
  const inRow = cell % COLS;
  // boustrophedon: odd rows run right → left, exactly like a real board
  const col = row % 2 === 0 ? inRow : COLS - 1 - inRow;
  return { col, row: Math.min(ROWS - 1, row) };
}

function cellPoint(cell: number): Pt {
  const { col, row } = cellSlot(cell);
  return {
    x: 1 + col * (CELL_W + COL_GAP) + CELL_W / 2,
    y: GRID_TOP + row * (CELL_H + ROW_GAP) + CELL_H / 2,
  };
}

/** Wooden ladder: two rails plus rungs, thin enough to read at board scale. */
function Ladder({ from, to }: { from: Pt; to: Pt }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = (-dy / len) * 0.9;
  const py = (dx / len) * 0.9;
  const rungs = Array.from({ length: 6 }, (_, k) => {
    const t = 0.12 + (0.76 * k) / 5;
    const mx = from.x + dx * t;
    const my = from.y + dy * t;
    return { x1: mx + px, y1: my + py, x2: mx - px, y2: my - py };
  });
  return (
    <g pointerEvents="none">
      {[1, -1].map((s) => (
        <line
          key={`rail${s}`}
          x1={from.x + px * s}
          y1={from.y + py * s}
          x2={to.x + px * s}
          y2={to.y + py * s}
          stroke="#9e6d2b"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      ))}
      {[1, -1].map((s) => (
        <line
          key={`lit${s}`}
          x1={from.x + px * s - 0.4}
          y1={from.y + py * s - 0.4}
          x2={to.x + px * s - 0.4}
          y2={to.y + py * s - 0.4}
          stroke="#e7bb70"
          strokeOpacity="0.7"
          strokeWidth="0.45"
          strokeLinecap="round"
        />
      ))}
      {rungs.map((r, i) => (
        <line key={`r${i}`} {...r} stroke="#c08b44" strokeWidth="0.8" strokeLinecap="round" />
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
  /** Live readout drawn under the grid. */
  medallion?: React.ReactNode;
  className?: string;
}) {
  const here = position === 0 ? null : ((position - 1) % TILES) + 1;
  const snakeSet = new Set((snakeTiles ?? []).map((i) => i + 1));

  // A snake runs from the square that bites back two squares along the path.
  const snakes = (snakeTiles ?? []).map((idx, n) => {
    const bite = idx + 1;
    const from = cellPoint(bite);
    const back = bite - 2 >= 1 ? bite - 2 : TILES;
    return { n, bite, from, to: cellPoint(back) };
  });

  const tokenPoint = position === 0 ? cellPoint(START) : cellPoint(here ?? 1);

  return (
    <div className={cn("relative w-full select-none", className)}>
      {/* the printed board */}
      <div
        className="relative w-full overflow-hidden rounded-[0.8rem]"
        style={{
          aspectRatio: "1 / 1",
          background: "radial-gradient(ellipse at 50% 42%, #1c6250 0%, #125038 48%, #0b3324 100%)",
          boxShadow: "inset 0 0 40px rgba(0,0,0,0.55)",
        }}
      >
        {/* cloth grain */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.5]"
          style={{
            backgroundImage:
              "radial-gradient(rgba(255,255,255,0.055) 0.5px, transparent 0.6px), radial-gradient(rgba(0,0,0,0.16) 0.5px, transparent 0.6px)",
            backgroundSize: "7px 7px, 9px 9px",
            backgroundPosition: "0 0, 3px 4px",
          }}
        />

        {/* scissors + ladders + snakes live on one overlay so they share the 0..100 space */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden
        >
          {/* ladders between the three paying squares */}
          {[2, 6, 9].map((t) => (
            <Ladder key={`lad${t}`} from={cellPoint(t)} to={cellPoint(Math.min(TILES, t + 2))} />
          ))}
          {revealed &&
            snakes.map((s) => (
              <Snake key={`sn${s.n}`} from={s.from} to={s.to} unit={100} variant={s.n} />
            ))}
        </svg>

        {/* the squares */}
        {Array.from({ length: TILES + 1 }, (_, cell) => {
          const { col, row } = cellSlot(cell);
          const isStart = cell === START;
          const mine = highlightTile === cell;
          const danger = dangerTile === cell;
          const dead = revealed && snakeSet.has(cell);
          return (
            <div
              key={cell}
              className={cn(
                "absolute grid place-items-center rounded-[0.35rem] border text-center transition-colors duration-300",
                isStart
                  ? "border-amber-200/50 bg-amber-300/15 text-amber-100"
                  : dead
                    ? "border-rose-300/60 bg-rose-900/60 text-rose-100"
                    : mine
                      ? "border-emerald-300/80 bg-emerald-500/30 text-emerald-50"
                      : danger
                        ? "border-rose-400/80 bg-rose-600/40 text-rose-50"
                        : "border-white/12 bg-black/25 text-white/60",
              )}
              style={{
                left: `${1 + col * (CELL_W + COL_GAP)}%`,
                top: `${GRID_TOP + row * (CELL_H + ROW_GAP)}%`,
                width: `${CELL_W}%`,
                height: `${CELL_H}%`,
                boxShadow: mine ? "0 0 18px -4px rgba(52,211,153,0.75)" : undefined,
              }}
            >
              <span className="font-display text-[clamp(9px,2.4vw,14px)] font-black leading-none">
                {isStart ? "START" : cell}
              </span>
              {!isStart && (
                <span className="mt-0.5 font-mono text-[clamp(7px,1.7vw,10px)] font-bold leading-none text-gold/80">
                  ×{tileFactor(cell).toFixed(2)}
                </span>
              )}
            </div>
          );
        })}

        {/* the token */}
        <div
          aria-hidden
          data-snakes-token
          className="pointer-events-none absolute z-10 transition-[left,top] duration-[420ms] ease-out"
          style={{
            left: `${tokenPoint.x}%`,
            top: `${tokenPoint.y}%`,
            width: `${CELL_W * 0.46}%`,
            height: `${CELL_W * 0.46}%`,
            transform: "translate(-50%, -88%)",
          }}
        >
          <div className="relative h-full w-full">
            <span className="absolute inset-x-[18%] -bottom-1 h-[28%] rounded-[50%] bg-black/55 blur-[2px]" />
            <span
              className="absolute inset-0 rounded-full border border-[#7a4f12]"
              style={{
                background: "radial-gradient(circle at 34% 28%, #ffe9a8 0%, #f5c24b 42%, #b57d15 100%)",
                boxShadow: "0 3px 8px rgba(0,0,0,0.55), inset 0 -2px 4px rgba(0,0,0,0.35)",
              }}
            />
            <span className="absolute left-[26%] top-[20%] h-[24%] w-[24%] rounded-full bg-white/70 blur-[0.5px]" />
          </div>
        </div>

        {/* the medallion sits under the grid, on the same cloth */}
        {medallion && (
          <div className="absolute inset-x-0 bottom-1 flex justify-center">
            <div className="rounded-xl border border-white/10 bg-black/35 px-4 py-1.5 backdrop-blur-[2px]">
              {medallion}
            </div>
          </div>
        )}
      </div>

      <p className="sr-only">
        Snakes board — {TILES} numbered squares, token {here ? `on square ${here}` : "at the start"}
      </p>
    </div>
  );
}
