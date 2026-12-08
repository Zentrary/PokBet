import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { database, client, wallet, USER } from "./database";

const boundary = vi.hoisted(() => ({
  admin: null as unknown,
  authenticate: vi.fn<(token: string) => Promise<string | null>>()
    .mockResolvedValue("00000000-0000-4000-8000-000000000001"),
}));
vi.mock("../../src/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => boundary.admin,
  userIdFromBearer: boundary.authenticate,
}));
// Outcome generation is tested separately by the existing math suites. Here
// force a known win so HTTP + journal + durable replay are assertable together.
vi.mock("../../src/lib/aztec-wallet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/aztec-wallet")>()),
  walletOutcome: () => ({ pay: 2, spins: [{}] }),
}));
vi.mock("../../src/lib/solara-wallet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/solara-wallet")>()),
  solaraWalletOutcome: () => ({ pay: 2, spins: [{}] }),
}));
import { POST as aztec } from "../../src/app/api/games/aztec/route";
import { POST as solara } from "../../src/app/api/games/solara/route";

describe("real money slot HTTP endpoints with real PostgreSQL RPCs", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await database();
    boundary.admin = {
      rpc: client(db).rpc,
      from: (name: string) => {
        if (!["tcg_aztec_config", "tcg_solara_config"].includes(name))
          throw new Error("UNEXPECTED_TABLE");
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: (await db.query(`select * from ${name} where id`))
                  .rows[0],
                error: null,
              }),
            }),
          }),
        };
      },
    };
  });
  afterAll(async () => {
    await db?.close();
  });

  const request = (
    game: string,
    key: string,
    patch: Record<string, unknown> = {},
    header: string | null = key,
  ) =>
    new Request(`http://localhost/api/games/${game}`, {
      method: "POST",
      headers: {
        Authorization: "Bearer test",
        "Content-Type": "application/json",
        ...(header === null ? {} : { "Idempotency-Key": header }),
      },
      body: JSON.stringify({ bet: 10, revision: 1, idem: key, ...patch }),
    });

  it.each([
    ["aztec", aztec],
    ["solara", solara],
  ] as const)(
    "%s: ten simultaneous requests, exact replay, conflict and no double charge",
    async (game, post) => {
      const before = await wallet(db);
      const key = crypto.randomUUID();
      const responses = await Promise.all(
        Array.from({ length: 10 }, () => post(request(game, key))),
      );
      // A racing request may see pending (409) or already completed (200).
      // Neither timing path may generate a second journal or debit.
      expect(responses.some((r) => r.status === 200)).toBe(true);
      expect(responses.every((r) => r.status === 200 || r.status === 409)).toBe(
        true,
      );
      const successful = responses.find((r) => r.status === 200)!;
      const result: unknown = await successful.json();
      for (const response of responses) {
        if (response === successful) continue;
        if (response.status === 200)
          expect(await response.json()).toEqual(result);
        else
          expect(await response.json()).toEqual({
            error: "IDEMPOTENCY_IN_FLIGHT",
          });
      }
      const replay = await post(request(game, key));
      expect(replay.status).toBe(200);
      expect(await replay.json()).toEqual(result);
      expect(replay.headers.get("Cache-Control")).toBe("no-store");
      expect((await wallet(db)).balance).toBe(before.balance + 10);
      expect(
        (
          await db.query<{ n: number }>(
            "select count(*)::int n from ledger_entries where ref_id=$1",
            [key],
          )
        ).rows[0].n,
      ).toBe(4);
      const conflict = await post(request(game, key, { bet: 20 }));
      expect(conflict.status).toBe(409);
      expect(await conflict.json()).toEqual({ error: "IDEMPOTENCY_CONFLICT" });
    },
  );

  it.each([
    ["aztec", aztec],
    ["solara", solara],
  ] as const)(
    "%s: missing/invalid/mismatched headers are rejected before financial writes",
    async (game, post) => {
      const before = await wallet(db);
      const key = crypto.randomUUID();
      const missing = await post(request(game, key, {}, null));
      expect(missing.status).toBe(400);
      expect(await missing.json()).toEqual({
        error: "missing_idempotency_key",
      });
      const invalid = await post(request(game, key, {}, "invalid"));
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({
        error: "invalid_idempotency_key",
      });
      const mismatch = await post(request(game, key, {}, crypto.randomUUID()));
      expect(mismatch.status).toBe(409);
      expect(await mismatch.json()).toEqual({ error: "IDEMPOTENCY_CONFLICT" });
      expect(await wallet(db)).toEqual(before);
    },
  );

  it("rejects unauthenticated requests and client outcomes", async () => {
    boundary.authenticate.mockResolvedValueOnce(null);
    expect((await aztec(request("aztec", crypto.randomUUID()))).status).toBe(
      401,
    );
    expect(
      (
        await aztec(
          request("aztec", crypto.randomUUID(), { outcome: { pay: 999 } }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await solara(
          new Request("http://localhost/api/games/solara", {
            method: "POST",
            body: "x".repeat(3000),
          }),
        )
      ).status,
    ).toBe(413);
  });

  it("SQL rejection rolls back without a journal and the same key may retry after a definite failure", async () => {
    await db.exec(
      `update tcg_profiles set status='suspended' where id='${USER}'`,
    );
    const key = crypto.randomUUID();
    const before = await wallet(db);
    const rejected = await aztec(request("aztec", key));
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toEqual({ error: "ACCOUNT_INELIGIBLE" });
    expect(await wallet(db)).toEqual(before);
    await db.exec(`update tcg_profiles set status='active' where id='${USER}'`);
    expect((await aztec(request("aztec", key))).status).toBe(200);
  });
});
