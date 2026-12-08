import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { database, client, wallet, USER, OTHER, KEY } from "./database";
import {
  withIdempotency,
  IdempotencyConflict,
  IdempotencyInFlight,
  type IdempotencyAttempt,
} from "../../src/lib/idempotency";
import {
  buildDoubleEntry,
  postLedger,
  adjustWalletAtomic,
} from "../../src/lib/ledger";

describe("PostgreSQL transaction and security boundaries", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await database();
  });
  afterAll(async () => {
    await db?.close();
  });

  const settle = async (
    attempt: IdempotencyAttempt,
    key: string,
    game = "aztec",
    pay = 0,
  ) => {
    const result = await client(db).rpc("tcg_slot_settle_idempotent", {
      p_game: game,
      p_uid: USER,
      p_idem: key,
      p_bet: 10,
      p_revision: 1,
      p_outcome: { pay, spins: [{}] },
      p_storage_key: attempt.storageKey,
      p_attempt_id: attempt.attemptId,
    });
    if (result.error) throw new Error(result.error.message);
    return result.data as unknown;
  };
  const params = (key: string, game = "aztec") => ({
    key,
    scope: `spin:${game}`,
    requestBody: { bet: 10, revision: 1 },
    userId: USER,
  });

  it.each(["aztec", "solara"])(
    "ten concurrent same-key %s spins change balance once and create only two legs",
    async (game) => {
      const before = await wallet(db);
      const key = crypto.randomUUID();
      let invoked = 0;
      const run = () =>
        withIdempotency(client(db), params(key, game), async (attempt) => {
          invoked++;
          return settle(attempt, key, game);
        });
      const results = await Promise.allSettled(Array.from({ length: 10 }, run));
      expect(invoked).toBe(1);
      expect(results.some((result) => result.status === "fulfilled")).toBe(
        true,
      );
      for (const result of results) {
        if (result.status === "rejected")
          expect(result.reason).toBeInstanceOf(IdempotencyInFlight);
      }
      const replay = await run();
      expect(replay.status).toBe("replayed");
      expect(invoked).toBe(1);
      expect((await wallet(db)).balance).toBe(before.balance - 10);
      const entries = await db.query<{ count: number }>(
        "select count(*)::int as count from ledger_entries where ref_id=$1",
        [key],
      );
      expect(entries.rows[0].count).toBe(2);
      await expect(
        withIdempotency(
          client(db),
          { ...params(key, game), requestBody: { bet: 20, revision: 1 } },
          async () => null,
        ),
      ).rejects.toBeInstanceOf(IdempotencyConflict);
    },
  );

  it("payout adds exactly four legs, persists replay and remains balanced", async () => {
    const key = crypto.randomUUID();
    const before = await wallet(db);
    const response = await withIdempotency(client(db), params(key), (attempt) =>
      settle(attempt, key, "aztec", 2),
    );
    expect(response.status).toBe("fresh");
    expect((await wallet(db)).balance).toBe(before.balance + 10);
    expect(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from ledger_entries where ref_id=$1",
          [key],
        )
      ).rows[0].n,
    ).toBe(4);
    // A committed response survives expiry and disabled/currently changed settings.
    await db.exec(
      "update idempotency_keys set expires_at=now()-interval '1 day'; update tcg_aztec_config set enabled=false,revision=revision+1;",
    );
    const replay = await withIdempotency(client(db), params(key), async () => {
      throw new Error("MUST_NOT_REROLL");
    });
    expect(replay).toEqual({ status: "replayed", result: response.result });
    await db.exec("update tcg_aztec_config set enabled=true,revision=1;");
  });

  it("a late SQL exception rolls back wallet, version, both journals, round AND completion", async () => {
    const key = crypto.randomUUID();
    const before = await wallet(db);
    const count = await db.query(
      "select (select count(*) from ledger_entries) entries,(select count(*) from tcg_ledger) legacy,(select count(*) from tcg_game_rounds) rounds",
    );
    await db.exec(`create function test_throw_round() returns trigger language plpgsql as $$ begin raise exception 'INJECTED_HANDLER_THROW'; end $$;
      create trigger test_throw_round before insert on tcg_game_rounds for each row execute function test_throw_round();`);
    await expect(
      withIdempotency(client(db), params(key), (attempt) =>
        settle(attempt, key, "aztec", 2),
      ),
    ).rejects.toThrow("INJECTED_HANDLER_THROW");
    expect(await wallet(db)).toEqual(before);
    expect(
      (
        await db.query(
          "select (select count(*) from ledger_entries) entries,(select count(*) from tcg_ledger) legacy,(select count(*) from tcg_game_rounds) rounds",
        )
      ).rows,
    ).toEqual(count.rows);
    expect(
      (
        await db.query<{ status: string }>(
          "select status from idempotency_keys where key=$1",
          [`${USER}:spin:aztec:${key}`],
        )
      ).rows[0].status,
    ).toBe("failed");
    await db.exec(
      "drop trigger test_throw_round on tcg_game_rounds; drop function test_throw_round();",
    );
    await expect(
      withIdempotency(client(db), params(key), (attempt) =>
        settle(attempt, key),
      ),
    ).resolves.toHaveProperty("status", "fresh");
  });

  it("a lost HTTP result after SQL commit stays completed and replays without another charge", async () => {
    const key = crypto.randomUUID();
    const before = await wallet(db);
    await expect(
      withIdempotency(client(db), params(key), async (attempt) => {
        await settle(attempt, key);
        throw new Error("SIMULATED_RESPONSE_LOST_AFTER_COMMIT");
      }),
    ).rejects.toThrow("SIMULATED_RESPONSE_LOST_AFTER_COMMIT");
    expect((await wallet(db)).balance).toBe(before.balance - 10);
    const replay = await withIdempotency(client(db), params(key), async () => {
      throw new Error("MUST_NOT_RUN_AGAIN");
    });
    expect(replay.status).toBe("replayed");
    expect((await wallet(db)).balance).toBe(before.balance - 10);
  });

  it("rejects malformed/unbalanced SQL writes, preserves exact six decimals and durable tx replay", async () => {
    const entries = buildDoubleEntry({
      betId: crypto.randomUUID(),
      userId: USER,
      betAmount: 0.123456,
      winAmount: 0.000001,
    });
    await expect(postLedger(client(db), entries)).resolves.toEqual({
      ok: true,
    });
    await expect(
      postLedger(client(db), [...entries].reverse()),
    ).resolves.toEqual({ ok: true });
    const bad = entries.map((entry, i) =>
      i === 0 ? { ...entry, amount: 9 } : entry,
    );
    expect(
      (await client(db).rpc("tcg_post_ledger", { p_entries: bad })).error
        ?.message,
    ).toContain("UNBALANCED_LEDGER");
    const changed = entries.map((entry) => ({
      ...entry,
      amount: entry.amount * 2,
    }));
    expect(await postLedger(client(db), changed)).toEqual({
      ok: false,
      error: "LEDGER_REPLAY_CONFLICT",
    });
    const malformed: unknown[] = [
      null,
      {},
      [],
      [{ amount: "NaN" }, {}],
      entries.map((e) => ({ ...e, amount: 0.0000001 })),
      entries.map((e) => ({ ...e, currency: "THB" })),
      entries.map((e) => ({ ...e, direction: null })),
    ];
    for (const value of malformed)
      expect(
        (await client(db).rpc("tcg_post_ledger", { p_entries: value })).error,
      ).not.toBeNull();
    for (const statement of [
      "update ledger_entries set amount=amount",
      "delete from ledger_entries",
      "truncate ledger_entries",
      "update ledger_transactions set entries=entries",
      "delete from ledger_accounts",
    ])
      await expect(db.exec(statement)).rejects.toThrow("LEDGER_APPEND_ONLY");
  });

  it("CAS reports stale version without writes, increments on success, rejects overdraft and rolls back on journal failure", async () => {
    const before = await wallet(db);
    expect(
      await adjustWalletAtomic({
        supabase: client(db),
        userId: USER,
        delta: -3,
        expectedVersion: before.version,
      }),
    ).toEqual({ ok: true, newVersion: before.version + 1 });
    expect(
      await adjustWalletAtomic({
        supabase: client(db),
        userId: USER,
        delta: -3,
        expectedVersion: before.version,
      }),
    ).toEqual({ ok: false, reason: "version_mismatch" });
    await expect(
      adjustWalletAtomic({
        supabase: client(db),
        userId: USER,
        delta: -999999,
        expectedVersion: before.version + 1,
      }),
    ).rejects.toThrow("INSUFFICIENT_POINTS");
    const after = await wallet(db);
    // Fail after the UPDATE, proving wallet and version roll back with a journal failure.
    await db.exec(`create function test_throw_ledger() returns trigger language plpgsql as $$ begin raise exception 'JOURNAL_FAILURE'; end $$;
      create trigger test_throw_ledger before insert on tcg_ledger for each row execute function test_throw_ledger();`);
    await expect(
      adjustWalletAtomic({
        supabase: client(db),
        userId: USER,
        delta: 1,
        expectedVersion: after.version,
      }),
    ).rejects.toThrow("JOURNAL_FAILURE");
    expect(await wallet(db)).toEqual(after);
    await db.exec(
      "drop trigger test_throw_ledger on tcg_ledger; drop function test_throw_ledger();",
    );
  });

  it("enforces owner-only SELECT and denies financial writes/RPCs to both browser roles", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role};`);
      try {
        await expect(
          db.exec(
            "insert into ledger_entries(tx_id,account_id,direction,amount,currency,ref_type,ref_id) values(gen_random_uuid(),gen_random_uuid(),'debit',1,'POINTS','bet','x')",
          ),
        ).rejects.toThrow("permission denied");
        await expect(
          db.exec("select tcg_post_ledger('[]'::jsonb)"),
        ).rejects.toThrow("permission denied");
        await expect(
          db.exec(
            `select tcg_idempotency_claim('${USER}','test','${KEY}','${"a".repeat(64)}')`,
          ),
        ).rejects.toThrow("permission denied");
      } finally {
        await db.exec("reset role;");
      }
    }
    await db.exec(`set role authenticated; set test.uid='${OTHER}';`);
    expect((await db.query("select * from ledger_entries")).rows).toEqual([]);
    await db.exec(`set test.uid='${USER}';`);
    const entries = await db.query<{ account_id: string }>(
      "select account_id from ledger_entries",
    );
    expect(entries.rows.length).toBeGreaterThan(0);
    expect(entries.rows.every((row) => row.account_id === USER)).toBe(true);
    await db.exec("reset role;");
  });

  it("fences stale attempts, isolates scopes/owners and validates all final transactions", async () => {
    const c = client(db);
    const hash = "a".repeat(64);
    const args = {
      p_owner_id: USER,
      p_scope: "test",
      p_key: KEY,
      p_request_hash: hash,
    };
    const first = await c.rpc("tcg_idempotency_claim", args);
    const attempt = first.data as { storageKey: string; attemptId: string };
    const finish = {
      p_storage_key: attempt.storageKey,
      p_attempt_id: attempt.attemptId,
      p_response: null,
      p_failed: true,
    };
    expect((await c.rpc("tcg_idempotency_finish", finish)).error).toBeNull();
    expect((await c.rpc("tcg_idempotency_claim", args)).error).toBeNull();
    expect(
      (await c.rpc("tcg_idempotency_finish", finish)).error?.message,
    ).toContain("IDEMPOTENCY_ATTEMPT_MISMATCH");
    expect(
      (await c.rpc("tcg_idempotency_claim", { ...args, p_owner_id: OTHER }))
        .error,
    ).toBeNull();
    expect(
      (await c.rpc("tcg_idempotency_claim", { ...args, p_scope: "other" }))
        .error,
    ).toBeNull();
    expect(
      (
        await db.query(
          "select tx_id from ledger_entries group by tx_id having sum(case direction when 'debit' then amount else -amount end)<>0",
        )
      ).rows,
    ).toEqual([]);
  });
});
