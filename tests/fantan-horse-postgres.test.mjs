// Run only against a disposable PostgreSQL 17+ database: TEST_DATABASE_URL=... node --test tests/fantan-horse-postgres.test.mjs
// The test creates roles and public objects. Never run it on a shared or production database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
const url=process.env.TEST_DATABASE_URL;
test('PostgreSQL concurrent settlement, idempotency, limits and privileges', {skip:!url,timeout:60000}, async()=>{
  const pool=new pg.Pool({connectionString:url,max:20});
  const uid='00000000-0000-4000-8000-000000000001';
  try {
    await pool.query(`
      do $$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if; if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if; end $$;
      create schema auth; create schema extensions; create extension pgcrypto with schema extensions;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create table public.tcg_settings(key text primary key,value jsonb not null);
      create table public.tcg_profiles(id uuid primary key,status text,age smallint);
      insert into public.tcg_profiles values('${uid}','active',20);
      create table public.tcg_wallets(user_id uuid primary key,balance_points bigint not null);
      insert into public.tcg_wallets values('${uid}',1000);
      create table public.tcg_game_rounds(user_id uuid,game text constraint tcg_game_rounds_game_check check (game in ('old')),idempotency_key text,stake_value bigint,points_in bigint,cards_in integer,payout_points bigint,payout_value bigint,won boolean,detail jsonb, created_at timestamptz default now(), unique(user_id,game,idempotency_key));
      create table public.tcg_ledger(user_id uuid,delta_points bigint,balance_before bigint,balance_after bigint,kind text,idempotency_key text unique);
      create function public.tcg_game_enabled(text) returns boolean language sql stable as $$ select lower(coalesce((select value #>> '{}' from public.tcg_settings where key=$1),'0')) in ('1','true','on','yes') $$;
      create function public.tcg_setting_num(text,numeric) returns numeric language sql stable as $$ select coalesce((select (value #>> '{}')::numeric from public.tcg_settings where key=$1),$2) $$;
      create function public.tcg_stake_config() returns jsonb language sql stable as $$ select '{"min_points":10,"max_value":100000,"daily_rounds":5}'::jsonb $$;
      create function public.tcg_game_guard(text,text) returns uuid language plpgsql as $$ declare u uuid:=auth.uid(); a smallint; n int; begin if u is null then raise exception 'AUTH_REQUIRED'; end if; select age into a from tcg_profiles where id=u and status='active'; if not found then raise exception 'ACCOUNT_INACTIVE'; end if; if a is null or a<18 then raise exception 'AGE_RESTRICTED'; end if; if not tcg_game_enabled($2) then raise exception 'GAME_DISABLED'; end if; select count(*) into n from tcg_game_rounds where user_id=u and game=$1 and created_at>=date_trunc('day',now()); if n>=5 then raise exception 'DAILY_LIMIT_REACHED'; end if; return u; end $$;
      create function public.tcg_stake_take(uuid,uuid[],bigint,text,text) returns void language plpgsql as $$ declare before bigint; begin select balance_points into before from tcg_wallets where user_id=$1 for update; if coalesce(before,0)<$3 then raise exception 'INSUFFICIENT_POINTS'; end if; update tcg_wallets set balance_points=before-$3 where user_id=$1; insert into tcg_ledger values($1,-$3,before,before-$3,$4,'ledger:'||$4||':'||$5); end $$;
      create function public.tcg_payout_points(uuid,bigint,text,text,text) returns void language plpgsql as $$ declare before bigint; begin select balance_points into before from tcg_wallets where user_id=$1 for update; update tcg_wallets set balance_points=before+$2 where user_id=$1; insert into tcg_ledger values($1,$2,before,before+$2,$3,'ledger:'||$3||':win:'||$4); end $$;
      create function public.tcg_is_staff() returns boolean language sql stable as $$ select false $$;
      alter table public.tcg_game_rounds enable row level security;
      alter table public.tcg_ledger enable row level security;
      alter table public.tcg_wallets enable row level security;
      create policy "own rounds read" on public.tcg_game_rounds for select using (user_id=auth.uid() or public.tcg_is_staff());
      create policy tcg_ledger_read on public.tcg_ledger for select to authenticated using (user_id=auth.uid() or public.tcg_is_staff());
      create policy tcg_wallets_read on public.tcg_wallets for select to authenticated using (user_id=auth.uid() or public.tcg_is_staff());
      grant usage on schema public,auth to authenticated,anon;
      grant select,insert,update,delete on public.tcg_game_rounds,public.tcg_ledger,public.tcg_wallets to authenticated;
    `);
    await pool.query(await readFile('supabase/migrations/20261207140000_fantan_horseracing_v2.sql','utf8'));
    await pool.query(await readFile('supabase/migrations/20261207150000_fantan_horseracing_settings_validation.sql','utf8'));
    await pool.query(await readFile('supabase/migrations/20261207160000_fantan_horse_ledger_key_scope.sql','utf8'));
    await assert.rejects(pool.query(`update tcg_settings set value='"yes"' where key='fantan_v2_enabled'`),/NEW_GAME_ENABLED/);
    await assert.rejects(pool.query(`update tcg_settings set value='1.5' where key='fantan_v2_max_stake'`),/NEW_GAME_MAX_STAKE/);
    await assert.rejects(pool.query(`update tcg_settings set value='100001' where key='horseracing_v2_max_stake'`),/NEW_GAME_MAX_STAKE/);
    await pool.query("update tcg_settings set value='true' where key in ('fantan_v2_enabled','horseracing_v2_enabled')");
    async function request(game,choice,stake,key, role='authenticated', user=uid) {
      const c=await pool.connect(); try {
        await c.query('begin'); await c.query(`set local role ${role}`); await c.query("select set_config('request.jwt.claim.sub',$1,true)",[user]);
        const r=await c.query('select public.tcg_new_games_play($1,$2,$3,$4,true) as r',[game,choice,stake,key]); await c.query('commit'); return r.rows[0].r;
      } catch(e) { await c.query('rollback'); throw e; } finally { c.release(); }
    }
    await assert.rejects(request('fantan_v2',1,10,'anonymous-01','anon'),/permission denied/);
    // Simulate an acknowledged database commit whose HTTP response was lost.
    const lost=await request('horseracing_v2',2,10,'lost-response-01');
    const recovered=await request('horseracing_v2',2,10,'lost-response-01');
    assert.equal(recovered.replayed,true); assert.deepEqual(recovered.ranking,lost.ranking);
    assert.equal(Number((await pool.query("select count(*) n from tcg_game_rounds where idempotency_key='lost-response-01'")).rows[0].n),1);
    const duplicates=await Promise.all(Array.from({length:12},()=>request('fantan_v2',1,100,'same-key-001')));
    assert.equal(duplicates.filter(x=>!x.replayed).length,1);
    assert.equal(new Set(duplicates.map(x=>x.result)).size,1);
    assert.equal(Number((await pool.query("select count(*) n from tcg_game_rounds where idempotency_key='same-key-001'")).rows[0].n),1);
    assert.equal(Number((await pool.query("select count(*) n from tcg_ledger where delta_points=-100")).rows[0].n),1);
    await assert.rejects(request('fantan_v2',2,100,'same-key-001'),/IDEMPOTENCY_CONFLICT/);
    const other='00000000-0000-4000-8000-000000000002';
    await pool.query("insert into tcg_profiles values($1,'active',20)",[other]);
    await pool.query("insert into tcg_wallets values($1,1000)",[other]);
    assert.equal((await request('fantan_v2',1,100,'same-key-001','authenticated',other)).replayed,false);
    assert.equal(Number((await pool.query("select count(*) n from tcg_ledger where delta_points=-100")).rows[0].n),2);
    const rls=await pool.connect();
    try {
      await rls.query('begin'); await rls.query('set local role authenticated'); await rls.query("select set_config('request.jwt.claim.sub',$1,true)",[uid]);
      for (const table of ['tcg_wallets','tcg_game_rounds','tcg_ledger']) {
        const visible=await rls.query(`select user_id from public.${table}`);
        assert.ok(visible.rows.length>0 && visible.rows.every(row=>row.user_id===uid), `${table} must not expose other users`);
      }
      const changed=await rls.query('update tcg_wallets set balance_points=999999 where user_id=$1',[uid]);
      assert.equal(changed.rowCount,0);
      await assert.rejects(rls.query('insert into tcg_ledger(user_id,delta_points) values($1,100)',[uid]),/row-level security/);
      await rls.query('rollback');
    } finally { rls.release(); }
    await pool.query('delete from tcg_game_rounds where user_id=$1',[other]);
    await pool.query('delete from tcg_ledger where user_id=$1',[other]);
    await pool.query('delete from tcg_wallets where user_id=$1',[other]);
    const limited=await Promise.allSettled(Array.from({length:12},(_,i)=>request('fantan_v2',1,10,`limit-key-${i.toString().padStart(3,'0')}`)));
    assert.equal(limited.filter(x=>x.status==='fulfilled').length,4);
    assert.ok(limited.filter(x=>x.status==='rejected').every(x=>/DAILY_LIMIT_REACHED/.test(x.reason.message)));
    await pool.query('truncate tcg_game_rounds, tcg_ledger'); await pool.query('update tcg_wallets set balance_points=100');
    const bets=await Promise.allSettled([request('fantan_v2',1,100,'race-fantan-01'),request('horseracing_v2',1,100,'race-horse-001')]);
    const wallet=Number((await pool.query('select balance_points from tcg_wallets')).rows[0].balance_points);
    const deltas=Number((await pool.query('select coalesce(sum(delta_points),0) n from tcg_ledger')).rows[0].n);
    assert.equal(wallet,100+deltas); assert.ok(wallet>=0);
    assert.ok(bets.some(x=>x.status==='fulfilled'));
    const rows=await pool.query('select balance_before,delta_points,balance_after from tcg_ledger order by ctid');
    rows.rows.forEach(r=>assert.equal(Number(r.balance_before)+Number(r.delta_points),Number(r.balance_after)));
  } finally { await pool.end(); }
});
