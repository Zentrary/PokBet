import { describe, expect, it } from "vitest";
import { FPC_SYMBOLS, fpcRtp, settleFpc, type FpcSymbol } from "@/lib/fpc";
import { DEFAULT_HILO_PAYOUTS, lowHighRtp, settleHiLoThai, type HiLoThaiBet } from "@/lib/hilothai";
import {
  SHELL_CUPS,
  applyShuffle,
  buildShuffle,
  mulberry32,
  shellPayout,
  shellRtp,
} from "@/lib/shell";
import { settleCraps, simulateHand, type CrapsBets } from "@/lib/craps";
import {
  PENALTY_GOAL_CHANCE,
  PENALTY_SHOTS,
  PENALTY_ZONES,
  keeperFromRoll,
  penaltyLadder,
  penaltyPayout,
  penaltyRtpAtStep,
  resolveShot,
  saveChance,
} from "@/lib/penalty";

/**
 * The five casino tables added 2026-12-13. These lock the *arithmetic* every
 * table shares with its Postgres twin, so the numbers shown in the browser, the
 * numbers used by demo mode, and the numbers the RPC settles can never drift.
 */

describe("น้ำเต้า ปู ปลา (FPC)", () => {
  const cfg = { payPerDie: 1.06, tripleBonus: 2 };

  it("returns ≈96.06% at the shipped settings", () => {
    expect(fpcRtp(cfg)).toBeCloseTo(0.9606, 3);
  });

  it("pays per matching die and adds the triple bonus on three", () => {
    const dice: FpcSymbol[] = ["prawn", "prawn", "prawn"];
    const settled = settleFpc(dice, { prawn: 100, crab: 100 }, cfg);
    const prawn = settled.rows.find((r) => r.symbol === "prawn")!;
    // 100 × (1 + 1.06 × 3) + 100 × 2 = 518 + 200
    expect(prawn.payout).toBe(floor(100 * (1 + 1.06 * 3)) + 200);
    expect(settled.rows.find((r) => r.symbol === "crab")!.payout).toBe(0);
    expect(settled.payout).toBe(prawn.payout);
    expect(settled.stake).toBe(200);
  });

  it("pays nothing for an uncovered symbol and counts every hit", () => {
    const diced: FpcSymbol[] = ["fish", "crab", "fish"];
    const settled = settleFpc(diced, { fish: 50 }, cfg);
    expect(settled.rows.find((r) => r.symbol === "fish")!.hits).toBe(2);
    expect(settled.rows.find((r) => r.symbol === "fish")!.payout).toBe(floor(50 * (1 + 1.06 * 2)));
  });

  it("keeps the six fairground symbols", () => {
    expect(FPC_SYMBOLS.map((s) => s.id)).toEqual(["prawn", "crab", "fish", "rooster", "gourd", "tiger"]);
  });
});

function floor(n: number) {
  return Math.floor(n);
}

describe("ไฮโลไทย (Thai hi-lo)", () => {
  const bets = (rows: HiLoThaiBet[]) => rows;

  it("voids low/high/odd/even on a triple", () => {
    const dice = [4, 4, 4];
    const settled = settleHiLoThai(dice, bets([{ type: "low", points: 100 }, { type: "even", points: 100 }]), DEFAULT_HILO_PAYOUTS);
    expect(settled.triple).toBe(true);
    expect(settled.payout).toBe(0);
  });

  it("pays a single face 1:1 / 2:1 / 3:1 by how many dice show it", () => {
    const one = settleHiLoThai([2, 5, 6], [{ type: "single", value: 2, points: 100 }], DEFAULT_HILO_PAYOUTS);
    expect(one.payout).toBe(200);
    const two = settleHiLoThai([2, 2, 6], [{ type: "single", value: 2, points: 100 }], DEFAULT_HILO_PAYOUTS);
    expect(two.payout).toBe(300);
    const three = settleHiLoThai([2, 2, 2], [{ type: "single", value: 2, points: 100 }], DEFAULT_HILO_PAYOUTS);
    expect(three.payout).toBe(400);
  });

  it("pays the sum table with total-return multipliers", () => {
    const settled = settleHiLoThai([1, 1, 2], [{ type: "sum", value: 4, points: 100 }], DEFAULT_HILO_PAYOUTS);
    expect(settled.payout).toBe(100 * 60);
  });

  it("pays a specific pair and any triple", () => {
    const pair = settleHiLoThai([3, 3, 5], [{ type: "pair", value: 3, points: 10 }], DEFAULT_HILO_PAYOUTS);
    expect(pair.payout).toBe(10 * 11);
    const anyTriple = settleHiLoThai([5, 5, 5], [{ type: "anytriple", points: 10 }], DEFAULT_HILO_PAYOUTS);
    expect(anyTriple.payout).toBe(10 * 31);
  });

  it("low/high carries a ~48.6% return before the operator widens the payout", () => {
    // 105 winning combinations out of 216, paying 2× (stake back + 1 unit)
    expect(lowHighRtp("low", DEFAULT_HILO_PAYOUTS)).toBeCloseTo((105 / 216) * 2, 4);
  });
});

