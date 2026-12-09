import { expect, test } from "vitest";
import {
  DEFAULT_OPERATOR,
  DEFAULT_TUNING,
  checkOperatorBet,
  parseOperator,
  realRelease,
  validateSettings,
} from "../../src/lib/slot/operator-config";
import { initialState } from "../../src/lib/slot/types";
import { playRound } from "../../src/lib/slot/engine";
import { evaluate, reelStrips } from "../../src/lib/slot/math-model";

test("settings are strictly validated and release approvals cannot float across revisions", () => {
  const c = structuredClone(DEFAULT_OPERATOR);
  expect(parseOperator(c)).toEqual(c);
  const env = {
    AZTEC_GOLD_REAL_ENABLED: "true",
    AZTEC_GOLD_MATH_APPROVED: "true",
    AZTEC_GOLD_APPROVED_REVISION: "1",
    AZTEC_GOLD_SESSION_SECRET: "x".repeat(32),
  };
  expect(realRelease(c, env)).toBe(false);
  c.enabled = true;
  expect(realRelease(c, env)).toBe(true);
  c.revision++;
  expect(realRelease(c, env)).toBe(false);
  c.revision--;
  c.settings.rules.enabled.push(64);
  expect(realRelease(c, env)).toBe(false);
  const bad = structuredClone(c.settings);
  bad.rules.force = 70;
  expect(() => validateSettings(bad)).toThrow();
  expect(() => validateSettings({ ...c.settings, maxBet: 0 })).toThrow();
  expect(() =>
    validateSettings({ ...c.settings, minBet: 2, maxBet: 11, betStep: 2 }),
  ).toThrow();
  expect(() => checkOperatorBet(0, c.settings)).toThrow();
});
test("operator weights, paytable and variant scale actually alter strips and wins", () => {
  const c = structuredClone(DEFAULT_OPERATOR.settings.rules);
  c.enabled = [];
  c.tuning.weights = Array(11).fill(1);
  c.tuning.weights[0] = 100;
  expect(reelStrips(c)[0].filter((s) => s === "10").length).toBe(100);
  const board = Array.from({ length: 5 }, () => ["A", "A", "A"] as const).map(
    (x) => [...x],
  );
  const before = evaluate(board, 20, c).reduce((sum, w) => sum + w.amount, 0);
  c.tuning.paytable.A = [16, 40, 120];
  expect(
    evaluate(board, 20, c).reduce((sum, w) => sum + w.amount, 0),
  ).toBeCloseTo(before * 2, 0);
  c.tuning.scale.STANDARD = 0.1;
  expect(evaluate(board, 20, c)[0].amount).toBe(12);
});
test("real-point rounding happens inside engine accounting and config snapshot remains stable", () => {
  const state = initialState();
  state.config = {
    ...structuredClone(DEFAULT_OPERATOR.settings.rules),
    enabled: [],
    ante: true,
  };
  const round = playRound(
    state,
    { action: "spin", bet: 1, demo: false, requestId: "test" },
    () => 0.1,
    { integerPoints: true },
  );
  expect(round.cost).toBe(2);
  expect(Number.isInteger(round.payout)).toBe(true);
  expect(round.state.balance).toBe(state.balance - round.cost + round.payout);
  expect(round.state.lastWin).toBe(round.payout);
});
test("operator buy price, free-spin counts, lifetime limit and cap are honored", () => {
  let state = initialState();
  state.config = {
    ...structuredClone(DEFAULT_OPERATOR.settings.rules),
    enabled: [1],
    force: null,
  };
  state.config.tuning!.featureBuy = 7;
  state.config.tuning!.freeSpins = 3;
  const buy = playRound(
    state,
    { action: "feature-buy", bet: 10, demo: true, requestId: "test" },
    () => 0.5,
  );
  expect(buy.cost).toBe(70);
  expect(buy.state.freeSpins).toBe(3);
  expect(buy.state.freeAwarded).toBe(3);
  state = initialState();
  state.config.force = 70;
  const capped = playRound(
    state,
    { action: "spin", bet: 10, demo: true, requestId: "test" },
    () => 0.5,
    { tuning: { ...DEFAULT_TUNING, maxWin: 100 } },
  );
  expect(capped.payout).toBe(1000);
  expect(capped.capped).toBe(true);
});
