-- Mahjong Siam v1 wallet tables and settlement — 2026-12-10.
-- Mirrors the Ayutthaya wallet pattern (20261210090000) column-for-column:
-- a disabled-by-default admin config, an atomic settle RPC for service-role
-- settlement, and a game-whitelist composition for tcg_game_rounds.
--
-- The bet is the wheel total (coin × level × 20); the whitelist is every
-- value that wheel can produce. The outcome is the server-generated Mahjong
-- session (cascade steps + free spins), shape-checked here before money moves.
-- Settlement is server-only. The browser never runs this RPC.

-- ---------------------------------------------------------------------------
-- Admin config + audit
-- ---------------------------------------------------------------------------
create table if not exists public.tcg_mahjong_config (
  id boolean primary key default true check (id),
  revision integer not null default 1 check (revision > 0),
  enabled boolean not null default false,
  max_stake integer not null default 1000 check (max_stake between 10 and 1000),
  payout_percent integer not null default 100 check (payout_percent between 50 and 100)
);
insert into public.tcg_mahjong_config(id) values(true) on conflict (id) do nothing;
alter table public.tcg_mahjong_config enable row level security;
drop policy if exists "mahjong public config" on public.tcg_mahjong_config;
create policy "mahjong public config" on public.tcg_mahjong_config for select using (true);
revoke all on public.tcg_mahjong_config from public, anon, authenticated;
grant select on public.tcg_mahjong_config to anon, authenticated;
grant all on public.tcg_mahjong_config to service_role;

create table if not exists public.tcg_mahjong_config_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id),
  before_config jsonb not null, after_config jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.tcg_mahjong_config_audit enable row level security;
drop policy if exists "mahjong admin audit" on public.tcg_mahjong_config_audit;
create policy "mahjong admin audit" on public.tcg_mahjong_config_audit for select to authenticated using (public.tcg_is_admin());
revoke all on public.tcg_mahjong_config_audit from public, anon, authenticated;
grant select on public.tcg_mahjong_config_audit to authenticated;

