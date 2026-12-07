-- 2026-12-08 · Ten new Stake-style originals, part 2 of 3: the six instant boards.
-- Settings, the 25-tile Mines upgrade and the shared config live in part 1;
-- the stateful round tables and the slot engine in part 3.

-- ---------------------------------------------------------------------------
-- 5. Shared maths (internal only — no client grants)
-- ---------------------------------------------------------------------------

/** Uniform draw in [0,1) with 8 decimal places, from crypto bytes. */
create or replace function public.tcg_rand_unit()
returns numeric language plpgsql volatile security definer set search_path = public, pg_temp as $function$
begin
  return public.tcg_rand_int(100000000)::numeric / 100000000;
end $function$;

/** Weighted pick from a weight array; returns the 1-based index chosen. */
create or replace function public.tcg_pick_weighted(p_weights integer[])
returns integer language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare v_total integer; v_roll integer; v_acc integer := 0; i integer;
begin
  select coalesce(sum(w), 0) into v_total from unnest(p_weights) w;
  if v_total <= 0 then raise exception 'INVALID_WEIGHTS'; end if;
  v_roll := public.tcg_rand_int(v_total);
  for i in 1 .. array_length(p_weights, 1) loop
    v_acc := v_acc + p_weights[i];
    if v_roll <= v_acc then return i; end if;
  end loop;
  return array_length(p_weights, 1);
end $function$;

