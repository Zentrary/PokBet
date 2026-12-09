/**
 * Candy Wonderland — tumble engine.
 *
 * Pure, deterministic core: give it a grid of cells and a roll stream and it returns the complete
 * round (every cascade step, every win, every feature, the capped total). The renderer replays the
 * returned steps; the Monte Carlo script replays the same function without a browser.
 *
 * No `Date.now`, no `Math.random`, no DOM access — the same rolls always produce the same round.
 */

import {
  ANTE_STRIPS,
  WHEEL_SLICES,
  CLUSTER_MIN,
  GRID_COLS,
  GRID_ROWS as ROWS,
  HIGH_SYMBOLS,
  JACKPOTS,
  MAX_WIN_X,
  PAYING_SYMBOLS,
  REEL_STRIPS,
  ROLL_INCREMENTS,
  SYMBOLS,
  UPGRADE_ORDER,
  WILD_MULTIPLIER_WEIGHTS,
  WILD_MULTIPLIERS,
  freeSpinsFor,
  ladderValue,
  nudgeLadder,
  payForSymbol,
  retriggerFor,
  runtimeConfig,
  scatterPay,
  type FeatureId,
  type JackpotKey,
  type RuntimeConfig,
  type SymbolId,
} from "./math-model";

export interface Cell {
  symbol: SymbolId;
  /** Summed wild multiplier for this cell (0 when the cell is not a paying wild). */
  wildMult: number;
  /** How many symbols this cell represents (xWays / xSplit inflate the count). */
  split: number;
  /** Cash-coin value in total-bet multiples (0 when the cell is not a coin). */
  coin: number;
}

export type Grid = Cell[][];

export interface RollSource {
  (): number;
}

export interface Coord {
  col: number;
  row: number;
}

export interface WinGroup {
  symbol: SymbolId;
  count: number;
  cells: Coord[];
  wildSum: number;
  multiplier: number;
  pay: number;
  cluster: boolean;
}

export interface CascadeStep {
  index: number;
  grid: Grid;
  wins: WinGroup[];
  removed: Coord[];
  stepWin: number;
  ladder: number;
  upgrades: Coord[];
  splits: Coord[];
  bombs: Coord[];
  mysteryReveal: SymbolId | null;
  note: string;
}

export interface FeatureHit {
  id: FeatureId;
  label: string;
  value: number;
}

export interface RoundResult {
  steps: CascadeStep[];
  grid: Grid;
  bet: number;
  stake: number;
  totalWin: number;
  /** Uncapped return, before the 25,000x guard. */
  rawWin: number;
  capped: boolean;
  scatterCount: number;
  freeSpinsAwarded: number;
  retriggers: number;
  features: FeatureHit[];
  tumbleCount: number;
  ladderPeak: number;
  coinWin: number;
  scatterWin: number;
  pickAward: number;
  wheelAward: number;
  wheelSlice: string | null;
  jackpot: JackpotKey | null;
  jackpotValue: number;
  pendingPick: boolean;
  pendingWheel: boolean;
  mode: "base" | "free";
}

// ---------------------------------------------------------------------------------------------
// Roll helpers
// ---------------------------------------------------------------------------------------------

