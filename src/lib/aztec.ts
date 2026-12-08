/** Independent math shared by demo and server playback. Not provider code or certified RTP. */
export const REELS = 6,
  UNITS = 5,
  MAX_EVALUATIONS = 8,
  CAP = 2000;
export const SYMBOLS = [
  "gold",
  "mask",
  "bird",
  "serpent",
  "jade",
  "flower",
  "A",
  "K",
  "Q",
  "J",
  "10",
  "wild",
  "scatter",
] as const;
export type SymbolId = (typeof SYMBOLS)[number];
export const PAYING = SYMBOLS.slice(0, 11);
export const NAMES: Record<SymbolId, readonly [string, string]> = {
  gold: ["หน้ากากทอง", "Golden mask"],
  mask: ["หน้ากากแดง", "Red mask"],
  bird: ["วิหค", "Bird"],
  serpent: ["อสรพิษ", "Serpent"],
  jade: ["หยก", "Jade"],
  flower: ["ดอกไม้หิน", "Stone flower"],
  A: ["A", "A"],
  K: ["K", "K"],
  Q: ["Q", "Q"],
  J: ["J", "J"],
  "10": ["10", "10"],
  wild: ["WILD", "WILD"],
  scatter: ["SCATTER", "SCATTER"],
};
export type Tile = {
  id: number;
  symbol: SymbolId;
  height: number;
  gold: boolean;
};
export type Board = { columns: Tile[][]; top: (Tile | null)[] };
export type Win = {
  symbol: SymbolId;
  reels: number;
  ways: number;
  pay: number;
  ids: number[];
};
export type Step = {
  board: Board;
  wins: Win[];
  removed: number[];
  transformed: number[];
  multiplier: number;
  pay: number;
};
export type Spin = { steps: Step[]; pay: number; freeSpins: number };
export type Session = {
  spins: Spin[];
  pay: number;
  freeSpins: number;
  capped: boolean;
};
const BASE_TABLE: Record<string, readonly number[]> = {
  gold: [0.06, 0.12, 0.25, 0.6],
  mask: [0.045, 0.09, 0.18, 0.4],
  bird: [0.035, 0.07, 0.14, 0.3],
  serpent: [0.03, 0.06, 0.12, 0.25],
  jade: [0.025, 0.05, 0.1, 0.2],
  flower: [0.02, 0.04, 0.08, 0.16],
  A: [0.015, 0.03, 0.06, 0.12],
  K: [0.013, 0.026, 0.052, 0.1],
  Q: [0.011, 0.022, 0.044, 0.085],
  J: [0.01, 0.02, 0.04, 0.075],
  "10": [0.009, 0.018, 0.036, 0.065],
};
// Prototype design calibration, not the provider's paytable or a certified RTP.
export const TABLE: Record<string, readonly number[]> = Object.fromEntries(
  Object.entries(BASE_TABLE).map(([symbol, values]) => [
    symbol,
    values.map((value) => Math.round(value * 3.8 * 1e6) / 1e6),
  ]),
);
const round = (n: number) => Math.round((n + Number.EPSILON) * 1e6) / 1e6;
export function random() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
}
export type MathConfig = { scatterWeight: number; goldChance: number };
export const DEFAULT_MATH: MathConfig = {
  scatterWeight: 2.4,
  goldChance: 0.055,
};
export function symbol(
  reel: number,
  rng: () => number,
  config = DEFAULT_MATH,
): SymbolId {
  const weights = [
    6,
    7,
    8,
    9,
    10,
    11,
    13,
    14,
    15,
    16,
    17,
    reel > 0 && reel < 5 ? 1.6 : 0,
    config.scatterWeight,
  ];
  let n = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) {
    n -= weights[i];
    if (n < 0) return SYMBOLS[i];
  }
  return "scatter";
}
function tile(
  reel: number,
  height: number,
  rng: () => number,
  next: () => number,
  config = DEFAULT_MATH,
): Tile {
  const s = symbol(reel, rng, config);
  return {
    id: next(),
    symbol: s,
    height,
    gold:
      reel > 0 &&
      reel < 5 &&
      s !== "scatter" &&
      s !== "wild" &&
      rng() < config.goldChance,
  };
}
function fill(
  reel: number,
  units: number,
  rng: () => number,
  next: () => number,
  config = DEFAULT_MATH,
): Tile[] {
  const result: Tile[] = [];
  let left = units;
  while (left) {
    const height = Math.min(left, rng() < 0.76 ? 1 : rng() < 0.75 ? 2 : 3);
    result.push(tile(reel, height, rng, next, config));
    left -= height;
  }
  return result;
}
export function makeBoard(
  rng: () => number,
  next: () => number,
  config = DEFAULT_MATH,
): Board {
  return {
    columns: Array.from({ length: REELS }, (_, r) =>
      fill(r, UNITS, rng, next, config),
    ),
    top: Array.from({ length: REELS }, (_, r) =>
      r > 0 && r < 5 ? tile(r, 1, rng, next, config) : null,
    ),
  };
}
export function all(board: Board, reel: number) {
  return [
    ...(board.top[reel] ? [board.top[reel]!] : []),
    ...board.columns[reel],
  ];
}
export function ways(board: Board) {
  return board.columns.reduce((n, _, r) => n * all(board, r).length, 1);
}
export function evaluate(board: Board): Win[] {
  const wins: Win[] = [];
  for (const s of PAYING) {
    let count = 1,
      reels = 0;
    const ids: number[] = [];
    for (let r = 0; r < REELS; r++) {
      const hits = all(board, r).filter(
        (t) => t.symbol === s || t.symbol === "wild",
      );
      if (!hits.length) break;
      reels++;
      count *= hits.length;
      ids.push(...hits.map((t) => t.id));
    }
    if (reels >= 3)
      wins.push({
        symbol: s,
        reels,
        ways: count,
        pay: round(TABLE[s][reels - 3] * count),
        ids,
      });
  }
  return wins;
}
export function cascade(
  board: Board,
  removed: number[],
  transformed: number[],
  rng: () => number,
  next: () => number,
  config = DEFAULT_MATH,
): Board {
  const remove = new Set(removed),
    wild = new Set(transformed);
  const convert = (t: Tile): Tile =>
    wild.has(t.id) ? { ...t, symbol: "wild", gold: false } : t;
  return {
    columns: board.columns.map((col, r) => {
      const kept = col.filter((t) => !remove.has(t.id)).map(convert);
      return [
        ...fill(
          r,
          UNITS - kept.reduce((n, t) => n + t.height, 0),
          rng,
          next,
          config,
        ),
        ...kept,
      ];
    }),
    top: board.top.map((t, r) =>
      t
        ? remove.has(t.id)
          ? tile(r, 1, rng, next, config)
          : convert(t)
        : null,
    ),
  };
}
export function generateSpin(
  rng: () => number,
  next: () => number,
  bonus = false,
  config = DEFAULT_MATH,
): Spin {
  let board = makeBoard(rng, next, config),
    pay = 0,
    scatter = 0;
  const steps: Step[] = [];
  for (let n = 0; n < MAX_EVALUATIONS; n++) {
    const wins = evaluate(board),
      hit = new Set(wins.flatMap((w) => w.ids));
    const tiles = board.columns
      .flat()
      .concat(board.top.filter((t): t is Tile => !!t));
    const transformed = tiles
        .filter((t) => hit.has(t.id) && t.gold)
        .map((t) => t.id),
      removed = tiles.filter((t) => hit.has(t.id) && !t.gold).map((t) => t.id);
    const multiplier = [1, 2, 3, 5][Math.min(n, 3)] * (bonus ? 2 : 1),
      award = Math.min(
        CAP - pay,
        round(wins.reduce((a, w) => a + w.pay, 0) * multiplier),
      );
    pay = round(pay + award);
    scatter = Math.max(
      scatter,
      tiles.filter((t) => t.symbol === "scatter").length,
    );
    steps.push({ board, wins, removed, transformed, multiplier, pay: award });
    if (!wins.length || pay >= CAP || n === MAX_EVALUATIONS - 1) break;
    board = cascade(board, removed, transformed, rng, next, config);
  }
  return {
    steps,
    pay,
    freeSpins:
      !bonus && scatter >= 4 ? Math.min(20, 10 + (scatter - 4) * 2) : 0,
  };
}
export function generateSession(
  rng: () => number = random,
  preview = false,
  config = DEFAULT_MATH,
): Session {
  let id = 0;
  const next = () => ++id,
    spins: Spin[] = preview ? [] : [generateSpin(rng, next, false, config)];
  const freeSpins = preview ? 10 : spins[0].freeSpins;
  for (let n = 0; n < freeSpins; n++)
    spins.push(generateSpin(rng, next, true, config));
  const raw = round(spins.reduce((a, s) => a + s.pay, 0));
  return { spins, pay: Math.min(CAP, raw), freeSpins, capped: raw >= CAP };
}
export const COINS = [0.03, 0.1, 0.3, 0.9] as const;
export type Bet = { coin: number; level: number };
export const amount = (b: Bet) => Math.round(b.coin * b.level * 20 * 100) / 100;
export type RecordEntry = {
  id: string;
  at: string;
  bet: number;
  cost: number;
  payout: number;
  bonus: number;
  preview: boolean;
};
export type Save = { version: 1; credits: number; records: RecordEntry[] };
export const SAVE_KEY = "tcg_aztec_independent_demo_v1",
  INITIAL = 100000;
