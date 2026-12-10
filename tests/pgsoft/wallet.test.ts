import { describe, expect, test } from "vitest";
import { database, USER, OTHER } from "./database";

type Db = Awaited<ReturnType<typeof database>>;

const call = (
  db: Db,
  fn: string,
  args: Array<string | number | null>,
  types: string[],
) =>
  db.query(
    `select public.${fn}(${types.map((t, i) => `$${i + 1}::${t}`).join(",")}) as data`,
    args,
  );

const openSession = (db: Db, token: string, uid = USER, mode = "real") =>
  call(
    db,
    "tcg_pgsoft_session_open",
    [uid, "fortune-tiger", mode, token],
    ["uuid", "text", "text", "text"],
  );

const balanceOf = async (db: Db, uid = USER) => {
  const rows = await db.query(
    `select balance_points from tcg_wallets where user_id='${uid}'`,
  );
  return Number((rows.rows[0] as { balance_points: number }).balance_points);
};

describe("PG Soft wallet RPCs (PGlite, real migration)", () => {
  test("debit/credit settle atomically and replay free on the provider txn id", async () => {
    const db = await database();
    await openSession(db, "session-token-alpha-0001");
    const debit = await call(
      db,
      "tcg_pgsoft_debit",
      [USER, "fortune-tiger", "round-1", "txn-debit-1", 50, "session-token-alpha-0001"],
      ["uuid", "text", "text", "text", "bigint", "text"],
    );
    const first = (debit.rows[0] as { data: Record<string, unknown> }).data;
    expect(first.errorcode).toBe(0);
    expect(first.balance).toBe(950);
    expect(await balanceOf(db)).toBe(950);

    // Replay the same debit: stored answer, wallet untouched.
    const replay = await call(
      db,
      "tcg_pgsoft_debit",
      [USER, "fortune-tiger", "round-1", "txn-debit-1", 50, "session-token-alpha-0001"],
      ["uuid", "text", "text", "text", "bigint", "text"],
    );
    expect((replay.rows[0] as { data: Record<string, unknown> }).data.replay).toBe(true);
    expect(await balanceOf(db)).toBe(950);

    const credit = await call(
      db,
      "tcg_pgsoft_credit",
      [USER, "round-1", "txn-credit-1", 120],
      ["uuid", "text", "text", "bigint"],
    );
    expect((credit.rows[0] as { data: Record<string, unknown> }).data.balance).toBe(1070);
    expect(await balanceOf(db)).toBe(1070);
    const creditReplay = await call(
      db,
      "tcg_pgsoft_credit",
      [USER, "round-1", "txn-credit-1", 120],
      ["uuid", "text", "text", "bigint"],
    );
    expect((creditReplay.rows[0] as { data: Record<string, unknown> }).data.replay).toBe(true);
    expect(await balanceOf(db)).toBe(1070);

    const rounds = await db.query(
      "select state,bet_points,payout_points from tcg_pgsoft_rounds where round_id='round-1'",
    );
    expect(rounds.rows[0]).toEqual({
      state: "settled",
      bet_points: 50,
      payout_points: 120,
    });
    const ledger = await db.query(
      "select kind from tcg_ledger where user_id=$1 order by id",
      [USER],
    );
    expect((ledger.rows as Array<{ kind: string }>).map((r) => r.kind)).toEqual([
      "pgsoft",
      "pgsoft",
    ]);
    await db.close();
  });

  test("rollback refunds an open debit once and refuses a late debit of the same txn", async () => {
    const db = await database();
    await openSession(db, "session-token-bravo-0002");
    await call(
      db,
      "tcg_pgsoft_debit",
      [USER, "fortune-tiger", "round-2", "txn-debit-2", 100, "session-token-bravo-0002"],
      ["uuid", "text", "text", "text", "bigint", "text"],
    );
    expect(await balanceOf(db)).toBe(900);
    const rollback = await call(
      db,
      "tcg_pgsoft_rollback",
      [USER, "round-2", "txn-debit-2", "txn-rollback-2"],
      ["uuid", "text", "text", "text"],
    );
    expect((rollback.rows[0] as { data: Record<string, unknown> }).data.balance).toBe(1000);
    expect(await balanceOf(db)).toBe(1000);
    // Second rollback of the same reference replays; the wallet stays put.
    const again = await call(
      db,
      "tcg_pgsoft_rollback",
      [USER, "round-2", "txn-debit-2", "txn-rollback-2b"],
      ["uuid", "text", "text", "text"],
    );
    expect((again.rows[0] as { data: Record<string, unknown> }).data.replay).toBe(true);
    expect(await balanceOf(db)).toBe(1000);

    // Rollback for a bet that never arrived: tombstone + success …
    const missing = await call(
      db,
      "tcg_pgsoft_rollback",
      [USER, "round-3", "txn-debit-never", "txn-rollback-3"],
      ["uuid", "text", "text", "text"],
    );
    expect((missing.rows[0] as { data: Record<string, unknown> }).data.missing_ref).toBe(true);
    // … and the late debit with that txn id is refused, never applied.
    await expect(
      call(
        db,
        "tcg_pgsoft_debit",
        [USER, "fortune-tiger", "round-3", "txn-debit-never", 100, "session-token-bravo-0002"],
        ["uuid", "text", "text", "text", "bigint", "text"],
      ),
    ).rejects.toThrow(/DEBIT_REVERSED/);
    expect(await balanceOf(db)).toBe(1000);
    await db.close();
  });

  test("config, eligibility, bet whitelist, balance and daily limit gates", async () => {
    const off = await database({ enabled: false });
    await openSession(off, "session-token-charlie-003");
    await expect(
      call(
        off,
        "tcg_pgsoft_debit",
        [USER, "fortune-tiger", "round-4", "txn-debit-4", 50, "session-token-charlie-003"],
        ["uuid", "text", "text", "text", "bigint", "text"],
      ),
    ).rejects.toThrow(/GAME_DISABLED/);
    await off.close();

    const db = await database();
    await openSession(db, "session-token-delta-0004");
    for (const bet of [12, 5, 600, 700]) {
      await expect(
        call(
          db,
          "tcg_pgsoft_debit",
          [USER, "fortune-tiger", "round-5", `txn-bad-${bet}`, bet, "session-token-delta-0004"],
          ["uuid", "text", "text", "text", "bigint", "text"],
        ),
      ).rejects.toThrow(/INVALID_BET/);
    }
    await db.exec(`update tcg_wallets set balance_points=10 where user_id='${USER}'`);
    await expect(
      call(
        db,
        "tcg_pgsoft_debit",
        [USER, "fortune-tiger", "round-6", "txn-debit-6", 50, "session-token-delta-0004"],
        ["uuid", "text", "text", "text", "bigint", "text"],
      ),
    ).rejects.toThrow(/INSUFFICIENT_POINTS/);
    await db.exec(`update tcg_wallets set balance_points=1000 where user_id='${USER}'`);
    await db.exec(`update tcg_profiles set age=17 where id='${USER}'`);
    await expect(
      call(
        db,
        "tcg_pgsoft_debit",
        [USER, "fortune-tiger", "round-7", "txn-debit-7", 50, "session-token-delta-0004"],
        ["uuid", "text", "text", "text", "bigint", "text"],
      ),
    ).rejects.toThrow(/ACCOUNT_INELIGIBLE/);
    await db.exec(`update tcg_profiles set age=25 where id='${USER}'`);

    await db.exec("select set_config('test.limit','2',false)");
    await call(
      db,
      "tcg_pgsoft_debit",
      [USER, "fortune-tiger", "round-8", "txn-debit-8", 10, "session-token-delta-0004"],
      ["uuid", "text", "text", "text", "bigint", "text"],
    );
    await call(
      db,
      "tcg_pgsoft_debit",
      [USER, "fortune-tiger", "round-9", "txn-debit-9", 10, "session-token-delta-0004"],
      ["uuid", "text", "text", "text", "bigint", "text"],
    );
    await expect(
      call(
        db,
        "tcg_pgsoft_debit",
        [USER, "fortune-tiger", "round-10", "txn-debit-10", 10, "session-token-delta-0004"],
        ["uuid", "text", "text", "text", "bigint", "text"],
      ),
    ).rejects.toThrow(/DAILY_LIMIT_REACHED/);
    await call(
      db,
      "tcg_pgsoft_debit",
      [OTHER, "fortune-tiger", "round-11", "txn-debit-11", 10, "session-token-delta-0004"],
      ["uuid", "text", "text", "text", "bigint", "text"],
    );
    await db.close();
  });

  test("settlement RPCs are service_role-only and admin config is audited", async () => {
    const db = await database();
    await db.exec("set role authenticated");
    for (const stmt of [
      "select public.tcg_pgsoft_debit(null,null,null,null,null,null)",
      "select public.tcg_pgsoft_credit(null,null,null,null)",
      "select public.tcg_pgsoft_rollback(null,null,null,null)",
      "select public.tcg_pgsoft_balance(null)",
      "select public.tcg_pgsoft_session_open(null,null,null,null)",
    ]) {
      await expect(db.query(stmt)).rejects.toThrow(/permission denied/i);
    }
    await db.exec("reset role");

    await db.exec(`set test.uid = '${USER}'`);
    await db.exec("set test.admin = '1'");
    await db.exec("set role authenticated");
    const changed = await db.query(
      "select public.tcg_admin_pgsoft_config($1::integer,$2::boolean,$3::boolean,$4::text,$5::integer) as data",
      [1, true, true, "live", 200],
    );
    await db.exec("reset role");
    const cfg = (changed.rows[0] as { data: Record<string, unknown> }).data;
    expect(cfg).toMatchObject({ revision: 2, enabled: true, mode: "live", max_stake: 200 });
    const audit = await db.query("select before_config,after_config from tcg_pgsoft_config_audit");
    expect(audit.rows.length).toBe(1);
    // Stale revision refused.
    await expect(
      db.query(
        "select public.tcg_admin_pgsoft_config($1::integer,$2::boolean,$3::boolean,$4::text,$5::integer)",
        [1, true, true, "sandbox", 500],
      ),
    ).rejects.toThrow(/CONFIG_CHANGED/);
    // Invalid mode refused.
    await expect(
      db.query(
        "select public.tcg_admin_pgsoft_config($1::integer,$2::boolean,$3::boolean,$4::text,$5::integer)",
        [2, true, true, "pirate", 500],
      ),
    ).rejects.toThrow(/INVALID_CONFIG/);
    await db.close();
  });

  test("config ships disabled by default with sandbox mode", async () => {
    const db = await database({ enabled: false });
    const cfg = await db.query("select enabled,demo_enabled,mode,revision from tcg_pgsoft_config");
    expect(cfg.rows[0]).toEqual({
      enabled: false,
      demo_enabled: true,
      mode: "sandbox",
      revision: 1,
    });
    await db.close();
  });
});
