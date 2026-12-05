-- Round 80 — fortune shelf rebalance.
--
-- The first cut of the 13 extra games shipped paytables that were written by hand
-- on both sides and never checked against each other. Three of them returned far
-- over 100%:
--
--   * Mega Wheel   8 equal slices, Σ = 19.2 → 240% return
--   * Pachinko     9 equal pockets, Σ = 46.5 → 516% return
--   * Horse Racing uniform winner, #1 paid 8× → 200% return
--
-- and most of the others paid 71–93% while the React demo simulated a *different*
-- table, so a demo player and a real player never saw the same odds.
--
-- Every table below now lives in `src/lib/arcade-fortune.ts` as well, and
-- `tests/arcade-fortune.test.mjs` re-derives the return of each one and reads the
-- CASE arms out of this file. If a number moves on one side, that test fails.
-- All thirteen land at 96% ± 1% before the stake floor.
--
-- Function signatures are unchanged: `create or replace` keeps the existing
-- grants and the client payload keys are identical.

-- ---------------------------------------------------------------------------
-- Mega Wheel: 50 physical slices (1% jackpot, 38% blanks), 96.0% return.
-- `segment` is now 1–50 and the UI draws those 50 slices in this exact order.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_megawheel_play(
  p_points bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max_stake bigint;
  v_slice integer; v_mult numeric; v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('megawheel', 'megawheel_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':megawheel:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'megawheel' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;
  v_cfg := public.tcg_stake_config();
  v_min := (v_cfg->>'min_points')::bigint;
  v_max_stake := (v_cfg->>'megawheel_max_stake')::bigint;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'megawheel', p_idem);
  v_slice := public.tcg_rand_int(50);
  -- Slice → prize. Keep in step with MEGA_WHEEL_SLICES (tests compare them).
  v_mult := case v_slice
    when 1 then 0
    when 2 then 1
    when 3 then 0.5
    when 4 then 0
    when 5 then 1.5
    when 6 then 0
    when 7 then 1
    when 8 then 0.5
    when 9 then 2
    when 10 then 0
    when 11 then 0
    when 12 then 3
    when 13 then 1
    when 14 then 0.5
    when 15 then 0
    when 16 then 0
    when 17 then 1
    when 18 then 0.5
    when 19 then 1.5
    when 20 then 0
    when 21 then 0
    when 22 then 1
    when 23 then 0.5
    when 24 then 10
    when 25 then 5
    when 26 then 2
    when 27 then 0
    when 28 then 1
    when 29 then 0.5
    when 30 then 0
    when 31 then 0
    when 32 then 1.5
    when 33 then 1
    when 34 then 0.5
    when 35 then 0
    when 36 then 0
    when 37 then 3
    when 38 then 1
    when 39 then 0.5
    when 40 then 0
    when 41 then 0
    when 42 then 2
    when 43 then 1
    when 44 then 0.5
    when 45 then 0
    when 46 then 1.5
    when 47 then 0
    when 48 then 1
    when 49 then 0.5
    when 50 then 0
    else 0 end;
  v_payout := floor(p_points * v_mult);
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'megawheel', p_idem, 'megawheel x' || v_mult);
  end if;
  v_detail := jsonb_build_object('ok', true, 'game', 'megawheel', 'won', v_payout > 0,
    'stake_value', p_points, 'segment', v_slice, 'multiplier', v_mult, 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'megawheel', p_idem, p_points, p_points, 0, v_payout, v_payout, v_payout > 0, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;
  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- Coin Pusher: 10× 1%, 5× 4%, 2× 12%, 1× 42%, 0× 41% → 96%.
-- (was 71%: too mean for a cabinet that was already the plainest one)
-- ---------------------------------------------------------------------------
create or replace function public.tcg_coinpusher_play(
  p_points bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max_stake bigint;
  v_roll integer; v_mult numeric; v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('coinpusher', 'coinpusher_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':coinpusher:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'coinpusher' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;
  v_cfg := public.tcg_stake_config();
  v_min := (v_cfg->>'min_points')::bigint;
  v_max_stake := (v_cfg->>'coinpusher_max_stake')::bigint;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'coinpusher', p_idem);
  v_roll := public.tcg_rand_int(10000);
  v_mult := case
    when v_roll <= 100 then 10
    when v_roll <= 500 then 5
    when v_roll <= 1700 then 2
    when v_roll <= 5900 then 1
    else 0 end;
  v_payout := floor(p_points * v_mult);
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'coinpusher', p_idem, 'coinpusher x' || v_mult);
  end if;
  v_detail := jsonb_build_object('ok', true, 'game', 'coinpusher', 'won', v_payout > 0,
    'stake_value', p_points, 'multiplier', v_mult, 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'coinpusher', p_idem, p_points, p_points, 0, v_payout, v_payout, v_payout > 0, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;
  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- Pachinko: bell-shaped pocket weights out of 80 (edges 1/80 each, 10×).
-- Pocket multipliers 10, 2, 1, 0.8, 0.1, 0.8, 1, 2, 10 → 96.75%.
-- The client drops the ball into the pocket the server chose, so the maths and
-- the animation cannot disagree.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_pachinko_play(
  p_points bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max_stake bigint;
  v_roll integer; v_pocket integer; v_mult numeric; v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('pachinko', 'pachinko_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':pachinko:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'pachinko' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;
  v_cfg := public.tcg_stake_config();
  v_min := (v_cfg->>'min_points')::bigint;
  v_max_stake := (v_cfg->>'pachinko_max_stake')::bigint;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'pachinko', p_idem);
  v_roll := public.tcg_rand_int(80);
  v_pocket := case
    when v_roll <= 1 then 1
    when v_roll <= 4 then 2
    when v_roll <= 12 then 3
    when v_roll <= 29 then 4
    when v_roll <= 51 then 5
    when v_roll <= 68 then 6
    when v_roll <= 76 then 7
    when v_roll <= 79 then 8
    else 9 end;
  v_mult := case v_pocket
    when 1 then 10 when 2 then 2 when 3 then 1 when 4 then 0.8 when 5 then 0.1
    when 6 then 0.8 when 7 then 1 when 8 then 2 else 10 end;
  v_payout := floor(p_points * v_mult);
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'pachinko', p_idem, 'pachinko x' || v_mult);
  end if;
  v_detail := jsonb_build_object('ok', true, 'game', 'pachinko', 'won', v_payout > p_points,
    'stake_value', p_points, 'pocket', v_pocket, 'multiplier', v_mult, 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'pachinko', p_idem, p_points, p_points, 0, v_payout, v_payout, v_payout > p_points, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;
  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- Gold Miner: diamond 15× 1%, gold 4× 4%, silver 2× 12%, copper 1× 41%,
-- rock 0× 42% → 96% (was 80%).
-- ---------------------------------------------------------------------------
create or replace function public.tcg_goldminer_play(
  p_points bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max_stake bigint;
  v_roll integer; v_mult numeric; v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('goldminer', 'goldminer_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':goldminer:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'goldminer' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;
  v_cfg := public.tcg_stake_config();
  v_min := (v_cfg->>'min_points')::bigint;
  v_max_stake := (v_cfg->>'goldminer_max_stake')::bigint;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'goldminer', p_idem);
  v_roll := public.tcg_rand_int(10000);
  v_mult := case
    when v_roll <= 100 then 15
    when v_roll <= 500 then 4
    when v_roll <= 1700 then 2
    when v_roll <= 5800 then 1
    else 0 end;
  v_payout := floor(p_points * v_mult);
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'goldminer', p_idem, 'goldminer x' || v_mult);
  end if;
  v_detail := jsonb_build_object('ok', true, 'game', 'goldminer', 'won', v_payout > 0,
    'stake_value', p_points, 'multiplier', v_mult, 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'goldminer', p_idem, p_points, p_points, 0, v_payout, v_payout, v_payout > 0, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;
  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- Horse Racing: weighted winner (45/27/18/10) and odds that price that chance
-- (2.13× / 3.56× / 5.33× / 9.60×) → 95.9%. The old table gave the favourite 8×.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_horseracing_play(
  p_points bigint, p_pick integer, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max_stake bigint;
  v_roll integer; v_winner integer; v_mult numeric; v_won boolean; v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('horseracing', 'horseracing_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':horseracing:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'horseracing' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;
  v_cfg := public.tcg_stake_config();
  v_min := (v_cfg->>'min_points')::bigint;
  v_max_stake := (v_cfg->>'horseracing_max_stake')::bigint;
  if p_pick is null or p_pick < 1 or p_pick > 4 then raise exception 'INVALID_PICK' using errcode = '22023'; end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'horseracing', p_idem);
  v_roll := public.tcg_rand_int(100);
  v_winner := case
    when v_roll <= 45 then 1
    when v_roll <= 72 then 2
    when v_roll <= 90 then 3
    else 4 end;
  v_won := (v_winner = p_pick);
  v_mult := case v_winner when 1 then 2.13 when 2 then 3.56 when 3 then 5.33 else 9.6 end;
  v_payout := case when v_won then floor(p_points * v_mult) else 0 end;
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'horseracing', p_idem, 'horseracing x' || v_mult);
  end if;
  v_detail := jsonb_build_object('ok', true, 'game', 'horseracing', 'won', v_won,
    'stake_value', p_points, 'pick', p_pick, 'winner', v_winner,
    'multiplier', case when v_won then v_mult else 0 end, 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'horseracing', p_idem, p_points, p_points, 0, v_payout, v_payout, v_won, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;
  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- Rock Paper Scissors: a win pays 1.88× and a draw returns the whole stake
-- (1/3 × 1.88 + 1/3 × 1 = 96%). The old draw paid 0.95× while the demo panel
-- said "refunded".
-- ---------------------------------------------------------------------------
create or replace function public.tcg_rps_play(
  p_points bigint, p_pick text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max_stake bigint;
  v_dealer text; v_won boolean; v_draw boolean; v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('rps', 'rps_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':rps:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'rps' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;
  v_cfg := public.tcg_stake_config();
  v_min := (v_cfg->>'min_points')::bigint;
  v_max_stake := (v_cfg->>'rps_max_stake')::bigint;
  if p_pick is null or p_pick not in ('rock','paper','scissors') then raise exception 'INVALID_PICK' using errcode = '22023'; end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'rps', p_idem);
  v_dealer := (array['rock','paper','scissors'])[public.tcg_rand_int(3)];
  v_draw := (v_dealer = p_pick);
  v_won := (p_pick = 'rock' and v_dealer = 'scissors')
        or (p_pick = 'paper' and v_dealer = 'rock')
        or (p_pick = 'scissors' and v_dealer = 'paper');
  v_payout := case when v_won then floor(p_points * 1.88) when v_draw then p_points else 0 end;
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'rps', p_idem, 'rps ' || case when v_won then 'win' else 'draw' end);
  end if;
  v_detail := jsonb_build_object('ok', true, 'game', 'rps', 'won', v_won, 'draw', v_draw,
    'stake_value', p_points, 'pick', p_pick, 'dealer', v_dealer,
    'multiplier', case when v_won then 1.88 when v_draw then 1 else 0 end,
    'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'rps', p_idem, p_points, p_points, 0, v_payout, v_payout, v_won, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;
  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- Penalty: 48% on target, ×2.00 per goal → 96% per shot (was ×1.92 = 92%).
-- The trick (and the keeper's dive) is animated from the same draw.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_penalty_shoot(
  p_round_idem text, p_direction integer, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_row record; v_goals integer; v_mult numeric; v_scored boolean; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('penalty', 'penalty_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  select * into v_row from public.tcg_game_rounds
    where user_id = v_uid and game = 'penalty' and idempotency_key = p_round_idem for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if coalesce((v_row.detail->>'active')::boolean, false) is distinct from true then raise exception 'ROUND_CLOSED' using errcode = '22023'; end if;
  if p_direction is null or p_direction < 1 or p_direction > 5 then raise exception 'INVALID_DIRECTION' using errcode = '22023'; end if;
  v_goals := (v_row.detail->>'goals')::integer;
  -- 48% on target. There are five aim zones, so the keeper does not literally
  -- cover 1/5 — the shot quality is rolled, and the client dives the keeper to
  -- the called zone on a save and away from it on a goal so the replay is honest.
  v_scored := (public.tcg_rand_int(100) <= 48);
  if v_scored then
    v_goals := v_goals + 1;
    v_mult := power(2, v_goals);
    v_detail := v_row.detail || jsonb_build_object('goals', v_goals, 'multiplier', v_mult, 'active', true, 'last_scored', true);
    update public.tcg_game_rounds set detail = v_detail where user_id = v_uid and game = 'penalty' and idempotency_key = p_round_idem;
    return v_detail || jsonb_build_object('scored', true, 'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  else
    v_detail := v_row.detail || jsonb_build_object('active', false, 'last_scored', false);
    update public.tcg_game_rounds set detail = v_detail, won = false where user_id = v_uid and game = 'penalty' and idempotency_key = p_round_idem;
    return v_detail || jsonb_build_object('scored', false, 'payout_points', 0,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;
end $function$;

-- ---------------------------------------------------------------------------
-- Space Dodge: 23% hit, ×1.25 per dodge → 96.25% (was 27% hit = 91%).
-- ---------------------------------------------------------------------------
create or replace function public.tcg_spacedodge_step(
  p_round_idem text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_row record; v_dodges integer; v_mult numeric; v_hit boolean; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('spacedodge', 'spacedodge_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  select * into v_row from public.tcg_game_rounds
    where user_id = v_uid and game = 'spacedodge' and idempotency_key = p_round_idem for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if coalesce((v_row.detail->>'active')::boolean, false) is distinct from true then raise exception 'ROUND_CLOSED' using errcode = '22023'; end if;
  v_dodges := (v_row.detail->>'dodges')::integer;
  v_hit := (public.tcg_rand_int(100) > 77); -- 23% hit, 77% dodge
  if not v_hit then
    v_dodges := v_dodges + 1;
    v_mult := power(1.25, v_dodges);
    v_detail := v_row.detail || jsonb_build_object('dodges', v_dodges, 'multiplier', v_mult, 'active', true);
    update public.tcg_game_rounds set detail = v_detail where user_id = v_uid and game = 'spacedodge' and idempotency_key = p_round_idem;
    return v_detail || jsonb_build_object('hit', false, 'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  else
    v_detail := v_row.detail || jsonb_build_object('active', false);
    update public.tcg_game_rounds set detail = v_detail, won = false where user_id = v_uid and game = 'spacedodge' and idempotency_key = p_round_idem;
    return v_detail || jsonb_build_object('hit', true, 'payout_points', 0,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;
end $function$;

-- ---------------------------------------------------------------------------
-- Balloon: fair ladder with one edge in the opening rung.
--
-- The old game multiplied ×1.22 while the balloon only popped 8–10% of the
-- time, so pumping forever was worth infinity (a 12-pump run returned 5× the
-- stake on average). Now pump n pops with p(n) = 12%, 15% … 50% and a survived
-- pump divides the multiplier by (1 − p(n)), so survival × multiplier = 0.96 at
-- every rung and the ladder tops out near 80×.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_balloon_start(
  p_points bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max_stake bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('balloon', 'balloon_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':balloon:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'balloon' and idempotency_key = p_idem;
  if found then return v_detail || jsonb_build_object('replayed', true); end if;
  v_cfg := public.tcg_stake_config();
  v_min := (v_cfg->>'min_points')::bigint;
  v_max_stake := (v_cfg->>'balloon_max_stake')::bigint;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'balloon', p_idem);
  v_detail := jsonb_build_object('ok', true, 'game', 'balloon', 'stake_value', p_points,
    'pumps', 0, 'multiplier', 0.96, 'active', true);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'balloon', p_idem, p_points, p_points, 0, 0, 0, false, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;
  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

create or replace function public.tcg_balloon_pump(
  p_round_idem text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_row record; v_pumps integer; v_mult numeric; v_pop boolean; v_pop_bp integer; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('balloon', 'balloon_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  select * into v_row from public.tcg_game_rounds
    where user_id = v_uid and game = 'balloon' and idempotency_key = p_round_idem for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if coalesce((v_row.detail->>'active')::boolean, false) is distinct from true then raise exception 'ROUND_CLOSED' using errcode = '22023'; end if;
  v_pumps := (v_row.detail->>'pumps')::integer;
  v_mult := (v_row.detail->>'multiplier')::numeric;
  v_pumps := v_pumps + 1;
  -- Burst chance for the pump being attempted: 12%, 15%, 18%, 21%, 24%, 27%,
  -- 30%, 34%, 38%, 42%, 46%, 50%, then a flat 50% for any pump past the ladder.
  v_pop_bp := (array[1200,1500,1800,2100,2400,2700,3000,3400,3800,4200,4600,5000])[least(v_pumps, 12)];
  v_pop := (public.tcg_rand_int(10000) <= v_pop_bp);
  if not v_pop then
    v_mult := round(v_mult / (1 - v_pop_bp / 10000.0), 4);
    v_detail := v_row.detail || jsonb_build_object('pumps', v_pumps, 'multiplier', v_mult, 'active', true);
    update public.tcg_game_rounds set detail = v_detail where user_id = v_uid and game = 'balloon' and idempotency_key = p_round_idem;
    return v_detail || jsonb_build_object('popped', false, 'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  else
    v_detail := v_row.detail || jsonb_build_object('active', false);
    update public.tcg_game_rounds set detail = v_detail, won = false where user_id = v_uid and game = 'balloon' and idempotency_key = p_round_idem;
    return v_detail || jsonb_build_object('popped', true, 'payout_points', 0,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;
end $function$;

create or replace function public.tcg_balloon_cashout(
  p_round_idem text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_row record; v_mult numeric; v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('balloon', 'balloon_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  select * into v_row from public.tcg_game_rounds
    where user_id = v_uid and game = 'balloon' and idempotency_key = p_round_idem for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if coalesce((v_row.detail->>'active')::boolean, false) is distinct from true then raise exception 'ROUND_CLOSED' using errcode = '22023'; end if;
  if (v_row.detail->>'pumps')::integer < 1 then raise exception 'NO_PUMPS_YET' using errcode = '22023'; end if;
  v_mult := (v_row.detail->>'multiplier')::numeric;
  v_payout := floor(v_row.stake_value * v_mult);
  perform public.tcg_payout_points(v_uid, v_payout, 'balloon', p_idem, 'balloon cashout x' || v_mult);
  v_detail := v_row.detail || jsonb_build_object('active', false, 'payout_points', v_payout);
  update public.tcg_game_rounds set detail = v_detail, payout_points = v_payout, payout_value = v_payout, won = true
    where user_id = v_uid and game = 'balloon' and idempotency_key = p_round_idem;
  return v_detail || jsonb_build_object('balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;
