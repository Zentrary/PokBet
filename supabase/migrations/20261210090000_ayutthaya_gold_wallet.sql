-- Ayutthaya Gold v1 wallet tables and settlement — 2026-12-10.
-- Mirrors the Solara wallet pattern (20261209140000) column-for-column: a
-- disabled-by-default admin config, an atomic settle RPC for service-role
-- settlement, and a deploy selfcheck that recomputes the exact closed-form RTP
-- and aborts when the shipped paytable/weight literals drift away from 97.0%.
--
-- Settlement is server-only. The browser never runs this RPC.

-- ---------------------------------------------------------------------------
-- Admin config + audit
-- ---------------------------------------------------------------------------
create table if not exists public.tcg_ayutthaya_config (
  id boolean primary key default true check (id),
  revision integer not null default 1 check (revision > 0),
  enabled boolean not null default false,
  max_stake integer not null default 500 check (max_stake between 10 and 500),
  payout_percent integer not null default 100 check (payout_percent between 50 and 100)
);
insert into public.tcg_ayutthaya_config(id) values(true) on conflict (id) do nothing;
alter table public.tcg_ayutthaya_config enable row level security;
drop policy if exists "ayutthaya public config" on public.tcg_ayutthaya_config;
create policy "ayutthaya public config" on public.tcg_ayutthaya_config for select using (true);
revoke all on public.tcg_ayutthaya_config from public, anon, authenticated;
grant select on public.tcg_ayutthaya_config to anon, authenticated;
grant all on public.tcg_ayutthaya_config to service_role;

create table if not exists public.tcg_ayutthaya_config_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id),
  before_config jsonb not null, after_config jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.tcg_ayutthaya_config_audit enable row level security;
drop policy if exists "ayutthaya admin audit" on public.tcg_ayutthaya_config_audit;
create policy "ayutthaya admin audit" on public.tcg_ayutthaya_config_audit for select to authenticated using (public.tcg_is_admin());
revoke all on public.tcg_ayutthaya_config_audit from public, anon, authenticated;
grant select on public.tcg_ayutthaya_config_audit to authenticated;