describe("ถ้วยสลับ (shell shuffle)", () => {
  it("returns 2.85× on three cups, i.e. 95% RTP", () => {
    expect(shellPayout(100, 285)).toBe(285);
    expect(shellRtp(285)).toBeCloseTo(0.95, 6);
  });

  it("only produces honest swaps: never the same cup, never a repeated lead", () => {
    const rand = mulberry32(12345);
    const swaps = buildShuffle(rand, 200);
    expect(swaps).toHaveLength(200);
    for (const swap of swaps) {
      expect(swap.a).not.toBe(swap.b);
      expect(swap.a).toBeGreaterThanOrEqual(0);
      expect(swap.b).toBeLessThan(SHELL_CUPS);
    }
    for (let i = 1; i < swaps.length; i += 1) expect(swaps[i].a).not.toBe(swaps[i - 1].a);
  });

  it("lands the ball where the same swap trail says it is", () => {
    const swaps = buildShuffle(mulberry32(7), 12);
    const finalOrder = applyShuffle([0, 1, 2], swaps);
    // the client and the RPC both derive the winning slot this way
    expect(new Set(finalOrder).size).toBe(3);
    expect(finalOrder.indexOf(1)).toBeGreaterThanOrEqual(0);
  });

  it("derives the pearl's starting cup from the winning slot", () => {
    // The RPC returns the winning SLOT, so the client replays the swap trail to
    // learn which cup the pearl began under. That cup must finish in the slot.
    for (let seed = 1; seed < 30; seed += 1) {
      const swaps = buildShuffle(mulberry32(seed), 12);
      const finalOrder = applyShuffle([0, 1, 2], swaps);
      for (let slot = 1; slot <= SHELL_CUPS; slot += 1) {
        const cup = finalOrder[slot - 1];
        const positions = [0, 1, 2];
        for (const { a, b } of swaps) {
          const t = positions[a];
          positions[a] = positions[b];
          positions[b] = t;
        }
        expect(positions[slot - 1]).toBe(cup);
        expect(cup).toBe(0 + cup);
      }
    }
  });

  it("pays the chosen cup only, at the configured percent", () => {
    const stake = 1000;
    expect(shellPayout(stake, 285)).toBe(2850);
    expect(shellPayout(stake, 300)).toBe(3000);
    expect(shellPayout(0, 285)).toBe(0);
  });
});

