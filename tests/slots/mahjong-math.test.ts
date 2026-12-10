import { describe, expect, test } from "vitest";
import {
  BASE_LADDER,
  COIN_SIZES,
  FREE_LADDER,
  INITIAL_CREDITS,
  LINES_BET,
  MAX_LEVEL,
  MAX_SESSION_MULTIPLIER,
  PAYTABLE,
  ROWS_PER_REEL,
  RTP_CALIBRATION,
  SYMBOLS,
  betTotal,
  cellId,
  demoRandom,
  evaluateGrid,
  parseSave,
  playSession,
  playSpin,
  reelOf,
  rowOf,
  validBet,
  type MahjongGrid,
  type Random,
} from "../../src/lib/mahjong";
import { MAHJONG_VALID_BETS } from "../../src/lib/mahjong-wallet";

function seeded(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function gridOf(rows: string[][]): MahjongGrid {
  return rows as MahjongGrid;
}

describe("Mahjong Siam layout", () => {
  test("board is 4-5-5-5-4 = 23 cells / 2000 ways", () => {
    expect([...ROWS_PER_REEL]).toEqual([4, 5, 5, 5, 4]);
    const total = ROWS_PER_REEL.reduce((a, b) => a + b, 0);
    expect(total).toBe(23);
    expect(ROWS_PER_REEL.reduce((p, r) => p * r, 1)).toBe(2000);
  });

  test("cellId/reelOf/rowOf round-trip across the stepped board", () => {
    for (let reel = 0; reel < 5; reel += 1) {
      for (let row = 0; row < ROWS_PER_REEL[reel]; row += 1) {
        const id = cellId(reel, row);
        expect(reelOf(id)).toBe(reel);
        expect(rowOf(id)).toBe(row);
      }
    }
  });

  test("demoRandom produces uniform values in [0, 1)", () => {
    const rng = demoRandom();
    for (let i = 0; i < 200; i += 1) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("Mahjong Siam evaluation", () => {
  test("ways pays are the product of matching cells across the run", () => {
    // Reel rows: 4,5,5,5,4. Two dots2 + one wild on reels 1-3, nothing reel 4.
    const grid = gridOf([
      ["dots2", "dots2", "wan2", "redz"],
      ["dots2", "wild", "bamboo2", "greenf", "jade"],
      ["dots2", "wan5", "scatter", "ingot", "wan8"],
      ["greenf", "redz", "bamboo5", "dots3", "bamboo8"],
      ["wan2", "wan8", "dots5", "jade"],
    ]);
    const ev = evaluateGrid(grid);
    const dots = ev.wins.find((w) => w.symbol === "dots2");
    expect(dots).toBeTruthy();
    // reel1: 2 dots + 0 wild = 2? reel1 cells: dots2,dots2,wan2,redz → 2
    // reel2: dots2,wild → 2 ; reel3: dots2 → 1 → ways 2×2×1 = 4, run 3
    expect(dots!.run).toBe(3);
    expect(dots!.ways).toBe(4);
    expect(dots!.pay).toBeCloseTo(
      (PAYTABLE.dots2[0] / 20) * RTP_CALIBRATION * 4,
      8,
    );
  });

  test("scatter pays anywhere with 3+; gold winners convert to WILD set", () => {
    const spin = playSpin(seeded(11), false);
    for (const step of spin.steps) {
      const goldToWildExpected = step.winCells.filter((id) => {
        const reel = reelOf(id);
        const row = rowOf(id);
        return step.gold[reel][row] && step.grid[reel][row] !== "wild";
      });
      expect([...step.goldToWild].sort((a, b) => a - b)).toEqual(
        [...goldToWildExpected].sort((a, b) => a - b),
      );
      if (step.scatterCount < 3) expect(step.scatterPay).toBe(0);
    }
  });

  test("cascade multipliers follow the base ladder x1→x5", () => {
    let sawChain = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const spin = playSpin(seeded(seed), false);
      spin.steps.forEach((step, i) => {
        expect(step.mult).toBe(BASE_LADDER[Math.min(i, BASE_LADDER.length - 1)]);
      });
      if (spin.steps.length > 1) sawChain += 1;
    }
    expect(sawChain).toBeGreaterThan(0);
    const free = playSpin(seeded(5), true);
    free.steps.forEach((step, i) => {
      expect(step.mult).toBe(FREE_LADDER[Math.min(i, FREE_LADDER.length - 1)]);
    });
  });

  test("3/4/5 scatters award exactly 10/12/14 free spins", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const spin = playSpin(seeded(seed * 17), false);
      if (spin.scatterCount >= 3) {
        expect(spin.freeSpinsAwarded).toBe(
          10 + Math.min(2 * (spin.scatterCount - 3), 4),
        );
      } else {
        expect(spin.freeSpinsAwarded).toBe(0);
      }
    }
  });

  test("sessions never exceed the 2,000× cap and pay = Σ spin.pay", () => {
    for (let seed = 1; seed <= 120; seed += 1) {
      const session = playSession(seeded(seed * 31 + 7));
      expect(session.pay).toBeLessThanOrEqual(MAX_SESSION_MULTIPLIER);
      expect(session.pay).toBeCloseTo(
        session.spins.reduce((sum, s) => sum + s.pay, 0),
        6,
      );
      if (session.capped) expect(session.pay).toBe(MAX_SESSION_MULTIPLIER);
    }
  });
});

describe("Mahjong Siam betting", () => {
  test("bet wheel totals match MAHJONG_VALID_BETS exactly", () => {
    const derived = new Set<number>();
    for (const coin of COIN_SIZES)
      for (let level = 1; level <= MAX_LEVEL; level += 1)
        derived.add(betTotal(coin, level));
    expect([...derived].sort((a, b) => a - b)).toEqual([...MAHJONG_VALID_BETS]);
    expect(MAHJONG_VALID_BETS).toContain(10);
    expect(MAHJONG_VALID_BETS).toContain(1000);
    expect(MAHJONG_VALID_BETS).not.toContain(150); // not representable
    expect(betTotal(0.5, 1)).toBe(10);
    expect(betTotal(5, 10)).toBe(1000);
    expect(LINES_BET).toBe(20);
  });

  test("validBet enforces coin sizes, level bounds and bet range", () => {
    expect(validBet(0.5, 1)).toBe(true);
    expect(validBet(5, 10)).toBe(true);
    expect(validBet(0.3, 1)).toBe(false);
    expect(validBet(1, 0)).toBe(false);
    expect(validBet(1, 11)).toBe(false);
  });

  test("parseSave clamps credits and selectors", () => {
    expect(parseSave(null)).toEqual({
      credits: 0,
      coinIndex: 1,
      level: 1,
    });
    const max = parseSave({
      credits: 10 ** 9,
      coinIndex: 99,
      level: 99,
    });
    expect(max.credits).toBe(INITIAL_CREDITS);
    expect(max.coinIndex).toBe(COIN_SIZES.length - 1);
    expect(max.level).toBe(MAX_LEVEL);
  });
});

describe("Mahjong Siam calibrated RTP (seeded Monte Carlo)", () => {
  test("60k seeded sessions land at ≈97% (documented tolerance)", () => {
    const rng = seeded(20261210);
    const N = 60_000;
    let total = 0;
    for (let i = 0; i < N; i += 1) total += playSession(rng).pay;
    const rtp = total / N;
    // scripts/simulate-mahjong.ts measures 0.970 at 500k spins. The 60k
    // tolerance absorbs sampling noise around the calibrated table.
    expect(rtp).toBeGreaterThan(0.9);
    expect(rtp).toBeLessThan(1.04);
    expect(RTP_CALIBRATION).toBeGreaterThan(0);
    expect(RTP_CALIBRATION).toBeLessThanOrEqual(1);
  });
});

describe("Mahjong Siam paytable sanity", () => {
  test("every symbol has three ascending coin pays", () => {
    for (const symbol of SYMBOLS) {
      const [a, b, c] = PAYTABLE[symbol];
      expect(a).toBeGreaterThan(0);
      expect(b).toBeGreaterThanOrEqual(a);
      expect(c).toBeGreaterThanOrEqual(b);
    }
  });
});
