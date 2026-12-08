import { test } from "node:test";
import assert from "node:assert/strict";
import { amount, type RecordEntry } from "../../src/lib/aztec";
import { WALLET_BETS } from "../../src/lib/aztec-wallet";
import {
  bangkokDay,
  betChoices,
  betForTotal,
  historyView,
} from "../../src/lib/aztec-ui";

test("wager choices remain our engine's legal sizes and whole-point wallet bounds", () => {
  const demo = betChoices();
  assert.equal(demo.length, 40);
  assert.equal(amount(demo[0]), 0.6);
  assert.equal(amount(demo.at(-1)!), 180);
  assert.deepEqual([...new Set(betChoices(true).map(amount))], WALLET_BETS);
  assert.ok(
    betChoices(true, 10).every(
      (b) => amount(b) <= 10 && Number.isInteger(amount(b)),
    ),
  );
  assert.deepEqual(betChoices(true, 0), []);
  const current = { coin: 0.3, level: 2 };
  assert.deepEqual(betForTotal(18, current, demo), { coin: 0.3, level: 3 });
  assert.equal(amount(betForTotal(180, current, demo)), 180);
  assert.deepEqual(betForTotal(-1, current, demo), current);
});
test("history uses Bangkok midnight, seven inclusive calendar days, and custom validation", () => {
  const now = Date.parse("2026-12-08T18:00:00Z"); // Dec 9 in Bangkok
  assert.equal(bangkokDay(now), "2026-12-09");
  const row = (at: string, cost = 12, payout = 20): RecordEntry => ({
    id: at,
    at,
    bet: cost,
    cost,
    payout,
    bonus: 0,
    preview: false,
  });
  const rows = [
    row("2026-12-08T17:00:00Z"),
    row("2026-12-09T16:59:59.999Z"),
    row("2026-12-08T16:59:59.999Z"),
    row("2026-12-02T17:00:00Z", 0, 5),
    row("2026-12-02T16:59:59.999Z"),
  ];
  const today = historyView(rows, "today", "", "", now);
  assert.equal(today.rows.length, 2);
  assert.equal(today.cost, 24);
  assert.equal(today.profit, 16);
  assert.equal(historyView(rows, "week", "", "", now).rows.length, 4);
  assert.equal(
    historyView(rows, "custom", "2026-12-03", "2026-12-03", now).rows.length,
    1,
  );
  assert.equal(
    historyView(rows, "custom", "2026-12-10", "2026-12-03", now).valid,
    false,
  );
  assert.equal(historyView(rows, "custom", "", "", now).valid, false);
});