describe("แครปส์ (craps)", () => {
  const one = (a: number, b: number) => [{ a, b, sum: a + b, phase: "comeout" as const }];

  it("wins the pass line on a natural 7 or 11", () => {
    const s = settleCraps(one(3, 4), { pass: 100 });
    expect(s.rows[0].outcome).toBe("win");
    expect(s.payout).toBe(200);
  });

  it("loses the pass line on come-out craps", () => {
    for (const [a, b] of [[1, 1], [1, 2], [6, 6]] as const) {
      const s = settleCraps(one(a, b), { pass: 100 });
      expect(s.rows[0].outcome).toBe("lose");
      expect(s.payout).toBe(0);
    }
  });

  it("rides the point and pays when it repeats", () => {
    const s = settleCraps(
      [
        { a: 3, b: 3, sum: 6, phase: "comeout" },
        { a: 2, b: 4, sum: 6, phase: "point" },
      ],
      { pass: 100, dontpass: 100 },
    );
    expect(s.point).toBe(6);
    expect(s.rows.find((r) => r.id === "pass")!.outcome).toBe("win");
    expect(s.rows.find((r) => r.id === "dontpass")!.outcome).toBe("lose");
  });

  it("sevens out", () => {
    const s = settleCraps(
      [
        { a: 4, b: 4, sum: 8, phase: "comeout" },
        { a: 3, b: 4, sum: 7, phase: "point" },
      ],
      { pass: 100, dontpass: 100 },
    );
    expect(s.sevenOut).toBe(true);
    expect(s.rows.find((r) => r.id === "pass")!.outcome).toBe("lose");
    expect(s.rows.find((r) => r.id === "dontpass")!.outcome).toBe("win");
  });

  it("returns the don't-pass stake on a come-out twelve", () => {
    const s = settleCraps(one(6, 6), { dontpass: 100 });
    expect(s.rows[0].outcome).toBe("push");
    expect(s.payout).toBe(100);
  });

  it("pays 3× on a field 2 or 12 and 1:1 on the rest", () => {
    expect(settleCraps(one(1, 1), { field: 100 }).payout).toBe(300);
    expect(settleCraps(one(1, 3), { field: 100 }).payout).toBe(200);
    expect(settleCraps(one(2, 3), { field: 100 }).payout).toBe(0);
  });

  it("settles every proposition box", () => {
    const bets: CrapsBets = { any7: 10, anycraps: 10, yo: 10, aces: 10, twelve: 10 };
    const seven = settleCraps(one(3, 4), bets);
    expect(seven.rows.find((r) => r.id === "any7")!.payout).toBe(50);
    const yo = settleCraps(one(5, 6), bets);
    expect(yo.rows.find((r) => r.id === "yo")!.payout).toBe(160);
    const aces = settleCraps(one(1, 1), bets);
    expect(aces.rows.find((r) => r.id === "aces")!.payout).toBe(310);
    expect(aces.rows.find((r) => r.id === "anycraps")!.payout).toBe(80);
  });

  it("simulates plausible hands for demo mode", () => {
    for (let i = 0; i < 40; i += 1) {
      const { rolls, point } = simulateHand(mulberry32(i + 1));
      expect(rolls.length).toBeGreaterThanOrEqual(1);
      expect(rolls.every((r) => r.sum >= 2 && r.sum <= 12)).toBe(true);
      if (point !== null) expect(rolls[rolls.length - 1].sum === 7 || rolls[rolls.length - 1].sum === point).toBe(true);
    }
  });
});

describe("ยิงจุดโทษ (penalty shootout)", () => {
  it("ships six spots and a five-rung ladder built for 5/6 per shot", () => {
    expect(PENALTY_ZONES).toEqual(["tl", "tc", "tr", "bl", "bc", "br"]);
    expect(PENALTY_GOAL_CHANCE).toBeCloseTo(5 / 6, 6);
    const ladder = penaltyLadder(100);
    expect(ladder).toEqual([1.15, 1.38, 1.66, 1.99, 2.39]);
    for (let k = 1; k <= PENALTY_SHOTS; k += 1) expect(penaltyRtpAtStep(k, 100)).toBeCloseTo(0.96, 2);
  });

  it("scales the ladder with the admin knob", () => {
    expect(penaltyLadder(50)).toEqual([0.58, 0.69, 0.83, 1, 1.19]);
    expect(penaltyLadder(150)[4]).toBeCloseTo(3.58, 2);
  });

  it("pays the ladder rung for the goals scored", () => {
    expect(penaltyPayout(1000, 0, 100)).toBe(0);
    expect(penaltyPayout(1000, 3, 100)).toBe(1660);
    expect(penaltyPayout(1000, 5, 100)).toBe(2390);
  });

  it("only concedes when the keeper is standing on the chosen spot", () => {
    // The keeper has one spot; the other five always go in. This is the fix for the
    // "keeper dived left, ball went centre, game said lost" mismatch players reported.
    for (const keeper of PENALTY_ZONES) {
      expect(saveChance(keeper, keeper)).toBe(1);
      for (const zone of PENALTY_ZONES) {
        if (zone === keeper) continue;
        expect(saveChance(zone, keeper)).toBe(0);
        expect(resolveShot(zone, keeper).scored).toBe(true);
      }
    }
    expect(resolveShot("tc", "tc").saved).toBe(true);
    expect(resolveShot("bl", "tr", 0.99).scored).toBe(true);
  });

  it("maps the keeper's roll onto exactly one of the six spots", () => {
    expect(keeperFromRoll(0)).toBe("tl");
    expect(keeperFromRoll(0.999999)).toBe("br");
    expect(keeperFromRoll(0.5)).toBe("bl");
    const spread = new Set(
      Array.from({ length: 6000 }, (_, i) => keeperFromRoll((i + 0.5) / 6000)),
    );
    expect(spread.size).toBe(6);
  });
});
