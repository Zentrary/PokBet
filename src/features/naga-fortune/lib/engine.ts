/**
 * Naga Fortune — pure game engine.
 *
 * `resolveSpin()` owns every random decision of a round: the five reel stops, wild multipliers,
 * the tumble loop, free-spin awards, the Naga's Blessing wild drop and the pearl jackpot roll.
 * It is deterministic for a given `rng`, free of DOM/browser access, and is the exact code the
 * Monte Carlo harness exercises — so the RTP that is measured is the RTP that ships.
 *
 * Coordinates are [reel][row]: reel 0 is the leftmost column, row 0 is the top.
 */

import {
  CASCADE_LADDER,
  BLESSING_CHANCE,
  FREE_LADDER_CAP,
  GRID_COLS,
  GRID_ROWS,
  JACKPOTS,
  JACKPOT_CHANCE,
  JACKPOT_WEIGHTS,
  MAX_CASCADES,
  MAX_WIN_X,
  MIN_WAY_REELS,
  SCATTER_PAY,
  SCATTER_TRIGGER,
  SYMBOLS,
  WAY_DIVISOR,
  PAYING_SYMBOLS,
  freeSpinsFor,
  weightTable,
  wayPay,
  type JackpotKey,
  type PayingId,
  type SymbolId,
  type WildMultiplier,
} from "./math-model";

export type Random = () => number;

export interface Cell {
  symbol: SymbolId;
  /** 0 for non-wilds; wilds carry 2 / 3 / 5. */
  mult: WildMultiplier | 0;
}

export type Grid = Cell[][];

export interface WayWin {
  symbol: PayingId;
  /** Cells that form the way, [reel, row]; wilds included at the position they occupy. */
  cells: [number, number][];
  /** Number of matching rows per reel, multiplied together. */
  ways: number;
  /** Reels covered (3, 4 or 5). */
  reels: number;
  /** Highest wild multiplier used inside this way (1 when no wild is involved). */
  wildMult: number;
  /** Credits paid for this symbol group before the cascade/free-spin multiplier. */
  base: number;
  /** Credits actually paid (base × wild × stage multiplier). */
  amount: number;
}

export interface Frame {
  /** Board as it stands when this frame is evaluated. */
  grid: Grid;
  wins: WayWin[];
  /** Cells removed after this frame (empty on the final frame). */
  removed: [number, number][];
  /** Stage multiplier applied to this frame. */
  multiplier: number;
  /** Credits paid in this frame. */
  win: number;
  scatterCount: number;
}

export interface Blessing {
  cells: [number, number][];
}

export interface SpinOutcome {
  /** Frames in playback order; frame 0 is the landed board. */
  frames: Frame[];
  /** Board left on screen at the end of the round. */
  finalGrid: Grid;
  totalWin: number;
  scatterCount: number;
  freeSpinsAwarded: number;
  jackpot: JackpotKey | null;
  jackpotWin: number;
  blessing: Blessing | null;
  /** Highest stage multiplier reached during the round. */
  topMultiplier: number;
  capped: boolean;
}

export interface SpinOptions {
  bet: number;
  ante?: boolean;
  rng: Random;
  /** Resolve as a free spin: no scatter award, ladder carried in and out. */
  freeSpin?: boolean;
  /** Persistent free-spin ladder entering this free spin. */
  ladder?: number;
  /** Simulator switch — turning it off keeps the monte carlo honest about the base game. */
  jackpot?: boolean;
  blessing?: boolean;
}

export interface SpinResolution {
  outcome: SpinOutcome;
  /** Ladder value to carry into the next free spin. */
  ladderOut: number;
}

/** Deterministic 32-bit PRNG (mulberry32) — used by tests and the simulator. */
export function createRng(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(items: { symbol: T; weight: number }[], rng: Random): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll <= 0) return item.symbol;
  }
  return items[items.length - 1].symbol;
}

export function rollWildMultiplier(rng: Random): WildMultiplier {
  const roll = rng();
  if (roll < 0.12) return 5;
  if (roll < 0.4) return 3;
  return 2;
}

export function makeCell(symbol: SymbolId, mult: WildMultiplier | 0 = 0): Cell {
  return { symbol, mult: symbol === "WILD" ? mult || 2 : 0 };
}

/** Draws one full board with the per-reel weight tables. */
export function drawGrid(rng: Random, ante = false): Grid {
  const grid: Grid = [];
  for (let reel = 0; reel < GRID_COLS; reel += 1) {
    const table = weightTable(reel, ante);
    const column: Cell[] = [];
    for (let row = 0; row < GRID_ROWS; row += 1) {
      const symbol = pickWeighted(table, rng);
      column.push(makeCell(symbol, symbol === "WILD" ? rollWildMultiplier(rng) : 0));
    }
    grid.push(column);
  }
  return grid;
}

export function countScatters(grid: Grid): number {
  let count = 0;
  for (const column of grid) for (const cell of column) if (cell.symbol === "PEARL") count += 1;
  return count;
}

