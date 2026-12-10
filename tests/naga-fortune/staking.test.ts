import { beforeEach, describe, expect, it } from "vitest";
import {
  ANTE_MULT,
  BET_STEPS,
  DEFAULT_BET,
  FEATURE_BUY_COST_X,
  MAX_BET,
  MIN_BET,
  buyPrice,
  freeSpinsFor,
  normalizeBet,
  nextBet,
  totalStake,
  wayPay,
  winTierFor,
} from "@/features/naga-fortune/lib/math-model";
import { TRANSITIONS, canTransition, nextPhase, useFsm, useGame } from "@/features/naga-fortune/lib/fsm";

describe("naga fortune · whole-point staking", () => {
  it("rounds every stake to a legal whole number of points", () => {
    expect(normalizeBet(0)).toBe(MIN_BET);
    expect(normalizeBet(-9)).toBe(MIN_BET);
    expect(normalizeBet(6.7)).toBe(7);
    expect(normalizeBet(9999)).toBe(MAX_BET);
    expect(normalizeBet(Number.NaN)).toBe(MIN_BET);
    expect(DEFAULT_BET).toBeGreaterThanOrEqual(MIN_BET);
  });

  it("walks the published bet ladder in both directions", () => {
    expect(nextBet(1, 1)).toBe(2);
    expect(nextBet(10, 1)).toBe(20);
    expect(nextBet(200, 1)).toBe(MAX_BET);
    expect(nextBet(1, -1)).toBe(MIN_BET);
    expect(nextBet(20, -1)).toBe(10);
    for (const step of BET_STEPS) expect(Number.isInteger(step)).toBe(true);
  });

  it("prices ante at +25% and the buy at 100x, rounded to whole points", () => {
    expect(totalStake(20, false)).toBe(20);
    expect(totalStake(20, true)).toBe(Math.round(20 * ANTE_MULT));
    expect(totalStake(3, true)).toBe(4);
    expect(buyPrice(20)).toBe(20 * FEATURE_BUY_COST_X);
    for (const bet of [1, 7, 33, 200]) {
      expect(Number.isInteger(buyPrice(bet))).toBe(true);
      expect(Number.isInteger(totalStake(bet, true))).toBe(true);
    }
  });

  it("maps free-spin awards and win tiers", () => {
    expect([0, 1, 2].map(freeSpinsFor)).toEqual([0, 0, 0]);
    expect(freeSpinsFor(3)).toBe(12);
    expect(winTierFor(0)).toBeNull();
    expect(winTierFor(10)).toBe("nice");
    expect(winTierFor(30)).toBe("big");
    expect(winTierFor(250)).toBe("epic");
  });

  it("pays more for longer ways at every tier", () => {
    for (const symbol of ["DRAGON", "GEM", "FISH"] as const) {
      expect(wayPay(symbol, 4)).toBeGreaterThan(wayPay(symbol, 3));
      expect(wayPay(symbol, 5)).toBeGreaterThan(wayPay(symbol, 4));
    }
  });
});

describe("naga fortune · fsm + wallet", () => {
  beforeEach(() => {
    useFsm.getState().reset();
    useGame.setState({ balance: 10_000, bet: 10, freeSpinsLeft: 0, isFreeRun: false, ladder: 1 });
  });

  it("only accepts the declared transitions", () => {
    expect(canTransition("IDLE", "SPIN_REQUESTED")).toBe(true);
    expect(canTransition("SPIN_REQUESTED", "EVALUATING_WINS")).toBe(false);
    expect(nextPhase("IDLE", { type: "EVALUATION_DONE", hasWins: true })).toBe("IDLE");
    expect(nextPhase("EVALUATING_WINS", { type: "EVALUATION_DONE", hasWins: true })).toBe("TUMBLE_ACTIVE");
    expect(nextPhase("EVALUATING_WINS", { type: "EVALUATION_DONE", hasWins: false })).toBe("IDLE");
    for (const [from, to] of Object.entries(TRANSITIONS)) {
      for (const target of to) expect(canTransition(from as keyof typeof TRANSITIONS, target)).toBe(true);
    }
  });

  it("debites only affordable amounts and credits wins", () => {
    const game = useGame.getState();
    expect(game.debit(500)).toBe(true);
    expect(useGame.getState().balance).toBe(9_500);
    expect(game.debit(100_000)).toBe(false);
    expect(useGame.getState().balance).toBe(9_500);
    useGame.getState().credit(250.4);
    expect(useGame.getState().balance).toBe(9_750);
  });

  it("runs a free-spin session that decrements and restores the base mode", () => {
    const game = useGame.getState();
    game.beginFreeRun(3);
    expect(useGame.getState().isFreeRun).toBe(true);
    expect(useGame.getState().freeSpinsLeft).toBe(12);
    useGame.getState().advanceFreeRun(4);
    expect(useGame.getState().freeSpinsLeft).toBe(11);
    expect(useGame.getState().ladder).toBe(4);
    useGame.getState().endFreeRun();
    expect(useGame.getState().isFreeRun).toBe(false);
    expect(useGame.getState().ladder).toBe(1);
  });

  it("feeds the jackpot pools and pays a claim from the pool", () => {
    const before = useGame.getState().jackpots.mini;
    useGame.getState().growJackpots(1_000);
    expect(useGame.getState().jackpots.mini).toBeGreaterThan(before);
    const balance = useGame.getState().balance;
    const value = useGame.getState().claimJackpot("mini");
    expect(value).toBeGreaterThan(0);
    expect(useGame.getState().balance).toBe(balance + value);
  });
});
