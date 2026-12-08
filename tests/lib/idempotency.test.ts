import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  canonicalRequest,
  hashRequest,
  requireIdempotencyKey,
  withIdempotency,
  IdempotencyConflict,
  IdempotencyInFlight,
  IdempotencyCompletionUnknown,
} from "../../src/lib/idempotency";
const params = {
  key: "11111111-1111-4111-8111-111111111111",
  userId: "22222222-2222-4222-8222-222222222222",
  scope: "spin:aztec",
  requestBody: { bet: 10, revision: 1 },
};
const fresh = {
  data: {
    status: "fresh",
    attemptId: crypto.randomUUID(),
    storageKey: "owner:scope:key",
  },
  error: null,
};
const completed = { data: { ok: true }, error: null };
const db = (rpc: ReturnType<typeof vi.fn>) =>
  ({ rpc }) as unknown as SupabaseClient;

describe("canonical JSON and UUID headers", () => {
  it("requires UUID v4 and normalizes case", () => {
    expect(requireIdempotencyKey("ABCDEFAB-1111-4111-8111-111111111111")).toBe(
      "abcdefab-1111-4111-8111-111111111111",
    );
    expect(() => requireIdempotencyKey(null)).toThrow(
      "missing_idempotency_key",
    );
    for (const key of [
      "x",
      "",
      "11111111-1111-1111-8111-111111111111",
      "11111111-1111-4111-7111-111111111111",
    ])
      expect(() => requireIdempotencyKey(key)).toThrow();
  });
  it("sorts recursive objects but preserves array order and hashes actual payload changes", async () => {
    const a = { z: [null, { b: false, a: "x" }], a: 1 };
    const b = { a: 1, z: [null, { a: "x", b: false }] };
    expect(canonicalRequest(a)).toBe('{"a":1,"z":[null,{"a":"x","b":false}]}');
    expect(await hashRequest(a)).toBe(await hashRequest(b));
    expect(await hashRequest({ a: 2 })).not.toBe(await hashRequest({ a: 1 }));
    expect(await hashRequest(null)).toMatch(/^[a-f0-9]{64}$/);
    expect(canonicalRequest(Object.create(null))).toBe("{}");
    const shared = { a: 1 };
    expect(canonicalRequest([shared, shared])).toBe('[{"a":1},{"a":1}]');
  });
  it("rejects unsupported/cyclic/nonfinite/excessive JSON", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    const sparseWithExtra = new Array(1);
    Object.assign(sparseWithExtra, { extra: 1 });
    const symbolArray = Object.assign([1], { [Symbol("x")]: 1 });
    let deep: unknown = 0;
    for (let i = 0; i < 66; i++) deep = { deep };
    for (const input of [
      undefined,
      NaN,
      Infinity,
      BigInt(1),
      () => 0,
      Symbol("x"),
      new Date(),
      cycle,
      { a: undefined },
      { [Symbol("x")]: 1 },
      new Array(2),
      sparseWithExtra,
      symbolArray,
      deep,
      Array(10001).fill(1),
    ])
      expect(() => canonicalRequest(input)).toThrow();
  });
});

