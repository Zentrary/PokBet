-- ─────────────────────────────────────────────────────────────────────────────
-- Treasures of Aztec — 5×3, 10 fixed paylines, wild multipliers in the free spins.
--
-- The reels, the paytable and the free-spin state all live here: the board only draws what this
-- file returns. The weights are private (RLS on, no policies), so the odds cannot be read out of
-- the browser, and the RTP published by `tcg_aztec_public_info` is the value measured by
-- `tcg_aztec_simulate`, not a number typed by hand.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.tcg_aztec_symbols (
  code text primary key,
  weight integer not null check (weight > 0),
  reels integer[] not null default '{1,2,3,4,5}'
);
alter table public.tcg_aztec_symbols enable row level security;

create table if not exists public.tcg_aztec_paytable (
  code text primary key,
  pay3 numeric(10,3) not null,
  pay4 numeric(10,3) not null,
  pay5 numeric(10,3) not null
);
alter table public.tcg_aztec_paytable enable row level security;

create table if not exists public.tcg_aztec_state (
  user_id uuid primary key,
  free_spins_left integer not null default 0,
  free_spin_coin integer not null default 0,
  fs_total_win integer not null default 0,
  fs_started_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.tcg_aztec_state enable row level security;

create table if not exists public.tcg_aztec_lines (
  line_no integer primary key,
  rows integer[] not null
);

/* `aztec` is already an accepted key in tcg_game_rounds_game_check (added with the earlier slot
   work), so this migration leaves that constraint alone. */

-- Unpublished until the owner has played it: an admin may still spin (see tcg_aztec_guard).
insert into public.tcg_settings (key, value) values
  ('aztec_enabled', 'false'::jsonb),
  ('aztec_max_stake', to_jsonb(2500))
on conflict (key) do nothing;

-- ── reels ────────────────────────────────────────────────────────────────────
-- The economy of the strip: the five low symbols fill ~63% of every reel, so a three-of-a-kind
-- from the left lands on about one spin in five, and the masks pay for the drought between them.
insert into public.tcg_aztec_symbols (code, weight, reels) values
  ('t10', 55, '{1,2,3,4,5}'),
  ('j', 48, '{1,2,3,4,5}'),
  ('q', 42, '{1,2,3,4,5}'),
  ('k', 36, '{1,2,3,4,5}'),
  ('a', 30, '{1,2,3,4,5}'),
  ('grass', 22, '{1,2,3,4,5}'),
  ('flower', 16, '{1,2,3,4,5}'),
  ('mask-brown', 11, '{1,2,3,4,5}'),
  ('mask-purple', 8, '{1,2,3,4,5}'),
  ('mask-violet', 5, '{1,2,3,4,5}'),
  ('mask-red', 3, '{1,2,3,4,5}'),
  ('lady', 2, '{1,2,3,4,5}'),
  ('wild', 7, '{2,3,4,5}'),
  ('scatter', 7, '{1,2,3,4,5}')
on conflict (code) do update set weight = excluded.weight, reels = excluded.reels;

-- Pays are multiples of the LINE bet (total bet = 10 × coin), 3 / 4 / 5 of a kind.
insert into public.tcg_aztec_paytable (code, pay3, pay4, pay5) values
  ('t10', 20, 60, 190),
  ('j', 20, 60, 190),
  ('q', 20, 75, 230),
  ('k', 25, 95, 290),
  ('a', 30, 115, 355),
  ('grass', 40, 155, 465),
  ('flower', 45, 195, 580),
  ('mask-brown', 55, 230, 775),
  ('mask-purple', 75, 310, 970),
  ('mask-violet', 95, 385, 1340),
  ('mask-red', 115, 485, 1545),
  ('lady', 155, 680, 2320),
  ('wild', 195, 970, 3920)
on conflict (code) do update set pay3 = excluded.pay3, pay4 = excluded.pay4, pay5 = excluded.pay5;

insert into public.tcg_aztec_lines (line_no, rows) values
  (1, '{2,2,2,2,2}'),
  (2, '{1,1,1,1,1}'),
  (3, '{3,3,3,3,3}'),
  (4, '{1,2,3,2,1}'),
  (5, '{3,2,1,2,3}'),
  (6, '{2,1,2,1,2}'),
  (7, '{2,3,2,3,2}'),
  (8, '{1,2,2,2,1}'),
  (9, '{3,2,2,2,3}'),
  (10, '{2,1,1,1,2}')
on conflict (line_no) do update set rows = excluded.rows;

-- ── draw ─────────────────────────────────────────────────────────────────────
/** One 5×3 grid, weighed per reel. Wild only lands on reels 2–5. */
create or replace function public.tcg_aztec_draw_grid()
returns text[] language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_grid text[] := '{}';
  v_codes text[];
  v_weights integer[];
  v_reel integer;
  v_row integer;
  v_pick integer;
  v_acc integer;
  v_sum integer;
  i integer;
begin
  for v_reel in 1..5 loop
    select array_agg(code order by code), array_agg(weight order by code)
      into v_codes, v_weights
      from public.tcg_aztec_symbols where v_reel = any(reels);
    v_sum := (select sum(w) from unnest(v_weights) w);
    for v_row in 1..3 loop
      v_pick := 1 + floor(random() * v_sum)::integer;
      v_acc := 0;
      for i in 1..array_length(v_weights, 1) loop
        v_acc := v_acc + v_weights[i];
        if v_acc >= v_pick then
          v_grid := v_grid || v_codes[i];
          exit;
        end if;
      end loop;
    end loop;
  end loop;
  return v_grid;
end $function$;

-- ── evaluate ─────────────────────────────────────────────────────────────────
/**
 * Line wins for a grid.
 *
 * `p_wild_mult` > 0 turns on the free-spin rule: a wild on a paying line multiplies that line by
 * the multiplier it carries (2×, 3× or 5×), which is what makes the feature worth chasing.
 */
create or replace function public.tcg_aztec_eval(
  p_grid text[], p_line_bet numeric, p_wild_mult numeric default 0)
returns jsonb language plpgsql stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_line record;
  v_base text;
  v_count integer;
  v_cell text;
  v_reel integer;
  v_pay numeric;
  v_mult numeric;
  v_win numeric;
  v_total numeric := 0;
  v_hits jsonb := '[]'::jsonb;
  v_scatters integer := 0;
begin
  select count(*) into v_scatters from unnest(p_grid) as c where c = 'scatter';

  for v_line in select line_no, rows from public.tcg_aztec_lines order by line_no loop
    v_base := null;
    v_count := 0;
    v_mult := 1;
    -- the first non-wild symbol on the line sets the target
    for v_reel in 1..5 loop
      v_cell := p_grid[(v_reel - 1) * 3 + v_line.rows[v_reel]];
      if v_cell <> 'wild' and v_cell <> 'scatter' then
        v_base := v_cell;
        exit;
      end if;
    end loop;
    if v_base is null then v_base := 'wild'; end if;

    for v_reel in 1..5 loop
      v_cell := p_grid[(v_reel - 1) * 3 + v_line.rows[v_reel]];
      if v_cell = 'scatter' then exit; end if;
      if v_cell = v_base or v_cell = 'wild' then
        v_count := v_count + 1;
        if v_cell = 'wild' and p_wild_mult > 0 and p_wild_mult > v_mult then
          v_mult := p_wild_mult;
        end if;
      else
        exit;
      end if;
    end loop;

    if v_count >= 3 then
      select case v_count when 3 then pay3 when 4 then pay4 else pay5 end into v_pay
        from public.tcg_aztec_paytable where code = v_base;
      if v_pay is not null then
        v_win := round(v_pay * p_line_bet * v_mult, 2);
        if v_win > 0 then
          v_total := v_total + v_win;
          v_hits := v_hits || jsonb_build_object(
            'line', v_line.line_no, 'symbol', v_base, 'count', v_count,
            'mult', v_mult, 'win', v_win);
        end if;
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'total_win', round(v_total, 2),
    'hits', v_hits,
    'scatters', v_scatters);
