import { expect, test } from "vitest";
import { playRound } from "../../src/lib/slot/engine";
import { FEATURES } from "../../src/lib/slot/features";
import {
  evaluate,
  generateGrid,
  PAYLINES,
  reelStrips,
  symbolWeights,
} from "../../src/lib/slot/math-model";
import {
  initialState,
  DEFAULT_CONFIG,
  type Request,
  type GameState,
  type Config,
} from "../../src/lib/slot/types";
function rng(seed = 123) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const request = (patch: Partial<Request> = {}): Request => ({
  action: "spin",
  bet: 10,
  demo: true,
  requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  ...patch,
});
function clean() {
  const state = initialState();
  state.config = { ...DEFAULT_CONFIG, enabled: [] };
  return state;
}
test("twenty unique valid paylines; wild substitution excludes scatters and coins", () => {
  expect(PAYLINES).toHaveLength(20);
  expect(new Set(PAYLINES.map((l) => l.join())).size).toBe(20);
  const config = clean().config;
  const line = evaluate(
    Array.from({ length: 5 }, () => ["Sun", "Mask", "Coin"] as const).map(
      (c) => [...c],
    ),
    10,
    config,
  );
  expect(line.length).toBeGreaterThan(0);
  expect(line.every((w) => w.symbol === "Mask")).toBe(true);
  expect(
    evaluate(
      Array.from({ length: 5 }, () => ["Coin", "Sun", "Coin"]),
      10,
      config,
    ),
  ).toHaveLength(0);
});
test("volatility, variant and live hit tuning change actual strips and weights", () => {
  const config = clean().config;
  expect(reelStrips({ ...config, volatility: "low" })).not.toEqual(
    reelStrips({ ...config, volatility: "high" }),
  );
  expect(symbolWeights({ ...config, hitFrequency: 5 })).not.toEqual(
    symbolWeights({ ...config, hitFrequency: 45 }),
  );
  expect(reelStrips({ ...config, variant: "STANDARD" })).not.toEqual(
    reelStrips({ ...config, variant: "BONUS_BUY" }),
  );
  const grid = generateGrid({ ...config, mode: "megaways" }, rng());
  expect(grid.every((c) => c.length >= 2 && c.length <= 6)).toBe(true);
});
test("every one of 70 mechanics has an executable demo entry, not just a label", () => {
  expect(FEATURES).toHaveLength(70);
  for (const feature of FEATURES) {
    const state = clean();
    state.balance = 1_000_000;
    const action = [1, 58].includes(feature.id)
      ? "feature-buy"
      : feature.id === 2
        ? "bonus-buy"
        : "spin";
    let round = playRound(
      state,
      request({ action, config: { ...state.config, force: feature.id } }),
      rng(feature.id * 181),
    );
    if (feature.id === 23)
      round = playRound(
        round.state,
        request({ action: "gamble", choice: 0 }),
        () => 0.2,
      );
    expect(round.activeFeatures, `${feature.id}: ${feature.name}`).toContain(
      feature.id,
    );
    if (feature.id !== 23)
      expect(round.state.balance).toBeCloseTo(
        state.balance - round.cost + round.payout,
        2,
      );
  }
});
test("pick bonus prevents duplicate choices, pays only once, and does not disclose unpicked prizes", () => {
  let s = clean();
  s.config.force = 52;
  s = playRound(s, request(), rng()).state;
  expect(s.bonus?.prizes).toEqual([]);
  s = playRound(s, request({ action: "pick", choice: 0 }), rng()).state;
  expect(() =>
    playRound(s, request({ action: "pick", choice: 0 }), rng()),
  ).toThrow("unopened");
  expect(s.bonus?.prizes).toHaveLength(1);
  s = playRound(s, request({ action: "pick", choice: 1 }), rng()).state;
  const r = playRound(s, request({ action: "pick", choice: 2 }), rng());
  expect(r.payout).toBeGreaterThan(0);
  expect(r.state.bonus).toBeNull();
  expect(() =>
    playRound(r.state, request({ action: "pick", choice: 3 }), rng()),
  ).toThrow();
});
test("hold, link and multi-level bonuses progress and settle in finite actions", () => {
  let s = clean();
  s.config = { ...s.config, enabled: [18, 28, 29, 55], force: 29 };
  s = playRound(s, request(), rng()).state;
  expect(s.bonus?.type).toBe("hold");
  const next = playRound(s, request({ action: "respin" }), rng(123));
  expect(next.activeFeatures).toContain(29);
  expect(next.activeFeatures).toContain(28);
  const cash = playRound(next.state, request({ action: "cashout" }), rng());
  expect(cash.payout).toBeGreaterThan(0);
  expect(cash.state.bonus).toBeNull();
});
test("max win caps awards and terminates active feature; client state is not modified", () => {
  const state = clean(),
    copy = structuredClone(state);
  const round = playRound(
    state,
    request({ config: { ...state.config, force: 70 } }),
    rng(),
  );
  expect(round.payout).toBe(250000);
  expect(round.capped).toBe(true);
  expect(round.state.freeSpins).toBe(0);
  expect(state).toEqual(copy);
});
test("gamble risks credited funds, cannot repeat forever, and invalid stake is rejected", () => {
  let state = clean();
  state.config.force = 23;
  state = playRound(state, request(), rng()).state;
  const r = playRound(
    state,
    request({ action: "gamble", choice: 1 }),
    () => 0.9,
  );
  expect(r.cost).toBe(state.lastWin);
  expect(r.payout).toBe(state.lastWin * 2);
  expect(() => playRound(clean(), request({ bet: -1 }), rng())).toThrow();
  expect(() => playRound(clean(), request({ bet: 1.5 }), rng())).toThrow();
});
test("mission rewards are daily and single-claim; active features lock configuration", () => {
  let s = clean();
  s.config.force = 63;
  s = playRound(s, request(), rng()).state;
  const paid = playRound(s, request({ action: "mission" }), rng());
  expect(paid.payout).toBe(25);
  expect(() =>
    playRound(paid.state, request({ action: "mission" }), rng()),
  ).toThrow();
  s = clean();
  s.config.force = 1;
  s = playRound(s, request({ action: "feature-buy" }), rng()).state;
  expect(() =>
    playRound(
      s,
      request({ action: "configure", config: DEFAULT_CONFIG }),
      rng(),
    ),
  ).toThrow("Finish");
});
test("all evaluation modes maintain bounded grids, balances and awards across 600 simulated actions", () => {
  for (const mode of [
    "lines",
    "cluster",
    "megaways",
    "anywhere",
    "multiway",
    "dual",
  ] as Config["mode"][]) {
    let state: GameState = clean();
    state.balance = 1e8;
    state.config = {
      ...state.config,
      mode,
      enabled: [4, 8, 10, 13, 16, 30, 49, 50, 57, 70],
    };
    const random = rng(55);
    for (let i = 0; i < 100; i++) {
      const round = playRound(state, request(), random);
      expect(round.payout).toBeLessThanOrEqual(state.capStake * 25000 + 250000);
      expect(round.state.balance).toBeCloseTo(
        state.balance - round.cost + round.payout,
        2,
      );
      expect(round.frames.length).toBeLessThanOrEqual(mode === "dual" ? 12 : 6);
      state = round.state;
    }
  }
});

test("showcase retriggers and sticky respins have finite lifetime", () => {
  let state = clean();
  state.balance = 100000;
  state.config = { ...state.config, enabled: [16, 57], force: 16 };
  const random = rng(777);
  state = playRound(state, request(), random).state;
  let actions = 0;
  while (state.freeSpins > 0 && actions < 100) {
    state = playRound(state, request(), random).state;
    actions++;
  }
  expect(actions).toBeLessThanOrEqual(50);
  expect(state.freeSpins).toBe(0);
  state = clean();
  state.config.force = 46;
  state = playRound(state, request(), rng()).state;
  expect(state.respins).toBe(2);
  state = playRound(state, request({ action: "respin" }), rng()).state;
  state = playRound(state, request({ action: "respin" }), rng()).state;
  expect(state.respins).toBe(0);
});
