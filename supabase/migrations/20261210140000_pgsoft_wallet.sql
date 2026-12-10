-- PG Soft seamless-wallet bridge — 2026-12-10.
-- Operator-side implementation of the PGSoft Integration Guide (Seamless
-- Wallet mode): a disabled-by-default config, provider sessions (the `ops`
-- GUID token from the launch URL), an idempotent transaction table backing the
-- balance/debit/credit/rollback wallet callbacks, and admin controls.
--
-- Games are NEVER hosted here. Real games load in an iframe from the
-- provider's own domain via the documented launch URL
--   {PgSoftPublicDomain}/{GameId}/?btt={mode}&ot={operator}&ops={session}&l={lang}
-- and PGSoft calls OUR VerifySession + wallet endpoints in real time.
-- Settlement is server-only; the browser never runs these RPCs.

-- ---------------------------------------------------------------------------
-- Admin config + audit
-- ---------------------------------------------------------------------------
create table if not exists public.tcg_pgsoft_config (
  id boolean primary key default true check (id),
  revision integer not null default 1 check (revision > 0),
  enabled boolean not null default false,
  demo_enabled boolean not null default true,
  mode text not null default 'sandbox' check (mode in ('sandbox', 'live')),
  max_stake integer not null default 500 check (max_stake between 10 and 500)
);
insert into public.tcg_pgsoft_config(id) values(true) on conflict (id) do nothing;
alter table public.tcg_pgsoft_config enable row level security;
drop policy if exists "pgsoft public config" on public.tcg_pgsoft_config;
create policy "pgsoft public config" on public.tcg_pgsoft_config for select using (true);
revoke all on public.tcg_pgsoft_config from public, anon, authenticated;
grant select on public.tcg_pgsoft_config to anon, authenticated;
grant all on public.tcg_pgsoft_config to service_role;

create table if not exists public.tcg_pgsoft_config_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id),
  before_config jsonb not null, after_config jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.tcg_pgsoft_config_audit enable row level security;
drop policy if exists "pgsoft admin audit" on public.tcg_pgsoft_config_audit;
create policy "pgsoft admin audit" on public.tcg_pgsoft_config_audit for select to authenticated using (public.tcg_is_admin());
revoke all on public.tcg_pgsoft_config_audit from public, anon, authenticated;
grant select on public.tcg_pgsoft_config_audit to authenticated;