function hash32(value: number): number {
  let x = value | 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/**
 * Builds an effectively infinite roll stream from the four floats the caller hands in.
 * Increments are counter-based, so a shared seed can never produce a short repeating cycle inside
 * one round (the old `rolls[index % 4]` pattern repeated every four draws).
 */
export function createRollStream(rolls: number[], seed = 0): RollSource {
  let counter = 0;
  const bases = rolls.length > 0 ? rolls : [0.5];
  return () => {
    const base = bases[counter % bases.length] ?? 0.5;
    const increment = ROLL_INCREMENTS[counter % ROLL_INCREMENTS.length];
    const mixed = hash32(
      Math.floor(Math.abs(base) * 0xffffff) ^
        Math.imul(counter + 1, 0x9e3779b9) ^
        hash32(seed + counter * 7),
    );
    counter += 1;
    const value = (mixed / 0x100000000 + increment) % 1;
    return value < 0 ? value + 1 : value;
  };
}

export function makeCell(symbol: SymbolId, wildMult = 0, coin = 0, split = 1): Cell {
  return { symbol, wildMult, coin, split };
}

export function emptyGrid(): Grid {
  return Array.from({ length: GRID_COLS }, () =>
    Array.from({ length: ROWS }, () => makeCell("PINK")),
  );
}

function weightedPick(roll: number, weights: readonly number[]): number {
  const total = weights.reduce((sum, w) => sum + w, 0);
  let acc = roll * total;
  for (let i = 0; i < weights.length; i += 1) {
    acc -= weights[i];
    if (acc <= 0) return i;
  }
  return weights.length - 1;
}

function randomWildMultiplier(roll: number): number {
  return WILD_MULTIPLIERS[weightedPick(roll, WILD_MULTIPLIER_WEIGHTS)];
}

function coinValue(config: RuntimeConfig, roll: number): number {
  if (config.coinValues.length === 0) return 0;
  const index = Math.min(config.coinValues.length - 1, Math.floor(roll * config.coinValues.length));
  return config.coinValues[index];
}

// ---------------------------------------------------------------------------------------------
// Reel strips
// ---------------------------------------------------------------------------------------------

export interface StripStop {
  columns: SymbolId[][];
  stops: number[];
}

/**
 * Draws a full 6x5 board from the par-sheet strips. Ante spins mix in the ante strips; the
 * simulator switches the whole variant to ante strips so the +25% price buys real scatter odds.
 */
export function drawBoard(config: RuntimeConfig, roll: RollSource, anteStrips = true): StripStop {
  const useAnte = anteStrips && config.ante && config.enabled.has(6);
  const strips = useAnte ? ANTE_STRIPS : REEL_STRIPS;
  const columns: SymbolId[][] = [];
  const stops: number[] = [];
  for (let col = 0; col < GRID_COLS; col += 1) {
    const strip = strips[col];
    const stop = Math.floor(roll() * strip.length) % strip.length;
    stops.push(stop);
    const column: SymbolId[] = [];
    for (let row = 0; row < ROWS; row += 1) {
      column.push(strip[(stop + row) % strip.length]);
    }
    columns.push(column);
  }
  return { columns, stops };
}

/** Converts freshly drawn symbols into cells, rolling wild multipliers and coin values. */
export function cellsFromColumns(columns: SymbolId[][], config: RuntimeConfig, roll: RollSource): Grid {
  return columns.map((column) =>
    column.map((symbol) => {
      if (symbol === "WILD") {
        const mult = config.enabled.has(4) ? randomWildMultiplier(roll()) : 0;
        return makeCell(symbol, mult);
      }
      if (symbol === "COIN") return makeCell(symbol, 0, coinValue(config, roll()));
      return makeCell(symbol);
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// Win evaluation
// ---------------------------------------------------------------------------------------------

function isPaying(symbol: SymbolId): boolean {
  return PAYING_SYMBOLS.includes(symbol);
}

/** Orthogonally connected components for one symbol, wilds included as connectors. */
function clustersFor(grid: Grid, symbol: SymbolId): Coord[][] {
  const seen = new Set<string>();
  const components: Coord[][] = [];
  for (let col = 0; col < GRID_COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      const cell = grid[col][row];
      if (cell.symbol !== symbol && cell.symbol !== "WILD") continue;
      const key = `${col}:${row}`;
      if (seen.has(key)) continue;
      const stack: Coord[] = [{ col, row }];
      const component: Coord[] = [];
      seen.add(key);
      while (stack.length) {
        const current = stack.pop()!;
        component.push(current);
        const neighbours: Coord[] = [
          { col: current.col + 1, row: current.row },
          { col: current.col - 1, row: current.row },
          { col: current.col, row: current.row + 1 },
          { col: current.col, row: current.row - 1 },
        ];
        for (const next of neighbours) {
          if (next.col < 0 || next.col >= GRID_COLS || next.row < 0 || next.row >= ROWS) continue;
          const cellNext = grid[next.col][next.row];
          if (cellNext.symbol !== symbol && cellNext.symbol !== "WILD") continue;
          const nextKey = `${next.col}:${next.row}`;
          if (seen.has(nextKey)) continue;
          seen.add(nextKey);
          stack.push(next);
        }
      }
      components.push(component);
    }
  }
  return components;
}

export interface EvaluateContext {
  stake: number;
  ladder: number;
  config: RuntimeConfig;
  spotlightSymbol?: SymbolId | null;
  spotlightMultiplier?: number;
  roll?: RollSource;
  /** True while replaying a free spin (used by the cash-collect branch). */
  free?: boolean;
}

export interface Evaluation {
  wins: WinGroup[];
  total: number;
  removed: Coord[];
}

/**
 * Evaluates the board. A symbol's count includes wilds (wilds substitute, never pay alone) and
 * each cell's `split`, so xWays/xSplit can push a symbol from 7 to 8+ and create a win.
 */
export function evaluateGrid(grid: Grid, ctx: EvaluateContext): Evaluation {
  const { stake, config, roll } = ctx;
  const wins: WinGroup[] = [];
  const removed = new Map<string, Coord>();
  const rollAt = roll ?? (() => 0.5);

  // Count each paying symbol on its own, plus every wild on the board.
  const ownCount = new Map<SymbolId, number>();
  const ownCells = new Map<SymbolId, Coord[]>();
  const wildCells: Coord[] = [];
  let wildSum = 0;
  for (let col = 0; col < GRID_COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      const cell = grid[col][row];
      if (cell.symbol === "WILD") {
        wildCells.push({ col, row });
        wildSum += cell.wildMult;
      } else if (isPaying(cell.symbol)) {
        ownCount.set(cell.symbol, (ownCount.get(cell.symbol) ?? 0) + cell.split);
        const list = ownCells.get(cell.symbol) ?? [];
        list.push({ col, row });
        ownCells.set(cell.symbol, list);
      }
    }
  }

  /**
   * A wild substitutes for exactly one symbol — the highest payer it can complete. Without this
   * rule a wild-heavy board pays all seven symbols at once, which is how a scatter-pays grid turns
   * into a runaway multiplier engine.
   */
  let wildTarget: SymbolId | null = null;
  let wildTargetPay = 0;
  for (const symbol of PAYING_SYMBOLS) {
    const count = (ownCount.get(symbol) ?? 0) + wildCells.length;
    if (count < SYMBOLS[symbol].minCount) continue;
    const pay = payForSymbol(symbol, count);
    if (pay > wildTargetPay) {
      wildTargetPay = pay;
      wildTarget = symbol;
    }
  }

  for (const symbol of PAYING_SYMBOLS) {
    const baseCells = ownCells.get(symbol) ?? [];
    const usesWild = wildTarget === symbol;
    const cells = usesWild ? [...baseCells, ...wildCells] : baseCells;
    const count = (ownCount.get(symbol) ?? 0) + (usesWild ? wildCells.length : 0);

    if (count < SYMBOLS[symbol].minCount) {
      if (config.enabled.has(25)) {
        const components = clustersFor(grid, symbol).filter((component) => {
          const size = component.reduce((sum, c) => sum + grid[c.col][c.row].split, 0);
          return size >= CLUSTER_MIN;
        });
        for (const component of components) {
          const size = component.reduce((sum, c) => sum + grid[c.col][c.row].split, 0);
          const clusterWilds = component.reduce(
            (sum, c) => sum + (grid[c.col][c.row].symbol === "WILD" ? grid[c.col][c.row].wildMult : 0),
            0,
          );
          const multiplier = ctx.ladder * Math.max(1, Math.min(20, clusterWilds));
          const pay = Math.round(payForSymbol(symbol, size) * config.payScale * multiplier * stake * 100) / 100;
          if (pay <= 0) continue;
          component.forEach((c) => removed.set(`${c.col}:${c.row}`, c));
          wins.push({ symbol, count: size, cells: component, wildSum: clusterWilds, multiplier, pay, cluster: true });
        }
      }
      continue;
    }

    const base = payForSymbol(symbol, count);
    if (base <= 0) continue;
    const scaled = base * config.payScale;

    // Modifier stack: ladder -> random multiplier -> global multiplier. Wilds only lift the one
    // symbol they were assigned to, so they cannot compound across the whole board.
    const groupWildSum = usesWild ? Math.min(20, wildSum) : 0;
    let multiplier = ctx.ladder * Math.max(1, groupWildSum);
    if (config.enabled.has(10) && rollAt() < config.randomMultiplierChance) {
      multiplier *= [2, 3, 5][Math.floor(rollAt() * 3)];
    }
    if (config.enabled.has(11) && rollAt() < config.globalMultiplierChance) {
      multiplier *= [2, 3, 5][Math.floor(rollAt() * 3)];
    }
    if (
      config.enabled.has(33) &&
      ctx.spotlightSymbol &&
      (symbol === ctx.spotlightSymbol || ctx.spotlightSymbol === "WILD")
    ) {
      multiplier *= ctx.spotlightMultiplier ?? 1;
    }
    // Hard ceiling per group: ladder x random x global x spotlight could otherwise reach 250x on a
    // single cascade step, which makes the return both unstable to simulate and unreadable to play.
    multiplier = Math.min(MAX_GROUP_MULTIPLIER, multiplier);
    
    const pay = Math.round(scaled * multiplier * stake * 100) / 100;
    cells.forEach((c) => removed.set(`${c.col}:${c.row}`, c));
    wins.push({
      symbol,
      count,
      cells,
      wildSum: groupWildSum,
      multiplier: Math.round(multiplier * 100) / 100,
      pay,
      cluster: false,
    });
  }

  const total = Math.round(wins.reduce((sum, win) => sum + win.pay, 0) * 100) / 100;
  return { wins, total, removed: [...removed.values()] };
}

// ---------------------------------------------------------------------------------------------
// Grid mutation helpers
// ---------------------------------------------------------------------------------------------

/** Scatter collection happens on the board as it landed, before any tumble. */
export function countSymbol(grid: Grid, symbol: SymbolId): number {
  let total = 0;
  for (let col = 0; col < GRID_COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      if (grid[col][row].symbol === symbol) total += 1;
    }
  }
  return total;
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((column) => column.map((cell) => ({ ...cell })));
}

/**
 * Reveal mystery candies into one shared paying symbol. Done before evaluation so the player sees
 * the real board the math used.
 */
export function revealMysteries(grid: Grid, roll: RollSource): SymbolId | null {
  const mysteries: Coord[] = [];
  for (let col = 0; col < GRID_COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      if (grid[col][row].symbol === "MYSTERY") mysteries.push({ col, row });
    }
  }
  if (mysteries.length === 0) return null;
  const symbol = PAYING_SYMBOLS[Math.floor(roll() * PAYING_SYMBOLS.length)];
  for (const { col, row } of mysteries) {
    grid[col][row] = makeCell(symbol);
  }
  return symbol;
}

/** Expanding wilds: a wild with a paying neighbour swallows its whole reel. */
export function expandWilds(grid: Grid, config: RuntimeConfig, roll: RollSource): { expanded: Coord[]; nudged: Coord[] } {
  const expanded: Coord[] = [];
  const nudged: Coord[] = [];
  for (let col = 0; col < GRID_COLS; col += 1) {
    const wildRows: number[] = [];
    for (let row = 0; row < ROWS; row += 1) if (grid[col][row].symbol === "WILD") wildRows.push(row);
    if (wildRows.length === 0) continue;
    const neighbourCount = wildRows.reduce((sum, row) => {
      const around: Coord[] = [
        { col: col - 1, row },
        { col: col + 1, row },
        { col, row: row - 1 },
        { col, row: row + 1 },
      ];
      return (
        sum +
        around.filter(
          (c) =>
            c.col >= 0 &&
            c.col < GRID_COLS &&
            c.row >= 0 &&
            c.row < ROWS &&
            isPaying(grid[c.col][c.row].symbol),
        ).length
      );
    }, 0);

    if (config.enabled.has(3) && neighbourCount >= 2 && roll() < config.expandChance) {
      const anchorMult = wildRows.reduce((best, row) => Math.max(best, grid[col][row].wildMult), 0);
      for (let row = 0; row < ROWS; row += 1) {
        if (grid[col][row].symbol !== "WILD") {
          // Expanded wilds inherit the anchor multiplier once; they never stack a new one.
          grid[col][row] = makeCell("WILD", row === wildRows[0] ? anchorMult : 0);
          expanded.push({ col, row });
        }
      }
    }

    if (config.enabled.has(22) && roll() < config.nudgeChance) {
      // xNudge walks the wild to the bottom of the reel, one multiplier step per row nudged.
      const target = Math.max(...wildRows);
      const steps = ROWS - 1 - target;
      const nudgeMult = nudgeLadder(config.variant, steps);
      // Only the anchor cell carries the nudge multiplier: a full reel of multiplied wilds would
      // hand the whole board a x10 head-start every time a wild landed.
      for (let row = 0; row < ROWS; row += 1) {
        if (grid[col][row].symbol !== "WILD") {
          grid[col][row] = makeCell("WILD", row === target ? nudgeMult : 0);
          nudged.push({ col, row });
        } else if (row === target) {
          grid[col][row] = makeCell("WILD", Math.max(grid[col][row].wildMult, nudgeMult));
        }
      }
    }
  }
  return { expanded, nudged };
}

/** xWays + xSplit + xBomb + symbol upgrade, applied between cascade steps. */
export function applyModifiers(
  grid: Grid,
  config: RuntimeConfig,
  roll: RollSource,
  step: number,
): { upgrades: Coord[]; splits: Coord[]; bombs: Coord[]; ladderBonus: number } {
  const upgrades: Coord[] = [];
  const splits: Coord[] = [];
  const bombs: Coord[] = [];
  let ladderBonus = 0;

  const payingCells: Coord[] = [];
  for (let col = 0; col < GRID_COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      if (isPaying(grid[col][row].symbol) && grid[col][row].split === 1) payingCells.push({ col, row });
    }
  }

  if (config.enabled.has(9) && step >= 2 && roll() < config.upgradeChance) {
    const candidates = payingCells.filter((c) => {
      const index = UPGRADE_ORDER.indexOf(grid[c.col][c.row].symbol);
      return index >= 0 && index < UPGRADE_ORDER.length - 1;
    });
    if (candidates.length) {
      const pick = candidates[Math.floor(roll() * candidates.length)];
      const current = grid[pick.col][pick.row].symbol;
      const nextSymbol = UPGRADE_ORDER[Math.min(UPGRADE_ORDER.length - 1, UPGRADE_ORDER.indexOf(current) + 1)];
      grid[pick.col][pick.row] = makeCell(nextSymbol);
      upgrades.push(pick);
    }
  }

  if (config.enabled.has(21) && roll() < config.xwaysChance && payingCells.length) {
    const pick = payingCells[Math.floor(roll() * payingCells.length)];
    const copies = roll() < 0.72 ? 2 : 3;
    grid[pick.col][pick.row] = { ...grid[pick.col][pick.row], split: copies };
    splits.push(pick);
  }

  if (config.enabled.has(23) && roll() < config.xsplitChance && payingCells.length) {
    const pick = payingCells[Math.floor(roll() * payingCells.length)];
    grid[pick.col][pick.row] = { ...grid[pick.col][pick.row], split: 2 };
    splits.push(pick);
  }

  if (config.enabled.has(24) && roll() < config.xbombChance) {
    const lows = payingCells.filter((c) => !HIGH_SYMBOLS.includes(grid[c.col][c.row].symbol));
    for (const c of lows) {
      grid[c.col][c.row] = makeCell("WILD", randomWildMultiplier(roll()));
      bombs.push(c);
    }
    ladderBonus += 1;
  }

  return { upgrades, splits, bombs, ladderBonus };
}

