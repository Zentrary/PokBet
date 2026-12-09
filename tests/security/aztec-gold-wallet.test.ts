import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterEach, expect, test } from "vitest";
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
 create table tcg_settings(key text primary key,value jsonb);
 create table tcg_profiles(id uuid primary key,status text,age int,adult_confirmed_at timestamptz);
 create table tcg_wallets(user_id uuid primary key,balance_points bigint,updated_at timestamptz);
 create table tcg_ledger(id bigserial primary key,user_id uuid,delta_points bigint,balance_before bigint,balance_after bigint,kind text,ref_type text,ref_id text,idempotency_key text unique,note text,actor_id uuid);
 insert into auth.users values('${uid}');insert into tcg_profiles values('${uid}','active',25,now());insert into tcg_wallets values('${uid}',1000,now());
 `);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261209_create_slot_sessions.sql",
      "utf8",
    ),
  );
}
function outcome(seq = 1) {
  return JSON.stringify({
    cost: 10,
    payout: 25,
    state: { seq, balance: 1015, capStake: 10 },
    frames: [],
    events: [],
  });
}
async function place(request = rid, seq = 0, h = hash) {
  return db.query(
    `select place_bet(10,'${request}','${uid}',${seq},'${outcome(seq + 1)}','${h}') as result`,
  );
}
async function credit(amount = 25) {
  return db.query(`select credit_win(${amount},'${rid}','${uid}') as result`);
}
test("closed by default and players cannot debit, credit, or write session snapshots", async () => {
  await fixture();
  await db.exec("set role service_role");
  await expect(place()).rejects.toThrow("GAME_DISABLED");
  await db.exec("set role authenticated");
  await expect(place()).rejects.toThrow("permission denied");
  await expect(credit()).rejects.toThrow("permission denied");
  await expect(
    db.exec(
      `insert into slot_sessions(user_id,game_slug,balance) values('${uid}','aztec-gold',999999)`,
    ),
  ).rejects.toThrow("permission denied");
});
test("debit/credit replay is exactly once, payload conflicts rejected, and ledger agrees", async () => {
  await fixture();
  await db.exec(`update tcg_settings set value='"1"';set role service_role`);
  await place();
  await place();
  await expect(place(rid, 0, "b".repeat(64))).rejects.toThrow(
    "IDEMPOTENCY_CONFLICT",
  );
  await expect(credit(9999)).rejects.toThrow("AWARD_MISMATCH");
  await credit();
  await credit();
  await db.exec("reset role");
  expect(
    (await db.query("select balance_points from tcg_wallets")).rows,
  ).toEqual([{ balance_points: 1015 }]);
  expect(
    (
      await db.query(
        "select sum(delta_points)::int as delta,count(*)::int as entries from tcg_ledger",
      )
    ).rows,
  ).toEqual([{ delta: 15, entries: 2 }]);
  expect((await db.query("select balance from slot_sessions")).rows).toEqual([
    { balance: "1015" },
  ]);
});
test("unsettled debit blocks new rounds; stale session and unaffordable wagers cannot charge", async () => {
  await fixture();
  await db.exec(`update tcg_settings set value='"1"';set role service_role`);
  await place();
  await expect(place("20000000-0000-4000-8000-000000000001")).rejects.toThrow(
    "SETTLEMENT_PENDING",
  );
  await credit();
  await expect(place("20000000-0000-4000-8000-000000000001")).rejects.toThrow(
    "STALE_SESSION",
  );
  await db.exec(
    "reset role;update tcg_wallets set balance_points=0;set role service_role",
  );
  await expect(
    place("20000000-0000-4000-8000-000000000001", 1),
  ).rejects.toThrow("INSUFFICIENT_POINTS");
});
