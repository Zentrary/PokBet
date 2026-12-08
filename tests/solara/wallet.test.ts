import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BETS, generateSession } from "../../src/lib/solara";
import {
  parseSolaraConfig,
  parseSolaraRequest,
  solaraWalletOutcome,
} from "../../src/lib/solara-wallet";
import { POST } from "../../src/app/api/games/solara/route";
const config = {
  revision: 1,
  enabled: true,
  max_stake: 500,
  payout_percent: 100,
  scatter_weight: 1.3,
  wild_weight: 2,
};
function rng() {
  let s = 123;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
test("Solara wallet math uses server configuration without changing default demo outcomes", () => {
  assert.deepEqual(solaraWalletOutcome(config, rng()), generateSession(rng()));
  const full = solaraWalletOutcome(config, rng()),
    half = solaraWalletOutcome({ ...config, payout_percent: 50 }, rng());
  assert.equal(half.pay, full.pay / 2);
  assert.deepEqual(
    half.spins.map((s) => s.steps.map((t) => t.grid)),
    full.spins.map((s) => s.steps.map((t) => t.grid)),
  );
  const sql = readFileSync(
    "supabase/migrations/20261209140000_solara_wallet.sql",
    "utf8",
  );
  assert.deepEqual(
    sql
      .match(/p_bet not in \(([0-9,]+)\)/)![1]
      .split(",")
      .map(Number),
    [...BETS],
  );
});
test("Solara strict input/config validation accepts account entry without duplicate checkbox", async () => {
  const request = { bet: 50, revision: 1, idem: "solara_request_01" };
  assert.deepEqual(parseSolaraRequest(request), request);
  for (const patch of [
    { bet: 12 },
    { outcome: {} },
    { payout: 999 },
    { preview: true },
    { revision: 0 },
    { legal: false },
  ])
    assert.throws(() => parseSolaraRequest({ ...request, ...patch }));
  for (const patch of [
    { max_stake: 501 },
    { wild_weight: 0 },
    { scatter_weight: 4 },
    { enabled: "true" },
    { payout_percent: 101 },
  ])
    assert.throws(() => parseSolaraConfig({ ...config, ...patch }));
  const req = (body: unknown) =>
    new Request("http://localhost/api/games/solara", {
      method: "POST",
      body: JSON.stringify(body),
    });
  assert.equal((await POST(req(request))).status, 401);
  assert.equal((await POST(req({ ...request, seed: 1 }))).status, 400);
});
