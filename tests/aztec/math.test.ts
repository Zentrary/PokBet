import assert from "node:assert/strict";
import test from "node:test";
import {
  CAP,
  COINS,
  INITIAL,
  MAX_EVALUATIONS,
  SYMBOLS,
  TABLE,
  all,
  amount,
  cascade,
  evaluate,
  generateSession,
  makeBoard,
  parseSave,
  ways,
  type Board,
  type Tile,
} from "../../src/lib/aztec";
function seed(s: number) {
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 2 ** 32;
  };
}
function setup() {
  let n = 0;
  return () => ++n;
}
function check(board: Board) {
  assert.equal(board.columns.length, 6);
  assert.equal(board.top.length, 6);
  const ids: number[] = [];
  board.columns.forEach((col, r) => {
    assert.equal(
      col.reduce((n, t) => n + t.height, 0),
      5,
    );
    if (r === 0 || r === 5) assert.equal(board.top[r], null);
    else assert.ok(board.top[r]);
    all(board, r).forEach((t) => {
      assert.ok(Number.isInteger(t.height) && t.height > 0 && t.height <= 3);
      assert.ok(SYMBOLS.includes(t.symbol));
      if (r === 0 || r === 5) {
        assert.equal(t.gold, false);
        assert.notEqual(t.symbol, "wild");
      }
      ids.push(t.id);
    });
  });
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ways(board) <= 32400 && ways(board) > 0);
}
test("6 main reels conserve unit height; top cells, IDs, Wilds and ways stay valid", () => {
  const rng = seed(20261208),
    next = setup();
  for (let n = 0; n < 2000; n++) check(makeBoard(rng, next));
});
test("matching counts logical tiles, not occupied unit height, and includes top row", () => {
  let id = 0;
  const tile = (symbol: Tile["symbol"], height: number): Tile => ({
    id: ++id,
    symbol,
    height,
    gold: false,
  });
  const b: Board = {
    columns: Array.from({ length: 6 }, () => [
      tile("scatter", 3),
      tile("scatter", 2),
    ]),
    top: [
      null,
      tile("scatter", 1),
      tile("scatter", 1),
      tile("scatter", 1),
      tile("scatter", 1),
      null,
    ],
  };
  b.columns[0][0].symbol = "A";
  b.columns[1][0].symbol = "wild";
  b.top[1]!.symbol = "A";
  b.columns[2][0].symbol = "A";
  const [w] = evaluate(b);
  assert.equal(w.symbol, "A");
  assert.equal(w.reels, 3);
  assert.equal(w.ways, 2);
  assert.ok(Math.abs(w.pay - TABLE.A[0] * 2) < 1e-6);
  b.columns[0][0].symbol = "scatter";
  assert.equal(evaluate(b).length, 0);
});
test("winning gold survives as same-size Wild; only other winning tiles disappear", () => {
  let id = 100;
  const b = makeBoard(seed(97), () => ++id);
  b.columns[1][0].gold = true;
  b.columns[1][0].symbol = "A";
  const original = b.columns[1][0],
    removed = b.columns[1][1];
  const before = JSON.stringify(b);
  const result = cascade(b, [removed.id], [original.id], seed(323), () => ++id);
  const wild = result.columns[1].find((t) => t.id === original.id)!;
  assert.equal(wild.symbol, "wild");
  assert.equal(wild.height, original.height);
  assert.equal(wild.gold, false);
  assert.equal(
    result.columns[1].some((t) => t.id === removed.id),
    false,
  );
  check(result);
  assert.equal(JSON.stringify(b), before);
  assert.equal(b.columns[1][0].symbol, "A");
});
test("bonus is awarded once, capped at 20, with no free-spin retriggers", () => {
  const s = generateSession(() => 0.99999);
  assert.equal(s.freeSpins, 20);
  assert.equal(s.spins.length, 21);
  assert.equal(s.pay, 0);
  s.spins.slice(1).forEach((spin) => {
    assert.equal(spin.freeSpins, 0);
    assert.equal(spin.steps[0].multiplier, 2);
  });
  const preview = generateSession(() => 0.99999, true);
  assert.equal(preview.freeSpins, 10);
  assert.equal(preview.spins.length, 10);
});
test("determinism, cascade caps and session payout invariants", () => {
  assert.deepEqual(generateSession(seed(2)), generateSession(seed(2)));
  assert.equal(generateSession(() => 0).pay, CAP);
  const rng = seed(23);
  for (let i = 0; i < 3000; i++) {
    const s = generateSession(rng);
    assert.ok(Number.isFinite(s.pay) && s.pay >= 0 && s.pay <= CAP);
    for (const spin of s.spins) {
      assert.ok(spin.steps.length <= MAX_EVALUATIONS);
      spin.steps.forEach((step, i) => {
        check(step.board);
        const before = JSON.stringify(step.board);
        evaluate(step.board);
        assert.equal(JSON.stringify(step.board), before);
        assert.equal(
          step.multiplier,
          [1, 2, 3, 5][Math.min(i, 3)] * (spin === s.spins[0] ? 1 : 2),
        );
      });
    }
  }
});
test("bet formula and malformed save recovery", () => {
  assert.equal(amount({ coin: 0.3, level: 2 }), 12);
  assert.equal(amount({ coin: COINS[0], level: 1 }), 0.6);
  assert.equal(amount({ coin: 0.9, level: 10 }), 180);
  for (const raw of [null, "{}", "{", '{"version":1,"credits":-1}'])
    assert.equal(parseSave(raw).credits, INITIAL);
  const s = parseSave(
    JSON.stringify({
      version: 1,
      credits: 25,
      records: [
        null,
        {},
        {
          id: "r",
          at: "2026-12-08",
          bet: 12,
          cost: 12,
          payout: 0,
          bonus: 0,
          preview: false,
        },
      ],
    }),
  );
  assert.equal(s.credits, 25);
  assert.equal(s.records.length, 1);
});