/**
 * 243-ways evaluation.
 *
 * For each paying symbol, walk the reels from reel 0. A reel matches when at least one position
 * holds the symbol or a wild. The walk stops at the first reel with no match; anything shorter
 * than three reels pays nothing. A way is worth `wayPay(symbol, reels) × ways × bet / 20`, and
 * every way carries the highest wild multiplier it steps on (a wild never both pays as itself and
 * substitutes — it only substitutes).
 */
export function evaluateWays(
  grid: Grid,
  bet: number,
  stageMultiplier = 1,
): WayWin[] {
  const wins: WayWin[] = [];
  const perWay = bet / WAY_DIVISOR;

  for (const symbol of PAYING_SYMBOLS) {
    const rowsPerReel: { rows: number[]; mult: number }[] = [];
    let dead = false;

    for (let reel = 0; reel < GRID_COLS && !dead; reel += 1) {
      const rows: number[] = [];
      let bestMult = 1;
      for (let row = 0; row < GRID_ROWS; row += 1) {
        const cell = grid[reel][row];
        if (cell.symbol === symbol) rows.push(row);
        else if (cell.symbol === "WILD") {
          rows.push(row);
          bestMult = Math.max(bestMult, cell.mult || 1);
        }
      }
      if (rows.length === 0) dead = true;
      else rowsPerReel.push({ rows, mult: bestMult });
    }

    if (rowsPerReel.length < MIN_WAY_REELS) continue;

    const ways = rowsPerReel.reduce((product, reel) => product * reel.rows.length, 1);
    const base = wayPay(symbol, rowsPerReel.length) * ways * perWay;
    if (base <= 0) continue;

    const wildMult = rowsPerReel.reduce((best, reel) => Math.max(best, reel.mult), 1);
    // A wild multiplier is applied once per way group, not once per wild cell.
    const amount = base * wildMult * stageMultiplier;

    const cells: [number, number][] = [];
    rowsPerReel.forEach((reel, index) => {
      for (const row of reel.rows) cells.push([index, row]);
    });

    wins.push({
      symbol,
      cells,
      ways,
      reels: rowsPerReel.length,
      wildMult,
      base,
      amount,
    });
  }

  return wins;
}

/** Removes the winning cells and lets the board fall; new symbols enter from the top. */
export function dropCells(grid: Grid, removed: [number, number][], rng: Random, ante = false): Grid {
  const doomed = new Set(removed.map(([reel, row]) => `${reel}:${row}`));
  const next: Grid = [];
  for (let reel = 0; reel < GRID_COLS; reel += 1) {
    const survivors: Cell[] = [];
    for (let row = 0; row < GRID_ROWS; row += 1) {
      if (!doomed.has(`${reel}:${row}`)) survivors.push(grid[reel][row]);
    }
    const table = weightTable(reel, ante);
    const column: Cell[] = [];
    const entering = GRID_ROWS - survivors.length;
    for (let i = 0; i < entering; i += 1) {
      const symbol = pickWeighted(table, rng);
      column.push(makeCell(symbol, symbol === "WILD" ? rollWildMultiplier(rng) : 0));
    }
    next.push([...column, ...survivors]);
  }
  return next;
}

function awardJackpot(rng: Random, bet: number): { key: JackpotKey; win: number } {
  const entries = (Object.keys(JACKPOT_WEIGHTS) as JackpotKey[]).map((key) => ({
    symbol: key,
    weight: JACKPOT_WEIGHTS[key],
  }));
  const key = pickWeighted(entries, rng);
  return { key, win: Math.round(JACKPOTS[key].seedX * bet) };
}

function injectBlessing(grid: Grid, rng: Random): { grid: Grid; cells: [number, number][] } {
  const next = grid.map((column) => column.slice());
  const count = 2 + Math.floor(rng() * 2); // 2–3 wilds
  const cells: [number, number][] = [];
  let guard = 0;
  while (cells.length < count && guard < 40) {
    guard += 1;
    const reel = Math.floor(rng() * GRID_COLS);
    const row = Math.floor(rng() * GRID_ROWS);
    if (next[reel][row].symbol === "PEARL") continue;
    if (cells.some(([r, c]) => r === reel && c === row)) continue;
    next[reel][row] = { symbol: "WILD", mult: rollWildMultiplier(rng) };
    cells.push([reel, row]);
  }
  return { grid: next, cells };
}

/**
 * Resolves one spin end-to-end.
 *
 * The loop is bounded (`MAX_CASCADES`) and the payout is capped at `MAX_WIN_X × bet`, so a single
 * round can never stall the reel timeline or mint an unbounded amount of currency.
 */
