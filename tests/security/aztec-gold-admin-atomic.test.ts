import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterEach, expect, test } from "vitest";
import {
  DEFAULT_OPERATOR,
  type OperatorSettings,
} from "../../src/lib/slot/operator-config";
import { initialState } from "../../src/lib/slot/types";
let db: PGlite;
const uid = "00000000-0000-4000-8000-000000000001",
  rid = "10000000-0000-4000-8000-000000000001",
  hash = "a".repeat(64);
afterEach(async () => {
  await db?.close();
});
async function fixture() {
  db = new PGlite();
  await db.exec(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$select '${uid}'::uuid$$;
 create function tcg_is_admin() returns boolean language sql as $$select coalesce(current_setting('app.admin',true),'false')='true'$$;
 create table tcg_settings(key text primary key,value jsonb);
 create table tcg_profiles(id uuid primary key,status text,age int,adult_confirmed_at timestamptz);
 create table tcg_wallets(user_id uuid primary key,balance_points bigint,updated_at timestamptz);
 create table tcg_ledger(id bigserial primary key,user_id uuid,delta_points bigint,balance_before bigint,balance_after bigint,kind text,ref_type text,ref_id text,idempotency_key text unique,note text,actor_id uuid);
 insert into auth.users values('${uid}');insert into tcg_profiles values('${uid}','active',25,now());insert into tcg_wallets values('${uid}',1000,now());
 `);
  for (const name of [
    "20261209_create_slot_sessions.sql",
    "20261209010000_aztec_gold_admin_atomic.sql",
  ])
    await db.exec(readFileSync("supabase/migrations/" + name, "utf8"));
}
async function save(
  revision = 1,
  settings = DEFAULT_OPERATOR.settings,
  enabled = true,
) {
  return db.query("select tcg_admin_aztec_gold_config($1,$2,$3) as config", [
    revision,
    enabled,
    JSON.stringify(settings),
  ]);
}
async function enable() {
  await db.exec("set app.admin='true';set role authenticated");
  await save();
  await db.exec("reset role;set role service_role");
}
function round(seq = 1, revision = 2) {
  return {
    cost: 10,
    payout: 25,
    state: {
      ...initialState(),
      balance: 1015,
      seq,
      capStake: 10,
      roundWin: 25,
      operatorRevision: revision,
      config: DEFAULT_OPERATOR.settings.rules,
    },
    frames: [],
    events: [],
  };
}
async function settle(
  id = rid,
  seq = 0,
  revision = 2,
  outcome = round(seq + 1, revision),
  requestHash = hash,
) {
  return db.query(
    "select tcg_aztec_gold_settle($1,$2,$3,$4,$5,$6,$7,$8) as result",
    [uid, id, requestHash, seq, revision, "spin", 10, JSON.stringify(outcome)],
  );
}
async function balance() {
  await db.exec("reset role");
  return (
    await db.query<{ balance_points: number }>(
      "select balance_points from tcg_wallets",
    )
  ).rows[0].balance_points;
}
test("new admin schema is valid and closed; only admins can save with CAS and audit", async () => {
  await fixture();
  await db.exec("set role service_role");
  await expect(settle()).rejects.toThrow("GAME_DISABLED");
  await db.exec("set role authenticated");
  await expect(save()).rejects.toThrow("FORBIDDEN");
  await expect(
    db.exec("update tcg_aztec_gold_config set enabled=true"),
  ).rejects.toThrow("permission denied");
  await db.exec("set app.admin='true'");
  await save();
  await expect(save()).rejects.toThrow("CONFIG_CHANGED");
  const history = await db.query<{
    actor_id: string;
    after_config: { revision: number };
  }>("select actor_id,after_config from tcg_aztec_gold_config_audit");
  expect(history.rows).toHaveLength(1);
  expect((history.rows[0].after_config as { revision: number }).revision).toBe(
    2,
  );
  await expect(settle()).rejects.toThrow("permission denied");
});
test("both validators reject invalid configs, forced outcomes, out-of-range math and malformed arrays", async () => {
  await fixture();
  await db.exec("set app.admin='true';set role authenticated");
  const invalids: unknown[] = [
    {},
    null,
    { ...DEFAULT_OPERATOR.settings, maxBet: 0 },
  ];
  for (const mutate of [
    (s: OperatorSettings) => (s.rules.force = 70),
    (s: OperatorSettings) => (s.rules.tuning.weights = [0]),
    (s: OperatorSettings) => (s.rules.tuning.scale.STANDARD = 50),
    (s: OperatorSettings) => (s.rules.tuning.paytable.A = [5, 1, 0]),
    (s: OperatorSettings) => (s.rules.enabled = [1, 1]),
    (s: OperatorSettings) => (s.rules.tuning.maxWin = 25001),
    (s: OperatorSettings) =>
      delete (s.rules.tuning as Partial<OperatorSettings["rules"]["tuning"]>)
        .freeSpins,
  ]) {
    const s = structuredClone(DEFAULT_OPERATOR.settings);
    mutate(s);
    invalids.push(s);
  }
  for (const settings of invalids) {
    await expect(
      db.query("select tcg_admin_aztec_gold_config(1,true,$1)", [
        JSON.stringify(settings),
      ]),
    ).rejects.toThrow("INVALID_CONFIG");
  }
  expect(
    (
      await db.query<{ revision: number }>(
        "select revision from tcg_aztec_gold_config",
      )
    ).rows[0].revision,
  ).toBe(1);
});
test("atomic settlement posts exactly two ledger records and cached replay survives disabled settings", async () => {
  await fixture();
  await enable();
  await settle();
  await settle();
  expect(await balance()).toBe(1015);
  expect(
    (
      await db.query(
        "select count(*)::int as count,sum(delta_points)::int as delta from tcg_ledger",
      )
    ).rows[0],
  ).toEqual({ count: 2, delta: 15 });
  await db.exec(
    "update tcg_aztec_gold_config set enabled=false;set role service_role",
  );
  await settle();
  await expect(settle(rid, 0, 2, round(), "b".repeat(64))).rejects.toThrow(
    "IDEMPOTENCY_CONFLICT",
  );
  expect(await balance()).toBe(1015);
});
test("failure during award rolls back debit, ledger and session instead of leaving pending money", async () => {
  await fixture();
  await enable();
  await db.exec(
    `reset role;create function fail_award() returns trigger language plpgsql as $$begin if new.delta_points>0 then raise exception 'MOCK_CREDIT_FAILURE';end if;return new;end$$;create trigger reject_award before insert on tcg_ledger for each row execute function fail_award();set role service_role`,
  );
  await expect(settle()).rejects.toThrow("MOCK_CREDIT_FAILURE");
  expect(await balance()).toBe(1000);
  expect((await db.query("select * from tcg_ledger")).rows).toHaveLength(0);
  expect((await db.query("select * from slot_rounds")).rows).toHaveLength(0);
  expect((await db.query("select * from slot_sessions")).rows).toHaveLength(0);
});
test("stale revisions/sequences and the daily charged-action limit never spend points", async () => {
  await fixture();
  await db.exec("set app.admin='true';set role authenticated");
  const s = structuredClone(DEFAULT_OPERATOR.settings);
  s.dailyLimit = 1;
  await save(1, s);
  await db.exec("reset role;set role service_role");
  await expect(settle(rid, 0, 1, round(1, 1))).rejects.toThrow(
    "CONFIG_CHANGED",
  );
  await settle();
  await expect(
    settle("20000000-0000-4000-8000-000000000001", 1),
  ).rejects.toThrow("DAILY_LIMIT_REACHED");
  expect(await balance()).toBe(1015);
});

test("racing different request IDs with one expected sequence can settle only once", async () => {
  await fixture();
  await enable();
  const result = await Promise.allSettled([
    settle(),
    settle("20000000-0000-4000-8000-000000000001"),
  ]);
  expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(result.filter((r) => r.status === "rejected")).toHaveLength(1);
  expect(await balance()).toBe(1015);
  expect((await db.query("select * from slot_rounds")).rows).toHaveLength(1);
});

test("atomic slot remains balanced with the existing double-entry shadow ledger and wallet versions installed", async () => {
  await fixture();
  await db.exec(
    readFileSync(
      "supabase/migrations/20261209150000_idempotency_and_ledger.sql",
      "utf8",
    ),
  );
  await enable();
  await settle();
  await settle();
  expect(await balance()).toBe(1015);
  expect(
    (await db.query<{ version: number }>("select version from tcg_wallets"))
      .rows[0].version,
  ).toBe(2);
  expect(
    (
      await db.query<{ count: number }>(
        "select count(*)::int as count from ledger_entries",
      )
    ).rows[0].count,
  ).toBe(4);
  expect(
    (
      await db.query(
        "select tx_id from ledger_entries group by tx_id having sum(case direction when 'debit' then amount else -amount end)<>0",
      )
    ).rows,
  ).toHaveLength(0);
});