create or replace function public.tcg_admin_mahjong_config(p_revision integer, p_enabled boolean, p_max_stake integer, p_payout_percent integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare old_config public.tcg_mahjong_config; new_config public.tcg_mahjong_config;
begin
  if not public.tcg_is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into strict old_config from public.tcg_mahjong_config where id for update;
  if p_revision is distinct from old_config.revision then raise exception 'CONFIG_CHANGED'; end if;
  if p_max_stake is null or p_max_stake not between 10 and 1000
    or p_payout_percent is null or p_payout_percent not between 50 and 100
    or p_enabled is null then raise exception 'INVALID_CONFIG'; end if;
  update public.tcg_mahjong_config set revision = revision + 1, enabled = p_enabled,
    max_stake = p_max_stake, payout_percent = p_payout_percent where id returning * into new_config;
  insert into public.tcg_mahjong_config_audit(actor_id,before_config,after_config)
    values(auth.uid(),to_jsonb(old_config),to_jsonb(new_config));
  return to_jsonb(new_config);
end $$;
revoke all on function public.tcg_admin_mahjong_config(integer,boolean,integer,integer) from public, anon;
grant execute on function public.tcg_admin_mahjong_config(integer,boolean,integer,integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Round bookkeeping — compose onto the existing game whitelist, never reset it.
-- ---------------------------------------------------------------------------
do $$
declare expr text;
begin
  select pg_get_expr(conbin, conrelid) into expr from pg_constraint
    where conrelid='public.tcg_game_rounds'::regclass and conname='tcg_game_rounds_game_check';
  if expr is null then raise exception 'Missing game constraint'; end if;
  if position('mahjong' in expr) = 0 then
    alter table public.tcg_game_rounds drop constraint tcg_game_rounds_game_check;
    execute format('alter table public.tcg_game_rounds add constraint tcg_game_rounds_game_check check ((%s) or game = ''mahjong'')',expr);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Atomic settlement. Idempotent replay, eligibility, enabled config + revision,
-- bet whitelist and max_stake, balance, daily round limit, outcome shape — one
-- transaction. Outcome shape: MahjongSession JSON — spins[] with cascade
-- steps (grid 5 reels × 4/5/5/5/4 rows, gold flags, stepPay = basePay × mult,
-- mult ∈ {1,2,3,5}/{2,4,6,10}), scatter awards 10/12/14 free spins.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_mahjong_settle(p_uid uuid, p_idem text, p_bet bigint, p_revision integer, p_outcome jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.tcg_mahjong_config; cached public.tcg_game_rounds;
  rid uuid := gen_random_uuid();
  result jsonb;
  bal bigint; payout bigint; lim integer; n integer;
  v_pay numeric; v_sum numeric := 0; v_spin jsonb; v_step jsonb;
  v_spin_pay numeric; v_steps int; v_award int; v_scatter int;
  v_rows int[] := array[4,5,5,5,4]; v_reel int; v_cell jsonb; v_flag jsonb;
  v_mult numeric; v_base numeric; v_step_pay numeric; v_empty boolean;
begin
  if p_uid is null or p_idem is null or p_idem !~ '^[a-zA-Z0-9_-]{16,100}$' then raise exception 'INVALID_REQUEST'; end if;
  perform pg_advisory_xact_lock(hashtextextended('mahjong:' || p_uid::text,0));
  select * into cached from public.tcg_game_rounds where user_id=p_uid and game='mahjong' and idempotency_key=p_idem;
  if found then
    if cached.points_in <> p_bet then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    return cached.detail;
  end if;
  if not exists(select 1 from public.tcg_profiles where id=p_uid and status='active' and age>=18) then raise exception 'ACCOUNT_INELIGIBLE'; end if;
  select * into cfg from public.tcg_mahjong_config where id;
  if not cfg.enabled then raise exception 'GAME_DISABLED'; end if;
  if cfg.revision is distinct from p_revision then raise exception 'CONFIG_CHANGED'; end if;
  if p_bet is null or p_bet not in (10,20,30,40,50,60,70,80,90,100,120,140,160,180,200,240,280,300,320,360,400,500,600,700,800,900,1000) or p_bet>cfg.max_stake then raise exception 'INVALID_BET'; end if;
  select balance_points into bal from public.tcg_wallets where user_id=p_uid for update;
  if not found or bal<p_bet then raise exception 'INSUFFICIENT_POINTS'; end if;
  lim := least(10000,greatest(1,public.tcg_setting_num('game_daily_limit_rounds',300)))::integer;
  select count(*) into n from public.tcg_game_rounds where user_id=p_uid and game='mahjong' and created_at>=date_trunc('day',now());
  if n>=lim then raise exception 'DAILY_LIMIT_REACHED'; end if;

  if jsonb_typeof(p_outcome) is distinct from 'object'
    or jsonb_typeof(p_outcome->'pay') is distinct from 'number'
    or jsonb_typeof(p_outcome->'spins') is distinct from 'array'
    or jsonb_array_length(p_outcome->'spins') not between 1 and 41
    or jsonb_typeof(p_outcome->'bonus') is distinct from 'boolean'
    or jsonb_typeof(p_outcome->'capped') is distinct from 'boolean' then raise exception 'INVALID_OUTCOME'; end if;
  v_pay := (p_outcome->>'pay')::numeric;
  if v_pay not between 0 and 2000 then raise exception 'INVALID_OUTCOME'; end if;
  for v_spin in select value from jsonb_array_elements(p_outcome->'spins') loop
    if jsonb_typeof(v_spin->'freeSpin') is distinct from 'boolean'
      or jsonb_typeof(v_spin->'pay') is distinct from 'number'
      or jsonb_typeof(v_spin->'steps') is distinct from 'array'
      or jsonb_typeof(v_spin->'scatterCount') is distinct from 'number'
      or jsonb_typeof(v_spin->'freeSpinsAwarded') is distinct from 'number'
      then raise exception 'INVALID_OUTCOME'; end if;
    v_steps := jsonb_array_length(v_spin->'steps');
    if v_steps not between 1 and 25 then raise exception 'INVALID_OUTCOME'; end if;
    v_scatter := (v_spin->>'scatterCount')::int;
    v_award := (v_spin->>'freeSpinsAwarded')::int;
    if v_scatter not between 0 and 23 or v_award not between 0 and 14 then raise exception 'INVALID_OUTCOME'; end if;
    if v_spin->>'freeSpin' = 'false' and v_scatter >= 3 then
      if v_award <> 10 + least(2*(v_scatter-3),4) then raise exception 'INVALID_OUTCOME'; end if;
    elsif v_award <> 0 then raise exception 'INVALID_OUTCOME'; end if;
    v_spin_pay := 0; v_empty := false;
    for v_step in select value from jsonb_array_elements(v_spin->'steps') loop
      if v_empty then raise exception 'INVALID_OUTCOME'; end if;
      if jsonb_typeof(v_step->'grid') is distinct from 'array' or jsonb_array_length(v_step->'grid') <> 5
        or jsonb_typeof(v_step->'gold') is distinct from 'array' or jsonb_array_length(v_step->'gold') <> 5
        or jsonb_typeof(v_step->'basePay') is distinct from 'number'
        or jsonb_typeof(v_step->'stepPay') is distinct from 'number'
        or jsonb_typeof(v_step->'mult') is distinct from 'number'
        or jsonb_typeof(v_step->'wins') is distinct from 'array'
        or jsonb_typeof(v_step->'goldToWild') is distinct from 'array'
        then raise exception 'INVALID_OUTCOME'; end if;
      for v_reel in 1..5 loop
        v_cell := v_step->'grid'->(v_reel-1);
        if jsonb_typeof(v_cell) is distinct from 'array' or jsonb_array_length(v_cell) <> v_rows[v_reel] then raise exception 'INVALID_OUTCOME'; end if;
        for v_flag in select value from jsonb_array_elements(v_cell) loop
          if v_flag #>> '{}' not in ('dots2','dots3','dots5','dots8','bamboo2','bamboo3','bamboo5','bamboo8','wan2','wan5','wan8','redz','greenf','ingot','jade','scatter','wild') then raise exception 'INVALID_OUTCOME'; end if;
        end loop;
        v_cell := v_step->'gold'->(v_reel-1);
        if jsonb_typeof(v_cell) is distinct from 'array' or jsonb_array_length(v_cell) <> v_rows[v_reel] then raise exception 'INVALID_OUTCOME'; end if;
        for v_flag in select value from jsonb_array_elements(v_cell) loop
          if v_flag #>> '{}' not in ('true','false') then raise exception 'INVALID_OUTCOME'; end if;
        end loop;
      end loop;
      v_mult := (v_step->>'mult')::numeric;
      if v_mult not in (1,2,3,4,5,6,10) then raise exception 'INVALID_OUTCOME'; end if;
      if v_spin->>'freeSpin' = 'true' and v_mult not in (2,4,6,10) then raise exception 'INVALID_OUTCOME'; end if;
      if v_spin->>'freeSpin' = 'false' and v_mult not in (1,2,3,5) then raise exception 'INVALID_OUTCOME'; end if;
      v_base := (v_step->>'basePay')::numeric;
      v_step_pay := (v_step->>'stepPay')::numeric;
      if v_base not between 0 and 2000 or v_step_pay not between 0 and 2000 then raise exception 'INVALID_OUTCOME'; end if;
      if abs(round((v_base*v_mult)::numeric,6) - v_step_pay) > 0.01 then raise exception 'INVALID_OUTCOME'; end if;
      if jsonb_array_length(v_step->'wins') = 0 then v_empty := true; end if;
      v_spin_pay := v_spin_pay + v_step_pay;
    end loop;
    if abs(round(v_spin_pay::numeric,6) - (v_spin->>'pay')::numeric) > 0.01 then raise exception 'INVALID_OUTCOME'; end if;
    v_sum := v_sum + (v_spin->>'pay')::numeric;
  end loop;
  if abs(round(v_sum::numeric,6) - v_pay) > 0.01 then raise exception 'INVALID_OUTCOME'; end if;
  payout := floor(p_bet*v_pay);
  update public.tcg_wallets set balance_points=bal-p_bet,updated_at=now() where user_id=p_uid;
  insert into public.tcg_ledger(user_id,delta_points,balance_before,balance_after,kind,ref_type,ref_id,idempotency_key,note,actor_id)
    values(p_uid,-p_bet,bal,bal-p_bet,'mahjong','mahjong',p_idem,'ledger:mahjong:'||p_idem,'Mahjong Siam stake',p_uid);
  if payout > 0 then
    perform public.tcg_payout_points(p_uid,payout,'mahjong',p_idem,'Mahjong Siam payout');
  end if;
  result := jsonb_build_object('id',rid,'at',now(),'bet',p_bet,'payout',payout,'balance',bal-p_bet+payout,'outcome',p_outcome,'config',to_jsonb(cfg));
  insert into public.tcg_game_rounds(id,user_id,game,idempotency_key,stake_value,points_in,payout_points,payout_value,won,detail)
    values(rid,p_uid,'mahjong',p_idem,p_bet,p_bet,payout,payout,payout>p_bet,result);
  return result;
end $$;
revoke all on function public.tcg_mahjong_settle(uuid,text,bigint,integer,jsonb) from public, anon, authenticated;
grant execute on function public.tcg_mahjong_settle(uuid,text,bigint,integer,jsonb) to service_role;