export function resolveSpin(options: SpinOptions): SpinResolution {
  const { bet, rng } = options;
  const ante = options.ante ?? false;
  const freeSpin = options.freeSpin ?? false;
  const earningJackpots = options.jackpot ?? true;
  const allowBlessing = (options.blessing ?? true) && !freeSpin;

  let grid = drawGrid(rng, ante);
  let blessing: Blessing | null = null;

  if (allowBlessing && rng() < BLESSING_CHANCE) {
    const injected = injectBlessing(grid, rng);
    grid = injected.grid;
    blessing = { cells: injected.cells };
  }

  const scatterCount = countScatters(grid);
  const freeSpinsAwarded = freeSpin ? 0 : freeSpinsFor(scatterCount);

  let ladder = options.ladder ?? 1;
  const frames: Frame[] = [];
  let totalWin = 0;
  let topMultiplier = 1;
  let capped = false;

  for (let step = 0; step <= MAX_CASCADES; step += 1) {
    const stageMultiplier = freeSpin
      ? Math.min(FREE_LADDER_CAP, ladder)
      : CASCADE_LADDER[Math.min(step, CASCADE_LADDER.length - 1)];

    const raw = evaluateWays(grid, bet, stageMultiplier);
    const remaining = Math.max(0, MAX_WIN_X * bet - totalWin);
    let frameWin = raw.reduce((sum, win) => sum + win.amount, 0);

    if (frameWin > remaining) {
      const factor = remaining / frameWin;
      raw.forEach((win) => {
        win.amount *= factor;
      });
      frameWin = remaining;
      capped = true;
    }

    const wins = raw.filter((win) => win.amount > 0.0001);
    const removed: [number, number][] =
      wins.length === 0 ? [] : wins.flatMap((win) => win.cells);

    frames.push({
      grid,
      wins,
      removed: wins.length === 0 ? [] : removed,
      multiplier: stageMultiplier,
      win: frameWin,
      scatterCount: countScatters(grid),
    });

    totalWin += frameWin;
    topMultiplier = Math.max(topMultiplier, stageMultiplier);

    if (wins.length === 0 || capped || step === MAX_CASCADES) break;

    // The ladder advances on every paying tumble; free spins also gain ground between spins.
    if (freeSpin) ladder = Math.min(FREE_LADDER_CAP, ladder + 1);

    grid = dropCells(grid, removed, rng, ante);
  }

  // A free spin ends at +2 on the persistent ladder, so the session builds to a real crescendo.
  if (freeSpin) ladder = Math.min(FREE_LADDER_CAP, ladder + 2);

  // Scatter pays are awarded once, from the landed board, in multiples of the stake.
  if (!freeSpin && scatterCount >= SCATTER_TRIGGER) {
    totalWin += (SCATTER_PAY[Math.min(scatterCount, 5)] ?? 0) * bet;
  }

  let jackpot: JackpotKey | null = null;
  let jackpotWin = 0;
  if (earningJackpots && rng() < JACKPOT_CHANCE) {
    const award = awardJackpot(rng, bet);
    jackpot = award.key;
    jackpotWin = award.win;
    totalWin += award.win;
  }

  const finalFrame = frames[frames.length - 1];
  const finalGrid = finalFrame.grid;

  return {
    outcome: {
      frames,
      finalGrid,
      totalWin,
      scatterCount,
      freeSpinsAwarded,
      jackpot,
      jackpotWin,
      blessing,
      topMultiplier,
      capped,
    },
    ladderOut: ladder,
  };
}

/** Adds a retrigger award on top of the remaining free spins. */
export function retriggerAward(scatters: number): number {
  if (scatters < SCATTER_TRIGGER) return 0;
  return 5 + Math.max(0, scatters - 3) * 2;
}

/** The engine is client-authoritative in demo mode; the RTP harness asserts these invariants. */
export function selfTest(): string[] {
  const problems: string[] = [];
  const empty: Grid = Array.from({ length: GRID_COLS }, () =>
    Array.from({ length: GRID_ROWS }, () => makeCell("GEM")),
  );
  const wins = evaluateWays(empty, 20, 1);
  if (!wins.length) problems.push("a full board of one symbol must pay");
  if (wins[0] && wins[0].ways !== 3 ** GRID_COLS) problems.push("243-way count is wrong");

  const rng = createRng(7);
  for (let i = 0; i < 200; i += 1) {
    const { outcome } = resolveSpin({ bet: 10, rng, jackpot: false, blessing: false });
    if (!Number.isFinite(outcome.totalWin) || outcome.totalWin < 0) problems.push("bad payout");
    if (outcome.scatterCount > GRID_COLS * GRID_ROWS) problems.push("bad scatter count");
    const accounted = outcome.frames.reduce((sum, frame) => sum + frame.win, 0);
    const scatterPaid =
      outcome.scatterCount >= 3
        ? (SCATTER_PAY[Math.min(outcome.scatterCount, 5)] ?? 0) * 10
        : 0;
    const freePaid = outcome.freeSpinsAwarded > 0 ? 0 : 0;
    if (Math.abs(accounted - (outcome.totalWin - outcome.jackpotWin - scatterPaid - freePaid)) > 0.02) {
      problems.push("frame wins do not add up to the round win");
      break;
    }
  }
  return problems;
}

export const SYMBOL_LOOKUP = SYMBOLS;