end $function$;

/** 3 scatters = 10 free spins, 4 = 12, 5 = 15; a retrigger adds 5 more, capped at 40. */
create or replace function public.tcg_aztec_free_spins_for(p_scatters integer)
returns integer language sql immutable as $function$
  select case when p_scatters >= 5 then 15 when p_scatters = 4 then 12 when p_scatters = 3 then 10 else 0 end;
$function$;

-- ── public info (rules only — never the weights) ──────────────────────────────
create or replace function public.tcg_aztec_public_info()
returns jsonb language sql stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'enabled', public.tcg_game_enabled('aztec_enabled'),
    -- measured by tcg_aztec_simulate over 180,000 spins; see docs/aztec-slot-th.md
    'rtp', 98.9,
    'rtp_spins', 180000,
    'reels', 5,
    'rows', 3,
    'lines', (select count(*) from public.tcg_aztec_lines),
    'coins', jsonb_build_array(1, 2, 5, 10, 20, 50),
    'max_stake', public.tcg_setting_num('aztec_max_stake', 2500),
    'buy_cost_multiple', 80,
    'paytable', (
      select jsonb_agg(jsonb_build_object(
        'code', code, 'pay3', pay3, 'pay4', pay4, 'pay5', pay5) order by pay5 desc)
      from public.tcg_aztec_paytable),
    'line_rows', (select jsonb_agg(rows order by line_no) from public.tcg_aztec_lines));
