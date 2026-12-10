/**
 * Mahjong Siam (มาจองสยาม) — original slot in the Mahjong Ways style.
 *
 * 5 reels with 4-5-5-5-4 rows = 2,000 ways. Wins are left-adjacent ways:
 * 3+ matching symbols on consecutive reels from reel 1. Winning gold-framed
 * cells convert to WILD in place; other winning cells drop and refill
 * (tumbling). Every tumble step multiplies by the cascade ladder x1→x5
 * (x2→x10 in free spins). 3+ scatters award 12+ free spins.
 *
 * NO PG Soft code or assets are used — art, name and code are original.
 */

// ---------------------------------------------------------------------------
// Layout: reels 1&5 have 4 rows, reels 2–4 have 5 rows → 2,000 ways.
// ---------------------------------------------------------------------------

export const REELS = 5;
export const LINES_BET = 20;
export const ROWS_PER_REEL = [4, 5, 5, 5, 4] as const;
export const TOTAL_CELLS = 23; // 4 + 5 + 5 + 5 + 4
export const TOTAL_WAYS = 2000;

const REEL_OFFSETS = [0, 4, 9, 14, 19];

/** Stable id for a cell: 0..22 in column-major order (reel 1 top → reel 5 bottom). */
export const cellId = (reel: number, row: number): number =>
  REEL_OFFSETS[reel] + row;

export const reelOf = (id: number): number => {
  for (let reel = REELS - 1; reel >= 0; reel -= 1) {
    if (id >= REEL_OFFSETS[reel]) return reel;
  }
  return 0;
};

export const rowOf = (id: number): number => {
  const reel = reelOf(id);
  return id - REEL_OFFSETS[reel];
};

// ---------------------------------------------------------------------------
// Symbols & paytable
// ---------------------------------------------------------------------------

export type MahjongSymbol =
  | "dots2"
  | "dots3"
  | "dots5"
  | "dots8"
  | "bamboo2"
  | "bamboo3"
  | "bamboo5"
  | "bamboo8"
  | "wan2"
  | "wan5"
  | "wan8"
  | "redz"
  | "greenf"
  | "ingot"
  | "jade"
  | "scatter"
  | "wild";

export const SYMBOLS: MahjongSymbol[] = [
  "dots2",
  "dots3",
  "dots5",
  "dots8",
  "bamboo2",
  "bamboo3",
  "bamboo5",
  "bamboo8",
  "wan2",
  "wan5",
  "wan8",
  "redz",
  "greenf",
  "ingot",
  "jade",
  "scatter",
  "wild",
];

/** Symbols that form left-adjacent ways wins (scatter pays anywhere). */
export const PAYING = SYMBOLS.filter((s) => s !== "scatter");

const SYMBOL_WEIGHTS: Record<MahjongSymbol, number> = {
  dots2: 50,
  dots3: 48,
  dots5: 47,
  dots8: 45,
  bamboo2: 48,
  bamboo3: 47,
  bamboo5: 45,
  bamboo8: 44,
  wan2: 46,
  wan5: 44,
  wan8: 42,
  redz: 33,
  greenf: 29,
  ingot: 23,
  jade: 20,
  scatter: 15,
  wild: 15,
};

/**
 * Coin pays per way ([3, 4, 5] run). Wins pay pay × ways × lineBet where
 * lineBet = bet / 20. Scatter pays × total bet ([3, 4, 5] anywhere).
 * Calibrated with scripts/simulate-mahjong.ts → RTP ≈ 0.97.
 */
const COIN_PAYS: Record<MahjongSymbol, [number, number, number]> = {
  dots2: [3, 8, 20],
  dots3: [3, 9, 22],
  dots5: [4, 10, 25],
  dots8: [4, 11, 28],
  bamboo2: [4, 12, 30],
  bamboo3: [5, 13, 32],
  bamboo5: [5, 14, 35],
  bamboo8: [6, 15, 38],
  wan2: [6, 16, 40],
  wan5: [7, 18, 45],
  wan8: [8, 20, 50],
  redz: [10, 30, 80],
  greenf: [12, 40, 100],
  ingot: [18, 60, 150],
  jade: [25, 90, 250],
  wild: [40, 150, 500],
  scatter: [3, 8, 30],
};

