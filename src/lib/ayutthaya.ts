/**
 * Ayutthaya Gold v1 — original PG-style 3×3 slot with the Golden Respin chain.
 * Shared math for demo and paid play. Not a certified gaming RNG.
 *
 * Paid draws use the server-side CSPRNG plus atomic wallet settlement; browser
 * draws are demo only. All outcomes are drawn before playback — rendering never
 * changes a result. Column-major 3 × 3 grid; 5 fixed paylines (3 rows + 2
 * diagonals). A line pays when all three cells are one symbol or WILD, at least
 * one of them that symbol; an all-WILD line pays the WILD prize.
 *
 * Golden Respin: a grid holding only one symbol kind (WILDs substituting) pays
 * its line wins × 10 and grants one free respin of the whole grid; each golden
 * respin chains × 10 again. At most 8 spins per round; the whole round is
 * capped at MAX_SESSION_MULTIPLIER × bet.
 *
 * Design paytable is calibrated so the exact theoretical RTP is 97.000% at
 * payout_percent 100 — derived from closed-form probabilities, not simulation.
 */
export const AYUTTHAYA_VERSION = 1;
export const REELS = 3;
export const ROWS = 3;
export const LINES = 5;
export const MAX_SPINS = 8;
export const FEATURE_MULTIPLIER = 10;
export const MAX_SESSION_MULTIPLIER = 2000;
export const BETS = [10, 20, 50, 100, 200, 500] as const;
export const INITIAL_CREDITS = 50000;
export const SAVE_KEY = "ayutthaya_save_v1";

export const SYMBOLS = [
  "J",
  "Q",
  "K",
  "A",
  "lotus",
  "sword",
  "elephant",
  "prang",
  "wild",
] as const;
export type AyutthayaSymbol = (typeof SYMBOLS)[number];
/** Column-major: grid[reel][row]. */
export type AyutthayaGrid = AyutthayaSymbol[][];
export const PAYING = SYMBOLS.slice(0, 8) as AyutthayaSymbol[];

/**
 * Shipped paytable: win per line as a multiplier of the TOTAL bet (a line's
 * stake is bet / 5). Literals are the calibrated values — changing any of them
 * changes the RTP, which `theoreticalRTP` and the deploy selfcheck verify.
 */
export const PAYTABLE: Record<AyutthayaSymbol, number> = {
  J: 1.5396412,
  Q: 2.3094618,
  K: 3.8491032,
  A: 6.158565,
  lotus: 11.5473094,
  sword: 26.943722,
  elephant: 61.5856502,
  prang: 153.9641254,
  wild: 384.9103134,
};

/** Symbol weights per 1,000 cells. The deploy selfcheck hardcodes these too. */
export const WEIGHTS: Record<AyutthayaSymbol, number> = {
  J: 230,
  Q: 200,
  K: 175,
  A: 155,
  lotus: 100,
  sword: 65,
  elephant: 32,
  prang: 16,
  wild: 27,
};
export const WEIGHT_TOTAL = 1000;

export const SYMBOL_NAMES: Record<AyutthayaSymbol, [string, string]> = {
  prang: ["พระปรางค์", "Golden prang"],
  elephant: ["ช้างศึก", "War elephant"],
  sword: ["ดาบไทย", "Thai sword"],
  lotus: ["ดอกบัว", "Sacred lotus"],
  A: ["อักขระ A", "Rune A"],
  K: ["อักขระ K", "Rune K"],
  Q: ["อักขระ Q", "Rune Q"],
  J: ["อักขระ J", "Rune J"],
  wild: ["แผ่นทอง · WILD", "Gold plate · WILD"],
};

export type AyutthayaLineWin = {
  symbol: AyutthayaSymbol;
  /** 0 top row, 1 middle, 2 bottom, 3 diagonal ↘, 4 diagonal ↗ */
  line: number;
  cells: number[];
  /** Total-bet multiplier for this line. */
  pay: number;
};

export type AyutthayaSpin = {
  grid: AyutthayaGrid;
  golden: boolean;
  goldenSymbol: AyutthayaSymbol | null;
  wins: AyutthayaLineWin[];
  /** Sum of line wins before the feature multiplier. */
  linePay: number;
  featureMult: number;
  /** linePay × featureMult, sliced to the session cap. */
  pay: number;
};