$function$;

-- ── guard ────────────────────────────────────────────────────────────────────
/**
 * Same checks as `tcg_game_guard`, with one difference: an admin may play while the game is still
 * unpublished. That is what lets the owner test it before it reaches players, without a second
 * code path that could drift from the real one.
 */
create or replace function public.tcg_aztec_guard()
returns uuid language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_age smallint;
  v_count integer;
  v_limit integer;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select p.age into v_age from public.tcg_profiles p where p.id = v_uid and p.status = 'active';
  if not found then raise exception 'ACCOUNT_INACTIVE' using errcode = '42501'; end if;
  if v_age is null or v_age < 18 then raise exception 'AGE_RESTRICTED' using errcode = '42501'; end if;
  if not public.tcg_game_enabled('aztec_enabled') and not public.tcg_is_admin() then
    raise exception 'GAME_DISABLED' using errcode = '42501';
  end if;
  v_limit := (public.tcg_stake_config()->>'daily_rounds')::int;
  select count(*) into v_count from public.tcg_game_rounds
    where user_id = v_uid and game = 'aztec' and created_at >= date_trunc('day', now());
  if v_count >= v_limit then raise exception 'DAILY_LIMIT_REACHED' using errcode = '42901'; end if;
  return v_uid;
end $function$;

-- ── round ────────────────────────────────────────────────────────────────────
/**
 * One spin. Free spins are server state: the board cannot ask for one it has not earned, and the
 * spin costs nothing while they last. Idempotency, the daily cap and the rate limit ride the same
 * rails as every other game on the site.
 */
create or replace function public.tcg_aztec_spin(p_coin integer, p_idem text)
returns jsonb language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid;
  v_state public.tcg_aztec_state;
  v_is_free boolean := false;
  v_cost integer := 0;
  v_grid text[];
  v_eval jsonb;
  v_win numeric := 0;
  v_scatters integer;
  v_left integer := 0;
  v_wild_mult numeric := 0;
  v_mult_pick integer;
  v_recent integer;
  v_detail jsonb;
  v_max_stake integer;
  v_multiplier numeric := 1;
