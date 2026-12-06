-- New games use distinct ledger names from the retired implementations. Disabled
-- by default: a separate operational release and live checks are required.
insert into public.tcg_settings(key,value) values
  ('fantan_v2_enabled', 'false'::jsonb), ('horseracing_v2_enabled', 'false'::jsonb),
  ('fantan_v2_max_stake', '10000'::jsonb), ('horseracing_v2_max_stake', '10000'::jsonb)
on conflict (key) do nothing;

-- Preserve the database's current list, including any legacy round types.
do $$
declare expr text;
begin
  select pg_get_expr(conbin, conrelid) into expr from pg_constraint
    where conrelid = 'public.tcg_game_rounds'::regclass and conname = 'tcg_game_rounds_game_check';
  if expr is null then raise exception 'Missing expected game round constraint'; end if;
  execute 'alter table public.tcg_game_rounds drop constraint tcg_game_rounds_game_check';
  execute format('alter table public.tcg_game_rounds add constraint tcg_game_rounds_game_check check ((%s) or game in (''fantan_v2'', ''horseracing_v2''))', expr);
end $$;

-- Rejection sampling over the whole 32-bit space; supports every required bound
-- without modulo bias. The function is private and not callable by clients.
create or replace function public.tcg_new_games_random(p_max integer)
returns integer language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b bytea; n bigint; cutoff bigint;
begin
  if p_max is null or p_max < 1 or p_max > 64 then raise exception 'INVALID_RANDOM_BOUND'; end if;
  cutoff := 4294967296::bigint - (4294967296::bigint % p_max);
  loop
    b := extensions.gen_random_bytes(4);
    n := get_byte(b,0)::bigint*16777216 + get_byte(b,1)::bigint*65536 + get_byte(b,2)::bigint*256 + get_byte(b,3)::bigint;
    exit when n < cutoff;
  end loop;
  return (n % p_max)::integer + 1;
end $$;
revoke all on function public.tcg_new_games_random(integer) from public, anon, authenticated;

create or replace function public.tcg_new_games_config()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'fantan_enabled', public.tcg_game_enabled('fantan_v2_enabled'),
    'horse_enabled', public.tcg_game_enabled('horseracing_v2_enabled'),
    'fantan_max_stake', least(100000, greatest(1, public.tcg_setting_num('fantan_v2_max_stake',10000)))::bigint,
    'horse_max_stake', least(100000, greatest(1, public.tcg_setting_num('horseracing_v2_max_stake',10000)))::bigint,
    'min_stake', (public.tcg_stake_config()->>'min_points')::bigint,
    'max_stake', (public.tcg_stake_config()->>'max_value')::bigint
  );
$$;
revoke all on function public.tcg_new_games_config() from public;
grant execute on function public.tcg_new_games_config() to anon, authenticated, service_role;

create or replace function public.tcg_new_games_play(p_game text, p_choice integer, p_stake bigint, p_idem text, p_legal_confirmed boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := auth.uid(); cfg jsonb; old jsonb; detail jsonb; n integer; result integer;
  multiplier integer; payout bigint; max_stake bigint; min_stake bigint;
  ranking integer[] := array[1,2,3,4,5,6]; tmp integer; i integer; j integer;
begin
  if u is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_game is null or p_game not in ('fantan_v2','horseracing_v2') then raise exception 'INVALID_GAME' using errcode='22023'; end if;
  if p_idem is null or length(p_idem) < 8 or length(p_idem) > 128 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode='22023'; end if;
  -- Serialize *all* rounds for the same player/game, including the daily-limit
  -- check, not just requests that happen to share an idempotency key.
  perform pg_advisory_xact_lock(hashtextextended(u::text || ':' || p_game || ':v2', 0));
  select r.detail into old from public.tcg_game_rounds r where r.user_id=u and r.game=p_game and r.idempotency_key=p_idem;
  if found then
    if (old->>'choice')::integer is distinct from p_choice or (old->>'stake_value')::bigint is distinct from p_stake then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode='22023';
    end if;
    return old || jsonb_build_object('replayed',true,'balance',(select balance_points from public.tcg_wallets where user_id=u));
  end if;
  perform public.tcg_game_guard(p_game, p_game || '_enabled');
  -- The public site's terms require age 20; enforce this stricter floor for
  -- these new games without changing eligibility for existing products.
  if not exists (select 1 from public.tcg_profiles where id=u and status='active' and age >= 20) then
    raise exception 'AGE_RESTRICTED' using errcode='42501';
  end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode='42501'; end if;
  if p_choice is null or p_choice < 1 or p_choice > (case when p_game='fantan_v2' then 4 else 6 end) then
    raise exception 'INVALID_CHOICE' using errcode='22023';
  end if;
  cfg := public.tcg_new_games_config();
  min_stake := (cfg->>'min_stake')::bigint;
  max_stake := least((cfg->>'max_stake')::bigint, (cfg->>case when p_game='fantan_v2' then 'fantan_max_stake' else 'horse_max_stake' end)::bigint);
  if p_stake is null or p_stake < min_stake then raise exception 'POINTS_BELOW_MIN' using errcode='22023'; end if;
  if p_stake > max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode='22023'; end if;
  perform public.tcg_stake_take(u, '{}'::uuid[], p_stake, p_game, p_idem);
  if p_game='fantan_v2' then
    n := 35 + public.tcg_new_games_random(64);
    result := ((n-1) % 4)+1;
    multiplier := 38;
    detail := jsonb_build_object('beads',n,'result',result);
  else
    -- Uniform Fisher-Yates permutation; animation may only visualize this order.
    for i in reverse 6..2 loop
      j := public.tcg_new_games_random(i); tmp := ranking[i]; ranking[i] := ranking[j]; ranking[j] := tmp;
    end loop;
    result := ranking[1]; multiplier := 57;
    detail := jsonb_build_object('ranking',to_jsonb(ranking),'result',result);
  end if;
  payout := case when result=p_choice then p_stake * multiplier / 10 else 0 end;
  if payout > 0 then perform public.tcg_payout_points(u,payout,p_game,p_idem,p_game || ' win'); end if;
  detail := detail || jsonb_build_object('ok',true,'game',p_game,'choice',p_choice,'stake_value',p_stake,
    'multiplier',multiplier / 10.0,'payout_points',payout,'net',payout-p_stake,'won',payout>p_stake);
  insert into public.tcg_game_rounds(user_id,game,idempotency_key,stake_value,points_in,cards_in,payout_points,payout_value,won,detail)
    values(u,p_game,p_idem,p_stake,p_stake,0,payout,payout,payout>p_stake,detail);
  return detail || jsonb_build_object('replayed',false,'balance',(select balance_points from public.tcg_wallets where user_id=u));
end $$;
revoke all on function public.tcg_new_games_play(text,integer,bigint,text,boolean) from public, anon;
grant execute on function public.tcg_new_games_play(text,integer,bigint,text,boolean) to authenticated, service_role;
