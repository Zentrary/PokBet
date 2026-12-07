import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// Isolated fixture; auth, random bytes, settings and wallet are mocked. Not an RLS or concurrency test.
test('atomic new game settlement, retry, validation and rollback', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema extensions;
      create function auth.uid() returns uuid language sql as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;
      create function extensions.digest(text,text) returns bytea language sql as $$ select decode(md5($1),'hex') $$; -- test double, not cryptography
      create function extensions.gen_random_bytes(int) returns bytea language sql as $$ select decode('00000000','hex') $$;
      create table public.tcg_settings(key text primary key,value jsonb not null);
      create table public.tcg_profiles(id uuid primary key, status text, age integer);
      insert into public.tcg_profiles values(auth.uid(),'active',20);
      create table public.tcg_wallets(user_id uuid primary key,balance_points bigint not null);
      insert into public.tcg_wallets values (auth.uid(),1000);
      create table public.tcg_game_rounds(user_id uuid,game text constraint tcg_game_rounds_game_check check (game in ('old')),idempotency_key text,stake_value bigint,points_in bigint,cards_in integer,payout_points bigint,payout_value bigint,won boolean,detail jsonb, unique(user_id,game,idempotency_key));
      create function public.tcg_game_enabled(text) returns boolean language sql as $$ select coalesce((select value::boolean from public.tcg_settings where key=$1),false) $$;
      create function public.tcg_setting_num(text,numeric) returns numeric language sql as $$ select coalesce((select (value #>> '{}')::numeric from public.tcg_settings where key=$1),$2) $$;
      create function public.tcg_stake_config() returns jsonb language sql as $$ select '{"min_points":10,"max_value":100000}'::jsonb $$;
      create function public.tcg_game_guard(text,text) returns uuid language plpgsql as $$ begin if not public.tcg_game_enabled($2) then raise exception 'GAME_DISABLED'; end if; return auth.uid(); end $$;
      create function public.tcg_stake_take(uuid,uuid[],bigint,text,text) returns void language plpgsql as $$ begin update public.tcg_wallets set balance_points=balance_points-$3 where user_id=$1 and balance_points >= $3; if not found then raise exception 'INSUFFICIENT_POINTS'; end if; end $$;
      create function public.tcg_payout_points(uuid,bigint,text,text,text) returns void language sql as $$ update public.tcg_wallets set balance_points=balance_points+$2 where user_id=$1 $$;
    `);
    try { await db.exec(await readFile('supabase/migrations/20261207140000_fantan_horseracing_v2.sql','utf8')); } catch(e) { console.error(e.message, e.position, e.where, e.internalPosition, e.internalQuery); throw e; }
    await db.exec('set role anon');
    await assert.rejects(db.query("select tcg_new_games_play('fantan_v2',4,100,'denied-01',true)"), /permission denied/);
    await db.exec('reset role');
    await assert.rejects(db.query("select tcg_new_games_play('fantan_v2',4,100,'disabled-1',true)"), /GAME_DISABLED/);
    await db.exec("update tcg_settings set value='true' where key in ('fantan_v2_enabled','horseracing_v2_enabled')");
    const q = sql => db.query(sql).then(x => x.rows[0].r);
    await db.exec("update tcg_profiles set age=19");
    await assert.rejects(db.query("select tcg_new_games_play('fantan_v2',4,100,'age-test-1',true)"), /AGE_RESTRICTED/);
    await db.exec("update tcg_profiles set age=20");
    const a = await q("select tcg_new_games_play('fantan_v2',4,100,'fantan-01',true) r");
    assert.equal(a.result,4); assert.equal(a.beads,36); assert.equal(a.payout_points,380); assert.equal(a.balance,1280);
    const replay = await q("select tcg_new_games_play('fantan_v2',4,100,'fantan-01',true) r");
    assert.equal(replay.replayed,true); assert.equal(replay.balance,1280);
    await assert.rejects(db.query("select tcg_new_games_play('fantan_v2',3,100,'fantan-01',true)"), /IDEMPOTENCY_CONFLICT/);
    const horse = await q("select tcg_new_games_play('horseracing_v2',2,100,'horse-001',true) r");
    assert.equal(horse.ranking.length,6); assert.equal(new Set(horse.ranking).size,6); assert.equal(horse.result,horse.ranking[0]);
    await assert.rejects(db.query("select tcg_new_games_play('horseracing_v2',7,100,'horse-002',true)"), /INVALID_CHOICE/);
    await db.exec(await readFile('supabase/migrations/20261207160000_fantan_horse_ledger_key_scope.sql','utf8'));
    await db.exec(await readFile('supabase/migrations/20261207170000_new_games_remove_round_confirmation.sql','utf8'));
    const withoutCheckbox = await q("select tcg_new_games_play('horseracing_v2',1,100,'horse-003',false) r");
    assert.equal(withoutCheckbox.ok,true);
    await assert.rejects(db.query("select tcg_new_games_play('horseracing_v2',1,99999,'horse-004',true)"), /STAKE_ABOVE_MAX/);
    await db.exec("create or replace function public.tcg_payout_points(uuid,bigint,text,text,text) returns void language plpgsql as $$ begin raise exception 'TEST_FAILURE'; end $$;");
    const before=(await db.query('select balance_points from tcg_wallets')).rows[0].balance_points;
    await assert.rejects(db.query("select tcg_new_games_play('fantan_v2',4,100,'rollback-01',true)"), /TEST_FAILURE/);
    assert.equal((await db.query('select balance_points from tcg_wallets')).rows[0].balance_points,before);
    assert.equal((await db.query("select count(*)::int as n from tcg_game_rounds where idempotency_key='rollback-01'")).rows[0].n,0);
  } finally { await db.close(); }
});