export type AyutthayaSession = {
  spins: AyutthayaSpin[];
  pay: number;
  capped: boolean;
};

export type Random = () => number;

/** Cell index = reel * ROWS + row, matching the payline maps below. */
export const cellId = (reel: number, row: number) => reel * ROWS + row;

/** The 5 paylines as [reel, row] triples. */
export const PAYLINES: ReadonlyArray<ReadonlyArray<[number, number]>> = [
  [[0, 0], [1, 0], [2, 0]], // top row
  [[0, 1], [1, 1], [2, 1]], // middle row
  [[0, 2], [1, 2], [2, 2]], // bottom row
  [[0, 0], [1, 1], [2, 2]], // diagonal ↘
  [[0, 2], [1, 1], [2, 0]], // diagonal ↗
];

const round = (value: number) =>
  Math.round((value + Number.EPSILON) * 1000000) / 1000000;

/** Web Crypto is used for demo draws too; this is NOT a certified gaming RNG. */
export function demoRandom(): number {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0] / 0x100000000;
}

/** One cell, drawn from the fixed weight table (i.i.d.; independent reels). */
export function drawSymbol(rng: Random): AyutthayaSymbol {
  let draw = rng() * WEIGHT_TOTAL;
  for (const symbol of SYMBOLS) {
    draw -= WEIGHTS[symbol];
    if (draw < 0) return symbol;
  }
  return "wild";
}

/** Column-major 3 × 3 grid of independent cells. */
export function drawGrid(rng: Random): AyutthayaGrid {
  return Array.from({ length: REELS }, () =>
    Array.from({ length: ROWS }, () => drawSymbol(rng)),
  );
}

export function cellSymbol(grid: AyutthayaGrid, reel: number, row: number): AyutthayaSymbol {
  return grid[reel][row];
}

/**
 * Evaluate one payline. The awarded symbol is the highest-paying symbol whose
 * cells all sit in {symbol, WILD} with at least one of the symbol itself; an
 * all-WILD line pays the WILD prize. Wilds never combine two symbols.
 */
export function evaluateLine(
  grid: AyutthayaGrid,
  line: number,
): AyutthayaLineWin | null {
  const coords = PAYLINES[line];
  const cells = coords.map(([reel, row]) => cellSymbol(grid, reel, row));
  const pay = (symbol: AyutthayaSymbol): AyutthayaLineWin => ({
    symbol,
    line,
    cells: coords.map(([reel, row]) => cellId(reel, row)),
    pay: PAYTABLE[symbol],
  });
  if (cells.every((s) => s === "wild")) return pay("wild");
  for (const symbol of PAYING) {
    if (symbol === "wild") continue;
    if (cells.every((s) => s === symbol || s === "wild") && cells.some((s) => s === symbol))
      return pay(symbol);
  }
  return null;
}

/** Every line win of one grid, plus the pre-feature total. */
export function evaluateGrid(grid: AyutthayaGrid): {
  wins: AyutthayaLineWin[];
  linePay: number;
} {
  const wins: AyutthayaLineWin[] = [];
  for (let line = 0; line < LINES; line += 1) {
    const win = evaluateLine(grid, line);
    if (win) wins.push(win);
  }
  return {
    wins,
    linePay: round(wins.reduce((total, win) => total + win.pay, 0)),
  };
}

/**
 * A grid is golden when at most one non-WILD kind appears (WILDs substitute).
 * The all-WILD grid is golden as "wild".
 */
export function goldenSymbol(grid: AyutthayaGrid): AyutthayaSymbol | null {
  const kinds = new Set<AyutthayaSymbol>();
  for (const reel of grid) for (const symbol of reel) kinds.add(symbol);
  const nonWild = [...kinds].filter((s) => s !== "wild");
  if (nonWild.length > 1) return null;
  return nonWild[0] ?? "wild";
}

/**
 * One paid round: the base spin plus the Golden Respin chain. Golden spins pay
 * × FEATURE_MULTIPLIER and grant one free respin; the chain stops at the first
 * non-golden spin, at MAX_SPINS spins, or at the session cap.
 */
