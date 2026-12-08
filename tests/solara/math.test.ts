import assert from "node:assert/strict";
import test from "node:test";
import {
  ATTRACT_GRID,
  FREE_SPINS,
  INITIAL_CREDITS,
  MAX_CASCADES,
  MAX_SESSION_MULTIPLIER,
  PAYTABLE,
  SYMBOLS,
  cellId,
  drawGrid,
  evaluateGrid,
  generateSession,
  generateSpin,
  parseSave,
  refillGrid,
  validGrid,
  type SolaraGrid,
} from "../../src/lib/solara";

const empty = (): SolaraGrid =>
  Array.from({ length: 5 }, () => Array(4).fill("scatter"));
function seeded(seed: number) {
  let n = seed;
  return () => {
    n ^= n << 13;
    n ^= n >>> 17;
    n ^= n << 5;
    return (n >>> 0) / 2 ** 32;
  };
}
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} != ${expected}`);

test("ways multiply all matching rows, including wilds, from the left only", () => {
  const grid = empty();
  grid[0][0] = grid[0][1] = "jaguar";
  grid[1][0] = "wild";
  grid[1][1] = "jaguar";
  grid[2][3] = "jaguar";
  const wins = evaluateGrid(grid);
  assert.equal(wins.length, 1);
  assert.equal(wins[0].reels, 3);
  assert.equal(wins[0].ways, 4);
  assert.deepEqual(wins[0].cells, [0, 1, 4, 5, 11]);
  near(wins[0].pay, PAYTABLE.jaguar[0] * 4);
  grid[0] = Array(4).fill("scatter");
  assert.equal(evaluateGrid(grid).length, 0);
});

test("5 reels and maximum 1,024 ways; scatters never substitute or pay", () => {
  const grid: SolaraGrid = Array.from({ length: 5 }, () => Array(4).fill("A"));
  const [win] = evaluateGrid(grid);
  assert.equal(win.reels, 5);
  assert.equal(win.ways, 1024);
  near(win.pay, PAYTABLE.A[2] * 1024);
  assert.equal(evaluateGrid(empty()).length, 0);
  grid[2] = Array(4).fill("scatter");
  assert.equal(evaluateGrid(grid).length, 0);
});

test("simultaneous symbols share wilds without losing either win", () => {
  const grid = empty();
  grid[0][0] = "A";
  grid[0][1] = "K";
  grid[1][0] = "wild";
  grid[2][0] = "A";
  grid[2][1] = "K";
  const wins = evaluateGrid(grid);
  assert.deepEqual(
    wins.map((w) => w.symbol),
    ["A", "K"],
  );
  assert.equal(new Set(wins.flatMap((w) => w.cells)).size, 5);
});

test("tumbles preserve survivor order and refill only removed slots", () => {
  const grid = ATTRACT_GRID.map((col) => [...col]);
  const result = refillGrid(grid, [cellId(0, 1), cellId(0, 3)], () => 0);
  assert.deepEqual(result[0], ["jaguar", "jaguar", "A", "K"]);
  assert.deepEqual(result.slice(1), grid.slice(1));
  assert.deepEqual(grid[0], ATTRACT_GRID[0]);
});

test("scatter bonus triggers once; free spins do not retrigger", () => {
  const session = generateSession(() => 0.99999);
  assert.equal(session.spins.length, 9);
  assert.equal(session.awardedFreeSpins, FREE_SPINS);
  assert.equal(session.spins[0].freeSpins, FREE_SPINS);
  session.spins.slice(1).forEach((s) => {
    assert.equal(s.freeSpins, 0);
    assert.equal(s.steps[0].multiplier, 2);
  });
  const preview = generateSession(() => 0.99999, true);
  assert.equal(preview.spins.length, FREE_SPINS);
  assert.equal(preview.pay, 0);
});

test("cascade limit, multipliers and payout caps are enforced", () => {
  const spin = generateSpin(() => 0.8);
  assert.ok(spin.steps.length <= MAX_CASCADES);
  assert.ok(spin.pay <= MAX_SESSION_MULTIPLIER);
  assert.deepEqual(
    spin.steps.slice(0, 4).map((s) => s.multiplier),
    [1, 2, 3, 5],
  );
  const bonus = generateSpin(() => 0.8, true);
  assert.deepEqual(
    bonus.steps.slice(0, 4).map((s) => s.multiplier),
    [2, 4, 6, 10],
  );
  const session = generateSession(() => 0, true);
  assert.equal(session.pay, MAX_SESSION_MULTIPLIER);
  assert.equal(session.capped, true);
});

test("seeded outcomes are reproducible, valid, finite, immutable and wild-restricted", () => {
  assert.deepEqual(generateSession(seeded(111)), generateSession(seeded(111)));
  const rng = seeded(12345);
  for (let i = 0; i < 2000; i++) {
    const grid = drawGrid(rng);
    assert.ok(validGrid(grid));
    assert.ok(!grid[0].includes("wild") && !grid[4].includes("wild"));
    assert.ok(grid.flat().every((s) => SYMBOLS.includes(s)));
    const result = generateSession(rng);
    assert.ok(
      Number.isFinite(result.pay) &&
        result.pay >= 0 &&
        result.pay <= MAX_SESSION_MULTIPLIER,
    );
    for (const spin of result.spins) {
      assert.ok(spin.steps.length <= MAX_CASCADES);
      spin.steps.forEach((step) => {
        assert.ok(validGrid(step.grid));
        const before = JSON.stringify(step.grid);
        evaluateGrid(step.grid);
        assert.equal(JSON.stringify(step.grid), before);
      });
    }
  }
});

test("local save parser rejects corrupt data and filters bad history", () => {
  for (const raw of [
    null,
    "{",
    "{}",
    '{"version":1,"credits":-1}',
    '{"version":1,"credits":"50000"}',
  ])
    assert.equal(parseSave(raw).credits, INITIAL_CREDITS);
  const record = {
    id: "demo",
    at: "2026-12-08T00:00:00.000Z",
    bet: 50,
    cost: 50,
    payout: 10,
    bonus: false,
  };
  const saved = parseSave(
    JSON.stringify({
      version: 1,
      credits: 1234.56,
      lastGrid: ATTRACT_GRID,
      records: [null, {}, record, { ...record, at: "bad-date" }],
    }),
  );
  assert.equal(saved.credits, 1234.56);
  assert.deepEqual(saved.records, [record]);
  assert.equal(
    parseSave(JSON.stringify({ ...saved, records: Array(30).fill(record) }))
      .records.length,
    20,
  );
  assert.equal(
    parseSave(JSON.stringify({ ...saved, credits: 1e13 })).credits,
    INITIAL_CREDITS,
  );
});
