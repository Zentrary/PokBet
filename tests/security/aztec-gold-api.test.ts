import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { DEFAULT_OPERATOR } from "../../src/lib/slot/operator-config";
import { initialState } from "../../src/lib/slot/types";
const mocks = vi.hoisted(() => ({
  readOperator: vi.fn(),
  slotDatabase: vi.fn(),
  checkRate: vi.fn(() => true),
}));
vi.mock("@/lib/slot/server-config", () => ({
  readOperator: mocks.readOperator,
  slotDatabase: mocks.slotDatabase,
}));
vi.mock("@/lib/slot/server-session", () => ({
  checkRate: mocks.checkRate,
  demoSession: vi.fn(),
  leaderboard: () => [],
  recordDemo: () => [],
  roundRandom: () => () => 0.5,
  sharedMeters: () => ({}),
  signState: () => "",
}));
import { GET, POST } from "../../src/app/api/games/aztec-gold/route";
const uid = "00000000-0000-4000-8000-000000000001";
let cfg = structuredClone(DEFAULT_OPERATOR),
  snapshot: ReturnType<typeof initialState> | null = null,
  cached: unknown = null,
  eligible = true;
const rpc = vi.fn(async (_name: string, args: Record<string, unknown>) => ({
  data: { outcome: args.p_outcome },
  error: null,
}));
function db() {
  return {
    rpc,
    auth: {
      getUser: async () => ({ data: { user: { id: uid } }, error: null }),
    },
    from: (table: string) => {
      const result = () => ({
        data:
          table === "tcg_profiles"
            ? {
                age: 25,
                status: eligible ? "active" : "suspended",
                adult_confirmed_at: "2026-01-01",
              }
            : table === "tcg_wallets"
              ? { balance_points: 123 }
              : table === "slot_rounds"
                ? cached
                : snapshot
                  ? { state: snapshot }
                  : null,
        error: null,
      });
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => result(),
        single: async () => result(),
      };
      return chain;
    },
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  cfg = structuredClone(DEFAULT_OPERATOR);
  cfg.enabled = true;
  snapshot = null;
  cached = null;
  eligible = true;
  mocks.readOperator.mockImplementation(async () => ({
    config: cfg,
    available: true,
  }));
  mocks.slotDatabase.mockImplementation(db);
  vi.stubEnv("AZTEC_GOLD_REAL_ENABLED", "true");
  vi.stubEnv("AZTEC_GOLD_MATH_APPROVED", "true");
  vi.stubEnv("AZTEC_GOLD_APPROVED_REVISION", "1");
  vi.stubEnv("AZTEC_GOLD_SESSION_SECRET", "x".repeat(32));
});
afterEach(() => vi.unstubAllEnvs());
function request(patch = {}) {
  return new NextRequest("http://localhost/api/games/aztec-gold", {
    method: "POST",
    headers: {
      authorization: "Bearer mock",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      action: "spin",
      bet: 1,
      requestId: crypto.randomUUID(),
      userId: uid,
      demo: false,
      ...patch,
    }),
  });
}
test("points route uses exactly one atomic RPC with integral engine accounting", async () => {
  cfg.settings.rules.ante = true;
  const res = await POST(request());
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc.mock.calls[0][0]).toBe("tcg_aztec_gold_settle");
  expect(body.cost).toBe(2);
  expect(body.state.balance).toBe(123 - body.cost + body.payout);
  expect(Number.isInteger(body.payout)).toBe(true);
  expect(body.state.operatorRevision).toBe(1);
  expect(body.state.config).toEqual(cfg.settings.rules);
});
test("forged config, changed account, ineligible player and unapproved revision cannot spend", async () => {
  expect((await POST(request({ config: cfg.settings.rules }))).status).toBe(
    400,
  );
  expect((await POST(request({ userId: crypto.randomUUID() }))).status).toBe(
    400,
  );
  eligible = false;
  expect((await POST(request())).status).toBe(403);
  eligible = true;
  cfg.revision = 2;
  expect((await POST(request())).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
test("wallet read returns actual 123 points, never the demo 10000 balance", async () => {
  const res = await GET(
    new NextRequest("http://localhost/api/games/aztec-gold?wallet=1", {
      headers: { authorization: "Bearer mock" },
    }),
  );
  expect(res.status).toBe(200);
  expect((await res.json()).state.balance).toBe(123);
  expect(rpc).not.toHaveBeenCalled();
});
test("active feature retains its approved rules snapshot when admin changes settings", async () => {
  snapshot = initialState();
  snapshot.config = structuredClone(cfg.settings.rules);
  snapshot.operatorRevision = 1;
  snapshot.seq = 5;
  snapshot.freeSpins = 1;
  snapshot.freeStake = 10;
  snapshot.freeAwarded = 10;
  cfg.revision = 2;
  cfg.settings.rules.tuning.maxWin = 100;
  const res = await POST(request({ bet: 10 }));
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.state.config.tuning.maxWin).toBe(25000);
  expect(body.cost).toBe(0);
  expect(body.state.operatorRevision).toBe(1);
});
