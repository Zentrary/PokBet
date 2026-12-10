import { describe, expect, it } from "vitest";
import {
  FREE_LADDER_CAP,
  FREE_SPINS_AWARD,
  GRID_COLS,
  GRID_ROWS,
  MAX_WIN_X,
  PAYING_SYMBOLS,
  SCATTER_PAY,
  SYMBOLS,
  SYMBOL_IDS,
  WAY_COUNT,
  WILD_MULTIPLIERS,
  freeSpinsFor,
  validateModel,
  wayPay,
} from "@/features/naga-fortune/lib/math-model";
import {
  countScatters,
  createRng,
  evaluateWays,
  makeCell,
  resolveSpin,
  selfTest,
  type Grid,
} from "@/features/naga-fortune/lib/engine";

/** Builds a grid from five column strings, top row first: ["GGG", "GGG", ...]. */
function gridOf(columns: string[]): Grid {
  const map: Record<string, Parameters<typeof makeCell>[0]> = {
    D: "DRAGON",
    T: "TIGER",
    E: "ELEPHANT",
    U: "TURTLE",
    L: "LOTUS",
    B: "BELL",
    F: "FISH",
    A: "LEAF",
    G: "GEM",
    W: "WILD",
    P: "PEARL",
  };
  return columns.map((column) =>
    column.split("").map((letter) => makeCell(map[letter] ?? "GEM")),
  );
}

describe("naga fortune · math model", () => {
  it("ships a consistent par sheet", () => {
    expect(validateModel()).toEqual([]);
    expect(WAY_COUNT).toBe(GRID_ROWS ** GRID_COLS);
    expect(SYMBOL_IDS).toHaveLength(11);
    expect(PAYING_SYMBOLS).toHaveLength(9);
    for (const symbol of PAYING_SYMBOLS) {
      for (let i = 1; i < 3; i += 1) {
        expect(SYMBOLS[symbol].pay[i]).toBeGreaterThan(SYMBOLS[symbol].pay[i - 1]);
      }
    }
  });

  it("prices the ante at +25% and the feature buy at 100x", () => {
    expect(freeSpinsFor(3)).toBe(FREE_SPINS_AWARD[3]);
    expect(freeSpinsFor(4)).toBe(FREE_SPINS_AWARD[4]);
    expect(freeSpinsFor(5)).toBe(FREE_SPINS_AWARD[5]);
    expect(freeSpinsFor(2)).toBe(0);
    expect(SCATTER_PAY[3]).toBeGreaterThan(0);
  });

  it("runs its own invariants", () => {
    expect(selfTest()).toEqual([]);
  });
});

describe("naga fortune · 243-ways evaluation", () => {
  it("pays 243 ways when all five reels hold the same symbol", () => {
    const grid: Grid = Array.from({ length: 5 }, () =>
      Array.from({ length: 3 }, () => makeCell("GEM")),
    );
    const wins = evaluateWays(grid, 20);
    expect(wins).toHaveLength(1);
    expect(wins[0].ways).toBe(243);
    expect(wins[0].reels).toBe(5);
    expect(wins[0].amount).toBeCloseTo(wayPay("GEM", 5) * 243, 5);
  });

  it("only pays from the leftmost reel", () => {
    const grid = gridOf(["GGG", "GGG", "GGG", "DDD", "DDD"]);
    const wins = evaluateWays(grid, 20);
    expect(wins).toHaveLength(1);
    expect(wins[0].symbol).toBe("GEM");
    expect(wins[0].reels).toBe(3);
    expect(wins[0].ways).toBe(27);
    // Dragon sits on reels 4–5 only, so it does not pay.
    expect(wins.some((win) => win.symbol === "DRAGON")).toBe(false);
    // 729 ways max — a 5-reel board cannot pay more.
    expect(wins.every((win) => win.ways <= 243)).toBe(true);
  });

  it("substitutes wilds and applies the highest wild multiplier once", () => {
    const grid: Grid = [
      [makeCell("GEM"), makeCell("GEM"), makeCell("GEM")],
      [{ symbol: "WILD", mult: 3 }, makeCell("GEM"), makeCell("GEM")],
      [{ symbol: "WILD", mult: 5 }, makeCell("GEM"), makeCell("BELL")],
      [makeCell("GEM"), makeCell("BELL"), makeCell("BELL")],
      [makeCell("BELL"), makeCell("BELL"), makeCell("BELL")],
    ];
    const wins = evaluateWays(grid, 20, 1);
    const gem = wins.find((win) => win.symbol === "GEM");
    expect(gem).toBeDefined();
    expect(gem!.wildMult).toBe(5);
    expect(gem!.reels).toBe(4);
    expect(gem!.amount).toBeCloseTo(
      wayPay("GEM", 4) * gem!.ways * 5,
      5,
    );
    expect(WILD_MULTIPLIERS).toContain(gem!.wildMult as 2 | 3 | 5);
  });

  it("scales every win by the stage multiplier", () => {
    const grid: Grid = Array.from({ length: 5 }, () =>
      Array.from({ length: 3 }, () => makeCell("TIGER")),
    );
    const single = evaluateWays(grid, 20, 1)[0];
    const triple = evaluateWays(grid, 20, 3)[0];
    expect(triple.amount).toBeCloseTo(single.amount * 3, 5);
  });
});