describe("idempotency coordinator (not an HTTP transaction)", () => {
  it("runs one fresh handler with its fenced SQL attempt, then completes exact result", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce(fresh)
      .mockResolvedValueOnce(completed);
    const handler = vi.fn(async () => ({ balance: 100 }));
    expect(await withIdempotency(db(rpc), params, handler)).toEqual({
      status: "fresh",
      result: { balance: 100 },
    });
    expect(handler).toHaveBeenCalledWith({
      storageKey: fresh.data.storageKey,
      attemptId: fresh.data.attemptId,
    });
    expect(rpc.mock.calls[0][1]).toEqual({
      p_owner_id: params.userId,
      p_scope: params.scope,
      p_key: params.key,
      p_request_hash: await hashRequest(params.requestBody),
    });
    expect(rpc.mock.calls[1][1]).toMatchObject({
      p_response: { balance: 100 },
      p_failed: false,
    });
  });
  it("replays cached JSON including null without invoking a handler", async () => {
    for (const result of [{ balance: 100 }, null]) {
      const rpc = vi.fn().mockResolvedValue({
        data: { status: "replayed", result },
        error: null,
      });
      const handler = vi.fn();
      expect(await withIdempotency(db(rpc), params, handler)).toEqual({
        status: "replayed",
        result,
      });
      expect(handler).not.toHaveBeenCalled();
      expect(rpc).toHaveBeenCalledTimes(1);
    }
  });
  it("maps request-hash and in-flight conflicts without executing the handler", async () => {
    for (const [message, errorClass] of [
      ["IDEMPOTENCY_CONFLICT", IdempotencyConflict],
      ["IDEMPOTENCY_IN_FLIGHT", IdempotencyInFlight],
    ] as const) {
      const rpc = vi.fn().mockResolvedValue({ data: null, error: { message } });
      const handler = vi.fn();
      await expect(
        withIdempotency(db(rpc), params, handler),
      ).rejects.toBeInstanceOf(errorClass);
      expect(handler).not.toHaveBeenCalled();
    }
    await expect(
      withIdempotency(
        db(
          vi.fn().mockResolvedValue({ error: { message: "DATABASE_OFFLINE" } }),
        ),
        params,
        vi.fn(),
      ),
    ).rejects.toThrow("DATABASE_OFFLINE");
  });
  it("validates scope and malformed claim responses before the handler", async () => {
    const rpc = vi.fn();
    for (const patch of [
      { userId: "bad" },
      { scope: "" },
      { scope: "x".repeat(101) },
    ])
      await expect(
        withIdempotency(db(rpc), { ...params, ...patch }, vi.fn()),
      ).rejects.toThrow("INVALID_IDEMPOTENCY_SCOPE");
    expect(rpc).not.toHaveBeenCalled();
    for (const data of [
      null,
      [],
      {},
      { status: "replayed" },
      { status: "fresh" },
      { status: "fresh", storageKey: "x" },
    ]) {
      rpc.mockResolvedValueOnce({ data, error: null });
      await expect(withIdempotency(db(rpc), params, vi.fn())).rejects.toThrow(
        "INVALID_IDEMPOTENCY_RESPONSE",
      );
    }
  });
  it("preserves the original thrown error and attempts a fenced failure mark", async () => {
    for (const failure of ["ok", "rpc-error", "transport-error"]) {
      const rpc = vi.fn().mockResolvedValueOnce(fresh);
      if (failure === "transport-error")
        rpc.mockRejectedValueOnce(new Error("NETWORK"));
      else
        rpc.mockResolvedValueOnce(
          failure === "rpc-error" ? { error: { message: "DB" } } : completed,
        );
      const original = new Error("HANDLER_THROW");
      await expect(
        withIdempotency(db(rpc), params, async () => {
          throw original;
        }),
      ).rejects.toBe(original);
      expect(rpc.mock.calls[1][1]).toMatchObject({
        p_failed: true,
        p_response: null,
        p_attempt_id: fresh.data.attemptId,
      });
    }
  });
  it("never marks an already executed handler failed on unknown completion/serialization", async () => {
    for (const completion of [
      null,
      { data: [], error: null },
      { data: { ok: false }, error: null },
      { data: null, error: { message: "OFFLINE" } },
      new Error("NETWORK"),
    ]) {
      const rpc = vi.fn().mockResolvedValueOnce(fresh);
      if (completion instanceof Error) rpc.mockRejectedValueOnce(completion);
      else rpc.mockResolvedValueOnce(completion);
      await expect(
        withIdempotency(db(rpc), params, async () => ({ done: true })),
      ).rejects.toBeInstanceOf(IdempotencyCompletionUnknown);
      expect(rpc).toHaveBeenCalledTimes(2);
      expect(rpc.mock.calls[1][1].p_failed).toBe(false);
    }
    const rpc = vi.fn().mockResolvedValueOnce(fresh);
    await expect(
      withIdempotency(db(rpc), params, async () => undefined),
    ).rejects.toBeInstanceOf(IdempotencyCompletionUnknown);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