/**
 * Gravity: winning cells are removed, everything above falls, fresh symbols are drawn from the
 * reel strip above the masked window. Returns the new board plus the list of removed cells so the
 * renderer can pop exactly what the math dropped.
 */
export function dropSymbols(
  grid: Grid,
  removed: Coord[],
  stripStops: number[],
  config: RuntimeConfig,
  roll: RollSource,
  anteStrips = true,
): { grid: Grid; dropped: number; spawn: Coord[] } {
  const removedSet = new Set(removed.map((c) => `${c.col}:${c.row}`));
  const next = cloneGrid(grid);
  const spawn: Coord[] = [];
  let dropped = 0;
  const strips = anteStrips && config.ante && config.enabled.has(6) ? ANTE_STRIPS : REEL_STRIPS;

  for (let col = 0; col < GRID_COLS; col += 1) {
    const survivors: Cell[] = [];
    for (let row = ROWS - 1; row >= 0; row -= 1) {
      if (!removedSet.has(`${col}:${row}`)) survivors.push(next[col][row]);
    }
    const missing = ROWS - survivors.length;
    if (missing > 0) dropped += missing;
    const strip = strips[col];
    const fresh: Cell[] = [];
    for (let i = 0; i < missing; i += 1) {
      const stop = stripStops[col] + i + ROWS;
      const symbol = strip[stop % strip.length];
      const cell =
        symbol === "WILD"
          ? makeCell("WILD", config.enabled.has(4) ? randomWildMultiplier(roll()) : 0)
          : symbol === "COIN"
            ? makeCell("COIN", 0, coinValue(config, roll()))
            : makeCell(symbol);
      fresh.push(cell);
    }
    const column = [...fresh, ...survivors.reverse()];
    for (let row = 0; row < ROWS; row += 1) {
      next[col][row] = column[row];
      if (row < missing) spawn.push({ col, row });
    }
    stripStops[col] = (stripStops[col] + missing) % strip.length;
  }
  return { grid: next, dropped, spawn };
}

