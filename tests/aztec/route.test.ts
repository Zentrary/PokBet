import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../../src/app/api/games/aztec/route";
const valid = { bet: 12, idem: "route_test_key_001", revision: 1, legal: true };
test("HTTP boundary refuses unauthenticated, client-produced outcomes and oversized streams without DB calls", async () => {
  const req = (body: string) =>
    new Request("http://localhost/api/games/aztec", { method: "POST", body });
  const anonymous = await POST(req(JSON.stringify(valid)));
  assert.equal(anonymous.status, 401);
  assert.deepEqual(await anonymous.json(), { error: "AUTH_REQUIRED" });
  assert.equal(anonymous.headers.get("Cache-Control"), "no-store");
  for (const v of [
    { ...valid, payout: 9999 },
    { ...valid, preview: true },
    { ...valid, legal: false },
    { ...valid, bet: 0.6 },
  ]) {
    assert.equal((await POST(req(JSON.stringify(v)))).status, 400);
  }
  assert.equal((await POST(req("{"))).status, 400);
  assert.equal((await POST(req(" ".repeat(4096)))).status, 413);
});
