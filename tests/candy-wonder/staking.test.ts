import { beforeEach, describe, expect, it } from "vitest";
import { MAX_BET, MIN_BET, buyCost, normalizeBet, spinCost, useGame } from "@/features/candy-wonder/lib/fsm";

/**
 * The site wallet has no fractional points, so every staking path must resolve to a whole number.
 * These tests exist because the deck previously offered 0.1 / 0.2 / 0.5 stakes, which produced a
 * balance the ledger could never represent.
 */
describe("whole-point staking", () => {
  beforeEach(() => {
    useGame.setState({ bet: MIN_BET, ante: false });
  });

  it("clamps a stake into the legal whole-point range", () => {
    expect(normalizeBet(0.1)).toBe(1);
    expect(normalizeBet(0.6)).toBe(1);
    expect(normalizeBet(0)).toBe(1);
    expect(normalizeBet(-40)).toBe(1);
    expect(normalizeBet(2.4)).toBe(2);
    expect(normalizeBet(2.6)).toBe(3);
    expect(normalizeBet(10_000)).toBe(MAX_BET);
    expect(normalizeBet(Number.NaN)).toBe(MIN_BET);
  });

  it("never stores a fractional bet, even if asked to", () => {
    useGame.getState().setBet(0.06);
    expect(useGame.getState().bet).toBe(1);
    useGame.getState().setBet(0.6);
    expect(useGame.getState().bet).toBe(1);
    useGame.getState().setBet(7.5);
    expect(useGame.getState().bet).toBe(8);
    for (const value of [1, 3, 50, 200]) {
      useGame.getState().setBet(value);
      expect(Number.isInteger(useGame.getState().bet)).toBe(true);
    }
  });

  it("keeps the ante surcharge and the feature buy on whole points", () => {
    useGame.setState({ bet: 3, ante: false });
    expect(spinCost(useGame.getState())).toBe(3);
    useGame.setState({ ante: true });
    // 3 x 1.25 = 3.75, rounded to 4 whole points
    expect(spinCost(useGame.getState())).toBe(4);
    expect(Number.isInteger(spinCost(useGame.getState()))).toBe(true);

    for (const bet of [1, 2, 3, 7, 25, 200]) {
      expect(Number.isInteger(buyCost(bet))).toBe(true);
      expect(buyCost(bet)).toBe(normalizeBet(bet) * 100);
    }
  });

  it("starts the session on a whole-point stake", () => {
    expect(Number.isInteger(MIN_BET)).toBe(true);
    expect(MIN_BET).toBe(1);
  });
});
