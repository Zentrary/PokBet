import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  parseWalletRequest,
  parseWalletConfig,
  walletOutcome,
  WALLET_BETS,
} from "../../src/lib/aztec-wallet";
import { generateSession } from "../../src/lib/aztec";
const config = {
  revision: 1,
  enabled: true,
  max_stake: 180,
  payout_percent: 100,
  scatter_weight: 2.4,
  gold_chance: 0.055,
};
const uid = "00000000-0000-4000-8000-000000000001";
const migration = readFileSync(
  "supabase/migrations/20261209130000_aztec_wallet.sql",
  "utf8",
);
const seeded = () => {
  let seed = 123;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
};
test("wallet request rejects player RNG/payout/bonus, fractional bets, false legacy acknowledgement and stale-shaped config", () => {
  const request = {
    bet: 12,
    idem: "abcdefgh12345678",
    legal: true,
    revision: 1,
  };
  assert.deepEqual(parseWalletRequest(request), request);
  assert.equal(
    parseWalletRequest({ bet: 12, idem: request.idem, revision: 1 }).bet,
    12,
  );
  assert.equal(
    parseWalletConfig({
      ...config,
      scatter_weight: "2.4",
      gold_chance: "0.055",
    }).gold_chance,
    0.055,
  );
  for (const changed of [
    { payout: 100 },
    { outcome: {} },
    { seed: 42 },
    { preview: true },
    { bet: 0.6 },
    { legal: false },
    { revision: NaN },
    { idem: "short" },
  ])
    assert.throws(() => parseWalletRequest({ ...request, ...changed }));
  for (const changed of [
    { enabled: "true" },
    { max_stake: 181 },
    { payout_percent: 101 },
    { gold_chance: 1 },
    { scatter_weight: 0 },
    { revision: null },
  ])
    assert.throws(() => parseWalletConfig({ ...config, ...changed }));
});
test("default server math matches demo; scaling changes awards, never re-rolls boards", () => {
  const demo = generateSession(seeded());
  assert.deepEqual(walletOutcome(config, seeded()), demo);
  const half = walletOutcome({ ...config, payout_percent: 50 }, seeded());
  assert.equal(half.pay, demo.pay / 2);
  assert.deepEqual(
    half.spins.map((s) => s.steps.map((t) => t.board)),
    demo.spins.map((s) => s.steps.map((t) => t.board)),
  );
  const sqlBets = migration
    .match(/p_bet not in \(([0-9,]+)\)/)![1]
    .split(",")
    .map(Number);
  assert.deepEqual(sqlBets, WALLET_BETS);
});