// ---------------------------------------------------------------------------------------------
// Bonus helpers
// ---------------------------------------------------------------------------------------------

/** Pick & Click board whose values add up to the award the math already paid for. */
export function buildPickBoard(award: number, picks: number): { id: number; kind: "cash" | "multiplier"; value: number; revealed: boolean }[] {
  const pool = [2, 3, 5, 8, 10, 15, 20, 25, 40, 50, 100];
  const weights = [10, 10, 10, 8, 8, 6, 6, 5, 4, 3, 2];
  const total = Math.max(award, 1);
  const values: number[] = [];
  let budget = total;
  for (let i = 0; i < picks; i += 1) {
    if (i === picks - 1) {
      values.push(Math.max(1, Math.round(budget * 100) / 100));
      break;
    }
    let idx = 0;
    let acc = Math.random() * weights.reduce((s, w) => s + w, 0);
    for (let w = 0; w < weights.length; w += 1) {
      acc -= weights[w];
      if (acc <= 0) {
        idx = w;
        break;
      }
    }
    const slice = Math.max(1, Math.round(((total * pool[idx]) / 400) * 100) / 100);
    values.push(Math.min(slice, Math.round(budget * 60) / 100));
    budget -= values[i];
    if (budget <= 0) break;
  }
  const padded = Array.from({ length: 12 }, (_, index) => {
    if (index < values.length) return { id: index, kind: "cash" as const, value: values[index], revealed: false };
    const decoy = [2, 3, 5, 8, 10, 15, 25, 50][Math.floor(Math.random() * 8)];
    return { id: index, kind: "cash" as const, value: decoy, revealed: false };
  });
  return padded;
}

