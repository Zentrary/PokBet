import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// An isolated Postgres-compatible database. The wallet/auth stubs make the test
// self-contained; they are not a substitute for Supabase RLS or concurrency tests.
test('draw snapshots, purchase replay and settlement are consistent', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;
      create table public.tcg_lottery_draws (key text primary key, draw_date date not null, slot text not null, draws_at timestamptz not null, numbers text[], status text not null, created_at timestamptz default now(), updated_at timestamptz default now());
      create table public.tcg_lottery_tickets (id uuid primary key default gen_random_uuid(), user_id uuid not null, draw_key text references public.tcg_lottery_draws(key), numbers text[] not null, price_points bigint not null, status text not null, payout_points bigint default 0, wins jsonb default '{}', idempotency_key text not null, created_at timestamptz default now(), updated_at timestamptz default now(), unique(user_id, draw_key, numbers));
      create table public.tcg_settings(key text primary key, value jsonb not null); insert into public.tcg_settings values ('lottery_draws_per_day','4'),('lottery_close_minutes','30');
      create table public.test_config (tiers jsonb not null); insert into public.test_config values ('[6000000,200000,80000,40000,20000,2000,2000]');
      create table public.test_wallet (balance bigint not null); insert into public.test_wallet values (1000);
      create function public.tcg_lottery_public_config() returns jsonb language sql as $$ select jsonb_build_object('tiers',tiers) from public.test_config $$;
      create function public.tcg_lottery_tier_prize(i int, def numeric) returns numeric language sql as $$ select (tiers ->> (i-1))::numeric from public.test_config $$;
      create function public.tcg_lottery_draws_per_day() returns integer language sql as $$ select 4 $$;
      create function public.tcg_lottery_draw_time(k text) returns timestamptz language sql as $$ select (substr(k,1,10)::timestamp at time zone 'Asia/Bangkok') $$;
      create function public.tcg_game_guard(text,text) returns uuid language sql as $$ select auth.uid() $$;
      create function public.tcg_lottery_close_minutes() returns integer language sql as $$ select 30 $$;
      create function public.tcg_setting_num(text, numeric) returns numeric language sql as $$ select 80 $$;
      create function public.tcg_stake_take(uuid, uuid[], bigint, text, text) returns void language sql as $$ update public.test_wallet set balance=balance-$3 $$;
      create function public.tcg_payout_points(uuid, bigint, text, text, text) returns void language sql as $$ update public.test_wallet set balance=balance+$2 $$;
      create function public.tcg_rand_int(integer) returns integer language sql as $$ select 1 $$;
    `);
    const initial = await readFile('supabase/migrations/20261205220000_lottery_config.sql', 'utf8');
    await db.exec(initial.slice(initial.indexOf('create or replace function public.tcg_lottery_wins('), initial.indexOf('-- ---------------------------------------------------------------------------\n-- Buy —')));
    await db.exec(await readFile('supabase/migrations/20261207120000_lottery_safety.sql', 'utf8'));
    await db.exec(await readFile('supabase/migrations/20261207130000_lottery_prize_snapshot.sql', 'utf8'));
    await db.exec(`insert into public.tcg_lottery_draws(key,draw_date,slot,draws_at,status) values ('2099-01-01-d0','2099-01-01','d0',now()+interval '1 day','open');`);
    await db.exec(`update public.test_config set tiers='[1,2,3,4,5,6,7]';`);
    const first = await db.query(`select public.tcg_lottery_buy('2099-01-01-d0',array['0','0','0','0','0','0'],'test-idem-123') as r`);
    assert.equal(first.rows[0].r.replayed, false);
    const retry = await db.query(`select public.tcg_lottery_buy('2099-01-01-d0',array['0','0','0','0','0','0'],'test-idem-123') as r`);
    assert.equal(retry.rows[0].r.replayed, true);
    assert.equal((await db.query('select balance from public.test_wallet')).rows[0].balance, 920);
    await db.exec(`update public.tcg_lottery_draws set draws_at=now()-interval '1 minute' where key='2099-01-01-d0'`);
    const a = await db.query(`select public.tcg_lottery_trigger_draw('2099-01-01-d0') as r`);
    const b = await db.query(`select public.tcg_lottery_trigger_draw('2099-01-01-d0') as r`);
    assert.deepEqual(a.rows[0].r.numbers, b.rows[0].r.numbers);
    assert.equal((await db.query('select balance from public.test_wallet')).rows[0].balance, 6000920);
    const ticket = await db.query('select status, payout_points from public.tcg_lottery_tickets');
    assert.equal(ticket.rows[0].status, 'settled');
    assert.equal(ticket.rows[0].payout_points, 6000000);
    await assert.rejects(db.query("update public.tcg_settings set value='24' where key='lottery_draws_per_day'"), /LOTTERY_SCHEDULE_LOCKED/);
    await db.exec("create or replace function public.tcg_lottery_draws_per_day() returns integer language sql as $$ select 24 $$;");
    await assert.rejects(db.query("update public.tcg_settings set value='120' where key='lottery_close_minutes'"), /LOTTERY_INVALID_SCHEDULE/);
    const afterClose = await db.query(`select public.tcg_lottery_buy('2099-01-01-d0',array['0','0','0','0','0','0'],'test-idem-123') as r`);
    assert.equal(afterClose.rows[0].r.replayed, true);
  } finally { await db.close(); }
});
