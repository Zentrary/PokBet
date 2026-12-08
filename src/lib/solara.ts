/** Solara v1 — independent shared math, not a certified gaming RNG.
 * Paid draws use server-side CSPRNG and atomic wallet settlement; browser draws are demo only.
 * All outcomes are drawn before playback. Rendering never changes a result.
 * Column-major 5 × 4 grid; matching left-to-right on 3+ consecutive reels.
 */
export const SOLARA_VERSION = 1;
export const REELS = 5;
export const ROWS = 4;
export const MAX_CASCADES = 8;
export const FREE_SPINS = 8;
export const MAX_SESSION_MULTIPLIER = 2000;
export const BETS = [10, 20, 50, 100, 200, 500] as const;
export const INITIAL_CREDITS = 50000;
export const SYMBOLS = [
  "jaguar",
  "quetzal",
  "serpent",
  "A",
  "K",
  "Q",
  "J",
  "wild",
  "scatter",
] as const;
export type SolaraSymbol = (typeof SYMBOLS)[number];
export type SolaraGrid = SolaraSymbol[][];
export const PAYING = SYMBOLS.slice(0, 7) as SolaraSymbol[];
const BASE_PAYTABLE: Record<string, readonly [number, number, number]> = {
  jaguar: [0.35, 1.0, 3],
  quetzal: [0.25, 0.7, 2],
  serpent: [0.18, 0.5, 1.5],
  A: [0.1, 0.25, 0.65],
  K: [0.08, 0.2, 0.5],
  Q: [0.06, 0.16, 0.4],
  J: [0.05, 0.13, 0.35],
};
// Demo design calibration only, not a certified RTP claim.
export const PAYTABLE: Record<string, readonly number[]> = Object.fromEntries(
  Object.entries(BASE_PAYTABLE).map(([symbol, pays]) => [
    symbol,
    pays.map((pay) => Math.round(pay * 0.285 * 100000) / 100000),
  ]),
);
export const SYMBOL_NAMES: Record<SolaraSymbol, [string, string]> = {
  jaguar: ["ราชันจากัวร์", "Jaguar king"],
  quetzal: ["วิหคหยก", "Jade quetzal"],
  serpent: ["นาคาอเมทิสต์", "Amethyst serpent"],
  A: ["อักขระ A", "Rune A"],
  K: ["อักขระ K", "Rune K"],
  Q: ["อักขระ Q", "Rune Q"],
  J: ["อักขระ J", "Rune J"],
  wild: ["สุริยัน · WILD", "Sun · WILD"],
  scatter: ["วิหาร · SCATTER", "Temple · SCATTER"],
};
export type SolaraWin = {
  symbol: SolaraSymbol;
  reels: number;
  ways: number;
  cells: number[];
  pay: number;
};
export type SolaraStep = {
  grid: SolaraGrid;
  wins: SolaraWin[];
  cells: number[];
  multiplier: number;
  pay: number;
};
export type SolaraSpin = {
  steps: SolaraStep[];
  pay: number;
  scatters: number;
  freeSpins: number;
  capped: boolean;
};
export type SolaraSession = {
  spins: SolaraSpin[];
  pay: number;
  awardedFreeSpins: number;
  capped: boolean;
};
export const cellId = (reel: number, row: number) => reel * ROWS + row;
const round = (value: number) =>
  Math.round((value + Number.EPSILON) * 1000000) / 1000000;