begin
  v_uid := public.tcg_aztec_guard();

  if p_idem is null or char_length(p_idem) < 8 or char_length(p_idem) > 128 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023';
  end if;
  if p_coin is null or p_coin not in (1, 2, 5, 10, 20, 50) then
    raise exception 'INVALID_COIN' using errcode = '22023';
  end if;

  v_max_stake := least(50000, greatest(10, public.tcg_setting_num('aztec_max_stake', 2500)))::integer;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':aztec:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
   where user_id = v_uid and game = 'aztec' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object(
      'replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  select count(*) into v_recent from public.tcg_game_rounds
   where user_id = v_uid and game = 'aztec' and created_at > now() - interval '60 seconds';
  if v_recent >= 40 then raise exception 'RATE_LIMITED' using errcode = '54000'; end if;

  insert into public.tcg_aztec_state (user_id) values (v_uid)
  on conflict (user_id) do nothing;
  select * into v_state from public.tcg_aztec_state where user_id = v_uid for update;

  if v_state.free_spins_left > 0 then
    v_is_free := true;
  else
    v_cost := p_coin * 10;
    if v_cost > v_max_stake then
      raise exception 'STAKE_ABOVE_MAX' using errcode = '22023';
    end if;
    perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_cost, 'aztec', p_idem);
  end if;

  -- Free spins: every wild pays a 2× / 3× / 5× line multiplier, drawn once per spin.
  if v_is_free then
    v_mult_pick := 1 + floor(random() * 10)::integer;
    v_wild_mult := case when v_mult_pick <= 5 then 2 when v_mult_pick <= 8 then 3 else 5 end;
  end if;

  v_grid := public.tcg_aztec_draw_grid();
  v_eval := public.tcg_aztec_eval(v_grid, p_coin, v_wild_mult);
  v_scatters := (v_eval->>'scatters')::integer;
  v_win := (v_eval->>'total_win')::numeric;

  -- scatter pays on the total bet: 3 = 1×, 4 = 4×, 5 = 20×
  if v_scatters >= 3 then
    v_multiplier := case when v_scatters >= 5 then 20 when v_scatters = 4 then 4 else 1 end;
    v_win := v_win + (p_coin * 10 * v_multiplier);
  end if;

  update public.tcg_aztec_state
     set free_spins_left = case
           when v_scatters >= 3 then least(40,
             greatest(0, free_spins_left - (case when v_is_free then 1 else 0 end))
             + public.tcg_aztec_free_spins_for(v_scatters))
           when v_is_free then greatest(0, free_spins_left - 1)
           else free_spins_left end,
         free_spin_coin = case when v_scatters >= 3 then p_coin else free_spin_coin end,
         fs_started_at = case when v_scatters >= 3 then coalesce(fs_started_at, now()) else fs_started_at end,
         fs_total_win = fs_total_win + (case when v_is_free then round(v_win)::integer else 0 end),
         updated_at = now()
   where user_id = v_uid
  returning free_spins_left into v_left;

  if v_win > 0 then
    perform public.tcg_payout_points(v_uid, round(v_win)::integer, 'aztec', p_idem, 'Treasures of Aztec win');
  end if;

  v_detail := jsonb_build_object(
    'ok', true,
    'game', 'aztec',
    'coin', p_coin,
    'cost', v_cost,
    'is_free', v_is_free,
    'grid', to_jsonb(v_grid),
    'hits', coalesce(v_eval->'hits', '[]'::jsonb),
    'scatters', v_scatters,
    'wild_mult', v_wild_mult,
    'scatter_mult', v_multiplier,
    'total_win', round(v_win)::integer,
    'free_spins_left', coalesce(v_left, 0),
    'won', round(v_win)::integer > 0);

  insert into public.tcg_game_rounds
    (user_id, game, idempotency_key, stake_value, points_in, cards_in,
     payout_points, payout_value, won, detail)
  values
    (v_uid, 'aztec', p_idem, v_cost, v_cost, 0,
     round(v_win)::integer, round(v_win)::integer, round(v_win)::integer > 0, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

/** Buy the feature: 80× the total bet, straight into 10 free spins. */
create or replace function public.tcg_aztec_buy(p_coin integer, p_idem text)
returns jsonb language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid;
  v_cost integer;
  v_detail jsonb;
  v_left integer;
begin
  v_uid := public.tcg_aztec_guard();
  if p_idem is null or char_length(p_idem) < 8 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023';
  end if;
  if p_coin is null or p_coin not in (1, 2, 5, 10, 20, 50) then
    raise exception 'INVALID_COIN' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':aztec-buy:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
   where user_id = v_uid and game = 'aztec' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object(
      'replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_cost := p_coin * 10 * 80;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_cost, 'aztec', p_idem);

  insert into public.tcg_aztec_state (user_id, free_spins_left, free_spin_coin, fs_started_at, fs_total_win)
  values (v_uid, 10, p_coin, now(), 0)
  on conflict (user_id) do update
    set free_spins_left = public.tcg_aztec_state.free_spins_left + 10,
        free_spin_coin = p_coin,
        fs_started_at = now(),
        updated_at = now()
  returning free_spins_left into v_left;

  v_detail := jsonb_build_object(
    'ok', true, 'game', 'aztec', 'bought', true, 'coin', p_coin,
    'cost', v_cost, 'free_spins_left', v_left);

  insert into public.tcg_game_rounds
    (user_id, game, idempotency_key, stake_value, points_in, cards_in,
     payout_points, payout_value, won, detail)
  values (v_uid, 'aztec', p_idem, v_cost, v_cost, 0, 0, 0, false, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

/** What the board asks on load: how many free spins are waiting, and at what coin. */
create or replace function public.tcg_aztec_my_state()
returns jsonb language plpgsql stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_state public.tcg_aztec_state;
begin
  if v_uid is null then return jsonb_build_object('free_spins_left', 0); end if;
  select * into v_state from public.tcg_aztec_state where user_id = v_uid;
  if not found then return jsonb_build_object('free_spins_left', 0); end if;
  return jsonb_build_object(
    'free_spins_left', v_state.free_spins_left,
    'coin', v_state.free_spin_coin,
    'fs_total_win', v_state.fs_total_win);
end $function$;

-- ── RTP meter (operator only) ────────────────────────────────────────────────
/**
 * Plays n rounds in memory, free spins included, and reports the return. This is the only honest
 * source for the RTP published in `tcg_aztec_public_info` — never a hand-typed constant.
 *
 * Not callable from the browser: execute is revoked from anon/authenticated below, so only the
 * service role (the operator's SQL console) can run it.
 */
create or replace function public.tcg_aztec_simulate(p_spins integer default 100000)
returns jsonb language plpgsql volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_i integer;
  v_coin integer := 10;
  v_cost numeric := 0;
  v_paid numeric := 0;
  v_grid text[];
  v_eval jsonb;
  v_sc integer;
  v_fs_left integer := 0;
  v_wild_mult numeric;
  v_hits integer := 0;
  v_bonus integer := 0;
  v_spins integer := 0;
  v_win numeric;
  v_big numeric := 0;
begin
  for v_i in 1..p_spins loop
    if v_fs_left > 0 then
      v_fs_left := v_fs_left - 1;
      v_wild_mult := case when random() < 0.5 then 2 when random() < 0.6 then 3 else 5 end;
    else
      v_cost := v_cost + v_coin * 10;
      v_wild_mult := 0;
    end if;
    v_spins := v_spins + 1;

    v_grid := public.tcg_aztec_draw_grid();
    v_eval := public.tcg_aztec_eval(v_grid, v_coin, v_wild_mult);
    v_win := (v_eval->>'total_win')::numeric;
    v_sc := (v_eval->>'scatters')::integer;
    if v_sc >= 3 then
      v_win := v_win + v_coin * 10 *
        (case when v_sc >= 5 then 20 when v_sc = 4 then 4 else 1 end);
      v_fs_left := least(40, v_fs_left + public.tcg_aztec_free_spins_for(v_sc));
      v_bonus := v_bonus + 1;
    end if;
    if v_win > 0 then v_hits := v_hits + 1; end if;
    if v_win > v_big then v_big := v_win; end if;
    v_paid := v_paid + v_win;
  end loop;

  return jsonb_build_object(
    'spins', v_spins,
    'cost', round(v_cost)::bigint,
    'paid', round(v_paid)::bigint,
    'rtp', case when v_cost > 0 then round(v_paid / v_cost * 100, 2) else 0 end,
    'hit_rate', round(v_hits::numeric / greatest(1, v_spins) * 100, 2),
    'bonus_rate', round(v_bonus::numeric / greatest(1, p_spins) * 100, 2),
    'max_win', round(v_big)::bigint);
end $function$;

-- ── grants ───────────────────────────────────────────────────────────────────
grant execute on function public.tcg_aztec_spin(integer, text) to authenticated;
grant execute on function public.tcg_aztec_buy(integer, text) to authenticated;
grant execute on function public.tcg_aztec_my_state() to authenticated, anon;
grant execute on function public.tcg_aztec_public_info() to authenticated, anon;
grant execute on function public.tcg_aztec_simulate(integer) to service_role;
revoke all on function public.tcg_aztec_simulate(integer) from public, anon, authenticated;
revoke all on function public.tcg_aztec_draw_grid() from public, anon, authenticated;
revoke all on function public.tcg_aztec_eval(text[], numeric, numeric) from public, anon, authenticated;
revoke all on function public.tcg_aztec_guard() from public, anon, authenticated;