export function parseSave(raw: string | null): Save {
  const empty: Save = { version: 1, credits: INITIAL, records: [] };
  try {
    const s = JSON.parse(raw ?? "null");
    if (
      s?.version !== 1 ||
      !Number.isFinite(s.credits) ||
      s.credits < 0 ||
      s.credits > 1e12
    )
      return empty;
    return {
      version: 1,
      credits: s.credits,
      records: Array.isArray(s.records)
        ? s.records
            .filter(
              (r: RecordEntry) =>
                r &&
                typeof r.id === "string" &&
                Number.isFinite(Date.parse(r.at)) &&
                [r.bet, r.cost, r.payout, r.bonus].every(
                  (n) => Number.isFinite(n) && n >= 0,
                ) &&
                typeof r.preview === "boolean",
            )
            .slice(0, 30)
        : [],
    };
  } catch {
    return empty;
  }
}
/** Decorative example only; never used as a drawn paid result. */
export function attract(): Board {
  let id = 0;
  const t = (symbol: SymbolId, height = 1, gold = false): Tile => ({
    id: ++id,
    symbol,
    height,
    gold,
  });
  return {
    columns: [
      [t("A"), t("mask"), t("scatter"), t("Q"), t("jade")],
      [t("gold", 2, true), t("A"), t("flower", 2)],
      [t("wild"), t("wild"), t("K"), t("jade", 2)],
      [t("bird"), t("serpent", 2), t("Q"), t("J")],
      [t("10"), t("scatter", 2), t("flower"), t("mask")],
      [t("jade"), t("A"), t("bird"), t("Q"), t("10")],
    ],
    top: [null, t("mask"), t("wild"), t("gold"), t("bird"), null],
  };
}