create or replace function public.tcg_admin_ayutthaya_config(p_revision integer, p_enabled boolean, p_max_stake integer, p_payout_percent integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare old_config public.tcg_ayutthaya_config; new_config public.tcg_ayutthaya_config;
begin
  if not public.tcg_is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into strict old_config from public.tcg_ayutthaya_config where id for update;
  if p_revision is distinct from old_config.revision then raise exception 'CONFIG_CHANGED'; end if;
  if p_max_stake is null or p_max_stake not between 10 and 500
    or p_payout_percent is null or p_payout_percent not between 50 and 100
    or p_enabled is null then raise exception 'INVALID_CONFIG'; end if;
  update public.tcg_ayutthaya_config set revision = revision + 1, enabled = p_enabled,
    max_stake = p_max_stake, payout_percent = p_payout_percent where id returning * into new_config;
  insert into public.tcg_ayutthaya_config_audit(actor_id,before_config,after_config)
    values(auth.uid(),to_jsonb(old_config),to_jsonb(new_config));
  return to_jsonb(new_config);
end $$;
revoke all on function public.tcg_admin_ayutthaya_config(integer,boolean,integer,integer) from public, anon;
grant execute on function public.tcg_admin_ayutthaya_config(integer,boolean,integer,integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Round bookkeeping — compose onto the existing game whitelist, never reset it.
-- ---------------------------------------------------------------------------
do $$
declare expr text;
begin
  select pg_get_expr(conbin, conrelid) into expr from pg_constraint
    where conrelid='public.tcg_game_rounds'::regclass and conname='tcg_game_rounds_game_check';
  if expr is null then raise exception 'Missing game constraint'; end if;
  if position('ayutthaya' in expr) = 0 then
    alter table public.tcg_game_rounds drop constraint tcg_game_rounds_game_check;
    execute format('alter table public.tcg_game_rounds add constraint tcg_game_rounds_game_check check ((%s) or game = ''ayutthaya'')',expr);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Atomic settlement. Idempotent replay, eligibility, enabled config + revision,
-- bet whitelist and max_stake, balance, daily round limit, outcome shape — one
-- transaction with debit + ledger + payout + durable round response.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_ayutthaya_settle(p_uid uuid, p_idem text, p_bet bigint, p_revision integer, p_outcome jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.tcg_ayutthaya_config; cached public.tcg_game_rounds;
  bal bigint; payout bigint; result jsonb; rid uuid := gen_random_uuid();
  n integer; lim integer;
  v_spin jsonb; v_reel jsonb; v_cell jsonb; v_sum numeric := 0; v_pay numeric;
begin
  if p_uid is null or p_idem is null or p_idem !~ '^[a-zA-Z0-9_-]{16,100}$' then raise exception 'INVALID_REQUEST'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ayutthaya:' || p_uid::text,0));
  select * into cached from public.tcg_game_rounds where user_id=p_uid and game='ayutthaya' and idempotency_key=p_idem;
  if found then
    if cached.points_in <> p_bet then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    return cached.detail;
  end if;
  if not exists(select 1 from public.tcg_profiles where id=p_uid and status='active' and age>=18) then raise exception 'ACCOUNT_INELIGIBLE'; end if;
  select * into strict cfg from public.tcg_ayutthaya_config where id for share;
  if not cfg.enabled then raise exception 'GAME_DISABLED'; end if;
  if cfg.revision is distinct from p_revision then raise exception 'CONFIG_CHANGED'; end if;
  if p_bet is null or p_bet not in (10,20,50,100,200,500) or p_bet>cfg.max_stake then raise exception 'INVALID_BET'; end if;
  select balance_points into bal from public.tcg_wallets where user_id=p_uid for update;
  if not found or bal<p_bet then raise exception 'INSUFFICIENT_POINTS'; end if;
  lim := least(10000,greatest(1,public.tcg_setting_num('game_daily_limit_rounds',300)))::integer;
  select count(*) into n from public.tcg_game_rounds where user_id=p_uid and game='ayutthaya' and created_at>=date_trunc('day',now());
  if n>=lim then raise exception 'DAILY_LIMIT_REACHED'; end if;
  -- Outcome shape: bounded session pay, a bounded spin list of structurally
  -- valid 3x3 boards, and a top-level pay equal to the sum of its spin slices.
  if jsonb_typeof(p_outcome->'pay') is distinct from 'number'
    or jsonb_typeof(p_outcome->'spins') is distinct from 'array'
    or jsonb_array_length(p_outcome->'spins') not between 1 and 8 then raise exception 'INVALID_OUTCOME'; end if;
  v_pay := (p_outcome->>'pay')::numeric;
  if v_pay not between 0 and 2000 then raise exception 'INVALID_OUTCOME'; end if;
  for v_spin in select value from jsonb_array_elements(p_outcome->'spins') loop
    if jsonb_typeof(v_spin->'pay') is distinct from 'number'
      or (v_spin->>'pay')::numeric not between 0 and 2000
      or jsonb_typeof(v_spin->'linePay') is distinct from 'number'
      or (v_spin->>'linePay')::numeric not between 0 and 2000
      or jsonb_typeof(v_spin->'grid') is distinct from 'array'
      or jsonb_array_length(v_spin->'grid') <> 3 then raise exception 'INVALID_OUTCOME'; end if;
    if v_spin->'featureMult' not in ('1'::jsonb,'10'::jsonb) then raise exception 'INVALID_OUTCOME'; end if;
    for v_reel in select value from jsonb_array_elements(v_spin->'grid') loop
      if jsonb_typeof(v_reel) is distinct from 'array' or jsonb_array_length(v_reel) <> 3 then raise exception 'INVALID_OUTCOME'; end if;
      for v_cell in select value from jsonb_array_elements(v_reel) loop
        if v_cell #>> '{}' not in ('J','Q','K','A','lotus','sword','elephant','prang','wild') then raise exception 'INVALID_OUTCOME'; end if;
      end loop;
    end loop;
    v_sum := v_sum + (v_spin->>'pay')::numeric;
  end loop;
  if abs(v_sum - v_pay) > 0.001 then raise exception 'INVALID_OUTCOME'; end if;
  payout := floor(p_bet*v_pay);
  update public.tcg_wallets set balance_points=bal-p_bet,updated_at=now() where user_id=p_uid;
  insert into public.tcg_ledger(user_id,delta_points,balance_before,balance_after,kind,ref_type,ref_id,idempotency_key,note,actor_id)
    values(p_uid,-p_bet,bal,bal-p_bet,'ayutthaya','ayutthaya',p_idem,'ledger:ayutthaya:'||p_idem,'Ayutthaya Gold stake',p_uid);
  if payout > 0 then
    perform public.tcg_payout_points(p_uid,payout,'ayutthaya',p_idem,'Ayutthaya Gold payout');
  end if;
  result := jsonb_build_object('id',rid,'at',now(),'bet',p_bet,'payout',payout,'balance',bal-p_bet+payout,'outcome',p_outcome,'config',to_jsonb(cfg));
  insert into public.tcg_game_rounds(id,user_id,game,idempotency_key,stake_value,points_in,payout_points,payout_value,won,detail)
    values(rid,p_uid,'ayutthaya',p_idem,p_bet,p_bet,payout,payout,payout>p_bet,result);
  return result;
end $$;
revoke all on function public.tcg_ayutthaya_settle(uuid,text,bigint,integer,jsonb) from public, anon, authenticated;
grant execute on function public.tcg_ayutthaya_settle(uuid,text,bigint,integer,jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Deploy selfcheck — exact closed form over the SHIPPED paytable and weight
-- literals (identical to src/lib/ayutthaya.ts theoreticalRTP). A drift of the
-- calibrated literals away from 97.0% aborts the deploy immediately.
-- ---------------------------------------------------------------------------
do $$
declare
  v_w numeric := 27.0 / 1000;
  v_aw numeric := power(v_w, 3);
  v_eline numeric := 384.9103134 * v_aw;
  v_q numeric := -7 * power(v_w, 9);
  v_eg numeric := -7 * 5 * 384.9103134 * power(v_w, 9);
  v_mu numeric;
  v_rtp numeric;
  v_p numeric;
  v_pay numeric;
  v_a numeric;
  v_weights numeric[] := array[230, 200, 175, 155, 100, 65, 32, 16];
  v_pays numeric[] := array[1.5396412, 2.3094618, 3.8491032, 6.158565, 11.5473094, 26.943722, 61.5856502, 153.9641254];
  v_i int;
begin
  for v_i in 1..8 loop
    v_p := v_weights[v_i] / 1000.0;
    v_pay := v_pays[v_i];
    v_a := power(v_p + v_w, 3) - v_aw;
    v_eline := v_eline + v_pay * v_a;
    v_q := v_q + power(v_p + v_w, 9);
    v_eg := v_eg + 5 * (v_pay * v_a + 384.9103134 * v_aw) * power(v_p + v_w, 6);
  end loop;
  v_mu := 5 * v_eline + 9 * v_eg;
  v_rtp := v_mu * (1 - power(v_q, 8)) / (1 - v_q);
  if abs(v_rtp - 0.97) > 0.0005 then
    raise exception 'AYUTTHAYA_SELFCHECK RTP % is not 97.0%%', round(v_rtp, 6);
  end if;
  raise notice 'AYUTTHAYA_SELFCHECK RTP % ready (weights/pays validated)', round(v_rtp, 6);
end $$;