create or replace function public.tcg_admin_pgsoft_config(p_revision integer, p_enabled boolean, p_demo_enabled boolean, p_mode text, p_max_stake integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare old_config public.tcg_pgsoft_config; new_config public.tcg_pgsoft_config;
begin
  if not public.tcg_is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into strict old_config from public.tcg_pgsoft_config where id for update;
  if p_revision is distinct from old_config.revision then raise exception 'CONFIG_CHANGED'; end if;
  if p_enabled is null or p_demo_enabled is null
    or p_mode not in ('sandbox','live')
    or p_max_stake is null or p_max_stake not between 10 and 500 then raise exception 'INVALID_CONFIG'; end if;
  update public.tcg_pgsoft_config set revision = revision + 1, enabled = p_enabled,
    demo_enabled = p_demo_enabled, mode = p_mode, max_stake = p_max_stake
   where id returning * into new_config;
  insert into public.tcg_pgsoft_config_audit(actor_id,before_config,after_config)
    values(auth.uid(),to_jsonb(old_config),to_jsonb(new_config));
  return to_jsonb(new_config);
end $$;
revoke all on function public.tcg_admin_pgsoft_config(integer,boolean,boolean,text,integer) from public, anon;
grant execute on function public.tcg_admin_pgsoft_config(integer,boolean,boolean,text,integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Sessions: one row per game launch. `player_session` is the `ops` GUID the
-- operator puts in the PGSoft launch URL; PGSoft returns it on VerifySession.
-- ---------------------------------------------------------------------------
create table if not exists public.tcg_pgsoft_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  game_id text not null check (char_length(game_id) between 1 and 64),
  mode text not null check (mode in ('demo','real')),
  player_session text not null unique check (player_session ~ '^[a-zA-Z0-9_-]{16,100}$'),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
alter table public.tcg_pgsoft_sessions enable row level security;
revoke all on public.tcg_pgsoft_sessions from public, anon, authenticated;

-- Round state per provider round id (the wallet transactions themselves live
-- in tcg_pgsoft_txns, keyed by the provider transaction id).
create table if not exists public.tcg_pgsoft_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  session_id uuid references public.tcg_pgsoft_sessions(id),
  game_id text not null,
  round_id text not null check (char_length(round_id) between 1 and 100),
  bet_points bigint not null default 0 check (bet_points >= 0),
  payout_points bigint not null default 0 check (payout_points >= 0),
  state text not null default 'open' check (state in ('open','settled','rolled_back')),
  created_at timestamptz not null default now(),
  unique (user_id, round_id)
);
alter table public.tcg_pgsoft_rounds enable row level security;
revoke all on public.tcg_pgsoft_rounds from public, anon, authenticated;

-- Every wallet call is recorded here once. The primary key IS the provider
-- transaction id, so a retried debit/credit/rollback replays its stored result
-- and can never move points twice.
create table if not exists public.tcg_pgsoft_txns (
  provider_txn text primary key check (char_length(provider_txn) between 1 and 100),
  user_id uuid not null references auth.users(id),
  round_id text not null,
  action text not null check (action in ('debit','credit','rollback')),
  amount bigint not null,
  balance bigint not null,
  detail jsonb,
  created_at timestamptz not null default now()
);
alter table public.tcg_pgsoft_txns enable row level security;
revoke all on public.tcg_pgsoft_txns from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Wallet RPCs — the exact contract the provider (or sandbox) calls in real
-- time. Each is one atomic transaction, replay-safe on provider_txn.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_pgsoft_balance(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare bal bigint;
begin
  if p_uid is null then raise exception 'INVALID_REQUEST'; end if;
  select balance_points into bal from public.tcg_wallets where user_id=p_uid;
  return jsonb_build_object('errorcode', 0, 'balance', coalesce(bal, 0));
end $$;
revoke all on function public.tcg_pgsoft_balance(uuid) from public, anon, authenticated;
grant execute on function public.tcg_pgsoft_balance(uuid) to service_role;

create or replace function public.tcg_pgsoft_debit(p_uid uuid, p_game text, p_round text, p_txn text, p_bet bigint, p_session text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.tcg_pgsoft_config; txn public.tcg_pgsoft_txns;
  bal bigint; n integer; lim integer; v_sid uuid;
begin
  if p_uid is null or p_round is null or p_txn is null or p_bet is null
     or p_txn !~ '^[a-zA-Z0-9_-]{1,100}$' or p_round !~ '^[a-zA-Z0-9_-]{1,100}$' then
    raise exception 'INVALID_REQUEST';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pgsoft:' || p_uid::text, 0));
  select * into txn from public.tcg_pgsoft_txns where provider_txn = p_txn;
  if found then
    if txn.action <> 'debit' then raise exception 'DEBIT_REVERSED'; end if;
    return jsonb_build_object('errorcode', 0, 'replay', true, 'txn_id', txn.provider_txn,
      'round_id', txn.round_id, 'balance', txn.balance);
  end if;
  if not exists(select 1 from public.tcg_profiles where id=p_uid and status='active' and age>=18) then
    raise exception 'ACCOUNT_INELIGIBLE';
  end if;
  select * into strict cfg from public.tcg_pgsoft_config where id for share;
  if not cfg.enabled then raise exception 'GAME_DISABLED'; end if;
  if p_game is null or char_length(p_game) not between 1 and 64 then raise exception 'INVALID_REQUEST'; end if;
  if p_bet not in (10,20,50,100,200,500) or p_bet > cfg.max_stake then raise exception 'INVALID_BET'; end if;
  select balance_points into bal from public.tcg_wallets where user_id=p_uid for update;
  if not found or bal < p_bet then raise exception 'INSUFFICIENT_POINTS'; end if;
  lim := least(10000,greatest(1,public.tcg_setting_num('game_daily_limit_rounds',300)))::integer;
  select count(*) into n from public.tcg_pgsoft_txns
   where user_id=p_uid and action='debit' and created_at>=date_trunc('day',now());
  if n >= lim then raise exception 'DAILY_LIMIT_REACHED'; end if;
  update public.tcg_wallets set balance_points=bal-p_bet,updated_at=now() where user_id=p_uid;
  insert into public.tcg_ledger(user_id,delta_points,balance_before,balance_after,kind,ref_type,ref_id,idempotency_key,note,actor_id)
    values(p_uid,-p_bet,bal,bal-p_bet,'pgsoft','pgsoft',p_txn,'ledger:pgsoft:'||p_txn,'PG Soft stake ' || p_bet,p_uid);
  select id into v_sid from public.tcg_pgsoft_sessions
   where player_session = p_session and user_id = p_uid and status = 'open' and expires_at > now();
  insert into public.tcg_pgsoft_rounds(user_id,session_id,game_id,round_id,bet_points,state)
    values(p_uid, v_sid, p_game, p_round, p_bet, 'open')
  on conflict (user_id, round_id) do update set bet_points = excluded.bet_points, state = 'open';
  insert into public.tcg_pgsoft_txns(provider_txn,user_id,round_id,action,amount,balance,detail)
    values(p_txn,p_uid,p_round,'debit',p_bet,bal-p_bet,jsonb_build_object('game',p_game));
  return jsonb_build_object('errorcode', 0, 'txn_id', p_txn, 'round_id', p_round, 'balance', bal-p_bet);
end $$;
revoke all on function public.tcg_pgsoft_debit(uuid,text,text,text,bigint,text) from public, anon, authenticated;
grant execute on function public.tcg_pgsoft_debit(uuid,text,text,text,bigint,text) to service_role;

create or replace function public.tcg_pgsoft_credit(p_uid uuid, p_round text, p_txn text, p_payout bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  txn public.tcg_pgsoft_txns; bal bigint;
begin
  if p_uid is null or p_round is null or p_txn is null or p_payout is null or p_payout < 0
     or p_txn !~ '^[a-zA-Z0-9_-]{1,100}$' or p_round !~ '^[a-zA-Z0-9_-]{1,100}$' then
    raise exception 'INVALID_REQUEST';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pgsoft:' || p_uid::text, 0));
  select * into txn from public.tcg_pgsoft_txns where provider_txn = p_txn;
  if found then
    return jsonb_build_object('errorcode', 0, 'replay', true, 'txn_id', txn.provider_txn,
      'round_id', txn.round_id, 'balance', txn.balance);
  end if;
  -- A credit without a settled round record is still valid (providers can win
  -- on rounds we saw only as a credit), so only the txn id gates idempotency.
  if p_payout > 0 then
    perform public.tcg_payout_points(p_uid, p_payout, 'pgsoft', p_txn, 'PG Soft payout');
  end if;
  select balance_points into bal from public.tcg_wallets where user_id=p_uid;
  insert into public.tcg_pgsoft_txns(provider_txn,user_id,round_id,action,amount,balance,detail)
    values(p_txn,p_uid,p_round,'credit',p_payout,coalesce(bal,0),null);
  update public.tcg_pgsoft_rounds
     set payout_points = p_payout, state = 'settled'
   where user_id = p_uid and round_id = p_round;
  return jsonb_build_object('errorcode', 0, 'txn_id', p_txn, 'round_id', p_round, 'balance', coalesce(bal,0));
end $$;
revoke all on function public.tcg_pgsoft_credit(uuid,text,text,bigint) from public, anon, authenticated;
grant execute on function public.tcg_pgsoft_credit(uuid,text,text,bigint) to service_role;

create or replace function public.tcg_pgsoft_rollback(p_uid uuid, p_round text, p_txn_ref text, p_txn text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  original public.tcg_pgsoft_txns; tomb public.tcg_pgsoft_txns; bal bigint;
begin
  if p_uid is null or p_round is null or p_txn_ref is null or p_txn is null
     or p_txn !~ '^[a-zA-Z0-9_-]{1,100}$' then raise exception 'INVALID_REQUEST'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pgsoft:' || p_uid::text, 0));
  select * into tomb from public.tcg_pgsoft_txns where provider_txn = p_txn;
  if found then
    return jsonb_build_object('errorcode', 0, 'replay', true, 'txn_id', tomb.provider_txn, 'balance', tomb.balance);
  end if;
  select * into original from public.tcg_pgsoft_txns where provider_txn = p_txn_ref for update;
  if not found then
    -- Rollback for a bet we never received: succeed and record a tombstone in
    -- the ORIGINAL debit's transaction slot, so a late arrival of that debit is
    -- refused and a retry of this rollback replays the tombstone.
    select balance_points into bal from public.tcg_wallets where user_id=p_uid;
    insert into public.tcg_pgsoft_txns(provider_txn,user_id,round_id,action,amount,balance,detail)
      values(p_txn_ref,p_uid,p_round,'rollback',0,coalesce(bal,0),jsonb_build_object('tombstone',true,'rollback_txn',p_txn));
    return jsonb_build_object('errorcode', 0, 'txn_id', p_txn_ref, 'balance', coalesce(bal,0), 'missing_ref', true);
  end if;
  if original.action = 'rollback' then
    return jsonb_build_object('errorcode', 0, 'replay', true, 'txn_id', original.provider_txn,
      'balance', original.balance, 'missing_ref', coalesce((original.detail->>'tombstone')::boolean, false));
  end if;
  if original.action <> 'debit' or original.user_id <> p_uid then raise exception 'ROLLBACK_CONFLICT'; end if;
  -- A retried rollback (providers retry until acknowledged) must acknowledge
  -- success once the refund exists — never turn a completed refund into a
  -- conflict. The refund itself can only run once per debit reference.
  select * into tomb from public.tcg_pgsoft_txns where detail->>'rolled_back' = p_txn_ref limit 1;
  if found then
    return jsonb_build_object('errorcode', 0, 'replay', true, 'txn_id', tomb.provider_txn, 'balance', tomb.balance);
  end if;
  select balance_points into bal from public.tcg_wallets where user_id=p_uid for update;
  update public.tcg_wallets set balance_points=bal+original.amount,updated_at=now() where user_id=p_uid;
  insert into public.tcg_ledger(user_id,delta_points,balance_before,balance_after,kind,ref_type,ref_id,idempotency_key,note,actor_id)
    values(p_uid,original.amount,bal,bal+original.amount,'pgsoft','pgsoft',p_txn,'ledger:pgsoft:'||p_txn,'PG Soft rollback',p_uid);
  insert into public.tcg_pgsoft_txns(provider_txn,user_id,round_id,action,amount,balance,detail)
    values(p_txn,p_uid,p_round,'rollback',original.amount,bal+original.amount,jsonb_build_object('rolled_back',p_txn_ref));
  update public.tcg_pgsoft_rounds set state='rolled_back'
   where user_id=p_uid and round_id=original.round_id and state='open';
  return jsonb_build_object('errorcode', 0, 'txn_id', p_txn, 'balance', bal+original.amount);
end $$;
revoke all on function public.tcg_pgsoft_rollback(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.tcg_pgsoft_rollback(uuid,text,text,text) to service_role;

-- Session registration used by the launch route (service_role only).
create or replace function public.tcg_pgsoft_session_open(p_uid uuid, p_game text, p_mode text, p_session text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.tcg_pgsoft_sessions;
begin
  if p_uid is null or p_game is null or p_mode not in ('demo','real')
     or p_session is null or p_session !~ '^[a-zA-Z0-9_-]{16,100}$' then raise exception 'INVALID_REQUEST'; end if;
  insert into public.tcg_pgsoft_sessions(user_id,game_id,mode,player_session)
    values(p_uid,p_game,p_mode,p_session)
  returning * into s;
  return jsonb_build_object('errorcode', 0, 'session_id', s.id, 'player_session', s.player_session,
    'game_id', s.game_id, 'mode', s.mode, 'expires_at', s.expires_at);
end $$;
revoke all on function public.tcg_pgsoft_session_open(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.tcg_pgsoft_session_open(uuid,text,text,text) to service_role;
