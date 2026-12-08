-- Replay-safe schema install: never reset existing settings, audit or balances.
-- Independent Aztec wallet. Ships disabled. No changes to existing balances or games.
create table if not exists public.tcg_aztec_config (
  id boolean primary key default true check (id),
  revision integer not null default 1 check (revision > 0),
  enabled boolean not null default false,
  max_stake integer not null default 180 check (max_stake between 1 and 180),
  payout_percent integer not null default 100 check (payout_percent between 50 and 100),
  scatter_weight numeric not null default 2.4 check (scatter_weight between 0.5 and 3),
  gold_chance numeric not null default 0.055 check (gold_chance between 0.01 and 0.08)
);
insert into public.tcg_aztec_config(id) values(true) on conflict (id) do nothing;
alter table public.tcg_aztec_config enable row level security;
drop policy if exists "aztec public config" on public.tcg_aztec_config;
create policy "aztec public config" on public.tcg_aztec_config for select using (true);
revoke all on public.tcg_aztec_config from public, anon, authenticated;
grant select on public.tcg_aztec_config to anon, authenticated;
grant all on public.tcg_aztec_config to service_role;

create table if not exists public.tcg_aztec_config_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id),
  before_config jsonb not null, after_config jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.tcg_aztec_config_audit enable row level security;
drop policy if exists "aztec admin audit" on public.tcg_aztec_config_audit;
create policy "aztec admin audit" on public.tcg_aztec_config_audit for select to authenticated using (public.tcg_is_admin());
revoke all on public.tcg_aztec_config_audit from public, anon, authenticated;
grant select on public.tcg_aztec_config_audit to authenticated;

create or replace function public.tcg_admin_aztec_config(p_revision integer, p_enabled boolean, p_max_stake integer, p_payout_percent integer, p_scatter_weight numeric, p_gold_chance numeric)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare old_config public.tcg_aztec_config; new_config public.tcg_aztec_config;
begin
  if not public.tcg_is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into strict old_config from public.tcg_aztec_config where id for update;
  if p_revision is distinct from old_config.revision then raise exception 'CONFIG_CHANGED'; end if;
  update public.tcg_aztec_config set revision = revision + 1, enabled = p_enabled,
    max_stake = p_max_stake, payout_percent = p_payout_percent,
    scatter_weight = p_scatter_weight, gold_chance = p_gold_chance where id returning * into new_config;
  insert into public.tcg_aztec_config_audit(actor_id,before_config,after_config)
    values(auth.uid(),to_jsonb(old_config),to_jsonb(new_config));
  return to_jsonb(new_config);
end $$;
revoke all on function public.tcg_admin_aztec_config(integer,boolean,integer,integer,numeric,numeric) from public, anon;
grant execute on function public.tcg_admin_aztec_config(integer,boolean,integer,integer,numeric,numeric) to authenticated;

do $$
declare expr text;
begin
  select pg_get_expr(conbin, conrelid) into expr from pg_constraint
    where conrelid='public.tcg_game_rounds'::regclass and conname='tcg_game_rounds_game_check';
  if expr is null then raise exception 'Missing game constraint'; end if;
  alter table public.tcg_game_rounds drop constraint tcg_game_rounds_game_check;
  execute format('alter table public.tcg_game_rounds add constraint tcg_game_rounds_game_check check ((%s) or game = ''aztec'')',expr);
end $$;

-- Only the authenticated server route can submit generated results. Player JWTs cannot.
-- Debit + credit + durable response commit together; all exceptions roll them back.
create or replace function public.tcg_aztec_settle(p_uid uuid, p_idem text, p_bet bigint, p_revision integer, p_outcome jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.tcg_aztec_config; cached public.tcg_game_rounds;
  bal bigint; payout bigint; result jsonb; rid uuid := gen_random_uuid();
  n integer; lim integer;
begin
  if p_uid is null or p_idem is null or p_idem !~ '^[a-zA-Z0-9_-]{16,100}$' then raise exception 'INVALID_REQUEST'; end if;
  perform pg_advisory_xact_lock(hashtextextended('aztec:' || p_uid::text,0));
  select * into cached from public.tcg_game_rounds where user_id=p_uid and game='aztec' and idempotency_key=p_idem;
  if found then
    if cached.points_in <> p_bet then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    return cached.detail;
  end if;
  if not exists(select 1 from public.tcg_profiles where id=p_uid and status='active' and age>=18) then raise exception 'ACCOUNT_INELIGIBLE'; end if;
  select * into strict cfg from public.tcg_aztec_config where id for share;
  if not cfg.enabled then raise exception 'GAME_DISABLED'; end if;
  if cfg.revision is distinct from p_revision then raise exception 'CONFIG_CHANGED'; end if;
  -- Site wallet uses integral points. Fractional demo bets are never rounded into a charge.
  if p_bet is null or p_bet not in (2,3,4,6,8,10,12,14,16,18,20,24,30,36,42,48,54,60,72,90,108,126,144,162,180) or p_bet>cfg.max_stake then raise exception 'INVALID_BET'; end if;
  select balance_points into bal from public.tcg_wallets where user_id=p_uid for update;
  if not found or bal<p_bet then raise exception 'INSUFFICIENT_POINTS'; end if;
  lim := least(10000,greatest(1,public.tcg_setting_num('game_daily_limit_rounds',300)))::integer;
  select count(*) into n from public.tcg_game_rounds where user_id=p_uid and game='aztec' and created_at>=date_trunc('day',now());
  if n>=lim then raise exception 'DAILY_LIMIT_REACHED'; end if;
  if jsonb_typeof(p_outcome->'pay') is distinct from 'number' or (p_outcome->>'pay')::numeric not between 0 and 2000
    or jsonb_typeof(p_outcome->'spins') is distinct from 'array' or jsonb_array_length(p_outcome->'spins') not between 1 and 21 then raise exception 'INVALID_OUTCOME'; end if;
  payout := floor(p_bet*(p_outcome->>'pay')::numeric);
  update public.tcg_wallets set balance_points=bal-p_bet,updated_at=now() where user_id=p_uid;
  insert into public.tcg_ledger(user_id,delta_points,balance_before,balance_after,kind,ref_type,ref_id,idempotency_key,note,actor_id)
    values(p_uid,-p_bet,bal,bal-p_bet,'aztec','aztec',p_idem,'ledger:aztec:'||p_idem,'Aztec stake',p_uid);
  perform public.tcg_payout_points(p_uid,payout,'aztec',p_idem,'Aztec payout');
  result := jsonb_build_object('id',rid,'at',now(),'bet',p_bet,'payout',payout,'balance',bal-p_bet+payout,'outcome',p_outcome,'config',to_jsonb(cfg));
  insert into public.tcg_game_rounds(id,user_id,game,idempotency_key,stake_value,points_in,payout_points,payout_value,won,detail)
    values(rid,p_uid,'aztec',p_idem,p_bet,p_bet,payout,payout,payout>p_bet,result);
  return result;
end $$;
revoke all on function public.tcg_aztec_settle(uuid,text,bigint,integer,jsonb) from public, anon, authenticated;
grant execute on function public.tcg_aztec_settle(uuid,text,bigint,integer,jsonb) to service_role;
