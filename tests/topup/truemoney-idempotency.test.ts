import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  database,
  client,
  idempotencyRow,
  state,
  USER,
} from "./database";

const boundary = vi.hoisted(() => ({
  admin: null as unknown,
  authenticate: vi
    .fn<(token: string) => Promise<string | null>>()
    .mockResolvedValue("00000000-0000-4000-8000-000000000001"),
  redeem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("../../src/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => boundary.admin,
  userIdFromBearer: boundary.authenticate,
}));
// The provider is external and unretried; everything else (HMAC fingerprints)
// stays real. Money safety is asserted against the REAL claim SQL below.
vi.mock("../../src/lib/truemoney-server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/truemoney-server")>()),
  redeemAngpao: (...args: unknown[]) => boundary.redeem(...args),
}));
import { POST } from "../../src/app/api/topup/truemoney/route";

const successRedeem = () => ({
  kind: "success",
  amount: "50",
  code: "SUCCESS",
  requestId: "req-1",
});

let counter = 0;
const voucher = (tag: string) => `voucher-${tag}-${(counter += 1)}-abcdef0123456789`;

const request = (code: string, key: string | null) =>
  new Request("http://localhost/api/topup/truemoney", {
    method: "POST",
    headers: {
      Authorization: "Bearer test",
      "Content-Type": "application/json",
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: JSON.stringify({ voucher: code }),
  });

function adapter(target: PGlite) {
  const base = client(target);
  const rpc = vi.fn((name: string, args: Record<string, unknown>) =>
    base.rpc(name, args),
  );
  boundary.admin = {
    rpc,
    from: (table: string) => base.from(table),
  };
  return rpc;
}

describe("TrueMoney top-up idempotency", () => {
  let db: PGlite;
  let legacy: PGlite;

  beforeAll(async () => {
    vi.stubEnv("TRUEMONEY_ANGPAO_API_URL", "https://angpao.example");
    vi.stubEnv("TRUEMONEY_ANGPAO_API_KEY", "test-angpao-api-key-0123456789abcdef");
    vi.stubEnv("TRUEMONEY_VOUCHER_SECRET", "test-voucher-secret-0123456789");
    db = await database();
    legacy = await database({ hardened: false });
  });

  afterAll(async () => {
    await db?.close();
    await legacy?.close();
    vi.unstubAllEnvs();
  });

  beforeEach(async () => {
    boundary.redeem.mockReset();
    // Default protocol is the legacy state machine; tests opt in explicitly.
    vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", undefined);
    // The REAL claim SQL allows 5 attempts per user per hour: isolate that
    // window so attempts made by one test never rate-limit the next.
    await db.query("delete from tcg_angpao_claims where user_id=$1", [USER]);
    await legacy.query("delete from tcg_angpao_claims where user_id=$1", [USER]);
  });

  describe("legacy protocol (opt-in off)", () => {
    it("settles through the claim state machine; a resubmission answers already_completed", async () => {
      const rpc = adapter(db);
      boundary.redeem.mockResolvedValue(successRedeem());
      const before = await state(db);
      const code = voucher("legacy");

      const first = await POST(request(code, crypto.randomUUID()));
      expect(first.status).toBe(200);
      const body = (await first.json()) as Record<string, unknown>;
      expect(body).toMatchObject({
        ok: true,
        points: 50,
        balance: before.balance + 50,
      });
      expect(body.claim_id).toBeTruthy();
      expect(body.topup_id).toBeTruthy();
      const after = await state(db);
      expect(after.balance).toBe(before.balance + 50);
      expect(after.claims.at(-1)?.status).toBe("succeeded");
      expect(after.ledgerRows).toBe(before.ledgerRows + 1);
      expect(after.topupRows).toBe(before.topupRows + 1);

      const again = await POST(request(code, crypto.randomUUID()));
      expect(again.status).toBe(200);
      expect(await again.json()).toMatchObject({
        ok: true,
        already_completed: true,
        points: 50,
      });
      expect(boundary.redeem).toHaveBeenCalledTimes(1);
      expect((await state(db)).balance).toBe(before.balance + 50);
      expect(rpc.mock.calls.map(([name]) => name)).not.toContain(
        "tcg_idempotency_claim",
      );
    });

    it("ignores the Idempotency-Key header against a database WITHOUT the Task 1 migration", async () => {
      const rpc = adapter(legacy);
      boundary.redeem.mockResolvedValue(successRedeem());
      const before = await state(legacy);
      const code = voucher("legacy-schema");

      const first = await POST(request(code, crypto.randomUUID()));
      expect(first.status).toBe(200);
      expect((await state(legacy)).balance).toBe(before.balance + 50);

      const again = await POST(request(code, crypto.randomUUID()));
      expect(await again.json()).toMatchObject({
        ok: true,
        already_completed: true,
      });
      expect(boundary.redeem).toHaveBeenCalledTimes(1);
      expect(rpc.mock.calls.map(([name]) => name)).not.toContain(
        "tcg_idempotency_claim",
      );
    });
  });

  describe("v2 protocol (TOPUP_IDEMPOTENCY_V2_ENABLED=true)", () => {
    it("rejects a missing/invalid Idempotency-Key before any financial RPC", async () => {
      vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", "true");
      const rpc = adapter(db);
      boundary.redeem.mockResolvedValue(successRedeem());
      const code = voucher("key-check");

      const missing = await POST(request(code, null));
      expect(missing.status).toBe(400);
      expect(await missing.json()).toMatchObject({
        ok: false,
        code: "IDEMPOTENCY_KEY_REQUIRED",
      });
      const invalid = await POST(request(code, "not-a-uuid"));
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toMatchObject({
        ok: false,
        code: "IDEMPOTENCY_KEY_INVALID",
      });
      expect(rpc).not.toHaveBeenCalled();
      expect(boundary.redeem).not.toHaveBeenCalled();
    });

    it("ten simultaneous same-key requests settle exactly once", async () => {
      vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", "true");
      adapter(db);
      boundary.redeem.mockResolvedValue(successRedeem());
      const before = await state(db);
      const key = crypto.randomUUID();
      const code = voucher("race");

      const responses = await Promise.all(
        Array.from({ length: 10 }, () => POST(request(code, key))),
      );
      expect(responses.some((r) => r.status === 200)).toBe(true);
      const bodies = await Promise.all(responses.map((r) => r.json()));
      const winners = bodies.filter((_, i) => responses[i].status === 200);
      for (const body of winners) expect(body).toEqual(winners[0]);
      for (const [i, body] of bodies.entries()) {
        if (responses[i].status === 409)
          expect(body).toMatchObject({ ok: false, code: "IDEMPOTENCY_IN_FLIGHT" });
      }
      expect(boundary.redeem).toHaveBeenCalledTimes(1);
      const after = await state(db);
      expect(after.balance).toBe(before.balance + 50);
      expect(after.ledgerRows).toBe(before.ledgerRows + 1);
    });

    it("the same key with a different voucher conflicts without touching money", async () => {
      vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", "true");
      adapter(db);
      boundary.redeem.mockResolvedValue(successRedeem());
      const key = crypto.randomUUID();

      const first = await POST(request(voucher("conflict-a"), key));
      expect(first.status).toBe(200);
      const before = await state(db);

      const conflict = await POST(request(voucher("conflict-b"), key));
      expect(conflict.status).toBe(409);
      expect(await conflict.json()).toMatchObject({
        ok: false,
        code: "IDEMPOTENCY_CONFLICT",
      });
      expect(boundary.redeem).toHaveBeenCalledTimes(1);
      expect(await state(db)).toEqual(before);
    });

    it("replays a completed success byte-for-byte with no second begin/redeem", async () => {
      vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", "true");
      const rpc = adapter(db);
      boundary.redeem.mockResolvedValue(successRedeem());
      const key = crypto.randomUUID();
      const code = voucher("replay");

      const first = await POST(request(code, key));
      expect(first.status).toBe(200);
      const body = await first.json();
      const before = await state(db);
      boundary.redeem.mockClear();
      rpc.mockClear();

      const replay = await POST(request(code, key));
      expect(replay.status).toBe(200);
      expect(await replay.json()).toEqual(body);
      expect(replay.headers.get("Cache-Control")).toBe("no-store");
      expect(boundary.redeem).not.toHaveBeenCalled();
      // The replay is served from the durable response: only the coordinator
      // claim runs; the voucher claim RPCs are never touched again.
      expect(rpc.mock.calls.map(([name]) => name)).toEqual([
        "tcg_idempotency_claim",
      ]);
      expect(await state(db)).toEqual(before);
      expect((await idempotencyRow(db, key))?.status).toBe("completed");
    });

    it("an unknown outcome is durable and NEVER re-redeems — same key or a new one", async () => {
      vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", "true");
      adapter(db);
      boundary.redeem.mockResolvedValue({
        kind: "unknown",
        code: "CLAIM_OUTCOME_UNKNOWN",
        message: "ไม่สามารถยืนยันผลจาก TrueMoney ได้ กรุณาตรวจสอบสถานะก่อนลองใหม่",
        requestId: "req-1",
      });
      const before = await state(db);
      const key = crypto.randomUUID();
      const code = voucher("unknown");

      const first = await POST(request(code, key));
      expect(first.status).toBe(202);
      expect(await first.json()).toMatchObject({
        ok: false,
        code: "CLAIM_OUTCOME_UNKNOWN",
      });
      const after = await state(db);
      expect(after.claims.at(-1)?.status).toBe("unknown");
      expect(after.balance).toBe(before.balance);

      const replay = await POST(request(code, key));
      expect(replay.status).toBe(202);
      expect(await replay.json()).toMatchObject({
        ok: false,
        code: "CLAIM_OUTCOME_UNKNOWN",
      });

      const newKey = await POST(request(code, crypto.randomUUID()));
      expect(newKey.status).toBe(202);
      expect(await newKey.json()).toMatchObject({
        ok: false,
        code: "CLAIM_OUTCOME_UNKNOWN",
      });
      // The release-blocker invariant: whatever the client does, the provider
      // saw exactly ONE redeem for this voucher.
      expect(boundary.redeem).toHaveBeenCalledTimes(1);
      expect((await state(db)).balance).toBe(before.balance);
    });

    it("a redeem that succeeds but cannot credit stays pending and never double-credits", async () => {
      vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", "true");
      const base = client(db);
      const rpc = vi.fn((name: string, args: Record<string, unknown>) => {
        if (name === "tcg_angpao_complete_claim")
          return Promise.resolve({
            data: null,
            error: { message: "SIMULATED_CREDIT_FAILURE" },
          });
        return base.rpc(name, args);
      });
      boundary.admin = { rpc, from: (table: string) => base.from(table) };
      boundary.redeem.mockResolvedValue(successRedeem());
      const before = await state(db);
      const key = crypto.randomUUID();
      const code = voucher("credit-pending");

      const first = await POST(request(code, key));
      expect(first.status).toBe(202);
      expect(await first.json()).toMatchObject({
        ok: false,
        code: "CREDIT_PENDING",
      });
      const after = await state(db);
      expect(after.claims.at(-1)).toMatchObject({
        status: "unknown",
        provider_code: "CREDIT_FAILED",
      });
      expect(after.balance).toBe(before.balance);
      expect(after.ledgerRows).toBe(before.ledgerRows);

      const replay = await POST(request(code, key));
      expect(replay.status).toBe(202);
      expect(await replay.json()).toMatchObject({
        ok: false,
        code: "CREDIT_PENDING",
      });
      expect(boundary.redeem).toHaveBeenCalledTimes(1);
      expect((await state(db)).balance).toBe(before.balance);
    });

    it("a transient rate limit keeps the SAME key retryable", async () => {
      vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", "true");
      const rpc = adapter(db);
      boundary.redeem.mockResolvedValue(successRedeem());
      const key = crypto.randomUUID();
      const code = voucher("transient");
      // Five attempts inside the claim window exhaust it (real SQL condition).
      for (let i = 0; i < 5; i += 1) {
        await db.query(
          "insert into tcg_angpao_claims(user_id, voucher_fingerprint) values ($1, repeat(md5($2), 2))",
          [USER, `seed-${i}`],
        );
      }
      const before = await state(db);

      const blocked = await POST(request(code, key));
      expect(blocked.status).toBe(429);
      expect(await blocked.json()).toMatchObject({
        ok: false,
        code: "TOPUP_RATE_LIMIT",
      });
      expect(boundary.redeem).not.toHaveBeenCalled();
      expect((await idempotencyRow(db, key))?.status).toBe("failed");

      await db.query("delete from tcg_angpao_claims where user_id=$1", [USER]);
      const retry = await POST(request(code, key));
      expect(retry.status).toBe(200);
      expect(await retry.json()).toMatchObject({ ok: true, points: 50 });
      expect(boundary.redeem).toHaveBeenCalledTimes(1);
      expect((await state(db)).balance).toBe(before.balance + 50);
      expect(
        rpc.mock.calls.filter(([name]) => name === "tcg_angpao_begin_claim")
          .length,
      ).toBe(2);
    });

    it("a definitive provider refusal re-opens through the SQL retry window on the same key", async () => {
      vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", "true");
      adapter(db);
      boundary.redeem.mockResolvedValue({
        kind: "failed",
        code: "RATE_LIMITED",
        message: "จำกัดจำนวนคำขอ",
        requestId: "req-2",
      });
      const key = crypto.randomUUID();
      const code = voucher("provider-limit");

      const first = await POST(request(code, key));
      expect(first.status).toBe(429);
      expect(await first.json()).toMatchObject({ ok: false, code: "RATE_LIMITED" });
      expect((await state(db)).claims.at(-1)).toMatchObject({
        status: "failed",
        provider_code: "RATE_LIMITED",
      });
      expect((await idempotencyRow(db, key))?.status).toBe("failed");

      // The claim state machine re-opens retryable failures only after 30s.
      await db.query(
        "update tcg_angpao_claims set last_attempt_at = now() - interval '31 seconds' where user_id=$1",
        [USER],
      );
      boundary.redeem.mockResolvedValue(successRedeem());
      const before = await state(db);

      const retry = await POST(request(code, key));
      expect(retry.status).toBe(200);
      // Designed retry AFTER a definitive refusal — unlike an unknown outcome,
      // the provider confirmed the voucher was never redeemed.
      expect(boundary.redeem).toHaveBeenCalledTimes(2);
      expect((await state(db)).balance).toBe(before.balance + 50);
    });
  });

  describe("v2 fail-closed", () => {
    it("missing Task 1 schema: 503 before any claim or redeem", async () => {
      vi.stubEnv("TOPUP_IDEMPOTENCY_V2_ENABLED", "true");
      const rpc = adapter(legacy);
      boundary.redeem.mockResolvedValue(successRedeem());
      const before = await state(legacy);
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const response = await POST(
          request(voucher("fail-closed"), crypto.randomUUID()),
        );
        expect(response.status).toBe(503);
        expect(await response.json()).toMatchObject({
          ok: false,
          code: "IDEMPOTENCY_UNAVAILABLE",
        });
        expect(rpc.mock.calls.map(([name]) => name)).toEqual([
          "tcg_idempotency_claim",
        ]);
        expect(boundary.redeem).not.toHaveBeenCalled();
        expect(await state(legacy)).toEqual(before);
        expect(log).toHaveBeenCalledWith("truemoney_topup_error", {
          stage: "idempotency",
          category: "dependency_or_settlement",
        });
      } finally {
        log.mockRestore();
      }
    });
  });
});