/** Web Crypto is used for demo draws too, but this is NOT a certified gaming RNG. */
export function demoRandom(): number {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0] / 0x100000000;
}
export type SolaraMathConfig = { scatterWeight: number; wildWeight: number };
export const DEFAULT_MATH: SolaraMathConfig = {
  scatterWeight: 1.3,
  wildWeight: 2,
};
export function drawSymbol(
  reel: number,
  rng: () => number,
  config = DEFAULT_MATH,
): SolaraSymbol {
  // Wilds are restricted to reels 2–4, and do not substitute for Scatter.
  const weights = [
    7,
    9,
    11,
    18,
    19,
    20,
    21,
    reel > 0 && reel < 4 ? config.wildWeight : 0,
    config.scatterWeight,
  ];
  let draw = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) {
    draw -= weights[i];
    if (draw < 0) return SYMBOLS[i];
  }
  return "scatter";
}
export function drawGrid(rng: () => number, config = DEFAULT_MATH): SolaraGrid {
  return Array.from({ length: REELS }, (_, reel) =>
    Array.from({ length: ROWS }, () => drawSymbol(reel, rng, config)),
  );
}
export function evaluateGrid(grid: SolaraGrid): SolaraWin[] {
  const wins: SolaraWin[] = [];
  for (const symbol of PAYING) {
    const cells: number[] = [];
    let ways = 1,
      reels = 0;
    for (let reel = 0; reel < REELS; reel++) {
      const matches = grid[reel].flatMap((s, row) =>
        s === symbol || s === "wild" ? [cellId(reel, row)] : [],
      );
      if (!matches.length) break;
      reels++;
      ways *= matches.length;
      cells.push(...matches);
    }
    if (reels >= 3)
      wins.push({
        symbol,
        reels,
        ways,
        cells,
        pay: round(PAYTABLE[symbol][reels - 3] * ways),
      });
  }
  return wins;
}
export function refillGrid(
  grid: SolaraGrid,
  removed: number[],
  rng: () => number,
  config = DEFAULT_MATH,
): SolaraGrid {
  const set = new Set(removed);
  return grid.map((column, reel) => {
    const kept = column.filter((_, row) => !set.has(cellId(reel, row)));
    return [
      ...Array.from({ length: ROWS - kept.length }, () =>
        drawSymbol(reel, rng, config),
      ),
      ...kept,
    ];
  });
}
export function generateSpin(
  rng: () => number = demoRandom,
  bonus = false,
  config = DEFAULT_MATH,
): SolaraSpin {
  let grid = drawGrid(rng, config),
    pay = 0,
    scatters = 0,
    capped = false;
  const steps: SolaraStep[] = [];
  for (let i = 0; i < MAX_CASCADES; i++) {
    const wins = evaluateGrid(grid);
    const multiplier = [1, 2, 3, 5][Math.min(i, 3)] * (bonus ? 2 : 1);
    const cells = [...new Set(wins.flatMap((w) => w.cells))];
    const stepPay = Math.min(
      MAX_SESSION_MULTIPLIER - pay,
      round(wins.reduce((a, w) => a + w.pay, 0) * multiplier),
    );
    scatters = Math.max(
      scatters,
      grid.flat().filter((s) => s === "scatter").length,
    );
    steps.push({ grid, wins, cells, multiplier, pay: stepPay });
    pay = round(pay + stepPay);
    if (pay >= MAX_SESSION_MULTIPLIER) {
      capped = true;
      break;
    }
    if (!wins.length || i === MAX_CASCADES - 1) break;
    grid = refillGrid(grid, cells, rng, config);
  }
  return {
    steps,
    pay,
    scatters,
    freeSpins: !bonus && scatters >= 3 ? FREE_SPINS : 0,
    capped,
  };
}
/** One immutable outcome includes the paid spin and its entire bonus. */
export function generateSession(
  rng: () => number = demoRandom,
  bonusPreview = false,
  config = DEFAULT_MATH,
): SolaraSession {
  const spins: SolaraSpin[] = bonusPreview
    ? []
    : [generateSpin(rng, false, config)];
  const awardedFreeSpins = bonusPreview ? FREE_SPINS : spins[0].freeSpins;
  for (let i = 0; i < awardedFreeSpins; i++)
    spins.push(generateSpin(rng, true, config));
  const raw = round(spins.reduce((a, s) => a + s.pay, 0));
  return {
    spins,
    pay: Math.min(MAX_SESSION_MULTIPLIER, raw),
    awardedFreeSpins,
    capped: raw >= MAX_SESSION_MULTIPLIER || spins.some((s) => s.capped),
  };
}
/** Decorative attract board. Never used as a paid outcome. */
export const ATTRACT_GRID: SolaraGrid = [
  ["A", "jaguar", "K", "serpent"],
  ["quetzal", "Q", "wild", "A"],
  ["scatter", "serpent", "jaguar", "K"],
  ["J", "wild", "quetzal", "Q"],
  ["jaguar", "A", "scatter", "serpent"],
];

export type SolaraRecord = {
  id: string;
  at: string;
  bet: number;
  cost: number;
  payout: number;
  bonus: boolean;
};
export type SolaraSave = {
  version: 1;
  credits: number;
  records: SolaraRecord[];
  lastGrid: SolaraGrid;
};
export const SAVE_KEY = "tcg_solara_demo_v1";
export function validGrid(grid: unknown): grid is SolaraGrid {
  return (
    Array.isArray(grid) &&
    grid.length === REELS &&
    grid.every(
      (c) =>
        Array.isArray(c) &&
        c.length === ROWS &&
        c.every((s) => SYMBOLS.includes(s)),
    )
  );
}
export function parseSave(raw: string | null): SolaraSave {
  const fallback: SolaraSave = {
    version: 1,
    credits: INITIAL_CREDITS,
    records: [],
    lastGrid: ATTRACT_GRID,
  };
  try {
    const s = JSON.parse(raw ?? "null");
    if (
      s?.version !== 1 ||
      !Number.isFinite(s.credits) ||
      s.credits < 0 ||
      s.credits > 1e12 ||
      !validGrid(s.lastGrid)
    )
      return fallback;
    return {
      version: 1,
      credits: s.credits,
      lastGrid: s.lastGrid,
      records: Array.isArray(s.records)
        ? s.records
            .filter(
              (r: SolaraRecord) =>
                r &&
                typeof r.id === "string" &&
                typeof r.at === "string" &&
                Number.isFinite(Date.parse(r.at)) &&
                typeof r.bonus === "boolean" &&
                [r.bet, r.cost, r.payout].every(
                  (n) => Number.isFinite(n) && n >= 0,
                ),
            )
            .slice(0, 20)
        : [],
    };
  } catch {
    return fallback;
  }
}