function spinWheel(roll: RollSource, stake: number): { award: number; label: string; jackpot: JackpotKey | null } {
  const index = Math.floor(roll() * WHEEL_SLICES.length);
  const slice = WHEEL_SLICES[index];
  if (slice.kind === "jackpot" && slice.jackpot) {
    return { award: Math.round(JACKPOTS[slice.jackpot].seedX * stake * 100) / 100, label: slice.label, jackpot: slice.jackpot };
  }
  return { award: Math.round(slice.value * stake * 100) / 100, label: slice.label, jackpot: null };
}

// ---------------------------------------------------------------------------------------------
// Full round
// ---------------------------------------------------------------------------------------------

export interface SpinOptions {
  bet: number;
  config?: RuntimeConfig;
  rolls: number[] | RollSource;
  mode?: "base" | "free";
  freeLadder?: number;
  spotlightSymbol?: SymbolId | null;
  spotlightMultiplier?: number;
  seed?: number;
  maxSteps?: number;
}

const MAX_STEPS = 12;
/** Largest multiplier a single winning group may carry. */
export const MAX_GROUP_MULTIPLIER = 60;

export function spinRound(options: SpinOptions): RoundResult {
  const config = options.config ?? runtimeConfig("standard", false);
  const roll: RollSource =
    typeof options.rolls === "function" ? options.rolls : createRollStream(options.rolls, options.seed ?? 0);
  const bet = options.bet;
  const stake = config.ante ? Math.round(bet * 1.25 * 100) / 100 : bet;
  const mode = options.mode ?? "base";
  const maxSteps = options.maxSteps ?? MAX_STEPS;
  const features: FeatureHit[] = [];
  const addFeature = (id: FeatureId, label: string, value = 0) => {
    if (!features.some((f) => f.id === id)) features.push({ id, label, value });
    else features[features.indexOf(features.find((f) => f.id === id)!)].value += value;
  };

  const { columns, stops } = drawBoard(config, roll);
  let grid = cellsFromColumns(columns, config, roll);

  const scatterCount = countSymbol(grid, "SCATTER");
  let freeSpinsAwarded = 0;
  let retriggers = 0;
  let scatterWin = 0;

  if (mode === "base") {
    if (scatterCount >= 4 && config.enabled.has(5)) {
      freeSpinsAwarded = freeSpinsFor(scatterCount);
      addFeature(5, "Free Spins", freeSpinsAwarded);
    }
    if (scatterCount >= 4 && config.enabled.has(60)) {
      scatterWin = Math.round(scatterPay(scatterCount) * stake * 100) / 100;
      addFeature(60, "Scatter Cash", scatterWin);
    }
    if (config.enabled.has(68) && scatterCount === 3) {
      // Scatter respin: a free re-draw of the two right-most reels at paid odds.
      const respin = drawBoard(config, roll);
      for (let col = 4; col < GRID_COLS; col += 1) {
        for (let row = 0; row < ROWS; row += 1) {
          const symbol = respin.columns[col][row];
          grid[col][row] = makeCell(symbol);
        }
      }
      addFeature(56, "Scatter Respin");
    }
  } else if (scatterCount >= 3 && config.enabled.has(57)) {
    retriggers = retriggerFor(scatterCount);
    addFeature(57, "Retrigger", retriggers);
  }

  // Random wilds are sprinkled before the reveal/evaluation so they are visible to the player.
  if (config.enabled.has(55) && roll() < config.randomWildChance && mode === "base") {
    const count = 2 + Math.floor(roll() * 3);
    for (let i = 0; i < count; i += 1) {
      const col = Math.floor(roll() * GRID_COLS);
      const row = Math.floor(roll() * ROWS);
      if (grid[col][row].symbol !== "SCATTER") {
        grid[col][row] = makeCell("WILD", config.enabled.has(4) ? randomWildMultiplier(roll()) : 0);
      }
    }
    addFeature(55, "Random Wilds", count);
  }

  const mysteryReveal = config.enabled.has(13) && roll() < config.mysteryChance ? revealMysteries(grid, roll) : null;
  if (mysteryReveal) addFeature(13, "Mystery Candies");

  const { expanded, nudged } = expandWilds(grid, config, roll);
  if (expanded.length) addFeature(3, "Expanding Wilds", expanded.length);
  if (nudged.length) addFeature(22, "xNudge", nudged.length);

  const steps: CascadeStep[] = [];
  let rawWin = 0;
  let ladder = mode === "free" ? Math.max(1, options.freeLadder ?? 1) : 1;
  let ladderPeak = ladder;
  let stepIndex = 0;
  const stripStops = [...stops];

  for (let guard = 0; guard < maxSteps; guard += 1) {
    ladder = Math.max(ladder, ladderValue(stepIndex));
    if (mode === "free") ladder = Math.max(ladder, options.freeLadder ?? 1);
    ladderPeak = Math.max(ladderPeak, ladder);

    const evaluation = evaluateGrid(grid, {
      stake,
      ladder,
      config,
      free: mode === "free",
      spotlightSymbol: options.spotlightSymbol ?? null,
      spotlightMultiplier: options.spotlightMultiplier ?? 1,
      roll,
    });

    const stepWin = evaluation.total;
    rawWin += stepWin;

    const modifiers =
      evaluation.wins.length > 0 && guard < maxSteps - 1
        ? applyModifiers(grid, config, roll, stepIndex)
        : { upgrades: [], splits: [], bombs: [], ladderBonus: 0 };
    if (modifiers.upgrades.length) addFeature(9, "Symbol Upgrade", modifiers.upgrades.length);
    if (modifiers.splits.length) addFeature(21, "xWays / xSplit", modifiers.splits.length);
    if (modifiers.bombs.length) addFeature(24, "xBomb", modifiers.bombs.length);

    steps.push({
      index: stepIndex,
      grid: cloneGrid(grid),
      wins: evaluation.wins,
      removed: evaluation.removed,
      stepWin,
      ladder,
      upgrades: modifiers.upgrades,
      splits: modifiers.splits,
      bombs: modifiers.bombs,
      mysteryReveal: stepIndex === 0 ? mysteryReveal : null,
      note: evaluation.wins.length ? `${evaluation.wins.length} winning group(s)` : "No win",
    });

    if (evaluation.wins.length === 0) break;

    const nextLadderValue = ladderValue(stepIndex + 1 + modifiers.ladderBonus);
    ladder = Math.max(ladder, nextLadderValue, modifiers.ladderBonus ? ladder + modifiers.ladderBonus : 1);
    ladderPeak = Math.max(ladderPeak, ladder);

    const dropped = dropSymbols(grid, evaluation.removed, stripStops, config, roll);
    grid = dropped.grid;
    stepIndex += 1;
    if (config.enabled.has(13) && roll() < config.mysteryChance * 0.8) revealMysteries(grid, roll);
    expandWilds(grid, config, roll);
  }

  if (steps.length > 1 && config.enabled.has(2)) addFeature(2, "Tumble", steps.length - 1);
  if (stepIndex > 0 && config.enabled.has(12)) addFeature(12, "Multiplier Ladder", ladderPeak);

  // Cash features are evaluated on the final settled board.
  const finalGrid = grid;
  let coinWin = 0;
  let pendingPick = false;
  let pickAward = 0;
  let pendingWheel = false;
  let wheelAward = 0;
  let wheelSlice: string | null = null;
  let jackpot: JackpotKey | null = null;
  let jackpotValue = 0;

  const coins: Coord[] = [];
  for (let col = 0; col < GRID_COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      if (finalGrid[col][row].symbol === "COIN") coins.push({ col, row });
    }
  }

  if (coins.length > 0 && config.enabled.has(59)) {
    const coinTotal = coins.reduce((sum, c) => sum + finalGrid[c.col][c.row].coin, 0);
    if (coins.length >= 6 && config.enabled.has(15)) {
      // Hold & Win: every coin locks, three respins, coins pay their face value at the end.
      coinWin = Math.round(coinTotal * stake * (mode === "free" ? 1.5 : 1) * 100) / 100;
      addFeature(15, "Hold & Win", coinWin);
      addFeature(61, "Coin Respins", 3);
    } else if (config.enabled.has(16) && mode === "free" && roll() < config.cashCollectChance) {
      coinWin = Math.round(coinTotal * stake * 2 * 100) / 100;
      addFeature(16, "Cash Collect", coinWin);
    }
  }

  if (mode === "base" && config.enabled.has(32) && roll() < config.featureDropChance) {
    addFeature(32, "Feature Drop");
    const drop = Math.floor(roll() * 3);
    if (drop === 0) {
      coinWin += Math.round(25 * stake * 100) / 100;
      addFeature(59, "Cash Coin Multiplier", 25);
    } else if (drop === 1) {
      freeSpinsAwarded = Math.max(freeSpinsAwarded, 5);
      addFeature(5, "Free Spins", 5);
    } else {
      ladder *= 3;
      addFeature(12, "Multiplier Ladder", 3);
    }
  }

  if (mode === "base" && freeSpinsAwarded > 0) {
    if (config.enabled.has(17) && roll() < config.pickChance) {
      pendingPick = true;
      pickAward = Math.round((4 + roll() * 26) * stake * 100) / 100;
      addFeature(17, "Pick & Click", pickAward);
    }
    if (config.enabled.has(18) && roll() < config.wheelChance) {
      pendingWheel = true;
      const wheel = spinWheel(roll, stake);
      wheelAward = wheel.award;
      wheelSlice = wheel.label;
      jackpot = wheel.jackpot;
      jackpotValue = wheel.jackpot ? wheel.award : 0;
      addFeature(18, "Bonus Wheel", wheelAward);
    }
  }

  if (config.enabled.has(19) && mode === "base" && rawWin > 0) addFeature(19, "Gamble Available");
  if (config.enabled.has(20)) addFeature(20, "Jackpot Network");

  const uncappedRaw = rawWin + scatterWin + coinWin + pickAward + wheelAward;
  const cap = MAX_WIN_X * bet;
  const totalWin = Math.round(Math.min(cap, uncappedRaw) * 100) / 100;
  const capped = uncappedRaw > cap + 1e-6;

  return {
    steps,
    grid: finalGrid,
    bet,
    stake,
    totalWin,
    rawWin: Math.round(uncappedRaw * 100) / 100,
    capped,
    scatterCount,
    freeSpinsAwarded,
    retriggers,
    features,
    tumbleCount: Math.max(0, steps.length - 1),
    ladderPeak,
    coinWin,
    scatterWin,
    pickAward,
    wheelAward,
    wheelSlice,
    jackpot,
    jackpotValue,
    pendingPick,
    pendingWheel,
    mode,
  };
}

/** Volatility presets kept on top of the model so the UI can show a badge without re-tuning math. */
export const VOLATILITY = {
  high: { label: "High", hitRate: [0.24, 0.28] as [number, number], maxX: MAX_WIN_X },
  veryHigh: { label: "Very High", hitRate: [0.22, 0.26] as [number, number], maxX: MAX_WIN_X },
  extreme: { label: "Extreme", hitRate: [0.20, 0.24] as [number, number], maxX: MAX_WIN_X },
};