export function playChain(rng: Random): AyutthayaSession {
  const spins: AyutthayaSpin[] = [];
  let total = 0;
  let capped = false;
  for (let i = 0; i < MAX_SPINS; i += 1) {
    const grid = drawGrid(rng);
    const { wins, linePay } = evaluateGrid(grid);
    const golden = goldenSymbol(grid);
    const featureMult = golden ? FEATURE_MULTIPLIER : 1;
    const rawPay = linePay * featureMult;
    const slice = Math.min(rawPay, MAX_SESSION_MULTIPLIER - total);
    const pay = round(Math.max(slice, 0));
    spins.push({
      grid,
      golden: golden !== null,
      goldenSymbol: golden,
      wins,
      linePay,
      featureMult,
      pay,
    });
    total = round(total + pay);
    if (pay < rawPay) {
      capped = true;
      break;
    }
    if (!golden) break;
  }
  return { spins, pay: total, capped };
}

/** Attract-mode grid shown before the first spin (two line wins, no feature). */
export const ATTRACT_GRID: AyutthayaGrid = [
  ["lotus", "A", "J"],
  ["lotus", "wild", "J"],
  ["sword", "K", "J"],
];

// ---------------------------------------------------------------------------
// Exact theoretical RTP — closed form over i.i.d. cells, verified in tests.
// ---------------------------------------------------------------------------

const WEIGHT_PROB = Object.fromEntries(
  SYMBOLS.map((s) => [s, WEIGHTS[s] / WEIGHT_TOTAL]),
) as Record<AyutthayaSymbol, number>;

/**
 * Exact expected value of one round as a fraction of the bet, at
 * payoutPercent 100. Cells are independent, so line awards are disjoint
 * events and the Golden chain is a geometric series over golden grids
 * (truncated at MAX_SPINS). The session cap is provably below 1e-6 of RTP
 * (every capped round needs a golden grid or three concurrent top lines).
 */
export function theoreticalRTP(payoutPercent = 100): number {
  const w = WEIGHT_PROB.wild;
  // Per-line award probabilities: a_s for the symbol events, aWild for the
  // all-WILD line. Events are disjoint by construction.
  const aWild = w ** 3;
  const a = Object.fromEntries(
    PAYING.map((s) => [
      s,
      s === "wild" ? aWild : (WEIGHT_PROB[s] + w) ** 3 - aWild,
    ]),
  ) as Record<AyutthayaSymbol, number>;
  // E[line win] — five identically distributed lines share the same expectation.
  let eLine = PAYTABLE.wild * aWild;
  for (const s of PAYING) if (s !== "wild") eLine += PAYTABLE[s] * a[s];
  // Golden probability: ∪ of "all nine cells ∈ {s, wild}" minus the sevenfold
  // overcount of the all-WILD grid.
  let q = 0;
  for (const s of PAYING) if (s !== "wild") q += (WEIGHT_PROB[s] + w) ** 9;
  q -= 7 * w ** 9;
  // E[W · 1_golden]: each line's expectation factored against the six cells it
  // does not occupy. W already includes the /5 line share, so the five lines
  // contribute five times the factored line term.
  let eWinGolden = 0;
  for (const s of PAYING) {
    if (s === "wild") continue;
    eWinGolden +=
      5 *
      ((PAYTABLE[s] * a[s] + PAYTABLE.wild * aWild) *
        (WEIGHT_PROB[s] + w) ** 6);
  }
  eWinGolden -= 7 * 5 * PAYTABLE.wild * w ** 9;
  const eWin = 5 * eLine;
  const mu = eWin + (FEATURE_MULTIPLIER - 1) * eWinGolden;
  const rtp = (mu * (1 - q ** MAX_SPINS)) / (1 - q);
  return (rtp * payoutPercent) / 100;
}

// ---------------------------------------------------------------------------
// Demo persistence — browser-local credits only.
// ---------------------------------------------------------------------------

export type AyutthayaSave = { credits: number; betIndex: number };

export function parseSave(raw: string | null): AyutthayaSave {
  try {
    const value = raw ? (JSON.parse(raw) as Partial<AyutthayaSave>) : null;
    const credits =
      value && Number.isFinite(value.credits) && (value.credits ?? 0) >= 0
        ? Math.floor(value.credits as number)
        : INITIAL_CREDITS;
    const betIndex =
      value &&
      Number.isInteger(value.betIndex) &&
      (value.betIndex ?? -1) >= 0 &&
      (value.betIndex ?? -1) < BETS.length
        ? (value.betIndex as number)
        : 2;
    return { credits, betIndex };
  } catch {
    return { credits: INITIAL_CREDITS, betIndex: 2 };
  }
}