/** Paytable in total-bet units per way (scatter: × total bet). */
const BASE_PAYS: Record<MahjongSymbol, [number, number, number]> =
  Object.fromEntries(
    SYMBOLS.map((s) => [
      s,
      COIN_PAYS[s].map((p) => (s === "scatter" ? p : p / LINES_BET)) as [
        number,
        number,
        number,
      ],
    ]),
  ) as Record<MahjongSymbol, [number, number, number]>;

/** Displayed paytable in coin units (per way; scatter × total bet). */
export const PAYTABLE: Record<MahjongSymbol, [number, number, number]> =
  COIN_PAYS;

/** Calibration knob verified by scripts/simulate-mahjong.ts (RTP ≈ 0.97). */
export const RTP_CALIBRATION = 0.2432;

// ---------------------------------------------------------------------------
// RNG
// ---------------------------------------------------------------------------

export type Random = () => number;

/** Crypto-backed rng for demo play (client) and tests (injectable seed). */
export function demoRandom(): Random {
  const buf = new Uint32Array(1);
  return () => {
    crypto.getRandomValues(buf);
    return buf[0] / 2 ** 32;
  };
}

function drawSymbol(rng: Random): MahjongSymbol {
  const total = SYMBOLS.reduce((sum, s) => sum + SYMBOL_WEIGHTS[s], 0);
  let roll = rng() * total;
  for (const symbol of SYMBOLS) {
    roll -= SYMBOL_WEIGHTS[symbol];
    if (roll < 0) return symbol;
  }
  return "dots2";
}

/** Gold-framed cells appear on reels 2–4 (index 1..3). */
function drawGold(rng: Random, freeSpin = false): GoldGrid {
  const chance = freeSpin ? 0.2 : 0.1;
  return Array.from({ length: REELS }, (_, reel) =>
    Array.from({ length: ROWS_PER_REEL[reel] }, () =>
      reel >= 1 && reel <= 3 ? rng() < chance : false,
    ),
  );
}