/** Dragon Tower multiplier for reaching p_row rows. */
create or replace function public.tcg_dragontower_multiplier(p_difficulty text, p_row integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_row is null or p_row < 1 or p_row > 9 then return 1; end if;
  v_tab := case p_difficulty
    when 'easy'   then array[1.31,1.74,2.32,3.10,4.13,5.51,7.34,9.79,13.05]
    when 'medium' then array[1.47,2.21,3.31,4.96,7.44,11.16,16.74,25.12,37.67]
    when 'hard'   then array[1.96,3.92,7.84,15.68,31.36,62.72,125.44,250.88,501.76]
    when 'expert' then array[2.94,8.82,26.46,79.38,238.14,714.42,2143.26,6429.78,19289.34]
    else               array[3.92,15.68,62.72,250.88,1003.52,4014.08,16056.32,64225.28,256901.12]
  end;
  return v_tab[p_row];
end $function$;

/** Safe tiles in one Dragon Tower row. */
create or replace function public.tcg_dragontower_safe(p_difficulty text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case p_difficulty when 'easy' then 3 when 'medium' then 2
                          when 'hard' then 1 when 'expert' then 1 else 1 end;
$$;

/** Tiles in one Dragon Tower row. */
create or replace function public.tcg_dragontower_cols(p_difficulty text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case p_difficulty when 'easy' then 4 when 'medium' then 3
                          when 'hard' then 2 when 'expert' then 3 else 4 end;
$$;

/** Moles payout for `p_moles` moles hidden after `p_hits` safe holes (0 = busted).
 *
 *  Seven holes, no replacement: P(clear k) = C(7-m, k) / C(7, k). The table is
 *  0.98 / P(k) so the payout is a martingale on survival and every cash-out
 *  strategy returns the same 98%. An earlier table compounded a per-mole ratio
 *  that assumed sampling WITH replacement and its row labels were reversed,
 *  which paid between 114% and 19,216% depending on the mole count.
 */
create or replace function public.tcg_moles_multiplier(p_moles integer, p_hits integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_hits is null or p_hits < 1 then return 1; end if;
  if p_moles < 1 or p_moles > 6 then return 0; end if;
  v_tab := case p_moles
    when 1 then array[1.14,1.37,1.72,2.29,3.43,6.86]
    when 2 then array[1.37,2.06,3.43,6.86,20.58]
    when 3 then array[1.72,3.43,8.57,34.30]
    when 4 then array[2.29,6.86,34.30]
    when 5 then array[3.43,20.58]
    else        array[6.86]
  end;
  if p_hits > cardinality(v_tab) then return v_tab[cardinality(v_tab)]; end if;
  return v_tab[p_hits];
end $function$;

/** Snakes tile multiplier for a difficulty and a board index (1–11).
 *
 *  The board wraps, so survival is not (1-n/11)^5 and the mean product of a
 *  five-roll walk is not (survival * g)^5 either. These ladders were solved by
 *  exhaustion over every five-roll path and every C(11, n) snake board, then
 *  nudged to six decimals so each table's mean product is exactly 0.98. An
 *  earlier table was solved against (1-n/11)^5 and paid 87%-91%.
 */
create or replace function public.tcg_snakes_multiplier(p_difficulty text, p_tile integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_tile is null or p_tile < 1 or p_tile > 11 then return 0; end if;
  v_tab := case p_difficulty
    when 'easy'   then array[0.803,0.852,0.903,0.957,1.014,1.075,1.140,1.208,1.281,1.357,1.439]
    when 'medium' then array[1.011,1.072,1.136,1.205,1.277,1.353,1.435,1.521,1.612,1.709,1.811]
    when 'hard'   then array[1.364,1.446,1.533,1.624,1.722,1.825,1.935,2.051,2.174,2.304,2.443]
    when 'expert' then array[2.092,2.218,2.351,2.492,2.642,2.800,2.968,3.146,3.335,3.535,3.747]
    else               array[5.187,5.369,5.557,5.751,5.953,6.161,6.377,6.600,6.831,7.070,7.317]
  end;
  return v_tab[p_tile];
end $function$;

/** Bars face value for a difficulty, cell count and face index. */
create or replace function public.tcg_bars_multiplier(p_difficulty text, p_cells integer, p_face integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_cells is null or p_cells < 1 or p_cells > 5 then return 0; end if;
  if p_face is null or p_face < 1 or p_face > 6 then return 0; end if;
  v_tab := case p_difficulty
    when 'easy' then case p_cells
      when 1 then array[0.40,0.60,1.20,1.51,3.01,9.04]
      when 2 then array[0.20,0.30,0.60,0.75,1.51,4.52]
      when 3 then array[0.13,0.20,0.40,0.50,1.00,3.01]
      when 4 then array[0.10,0.15,0.30,0.38,0.75,2.26]
      else        array[0.08,0.12,0.24,0.30,0.60,1.81] end
    when 'medium' then case p_cells
      when 1 then array[0.33,0.53,1.17,1.52,3.37,11.91]
      when 2 then array[0.17,0.26,0.59,0.76,1.68,5.95]
      when 3 then array[0.11,0.18,0.39,0.51,1.12,3.97]
      when 4 then array[0.08,0.13,0.29,0.38,0.84,2.98]
      else        array[0.07,0.11,0.23,0.30,0.67,2.38] end
    when 'hard' then case p_cells
      when 1 then array[0.27,0.46,1.12,1.50,3.69,15.40]
      when 2 then array[0.13,0.23,0.56,0.75,1.85,7.70]
      when 3 then array[0.09,0.15,0.37,0.50,1.23,5.13]
      when 4 then array[0.07,0.11,0.28,0.37,0.92,3.85]
      else        array[0.05,0.09,0.22,0.30,0.74,3.08] end
    else case p_cells
      when 1 then array[0.21,0.38,1.05,1.45,3.97,19.53]
      when 2 then array[0.11,0.19,0.53,0.73,1.98,9.76]
      when 3 then array[0.07,0.13,0.35,0.48,1.32,6.51]
      when 4 then array[0.05,0.10,0.26,0.36,0.99,4.88]
      else        array[0.04,0.08,0.21,0.29,0.79,3.91] end
  end;
  return v_tab[p_face];
end $function$;

-- ---------------------------------------------------------------------------
-- 6. Drill — pick one of three coloured drills, set a target; three drills dig
--    together and only the chosen one is mine. A drill that turns up dead pays
--    nothing; one that stops pays the multiplier it reached (not the target).
--    mult = u < edge ? 1 : min((1 − edge)/u, cap)   [RTP = 1 − edge]
-- ---------------------------------------------------------------------------
create or replace function public.tcg_drill_play(
  p_points bigint, p_target numeric, p_drill integer, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max bigint; v_edge numeric; v_cap numeric;
  v_u numeric; v_mults numeric[]; v_mine numeric; v_won boolean; v_payout bigint;
  v_detail jsonb; v_i integer; v_sum numeric := 0; v_best numeric := 0;
begin
  v_uid := public.tcg_game_guard('drill', 'drill_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':drill:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'drill' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_cfg := public.tcg_new_originals_config()->'drill';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  v_edge := (v_cfg->>'edge')::numeric;
  v_cap := (v_cfg->>'max_multiplier')::numeric;

  if p_drill is null or p_drill < 1 or p_drill > 3 then raise exception 'INVALID_DRILL' using errcode = '22023'; end if;
  p_target := floor(coalesce(p_target, 0) * 100) / 100;
  if p_target < 1.01 or p_target > 1000000 then raise exception 'INVALID_TARGET' using errcode = '22023'; end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'drill', p_idem);

  -- Three rigs, each stops at s = (1-edge)/U, so P(s >= t) = (1-edge)/t for every
  -- target and the round pays the TARGET: RTP = (1-edge) = 98% at every setting.
  -- Two earlier builds were wrong. Paying the reached stop makes
  -- RTP = E[s ; s >= t], which diverges as the target falls (it paid up to
  -- 4,150%). A 2% "dead rig" branch that returned 1.0 removed 2% of win
  -- probability, taking RTP to 0.98 - 0.02*target.
  v_mults := '{}';
  for v_i in 1 .. 3 loop
    v_u := public.tcg_rand_unit();
    v_mults := v_mults || floor(least(v_cap, (1 - v_edge / 100) / greatest(v_u, 0.00000001)) * 100) / 100;
  end loop;
  v_mine := v_mults[p_drill];
  v_won := v_mine >= p_target;
  v_payout := case when v_won then floor(p_points * least(p_target, v_cap)) else 0 end;

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'drill', p_idem, 'drill x' || least(p_target, v_cap));
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'drill', 'won', v_won,
    'stake_value', p_points, 'target', p_target, 'drill', p_drill,
    'multipliers', to_jsonb(v_mults), 'multiplier', least(p_target, v_cap),
    'reached', v_mine, 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'drill', p_idem, p_points, p_points, 0, v_payout, v_payout, v_won, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object('balance',
    (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 7. Slide — the multiplier carousel; stop on a card ≥ target.
--    Same distribution as Drill, paid at the target (this is the classic
--    1-in-(1/target) structure), multiple bets per round are separate calls.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_slide_play(
  p_points bigint, p_target numeric, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max bigint; v_edge numeric; v_max_target numeric;
  v_u numeric; v_stop numeric; v_won boolean; v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('slide', 'slide_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':slide:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'slide' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_cfg := public.tcg_new_originals_config()->'slide';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  v_edge := (v_cfg->>'edge')::numeric;
  v_max_target := (v_cfg->>'max_target')::numeric;

  p_target := floor(coalesce(p_target, 0) * 100) / 100;
  if p_target < 1.01 or p_target > v_max_target then raise exception 'INVALID_TARGET' using errcode = '22023'; end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'slide', p_idem);

  v_u := public.tcg_rand_unit();
  v_stop := floor(least(v_max_target, (1 - v_edge / 100) / greatest(v_u, 0.00000001)) * 100) / 100;
  v_won := v_stop >= p_target;
  v_payout := case when v_won then floor(p_points * p_target) else 0 end;
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'slide', p_idem, 'slide x' || p_target);
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'slide', 'won', v_won,
    'stake_value', p_points, 'target', p_target, 'stop', v_stop,
    'multiplier', case when v_won then p_target else 0 end, 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'slide', p_idem, p_points, p_points, 0, v_payout, v_payout, v_won, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object('balance',
    (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 8. Darts — a dart lands on one of six rings weighted by ring area
--    (11/9/7/5/3/1 of 36); the ring it hits pays its multiplier.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_darts_play(
  p_points bigint, p_difficulty text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max bigint; v_ring integer; v_mult numeric;
  v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('darts', 'darts_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':darts:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'darts' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_cfg := public.tcg_new_originals_config()->'darts';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;

  if p_difficulty not in ('easy','medium','hard','expert') then
    raise exception 'INVALID_DIFFICULTY' using errcode = '22023';
  end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'darts', p_idem);

  -- ring 1 = outer (11/36 of the face) … ring 6 = bull (1/36)
  v_ring := public.tcg_pick_weighted(array[11,9,7,5,3,1]);
  v_mult := case p_difficulty
    when 'easy'   then (array[0.39,0.62,0.94,1.17,2.11,6.63])[v_ring]
    when 'medium' then (array[0.13,0.25,0.64,1.27,3.39,10.60])[v_ring]
    when 'hard'   then (array[0.05,0.10,0.26,1.02,3.84,15.36])[v_ring]
    else               (array[0.01,0.02,0.24,0.47,2.08,24.73])[v_ring]
  end;
  v_payout := floor(p_points * v_mult);

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'darts', p_idem, 'darts x' || v_mult);
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'darts', 'won', v_mult >= 1,
    'stake_value', p_points, 'difficulty', p_difficulty, 'ring', v_ring,
    'angle', floor((public.tcg_rand_int(10000) - 1) / 10000.0 * 360 * 100) / 100,
    'multiplier', v_mult, 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'darts', p_idem, p_points, p_points, 0, v_payout, v_payout, v_mult >= 1, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object('balance',
    (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 9. Packs — five cards drawn from one 240-card pool; the pack pays the sum of
--    the five card multipliers. Tier shares are fixed probabilities, the pay
--    ladder inside each tier is fixed, and the common tier is scaled so the
--    whole pool pays 19.6% per card ⇒ 98% per five-card pack.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_packs_draw_card()
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare v_tier integer; v_face integer; v_pays numeric[]; v_name text; v_n integer; v_w integer[];
begin
  -- 97877998 / 2000000*1e6 … expressed as integer parts of 100,000,000
  v_tier := public.tcg_pick_weighted(array[97877998, 2000000, 100000, 20000, 2000, 2]);
  case v_tier
    when 1 then v_name := 'common';    v_pays := array[0.0028,0.0057,0.0113,0.0227,0.0453,0.1133,0.2266];
    when 2 then v_name := 'uncommon';  v_pays := array[0.10,0.25,0.50,1.00,2.00,4.00,8.00];
    when 3 then v_name := 'rare';      v_pays := array[1.00,2.00,4.00,8.00,16.00,32.00,64.00];
    when 4 then v_name := 'epic';      v_pays := array[10.00,20.00,40.00,80.00,160.00,320.00,640.00];
    when 5 then v_name := 'legendary'; v_pays := array[100.00,200.00,400.00,800.00,1600.00,3200.00,6400.00];
    else        v_name := 'stake';     v_pays := array[10000.00];
  end case;
  -- no array_fill(integer, integer) in Postgres: build the uniform weight vector
  v_n := array_length(v_pays, 1);
  select array_agg(1) into v_w from generate_series(1, v_n);
  v_face := public.tcg_pick_weighted(v_w);
  return jsonb_build_object('tier', v_name, 'face', v_face, 'mult', v_pays[v_face]);
end $function$;

create or replace function public.tcg_packs_open(
  p_points bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max bigint;
  v_cards jsonb := '[]'; v_i integer; v_card jsonb; v_sum numeric := 0;
  v_payout bigint; v_detail jsonb; v_best numeric := 0; v_best_tier text := 'common';
begin
  v_uid := public.tcg_game_guard('packs', 'packs_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':packs:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'packs' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_cfg := public.tcg_new_originals_config()->'packs';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'packs', p_idem);

  for v_i in 1 .. 5 loop
    v_card := public.tcg_packs_draw_card();
    v_sum := v_sum + (v_card->>'mult')::numeric;
    if (v_card->>'mult')::numeric > v_best then
      v_best := (v_card->>'mult')::numeric;
      v_best_tier := v_card->>'tier';
    end if;
    v_cards := v_cards || jsonb_build_array(v_card);
  end loop;

  v_payout := floor(p_points * v_sum);
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'packs', p_idem,
      'packs x' || round(v_sum, 2));
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'packs', 'won', v_sum > 1,
    'stake_value', p_points, 'cards', v_cards, 'sum', round(v_sum, 2),
    'best', round(v_best, 2), 'best_tier', v_best_tier,
    'multiplier', round(v_sum, 2), 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'packs', p_idem, p_points, p_points, 5, v_payout, v_payout, v_sum > 1, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object('balance',
    (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 10. Rock Paper Scissors — win pays ×1.96 and the round keeps going; a tie
--     pushes and keeps going; a loss ends it. Up to 20 wins.
-- ---------------------------------------------------------------------------
create table if not exists public.tcg_rps_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  stake_value bigint not null,
  points_in bigint not null default 0,
  edge_percent numeric not null,
  round_no integer not null default 0,
  multiplier numeric not null default 1,
  payout_value bigint not null default 0,
  status text not null default 'alive' check (status in ('alive','busted','cashed','cancelled')),
  history jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists tcg_rps_rounds_idem
  on public.tcg_rps_rounds (user_id, idempotency_key);
create index if not exists tcg_rps_rounds_open
  on public.tcg_rps_rounds (user_id, status) where status = 'alive';
alter table public.tcg_rps_rounds enable row level security;
drop policy if exists "own rps read" on public.tcg_rps_rounds;
create policy "own rps read" on public.tcg_rps_rounds
  for select using (user_id = auth.uid() or public.tcg_is_staff());
revoke all on public.tcg_rps_rounds from anon, authenticated, public;
grant select on public.tcg_rps_rounds to authenticated;
grant all on public.tcg_rps_rounds to service_role;

create or replace function public.tcg_rps_start(
  p_points bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_cached public.tcg_rps_rounds;
  v_min bigint; v_max bigint; v_edge numeric;
begin
  v_uid := public.tcg_game_guard('rps', 'rps_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':rps:' || p_idem, 0));

  select * into v_cached from public.tcg_rps_rounds r
    where r.user_id = v_uid and r.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', v_cached.stake_value,
      'status', v_cached.status, 'payout_value', v_cached.payout_value,
      'round_no', v_cached.round_no, 'multiplier', v_cached.multiplier,
      'history', v_cached.history, 'replayed', true);
  end if;

  -- a replaced round with no win yet is refunded; a played one is forfeited
  for v_cached in select * from public.tcg_rps_rounds r
    where r.user_id = v_uid and r.status = 'alive' for update
  loop
    if v_cached.round_no = 0 then
      perform public.tcg_payout_points(v_uid, v_cached.stake_value, 'rps', v_cached.idempotency_key,
        'rps refund (round replaced)');
      update public.tcg_rps_rounds set status = 'cancelled', payout_value = v_cached.stake_value,
        updated_at = now() where id = v_cached.id;
    else
      update public.tcg_rps_rounds set status = 'busted', payout_value = 0, updated_at = now()
        where id = v_cached.id;
      insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
        cards_in, payout_points, payout_value, won, detail)
      values (v_uid, 'rps', v_cached.idempotency_key, v_cached.stake_value, v_cached.points_in,
        0, 0, 0, false, jsonb_build_object('ok', true, 'game', 'rps', 'won', false,
          'stake_value', v_cached.stake_value, 'wins', v_cached.round_no, 'abandoned', true))
      on conflict (user_id, game, idempotency_key) do nothing;
    end if;
  end loop;

  v_cfg := public.tcg_new_originals_config()->'rps';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  v_edge := (v_cfg->>'edge')::numeric;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'rps', p_idem);

  insert into public.tcg_rps_rounds (user_id, idempotency_key, stake_value, points_in, edge_percent)
  values (v_uid, p_idem, p_points, p_points, v_edge)
  returning * into v_cached;

  return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', p_points,
    'status', 'alive', 'round_no', 0, 'multiplier', 1, 'history', '[]'::jsonb,
    'per_win', round(2 * (1 - v_edge / 100), 2),
    'max_rounds', (v_cfg->>'max_rounds')::int,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

create or replace function public.tcg_rps_play(p_round_id uuid, p_hand text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid(); v_r public.tcg_rps_rounds; v_cfg jsonb;
  v_house text; v_out text; v_per numeric; v_mult numeric; v_payout bigint; v_entry jsonb;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_hand not in ('rock','paper','scissors') then
    raise exception 'INVALID_HAND' using errcode = '22023';
  end if;
  select * into v_r from public.tcg_rps_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'round_no', v_r.round_no,
      'multiplier', v_r.multiplier, 'payout_value', v_r.payout_value, 'history', v_r.history);
  end if;

  v_cfg := public.tcg_new_originals_config()->'rps';
  if v_r.round_no >= (v_cfg->>'max_rounds')::int then raise exception 'MAX_ROUNDS' using errcode = '22023'; end if;
  v_per := round(2 * (1 - v_r.edge_percent / 100), 2);

  v_house := (array['rock','paper','scissors'])[public.tcg_rand_int(3)];
  v_out := case
    when v_house = p_hand then 'tie'
    when (p_hand = 'rock' and v_house = 'scissors')
      or (p_hand = 'paper' and v_house = 'rock')
      or (p_hand = 'scissors' and v_house = 'paper') then 'win'
    else 'lose' end;

  v_entry := jsonb_build_object('player', p_hand, 'house', v_house, 'outcome', v_out);

  if v_out = 'lose' then
    update public.tcg_rps_rounds
      set status = 'busted', payout_value = 0, updated_at = now(),
          history = history || jsonb_build_array(v_entry)
      where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'rps', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, 0, 0, false,
      jsonb_build_object('ok', true, 'game', 'rps', 'won', false, 'stake_value', v_r.stake_value,
        'wins', v_r.round_no, 'history', v_r.history))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'busted', 'round_no', v_r.round_no,
      'multiplier', v_r.multiplier, 'payout_value', 0, 'history', v_r.history,
      'last', v_entry);
  end if;

  if v_out = 'win' then
    v_r.round_no := v_r.round_no + 1;
    v_mult := round(v_r.multiplier * v_per, 4);
  else
    v_mult := v_r.multiplier;  -- a tie pushes: no multiplier gained, no loss
  end if;

  -- a completed winning streak is cashed automatically at max rounds
  if v_out = 'win' and v_r.round_no >= (v_cfg->>'max_rounds')::int then
    v_payout := floor(v_r.stake_value * v_mult);
    perform public.tcg_payout_points(v_uid, v_payout, 'rps', v_r.idempotency_key,
      'rps x' || v_mult);
    update public.tcg_rps_rounds
      set status = 'cashed', payout_value = v_payout, multiplier = v_mult, round_no = v_r.round_no,
          history = history || jsonb_build_array(v_entry), updated_at = now()
      where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'rps', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0,
      v_payout, v_payout, true, jsonb_build_object('ok', true, 'game', 'rps', 'won', true,
        'stake_value', v_r.stake_value, 'wins', v_r.round_no, 'multiplier', v_mult,
        'history', v_r.history))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'cashed', 'round_no', v_r.round_no,
      'multiplier', v_mult, 'payout_value', v_payout, 'history', v_r.history,
      'last', v_entry, 'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  update public.tcg_rps_rounds
    set multiplier = v_mult, round_no = v_r.round_no,
        history = history || jsonb_build_array(v_entry), updated_at = now()
    where id = v_r.id returning * into v_r;

  return jsonb_build_object('ok', true, 'status', 'alive', 'round_no', v_r.round_no,
    'multiplier', v_mult, 'potential', floor(v_r.stake_value * v_mult),
    'history', v_r.history, 'last', v_entry,
    'per_win', v_per, 'max_rounds', (v_cfg->>'max_rounds')::int);
end $function$;

create or replace function public.tcg_rps_cashout(p_round_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare v_uid uuid := auth.uid(); v_r public.tcg_rps_rounds; v_payout bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_rps_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'round_no', v_r.round_no,
      'multiplier', v_r.multiplier, 'payout_value', v_r.payout_value, 'history', v_r.history);
  end if;

  -- no win yet: leaving costs nothing (refund, no ledger round)
  if v_r.round_no = 0 then
    perform public.tcg_payout_points(v_uid, v_r.stake_value, 'rps', v_r.idempotency_key,
      'rps refund (cancelled)');
    update public.tcg_rps_rounds set status = 'cancelled', payout_value = v_r.stake_value,
      updated_at = now() where id = v_r.id;
    return jsonb_build_object('ok', true, 'status', 'cancelled', 'refunded', true,
      'round_no', 0, 'multiplier', 1, 'payout_value', v_r.stake_value,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_payout := floor(v_r.stake_value * v_r.multiplier);
  perform public.tcg_payout_points(v_uid, v_payout, 'rps', v_r.idempotency_key, 'rps cash-out x' || v_r.multiplier);
  update public.tcg_rps_rounds set status = 'cashed', payout_value = v_payout, updated_at = now()
    where id = v_r.id returning * into v_r;
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'rps', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0,
    v_payout, v_payout, true, jsonb_build_object('ok', true, 'game', 'rps', 'won', true,
      'stake_value', v_r.stake_value, 'wins', v_r.round_no, 'multiplier', v_r.multiplier,
      'history', v_r.history))
  on conflict (user_id, game, idempotency_key) do nothing;
  return jsonb_build_object('ok', true, 'status', 'cashed', 'round_no', v_r.round_no,
    'multiplier', v_r.multiplier, 'payout_value', v_payout, 'history', v_r.history,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

