import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import {
  ATTRACT_GRID,
  BETS,
  INITIAL_CREDITS,
  MAX_SESSION_MULTIPLIER,
  MAX_SPINS,
  PAYLINES,
  PAYTABLE,
  SYMBOLS,
  WEIGHTS,
  WEIGHT_TOTAL,
  type AyutthayaSymbol,
  cellId,
  demoRandom,
  drawGrid,
  evaluateGrid,
  evaluateLine,
  goldenSymbol,
  parseSave,
  playChain,
  theoreticalRTP,
  type AyutthayaGrid,
  type Random,
} from "../../src/lib/ayutthaya";

/** Deterministic LCG so engine tests never depend on chance. */
function seeded(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Scripted RNG: returns the queued values, then 0.5 forever. */
function scripted(values: number[]): Random {
  let i = 0;
  return () => values[i++] ?? 0.5;
}

/** rng() in [lo,hi) puts a drawn cell into a fixed symbol bucket. */
const bucket = (lo: number, hi: number) => (lo + hi) / 2;
const cellAt = (symbol: AyutthayaSymbol) => {
  let lo = 0;
  for (const s of SYMBOLS) {
    const hi = lo + WEIGHTS[s] / WEIGHT_TOTAL;
    if (s === symbol) return bucket(lo, hi);
    lo = hi;
  }
  return 0.99;
};
const all = (symbol: AyutthayaSymbol) =>
  Array.from({ length: 9 }, () => cellAt(symbol));

describe("Ayutthaya Gold exact math", () => {
  test("base paytable hits the designed 97.0% theoretical RTP exactly", () => {
    expect(theoreticalRTP(100)).toBeCloseTo(0.97, 6);
    // The residual is the 6-decimal literal rounding only.
    expect(Math.abs(theoreticalRTP(100) - 0.97)).toBeLessThan(1e-6);
  });

  test("payout_percent scales RTP strictly linearly, downward only", () => {
    expect(theoreticalRTP(50)).toBeCloseTo(theoreticalRTP(100) / 2, 12);
    expect(theoreticalRTP(95)).toBeCloseTo(0.97 * 0.95, 6);
    expect(theoreticalRTP(100)).toBeLessThan(1);
  });

  test("line expectation matches exhaustive enumeration of all 729 line outcomes", () => {
    // Independent derivation: enumerate every 3-cell line outcome with its
    // exact i.i.d. probability and compare with the closed form per-line EV.
    let enumerated = 0;
    for (const x of SYMBOLS)
      for (const y of SYMBOLS)
        for (const z of SYMBOLS) {
          const grid: AyutthayaGrid = [
            [x, "J", "J"],
            [y, "J", "J"],
            [z, "J", "J"],
          ];
          const win = evaluateLine(grid, 0);
          const prob =
            (WEIGHTS[x] / WEIGHT_TOTAL) *
            (WEIGHTS[y] / WEIGHT_TOTAL) *
            (WEIGHTS[z] / WEIGHT_TOTAL);
          enumerated += (win?.pay ?? 0) * prob;
        }
    const w = WEIGHTS.wild / WEIGHT_TOTAL;
    let closed = PAYTABLE.wild * w ** 3;
    for (const s of SYMBOLS) {
      if (s === "wild") continue;
      closed += PAYTABLE[s] * ((WEIGHTS[s] / WEIGHT_TOTAL + w) ** 3 - w ** 3);
    }
    expect(enumerated).toBeCloseTo(closed, 12);
  });

  test("golden probability identity holds by binomial expansion", () => {
    const w = WEIGHTS.wild / WEIGHT_TOTAL;
    for (const s of SYMBOLS) {
      if (s === "wild") continue;
      const p = WEIGHTS[s] / WEIGHT_TOTAL;
      let expansion = 0;
      for (let k = 0; k <= 9; k += 1) {
        // C(9,k) p^k w^(9-k)
        let binom = 1;
        for (let j = 0; j < k; j += 1) binom = (binom * (9 - j)) / (j + 1);
        expansion += binom * p ** k * w ** (9 - k);
      }
      expect(expansion).toBeCloseTo((p + w) ** 9, 12);
    }
  });

  test("SQL selfcheck literals mirror the shipped TS paytable and weights", () => {
    const sql = readFileSync(
      "supabase/migrations/20261210090000_ayutthaya_gold_wallet.sql",
      "utf8",
    );
    const pays = sql.match(/v_pays numeric\[\] := array\[([0-9.,\s]+)\]/)![1]
      .split(",")
      .map((x) => Number(x.trim()));
    const weights = sql.match(/v_weights numeric\[\] := array\[([0-9.,\s]+)\]/)![1]
      .split(",")
      .map((x) => Number(x.trim()));
    const order: AyutthayaSymbol[] = [
      "J",
      "Q",
      "K",
      "A",
      "lotus",
      "sword",
      "elephant",
      "prang",
    ];
    expect(pays).toEqual(order.map((s) => PAYTABLE[s]));
    expect(weights).toEqual(order.map((s) => WEIGHTS[s]));
    expect(sql).toContain("384.9103134");
    // Bet whitelist in SQL must equal the client BETS list.
    expect(
      sql
        .match(/p_bet not in \(([0-9,]+)\)/)![1]
        .split(",")
        .map(Number),
    ).toEqual([...BETS]);
  });

  test("weights sum to 1000 and pays are strictly ordered by rarity", () => {
    expect(
      SYMBOLS.reduce((total, s) => total + WEIGHTS[s], 0),
    ).toBe(WEIGHT_TOTAL);
    expect(PAYTABLE.wild).toBeGreaterThan(PAYTABLE.prang);
    expect(PAYTABLE.prang).toBeGreaterThan(PAYTABLE.elephant);
    expect(PAYTABLE.elephant).toBeGreaterThan(PAYTABLE.sword);
    expect(PAYTABLE.sword).toBeGreaterThan(PAYTABLE.lotus);
    expect(PAYTABLE.lotus).toBeGreaterThan(PAYTABLE.A);
    expect(PAYTABLE.A).toBeGreaterThan(PAYTABLE.K);
    expect(PAYTABLE.K).toBeGreaterThan(PAYTABLE.Q);
    expect(PAYTABLE.Q).toBeGreaterThan(PAYTABLE.J);
  });
});

describe("Ayutthaya Gold engine rules", () => {
  test("line awards: all-WILD pays wild, WILD substitutes exactly one kind, mixed never pays", () => {
    // Column-major grids: line 0 is grid[0][0], grid[1][0], grid[2][0].
    const wild: AyutthayaGrid = [
      ["wild", "J", "A"],
      ["wild", "Q", "lotus"],
      ["wild", "K", "sword"],
    ];
    expect(evaluateLine(wild, 0)).toMatchObject({
      symbol: "wild",
      pay: PAYTABLE.wild,
    });
    const sub: AyutthayaGrid = [
      ["prang", "J", "A"],
      ["wild", "Q", "lotus"],
      ["prang", "K", "sword"],
    ];
    expect(evaluateLine(sub, 0)).toMatchObject({
      symbol: "prang",
      pay: PAYTABLE.prang,
    });
    const mixed: AyutthayaGrid = [
      ["prang", "J", "A"],
      ["elephant", "Q", "lotus"],
      ["prang", "K", "sword"],
    ];
    expect(evaluateLine(mixed, 0)).toBeNull();
  });

  test("golden boards cover one kind with WILDs; mixed boards never pay ×10", () => {
    expect(goldenSymbol(ATTRACT_GRID)).toBeNull();
    expect(
      goldenSymbol([
        ["wild", "wild", "wild"],
        ["wild", "wild", "wild"],
        ["wild", "wild", "wild"],
      ]),
    ).toBe("wild");
    expect(
      goldenSymbol([
        ["lotus", "wild", "lotus"],
        ["wild", "lotus", "wild"],
        ["lotus", "lotus", "wild"],
      ]),
    ).toBe("lotus");
    expect(
      goldenSymbol([
        ["lotus", "wild", "sword"],
        ["wild", "lotus", "wild"],
        ["lotus", "lotus", "wild"],
      ]),
    ).toBeNull();
  });

  test("chained golden respins pay ×10 each and stop at the first non-golden grid", () => {
    // Three lotus grids (golden) then a mixed grid: 4 spins, ×10 on the first 3.
    const runs = [
      ...all("lotus"),
      ...all("lotus"),
      ...all("lotus"),
      cellAt("lotus"),
      cellAt("Q"),
      cellAt("lotus"),
      cellAt("J"),
      cellAt("K"),
      cellAt("A"),
    ];
    const session = playChain(scripted(runs));
    expect(session.spins.length).toBe(4);
    expect(session.spins.map((s) => s.featureMult)).toEqual([10, 10, 10, 1]);
    const goldSpin = PAYTABLE.lotus * 5 * 10; // 5 lines, each lotus pay, ×10
    expect(session.spins[0].pay).toBeCloseTo(goldSpin, 5);
    expect(session.pay).toBeCloseTo(goldSpin * 3 + session.spins[3].pay, 5);
    expect(session.capped).toBe(false);
  });

  test("session pay is capped at 2000x and the cap halts the chain", () => {
    // One all-wild board: 5 × wild pay × 10 = 19,245.5x -> capped at 2,000x.
    const session = playChain(scripted(all("wild")));
    expect(session.capped).toBe(true);
    expect(session.pay).toBe(MAX_SESSION_MULTIPLIER);
    expect(session.spins.length).toBe(1);
    expect(session.spins[0].pay).toBe(MAX_SESSION_MULTIPLIER);
  });

  test("playChain invariants hold for 20k seeded rounds", () => {
    const rng = seeded(20261210);
    for (let i = 0; i < 20000; i += 1) {
      const session = playChain(rng);
      expect(session.spins.length).toBeGreaterThanOrEqual(1);
      expect(session.spins.length).toBeLessThanOrEqual(MAX_SPINS);
      let total = 0;
      for (let j = 0; j < session.spins.length; j += 1) {
        const spin = session.spins[j];
        expect(spin.pay).toBeCloseTo(Math.min(spin.linePay * spin.featureMult, MAX_SESSION_MULTIPLIER - total), 5);
        expect(spin.golden).toBe(spin.featureMult === 10);
        if (j < session.spins.length - 1) expect(spin.golden).toBe(true);
        total += spin.pay;
      }
      expect(session.pay).toBeCloseTo(total, 5);
      expect(session.pay).toBeLessThanOrEqual(MAX_SESSION_MULTIPLIER);
      if (session.capped) expect(session.pay).toBe(MAX_SESSION_MULTIPLIER);
    }
  });

  test("the engine is deterministic: identical seeds replay identical sessions", () => {
    const a = playChain(seeded(42));
    const b = playChain(seeded(42));
    expect(a).toEqual(b);
  });

  test("demo draws are crypto-seeded and grids stay inside the symbol set", () => {
    const grid = drawGrid(demoRandom);
    expect(grid.length).toBe(3);
    for (const reel of grid) {
      expect(reel.length).toBe(3);
      for (const symbol of reel) expect(SYMBOLS).toContain(symbol);
    }
    const grid2 = drawGrid(demoRandom);
    expect(grid2).not.toEqual(grid);
  });

  test("evaluateGrid totals every payline exactly", () => {
    const wins = evaluateGrid(ATTRACT_GRID);
    expect(wins.wins.length).toBe(1);
    expect(wins.wins[0]).toMatchObject({ symbol: "J", line: 2 });
    expect(wins.linePay).toBeCloseTo(PAYTABLE.J, 6);
    expect(PAYLINES.length).toBe(5);
    expect(ATTRACT_GRID[0][2]).toBe("J");
    expect(cellId(0, 2)).toBe(2);
  });

  test("demo save parsing falls back safely", () => {
    expect(parseSave(null)).toEqual({
      credits: INITIAL_CREDITS,
      betIndex: 2,
    });
    expect(parseSave("not json")).toEqual({
      credits: INITIAL_CREDITS,
      betIndex: 2,
    });
    expect(parseSave('{"credits":-5,"betIndex":99}')).toEqual({
      credits: INITIAL_CREDITS,
      betIndex: 2,
    });
    expect(parseSave('{"credits":120,"betIndex":0}')).toEqual({
      credits: 120,
      betIndex: 0,
    });
  });
});
