import { PAYTABLE } from "./model-defaults";
import {
  MODEL_SCALE,
  SYMBOLS,
  money,
  type Config,
  type Grid,
  type Random,
  type SymbolId,
  type Win,
} from "./types";
export const PAYLINES: readonly (readonly number[])[] = [
  [1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0],
  [2, 2, 2, 2, 2],
  [0, 1, 2, 1, 0],
  [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2],
  [2, 2, 1, 0, 0],
  [1, 0, 0, 0, 1],
  [1, 2, 2, 2, 1],
  [0, 1, 1, 1, 0],
  [2, 1, 1, 1, 2],
  [1, 0, 1, 2, 1],
  [1, 2, 1, 0, 1],
  [0, 1, 0, 1, 0],
  [2, 1, 2, 1, 2],
  [0, 2, 0, 2, 0],
  [2, 0, 2, 0, 2],
  [0, 2, 2, 2, 0],
  [2, 0, 0, 0, 2],
  [1, 1, 0, 1, 1],
];
export { PAYTABLE } from "./model-defaults";
export const MATH_MODEL = {
  targets: { STANDARD: 0.965, BONUS_BUY: 0.97 },
  status: "UNVERIFIED_TARGETS_NOT_CERTIFIED" as const,
  paytableScale: MODEL_SCALE,
  maxWin: 25000,
  cascadeDepth: 6,
  scatterThreshold: 3,
  maxFreeSpins: 50,
  multiplierOrder: [
    "paytable",
    "wild",
    "spotlight",
    "cascade",
    "random",
    "global",
    "free-spin",
    "ladder",
    "xPayout",
    "cap",
  ],
  wild: {
    symbol: "Mask",
    substitutes: ["10", "J", "Q", "K", "A", "Snake", "Jaguar", "Eagle"],
    excludes: ["Sun", "Coin"],
  },
};
export const REGULAR: SymbolId[] = SYMBOLS.filter(
  (s) => !["Mask", "Sun", "Coin"].includes(s),
);
const BASE_WEIGHTS = {
  low: [36, 28, 23, 19, 15, 12, 9, 7, 3, 2, 2],
  medium: [32, 25, 20, 16, 12, 8, 5, 3, 3, 3, 3],
  high: [38, 24, 18, 12, 8, 5, 3, 1, 2, 4, 4],
};
export function symbolWeights(config: Config): number[] {
  const weights = [
    ...(config.tuning?.weights ?? BASE_WEIGHTS[config.volatility]),
  ];
  if (config.tuning && config.volatility !== "high") {
    for (let i = 0; i < weights.length; i++)
      weights[i] = Math.max(
        1,
        Math.round(
          (weights[i] * BASE_WEIGHTS[config.volatility][i]) /
            BASE_WEIGHTS.high[i],
        ),
      );
  }
  // The slider changes hit propensity, not a promise of an exact empirical rate.
  // Increasing one common symbol's strip occupancy makes adjacent matches likelier.
  weights[0] = Math.round(weights[0] * (config.hitFrequency / 25) ** 1.65);
  weights[1] = Math.round(weights[1] * (1.4 - config.hitFrequency / 90));
  if (config.variant === "BONUS_BUY") {
    weights[8] += 1;
    weights[5] += 2;
  }
  if (
    config.ante ||
    config.enabled.includes(56) ||
    config.force === 56 ||
    config.force === 3
  )
    weights[9] *= 2;
  return weights.map((n) => Math.max(1, n));
}
export function reelStrips(config: Config): SymbolId[][] {
  const weights = symbolWeights(config);
  // Distinct interleaved strips, not a payout-only volatility multiplier.
  return Array.from({ length: 5 }, (_, reel) => {
    const strip: SymbolId[] = [];
    for (let pass = 0; pass < Math.max(...weights); pass++)
      for (let n = 0; n < SYMBOLS.length; n++) {
        const i = (n + reel * 3 + pass) % SYMBOLS.length;
        if (pass < weights[i]) strip.push(SYMBOLS[i]);
      }
    return strip;
  });
}
export function choose<T>(items: readonly T[], rng: Random): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}
export function generateGrid(config: Config, rng: Random, rows = 3): Grid {
  const strips = reelStrips(config);
  return strips.map((strip) =>
    Array.from(
      {
        length:
          config.mode === "megaways" ? choose([2, 3, 4, 5, 6], rng) : rows,
      },
      () => choose(strip, rng),
    ),
  );
}
export function evaluate(
  grid: Grid,
  bet: number,
  config: Config,
  bothWays = false,
): Win[] {
  const wins: Win[] = [];
  const regular = REGULAR;
  if (config.mode === "cluster") {
    for (const s of regular) {
      const visited = new Set<string>();
      for (let x = 0; x < grid.length; x++)
        for (let y = 0; y < grid[x].length; y++) {
          const key = `${x}:${y}`;
          if (visited.has(key) || ![s, "Mask"].includes(grid[x][y])) continue;
          const group: [number, number][] = [];
          const queue: [number, number][] = [[x, y]];
          visited.add(key);
          while (queue.length) {
            const [cx, cy] = queue.pop()!;
            group.push([cx, cy]);
            for (const [nx, ny] of [
              [cx - 1, cy],
              [cx + 1, cy],
              [cx, cy - 1],
              [cx, cy + 1],
            ]) {
              const k = `${nx}:${ny}`;
              if (
                grid[nx]?.[ny] &&
                [s, "Mask"].includes(grid[nx][ny]) &&
                !visited.has(k)
              ) {
                visited.add(k);
                queue.push([nx, ny]);
              }
            }
          }
          if (group.length >= 5 && group.some(([a, b]) => grid[a][b] === s))
            wins.push({
              cells: group,
              symbol: s,
              amount: money(
                (bet *
                  (config.tuning?.paytable ?? PAYTABLE)[s][2] *
                  group.length) /
                  100,
              ),
              kind: "cluster",
            });
        }
    }
  } else if (config.mode === "anywhere") {
    for (const s of regular) {
      const cells: [number, number][] = [];
      grid.forEach((col, x) =>
        col.forEach((v, y) => {
          if (v === s || v === "Mask") cells.push([x, y]);
        }),
      );
      if (cells.length >= 8)
        wins.push({
          cells,
          symbol: s,
          amount: money(
            (bet * (config.tuning?.paytable ?? PAYTABLE)[s][2] * cells.length) /
              160,
          ),
          kind: "anywhere",
        });
    }
  } else if (config.mode === "multiway" || config.mode === "megaways") {
    for (const s of regular) {
      let ways = 1,
        count = 0;
      const cells: [number, number][] = [];
      for (let x = 0; x < 5; x++) {
        const hits = grid[x].flatMap((v, y) =>
          v === s || v === "Mask" ? [y] : [],
        );
        if (!hits.length) break;
        count++;
        ways *= hits.length;
        hits.forEach((y) => cells.push([x, y]));
      }
      if (count >= 3)
        wins.push({
          cells,
          symbol: s,
          amount: money(
            (bet / 20) *
              (config.tuning?.paytable ?? PAYTABLE)[s][Math.min(2, count - 3)] *
              ways,
          ),
          kind: `${ways} ways`,
        });
    }
  } else {
    const seen = new Set<string>();
    for (const line of PAYLINES)
      for (const reverse of bothWays ? [false, true] : [false]) {
        const order = reverse ? [4, 3, 2, 1, 0] : [0, 1, 2, 3, 4];
        const cells: [number, number][] = [];
        let symbol: SymbolId = "Mask";
        for (const x of order) {
          const y = Math.min(line[x], grid[x].length - 1);
          const value = grid[x][y];
          if (value === "Sun" || value === "Coin") break;
          if (symbol === "Mask" && value !== "Mask") symbol = value;
          if (value !== symbol && value !== "Mask") break;
          cells.push([x, y]);
        }
        if (cells.length < 3) continue;
        const key = cells
          .map((c) => c.join(":"))
          .sort()
          .join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        wins.push({
          cells,
          symbol,
          amount: money(
            (bet / 20) *
              (config.tuning?.paytable ?? PAYTABLE)[symbol][
                Math.min(2, cells.length - 3)
              ],
          ),
          kind: reverse ? "right to left" : "payline",
        });
      }
  }
  return wins.map((win) => ({
    ...win,
    amount: money(
      win.amount * (config.tuning?.scale ?? MODEL_SCALE)[config.variant],
    ),
  }));
}
export function tumble(
  grid: Grid,
  wins: Win[],
  config: Config,
  rng: Random,
): Grid {
  const remove = new Set(wins.flatMap((w) => w.cells.map((c) => c.join(":"))));
  const replacement = generateGrid(config, rng);
  return grid.map((col, x) => {
    const keep = col.filter((_, y) => !remove.has(`${x}:${y}`));
    return [
      ...Array.from(
        { length: col.length - keep.length },
        (_, i) => replacement[x][i % replacement[x].length],
      ),
      ...keep,
    ];
  });
}