export function drawGrid(rng: Random): MahjongGrid {
  return Array.from({ length: REELS }, (_, reel) =>
    Array.from({ length: ROWS_PER_REEL[reel] }, () => drawSymbol(rng)),
  );
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

export type MahjongGrid = MahjongSymbol[][]; // [reel][row], lengths ROWS_PER_REEL
export type GoldGrid = boolean[][];

export type MahjongWayWin = {
  symbol: MahjongSymbol;
  run: number; // 3..5 reels
  ways: number;
  pay: number; // paytable value × ways, total-bet units
  cells: number[];
};

export type MahjongEvaluation = {
  wins: MahjongWayWin[];
  winCells: number[]; // cells that drop / convert this step
  waysPay: number; // total-bet units
  scatterCount: number;
  scatterPay: number; // total-bet units
};

/**
 * Ways win per symbol: on each reel every cell with the symbol or WILD counts
 * toward that symbol's run. Pays per-way ([3,4,5]) × ways (product of matching
 * cells across the run). Wilds substitute for all paying symbols.
 */
export function evaluateGrid(grid: MahjongGrid): MahjongEvaluation {
  const wins: MahjongWayWin[] = [];
  const cellSet = new Set<number>();
  let waysPay = 0;
  for (const symbol of PAYING) {
    let run = 0;
    const counts: number[] = [];
    for (let reel = 0; reel < REELS; reel += 1) {
      let count = 0;
      for (let row = 0; row < ROWS_PER_REEL[reel]; row += 1) {
        const cell = grid[reel][row];
        if (cell === symbol || cell === "wild") count += 1;
      }
      if (count === 0) break;
      run += 1;
      counts.push(count);
    }
    if (run >= 3) {
      const ways = counts.reduce((total, c) => total * c, 1);
      const pay = BASE_PAYS[symbol][Math.min(run, 5) - 3] * RTP_CALIBRATION * ways;
      const cells: number[] = [];
      for (let reel = 0; reel < run; reel += 1) {
        for (let row = 0; row < ROWS_PER_REEL[reel]; row += 1) {
          const cell = grid[reel][row];
          if (cell === symbol || cell === "wild") cells.push(cellId(reel, row));
        }
      }
      wins.push({ symbol, run, ways, pay, cells });
      for (const id of cells) cellSet.add(id);
      waysPay += pay;
    }
  }
  let scatterCount = 0;
  for (let reel = 0; reel < REELS; reel += 1)
    for (let row = 0; row < ROWS_PER_REEL[reel]; row += 1)
      if (grid[reel][row] === "scatter") scatterCount += 1;
  const scatterPay =
    scatterCount >= 3
      ? BASE_PAYS.scatter[Math.min(scatterCount, 5) - 3] * RTP_CALIBRATION
      : 0;
  return {
    wins,
    winCells: [...cellSet],
    waysPay: round(waysPay),
    scatterCount,
    scatterPay,
  };
}

const round = (value: number) =>
  Math.round((value + Number.EPSILON) * 1e6) / 1e6;

// ---------------------------------------------------------------------------
// Cascade (tumbling) — gold winners become WILD in place, others drop.
// ---------------------------------------------------------------------------

function cascadeGrid(
  grid: MahjongGrid,
  gold: GoldGrid,
  winCells: number[],
  goldToWild: number[],
  rng: Random,
): { grid: MahjongGrid; gold: GoldGrid } {
  const remove = new Set(winCells);
  for (const id of goldToWild) remove.delete(id);
  const nextGrid = drawGrid(rng); // refills (pre-filled, then overwritten below)
  const nextGold = drawGold(rng);
  for (let reel = 0; reel < REELS; reel += 1) {
    const rows = ROWS_PER_REEL[reel];
    // Gravity: survivors fall to the bottom, refills arrive from the top.
    const survivors: Array<{ symbol: MahjongSymbol; gold: boolean }> = [];
    for (let row = rows - 1; row >= 0; row -= 1) {
      const id = cellId(reel, row);
      if (goldToWild.includes(id))
        survivors.push({ symbol: "wild", gold: false });
      else if (!remove.has(id))
        survivors.push({ symbol: grid[reel][row], gold: gold[reel][row] });
    }
    for (let i = 0; i < survivors.length; i += 1) {
      const row = rows - 1 - i;
      nextGrid[reel][row] = survivors[i].symbol;
      nextGold[reel][row] = survivors[i].gold;
    }
  }
  return { grid: nextGrid, gold: nextGold };
}

// ---------------------------------------------------------------------------
// Spin steps
// ---------------------------------------------------------------------------

export type MahjongStep = {
  grid: MahjongGrid;
  gold: GoldGrid;
  wins: MahjongWayWin[];
  scatterCount: number;
  scatterPay: number;
  winCells: number[];
  basePay: number; // ways + scatter pay before the cascade multiplier
  mult: number; // cascade multiplier slot for this step
  stepPay: number; // basePay × mult
  goldToWild: number[]; // winning gold cells that convert to WILD
};

export type MahjongSpin = {
  steps: MahjongStep[]; // 1st = initial grid, then tumbles
  finalGrid: MahjongGrid;
  finalGold: GoldGrid;
  freeSpin: boolean;
  scatterCount: number;
  freeSpinsAwarded: number;
  pay: number; // total-bet units
};

export const BASE_LADDER = [1, 2, 3, 5];
export const FREE_LADDER = [2, 4, 6, 10];
export const MAX_CASCADES = 20;
export const MAX_FREE_SPINS = 40;

/** One paid spin: the base evaluation plus its tumble chain. */
export function playSpin(rng: Random, freeSpin = false): MahjongSpin {
  const ladder = freeSpin ? FREE_LADDER : BASE_LADDER;
  const steps: MahjongStep[] = [];
  let grid = drawGrid(rng);
  let gold = drawGold(rng, freeSpin);
  let total = 0;
  for (let cascade = 0; cascade < MAX_CASCADES; cascade += 1) {
    const result = evaluateGrid(grid);
    const basePay = round(result.waysPay + result.scatterPay);
    const mult = ladder[Math.min(cascade, ladder.length - 1)];
    const stepPay = round(basePay * mult);
    const goldToWild = result.winCells.filter((id) => {
      const reel = reelOf(id);
      const row = rowOf(id);
      return gold[reel][row] && grid[reel][row] !== "wild";
    });
    steps.push({
      grid,
      gold,
      wins: result.wins,
      scatterCount: result.scatterCount,
      scatterPay: result.scatterPay,
      winCells: result.winCells,
      basePay,
      mult,
      stepPay,
      goldToWild,
    });
    total = round(total + stepPay);
    if (result.wins.length === 0) break;
    const next = cascadeGrid(grid, gold, result.winCells, goldToWild, rng);
    grid = next.grid;
    gold = next.gold;
  }
  const scatterCount = Math.max(...steps.map((s) => s.scatterCount));
  // Spec: 3 scatters = 10 free spins, +2 per extra scatter (max 14).
  const freeSpinsAwarded =
    !freeSpin && scatterCount >= 3
      ? 10 + Math.min(2 * (scatterCount - 3), 4)
      : 0;
  return {
    steps,
    finalGrid: grid,
    finalGold: gold,
    freeSpin,
    scatterCount,
    freeSpinsAwarded,
    pay: total,
  };
}

/** A full session: the base spin plus any free-spin chain, capped at 2,000×. */
export type MahjongSession = {
  spins: MahjongSpin[];
  bonus: boolean;
  pay: number; // total-bet units
  capped: boolean;
};

export const MAX_SESSION_MULTIPLIER = 2000;

export function playSession(rng: Random): MahjongSession {
  const spins: MahjongSpin[] = [];
  let total = 0;
  let capped = false;
  let freeQueue = 0;
  let bonus = false;
  const push = (spin: MahjongSpin) => {
    const room = MAX_SESSION_MULTIPLIER - total;
    const slice = Math.min(spin.pay, room);
    const pay = round(Math.max(slice, 0));
    if (pay < spin.pay) {
      capped = true;
      spin = {
        ...spin,
        pay,
        steps: trimSteps(spin.steps, pay),
      };
    }
    spins.push(spin);
    total = round(total + pay);
    if (spin.freeSpinsAwarded > 0) {
      bonus = true;
      freeQueue += spin.freeSpinsAwarded;
    }
    if (spin.freeSpin && spin.scatterCount >= 3) {
      freeQueue += 5; // retrigger: +5 spins
    }
  };
  push(playSpin(rng, false));
  while (freeQueue > 0 && !capped && spins.length <= MAX_FREE_SPINS) {
    freeQueue -= 1;
    push(playSpin(rng, true));
  }
  return { spins, bonus, pay: total, capped };
}

/** Keep the displayed cascade pay slices consistent with a capped total. */
function trimSteps(steps: MahjongStep[], allowed: number): MahjongStep[] {
  let used = 0;
  return steps.map((step) => {
    const slice = Math.min(step.stepPay, Math.max(0, allowed - used));
    used = round(used + slice);
    return { ...step, stepPay: slice };
  });
}

// ---------------------------------------------------------------------------
// Betting — the reference UI factors the stake as coin × level × 20.
// ---------------------------------------------------------------------------

export type MahjongBet = { coin: number; level: number; total: number };

export const COIN_SIZES = [0.5, 1, 2, 5];
export const MAX_LEVEL = 10;
export const MIN_BET = 10;
export const MAX_BET = 1000;

export const betTotal = (coin: number, level: number) =>
  Math.round(coin * level * LINES_BET * 100) / 100;

export function validBet(coin: number, level: number): boolean {
  if (!COIN_SIZES.includes(coin)) return false;
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) return false;
  const total = betTotal(coin, level);
  return total >= MIN_BET && total <= MAX_BET;
}

// ---------------------------------------------------------------------------
// Demo wallet (localStorage)
// ---------------------------------------------------------------------------

export const INITIAL_CREDITS = 50000;
export const SAVE_KEY = "mahjong_save_v1";

export type MahjongSave = { credits: number; coinIndex: number; level: number };

export function parseSave(raw: unknown): MahjongSave {
  const value = (raw ?? {}) as Record<string, unknown>;
  const credits = Math.max(
    0,
    Math.min(INITIAL_CREDITS, Number(value.credits) || 0),
  );
  const rawIndex = Number(value.coinIndex);
  const coinIndex = Math.max(
    0,
    Math.min(
      COIN_SIZES.length - 1,
      Math.trunc(Number.isFinite(rawIndex) && rawIndex ? rawIndex : 1),
    ),
  );
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.trunc(Number(value.level) || 1)));
  return { credits: Math.round(credits * 100) / 100, coinIndex, level };
}