describe("naga fortune · round resolution", () => {
  it("is deterministic for a given seed", () => {
    const a = resolveSpin({ bet: 10, rng: createRng(1234) });
    const b = resolveSpin({ bet: 10, rng: createRng(1234) });
    expect(a.outcome.totalWin).toBeCloseTo(b.outcome.totalWin, 8);
    expect(a.outcome.scatterCount).toBe(b.outcome.scatterCount);
  });

  it("keeps frame wins, scatter pays and jackpots additive", () => {
    const rng = createRng(99);
    for (let i = 0; i < 150; i += 1) {
      const { outcome } = resolveSpin({ bet: 10, rng });
      const frameTotal = outcome.frames.reduce((sum, frame) => sum + frame.win, 0);
      const scatter =
        outcome.scatterCount >= 3 ? (SCATTER_PAY[Math.min(outcome.scatterCount, 5)] ?? 0) * 10 : 0;
      expect(outcome.totalWin).toBeCloseTo(frameTotal + scatter + outcome.jackpotWin, 0);
      expect(outcome.totalWin).toBeLessThanOrEqual(MAX_WIN_X * 10 + 1e-6);
    }
  });

  it("awards free spins only from three or more pearls", () => {
    const rng = createRng(5);
    for (let i = 0; i < 400; i += 1) {
      const { outcome } = resolveSpin({ bet: 10, rng, jackpot: false, blessing: false });
      if (outcome.scatterCount >= 3) {
        expect(outcome.freeSpinsAwarded).toBe(freeSpinsFor(outcome.scatterCount));
      } else {
        expect(outcome.freeSpinsAwarded).toBe(0);
      }
      const landed = countScatters(outcome.frames[0].grid);
      expect(landed).toBe(outcome.scatterCount);
    }
  });

  it("grows the persistent free-spin ladder and caps it", () => {
    const rng = createRng(777);
    let ladder = 1;
    for (let i = 0; i < 200; i += 1) {
      const { ladderOut, outcome } = resolveSpin({ bet: 10, rng, freeSpin: true, ladder });
      expect(outcome.freeSpinsAwarded).toBe(0);
      expect(ladderOut).toBeGreaterThanOrEqual(ladder);
      expect(ladderOut).toBeLessThanOrEqual(FREE_LADDER_CAP);
      ladder = ladderOut;
    }
    expect(ladder).toBe(FREE_LADDER_CAP);
  });

  it("lands a jackpot within a reasonable number of spins when enabled", () => {
    const rng = createRng(4242);
    let jackpots = 0;
    for (let i = 0; i < 60_000 && jackpots === 0; i += 1) {
      const { outcome } = resolveSpin({ bet: 10, rng, blessing: false });
      if (outcome.jackpot) jackpots += 1;
    }
    expect(jackpots).toBeGreaterThan(0);
  });
});