test("Postgres settlement: permissions, atomic accounting, replay, settings audit and failure rollback", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      create table auth.users(id uuid primary key);
      insert into auth.users values('${uid}');
      create table public.tcg_profiles(id uuid primary key,status text,age integer);
      insert into public.tcg_profiles values('${uid}','active',25);
      create table public.tcg_wallets(user_id uuid primary key,balance_points bigint,updated_at timestamptz);
      insert into public.tcg_wallets values('${uid}',1000,now());
      create table public.tcg_ledger(user_id uuid,delta_points bigint,balance_before bigint,balance_after bigint,kind text,ref_type text,ref_id text,idempotency_key text unique,note text,actor_id uuid);
      create table public.tcg_game_rounds(id uuid primary key,user_id uuid,game text constraint tcg_game_rounds_game_check check(game in ('tome')),idempotency_key text,stake_value bigint,points_in bigint,payout_points bigint,payout_value bigint,won boolean,detail jsonb,created_at timestamptz default now(),unique(user_id,game,idempotency_key));
      create function public.tcg_is_admin() returns boolean language sql as $$ select coalesce(current_setting('test.admin',true),'false')='true' $$;
      create function public.tcg_setting_num(text,numeric) returns numeric language sql as $$ select coalesce(nullif(current_setting('test.round_limit',true),''),'300')::numeric $$;
    `);
    // Actual shared payout helper, not a fake implementation.
    const common = readFileSync(
      "supabase/migrations/20261130000400_game_system_stake.sql",
      "utf8",
    );
    const start = common.indexOf(
      "create or replace function public.tcg_payout_points(",
    );
    await db.exec(
      common.slice(
        start,
        common.indexOf("end $function$;", start) + "end $function$;".length,
      ),
    );
    await db.exec(migration);
    await db.exec(`set test.uid='${uid}';`);
    const balance = async () =>
      Number(
        (
          await db.query<{ balance_points: number }>(
            "select balance_points from tcg_wallets",
          )
        ).rows[0].balance_points,
      );
    const settle = async (key: string, bet = 12, rev = 1, pay = 2.5) =>
      (
        await db.query<{ r: { balance: number; payout: number; id: string } }>(
          "select tcg_aztec_settle($1,$2,$3,$4,$5::jsonb) as r",
          [uid, key, bet, rev, JSON.stringify({ pay, spins: [{}] })],
        )
      ).rows[0].r;
    assert.equal(
      (
        await db.query<{ enabled: boolean }>(
          "select enabled from tcg_aztec_config",
        )
      ).rows[0].enabled,
      false,
    );
    await assert.rejects(() => settle("disabled_round_01"), /GAME_DISABLED/);
    assert.equal(await balance(), 1000);
    await db.exec("update tcg_aztec_config set enabled=true");
    const concurrent = await Promise.all([
      settle("paid_round_key_01"),
      settle("paid_round_key_01", 12, 1, 0),
    ]);
    const first = concurrent[0];
    assert.deepEqual(concurrent[1], first);
    assert.equal(first.payout, 30);
    assert.equal(first.balance, 1018);
    assert.deepEqual(await settle("paid_round_key_01", 12, 1, 0), first);
    assert.equal(await balance(), 1018);
    assert.equal((await db.query("select * from tcg_ledger")).rows.length, 2);
    await assert.rejects(
      () => settle("paid_round_key_01", 18),
      /IDEMPOTENCY_CONFLICT/,
    );
    await assert.rejects(() => settle("bad_stake_key_001", 1), /INVALID_BET/);
    await assert.rejects(
      () => settle("bad_result_key_1", 12, 1, 2001),
      /INVALID_OUTCOME/,
    );
    await assert.rejects(
      () => settle("config_change_01", 12, 2),
      /CONFIG_CHANGED/,
    );
    await db.exec("update tcg_profiles set age=17");
    await assert.rejects(
      () => settle("young_player_001"),
      /ACCOUNT_INELIGIBLE/,
    );
    await db.exec("update tcg_profiles set age=25; set test.round_limit='1';");
    await assert.rejects(
      () => settle("daily_limit_0001"),
      /DAILY_LIMIT_REACHED/,
    );
    await db.exec(
      "set test.round_limit='300'; update tcg_wallets set balance_points=1;",
    );
    await assert.rejects(
      () => settle("insufficient_001"),
      /INSUFFICIENT_POINTS/,
    );
    await db.exec("update tcg_wallets set balance_points=1018;");
    // Fail late (payout ledger insertion), prove debit and stake-ledger roll back too.
    await db.exec(
      "alter table tcg_ledger add constraint test_failure check (note <> 'Aztec payout') not valid",
    );
    await assert.rejects(() => settle("atomic_rollback1"), /test_failure/);
    assert.equal(await balance(), 1018);
    assert.equal((await db.query("select * from tcg_ledger")).rows.length, 2);
    await db.exec("alter table tcg_ledger drop constraint test_failure");
    await assert.rejects(
      () =>
        db.query("select tcg_admin_aztec_config(1,false,180,100,2.4,0.055)"),
      /FORBIDDEN/,
    );
    await db.exec("set test.admin='true'");
    await assert.rejects(
      () =>
        db.query("select tcg_admin_aztec_config(1,false,180,101,2.4,0.055)"),
      /check constraint/,
    );
    await db.exec("select tcg_admin_aztec_config(1,false,180,80,1.5,0.04)");
    assert.equal(
      (await db.query("select * from tcg_aztec_config_audit")).rows.length,
      1,
    );
    await assert.rejects(
      () => db.query("select tcg_admin_aztec_config(1,true,180,100,2.4,0.055)"),
      /CONFIG_CHANGED/,
    );
    assert.deepEqual(await settle("paid_round_key_01"), first); // replay despite kill switch/new config
    await assert.rejects(() => settle("disabled_again_1"), /GAME_DISABLED/);
    await db.exec("set role authenticated");
    await assert.rejects(() => settle("client_forgery_1"), /permission denied/);
    await assert.rejects(
      () => db.exec("update tcg_aztec_config set enabled=true"),
      /permission denied/,
    );
    await db.exec("reset role; set role anon");
    await assert.rejects(
      () => db.exec("select tcg_admin_aztec_config(2,true,180,100,2.4,0.055)"),
      /permission denied/,
    );
    await db.exec("reset role");
    const privilege = await db.query<{ ok: boolean }>(
      "select has_function_privilege('service_role','tcg_aztec_settle(uuid,text,bigint,integer,jsonb)','EXECUTE') as ok",
    );
    assert.equal(privilege.rows[0].ok, true);
    await db.exec(
      readFileSync(
        "supabase/migrations/20261209140000_solara_wallet.sql",
        "utf8",
      ),
    );
    const solara = async (key: string, bet = 50, rev = 1, pay = 2.5) =>
      (
        await db.query<{ r: { balance: number; payout: number; id: string } }>(
          "select tcg_solara_settle($1,$2,$3,$4,$5::jsonb) as r",
          [uid, key, bet, rev, JSON.stringify({ pay, spins: [{}] })],
        )
      ).rows[0].r;
    await assert.rejects(() => solara("solara_disabled_01"), /GAME_DISABLED/);
    await db.exec("select tcg_admin_solara_config(1,true,500,80,1.3,2)");
    const before = await balance();
    const rounds = await Promise.all([
      solara("solara_paid_key_01", 50, 2),
      solara("solara_paid_key_01", 50, 2, 0),
    ]);
    assert.deepEqual(rounds[0], rounds[1]);
    assert.equal(rounds[0].payout, 125);
    assert.equal(await balance(), before + 75);
    await assert.rejects(
      () => solara("solara_bad_bet_01", 12, 2),
      /INVALID_BET/,
    );
    await assert.rejects(
      () => solara("solara_old_cfg_01", 50, 1),
      /CONFIG_CHANGED/,
    );
    await db.exec("update tcg_profiles set age=17");
    await assert.rejects(
      () => solara("solara_under18_01", 50, 2),
      /ACCOUNT_INELIGIBLE/,
    );
    await db.exec(
      "update tcg_profiles set age=25; alter table tcg_ledger add constraint solara_failure check(note <> 'Solara payout') not valid",
    );
    const beforeFailure = await balance();
    await assert.rejects(
      () => solara("solara_rollback_1", 50, 2),
      /solara_failure/,
    );
    assert.equal(await balance(), beforeFailure);
    await db.exec(
      "alter table tcg_ledger drop constraint solara_failure; select tcg_admin_solara_config(2,false,100,90,1,1)",
    );
    assert.deepEqual(await solara("solara_paid_key_01", 50, 2), rounds[0]);
    assert.equal(
      (await db.query("select * from tcg_solara_config_audit")).rows.length,
      2,
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      () => solara("solara_forged_01", 50, 3),
      /permission denied/,
    );
    await db.exec("reset role");
    await db.exec(migration);
    await db.exec(
      readFileSync(
        "supabase/migrations/20261209140000_solara_wallet.sql",
        "utf8",
      ),
    );
    assert.equal(
      (
        await db.query<{ revision: number }>(
          "select revision from tcg_solara_config",
        )
      ).rows[0].revision,
      3,
    );
    assert.equal(
      (await db.query("select * from tcg_solara_config_audit")).rows.length,
      2,
    );
  } finally {
    await db.close();
  }
});
