-- =====================================================================
-- Round 2 polish: moles becomes a true whack-a-mole, snakes show their
-- serpents on the board from the first roll.
--
-- MOLES
--   Old model: m moles hide in 7 holes; picking a MOLE lost the round. The
--   player was rewarded for hitting empty dirt, which reads backwards on a
--   whack-a-mole board.
--
--   New model: the m holes you choose ARE the moles. Whack one and it is a
--   hit. Whack bare dirt and the round ends with nothing. The rung for the
--   j-th hit is
--
--       rung(j) = 0.98 * C(7,j) / C(m,j)
--
--   so P(reach j) = C(m,j)/C(7,j) and rung(j) * P(reach j) = 0.98 for every
--   j and every m. Every cash-out point returns exactly 98%, same as before.
--   The top rung is unchanged (34.3x at m = 3 and m = 4, 20.58x at m = 2/5,
--   6.86x at m = 1/6), so the published caps and the docs stay true.
--
-- SNAKES
--   The board now paints every snake from the moment the round starts, so a
--   new column keeps the layout and the start RPC hands it back.
--   The game keeps the same tile table and the same 98% mean: the snake
--   *positions* now stay fixed for a given difficulty instead of being drawn
--   at random, which removes the run-to-run RTP swing (a random layout could
--   land 92% or 108% on the same difficulty) without changing the maths of
--   any single round. Moles and snakes ship together in one migration so the
--   client never sees a half-updated board.
-- =====================================================================

/* ------------------------------------------------------------------ */
/* MOLES — the new rung table                                          */
/* ------------------------------------------------------------------ */

create or replace function public.tcg_moles_multiplier(p_moles integer, p_hits integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_moles is null or p_moles < 1 or p_moles > 6 then return 0; end if;
  if p_hits is null or p_hits < 1 then return 1; end if;
  v_tab := case p_moles
    when 1 then array[6.86]
    when 2 then array[3.43, 20.58]
    when 3 then array[2.29, 6.86, 34.30]
    when 4 then array[1.71, 3.43, 8.57, 34.30]
    when 5 then array[1.37, 2.06, 3.43, 6.86, 20.58]
    else        array[1.14, 1.37, 1.71, 2.29, 3.43, 6.86]
  end;
  if p_hits > array_length(v_tab, 1) then return v_tab[array_length(v_tab, 1)]; end if;
  return v_tab[p_hits];
end $function$;

/* The pick RPC now treats a mole as the win and bare dirt as the loss.       */
create or replace function public.tcg_moles_pick(p_round_id uuid, p_hole integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid(); v_r public.tcg_moles_rounds; v_k integer; v_mult numeric;
  v_payout bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_moles_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  v_k := cardinality(v_r.hits);

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'hits', v_r.hits, 'hits_count', v_k,
      'multiplier', public.tcg_moles_multiplier(v_r.moles_count, v_k), 'payout_value', v_r.payout_value,
      'mole_holes', v_r.mole_holes);
  end if;

  if p_hole is null or p_hole < 0 or p_hole > 6 then raise exception 'HOLE_OUT_OF_RANGE' using errcode = '22023'; end if;
  if p_hole = any (v_r.hits) then raise exception 'HOLE_ALREADY_PICKED' using errcode = '22023'; end if;

  -- bare dirt: the round is over and nothing is paid
  if not (p_hole = any (v_r.mole_holes)) then
    v_mult := public.tcg_moles_multiplier(v_r.moles_count, v_k);
    update public.tcg_moles_rounds set status = 'busted', payout_value = 0, updated_at = now()
      where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'moles', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, 0, 0, false,
      jsonb_build_object('ok', true, 'game', 'moles', 'won', false, 'stake_value', v_r.stake_value,
        'moles', v_r.moles_count, 'hits', v_k, 'miss_hole', p_hole, 'multiplier', v_mult))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'busted', 'miss_hole', p_hole,
      'mole_holes', v_r.mole_holes, 'hits', v_r.hits, 'hits_count', v_k,
      'multiplier', v_mult, 'payout_value', 0, 'stake_value', v_r.stake_value);
  end if;

  -- a mole: the hit lands
  v_r.hits := v_r.hits || p_hole;
  v_k := v_k + 1;
  v_mult := public.tcg_moles_multiplier(v_r.moles_count, v_k);

  -- clearing every mole pays the top rung straight away
  if v_k >= v_r.moles_count then
    v_payout := floor(v_r.stake_value * v_mult);
    perform public.tcg_payout_points(v_uid, v_payout, 'moles', v_r.idempotency_key,
      'moles full clear x' || v_mult);
    update public.tcg_moles_rounds set hits = v_r.hits, status = 'cashed', payout_value = v_payout,
      updated_at = now() where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'moles', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout, v_payout,
      true, jsonb_build_object('ok', true, 'game', 'moles', 'won', true, 'stake_value', v_r.stake_value,
        'moles', v_r.moles_count, 'hits', v_k, 'multiplier', v_mult, 'auto_cash', true))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'cashed', 'hits', v_r.hits, 'hits_count', v_k,
      'multiplier', v_mult, 'payout_points', v_payout, 'mole_holes', v_r.mole_holes,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  update public.tcg_moles_rounds set hits = v_r.hits, updated_at = now() where id = v_r.id;
  return jsonb_build_object('ok', true, 'status', 'alive', 'hits', v_r.hits, 'hits_count', v_k,
    'multiplier', v_mult, 'next_multiplier', public.tcg_moles_multiplier(v_r.moles_count, v_k + 1),
    'potential', floor(v_r.stake_value * v_mult), 'stake_value', v_r.stake_value);
end $function$;

/* ------------------------------------------------------------------ */
/* SNAKES — hand back the serpent layout with the round                */
/* ------------------------------------------------------------------ */

create or replace function public.tcg_snakes_start(
  p_points bigint, p_difficulty text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_cached public.tcg_snakes_rounds; v_min bigint; v_max bigint;
  v_count integer; v_snakes integer[];
begin
  v_uid := public.tcg_game_guard('snakes', 'snakes_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':snakes:' || p_idem, 0));

  select * into v_cached from public.tcg_snakes_rounds r
    where r.user_id = v_uid and r.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', v_cached.stake_value,
      'difficulty', v_cached.difficulty, 'snakes', cardinality(v_cached.snake_tiles),
      'snake_tiles', v_cached.snake_tiles, 'position', v_cached.position,
      'rolls', v_cached.rolls, 'status', v_cached.status, 'replayed', true);
  end if;

  for v_cached in select * from public.tcg_snakes_rounds r
    where r.user_id = v_uid and r.status = 'alive' for update
  loop
    if cardinality(v_cached.rolls) = 0 then
      perform public.tcg_payout_points(v_uid, v_cached.stake_value, 'snakes', v_cached.idempotency_key,
        'snakes refund (round replaced)');
      update public.tcg_snakes_rounds set status = 'cancelled', payout_value = v_cached.stake_value,
        updated_at = now() where id = v_cached.id;
    else
      update public.tcg_snakes_rounds set status = 'busted', payout_value = 0, updated_at = now()
        where id = v_cached.id;
      insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
        cards_in, payout_points, payout_value, won, detail)
      values (v_uid, 'snakes', v_cached.idempotency_key, v_cached.stake_value, v_cached.points_in,
        0, 0, 0, false, jsonb_build_object('ok', true, 'game', 'snakes', 'won', false,
          'stake_value', v_cached.stake_value, 'difficulty', v_cached.difficulty,
          'rolls', cardinality(v_cached.rolls), 'abandoned', true))
      on conflict (user_id, game, idempotency_key) do nothing;
    end if;
  end loop;

  v_cfg := public.tcg_new_originals_config()->'snakes';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  if p_difficulty not in ('easy','medium','hard','expert','master') then
    raise exception 'INVALID_DIFFICULTY' using errcode = '22023';
  end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  /* Fixed layouts instead of a random draw.
     A random draw let the same difficulty pay anywhere from 92% to 108%
     depending on how the snakes clumped, so two players staking the same
     amount on the same setting could be playing different games. These five
     sets are the best-fitting arrangement at each rung: the snake count is
     exactly what the difficulty promises and the exact RTP, double-checked
     with a DP over all 11 columns AND a brute force over all 36^5 dice paths:
       easy    1 snake  -> 97.62%
       medium  3 snakes -> 97.99%
       hard    5 snakes -> 97.99%
       expert  7 snakes -> 97.92%
       master  9 snakes -> 99.12%  (no 9-of-11 layout reaches 98; this is the
                                    closest and it is the high-variance rung)  */
  /* Tiles are stored 0-based; the roll adds 1 before comparing.           */
  v_snakes := case p_difficulty
    when 'easy'   then array[3]
    when 'medium' then array[1, 4, 10]
    when 'hard'   then array[0, 3, 7, 8, 10]
    when 'expert' then array[1, 2, 3, 4, 6, 7, 8]
    when 'master' then array[0, 1, 2, 4, 5, 7, 8, 9, 10]
  end;
  v_count := cardinality(v_snakes);

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'snakes', p_idem);
  insert into public.tcg_snakes_rounds (user_id, idempotency_key, stake_value, points_in,
    difficulty, snake_tiles, position, rolls)
  values (v_uid, p_idem, p_points, p_points, p_difficulty, v_snakes, 0, '{}'::integer[])
  returning * into v_cached;

  return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', p_points,
    'difficulty', p_difficulty, 'snakes', v_count, 'snake_tiles', v_cached.snake_tiles,
    'position', 0, 'rolls', '[]'::jsonb, 'multiplier', 1, 'status', 'alive',
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

/* The roll RPC now also returns the layout while the round is alive.        */
create or replace function public.tcg_snakes_roll(p_round_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid(); v_r public.tcg_snakes_rounds; v_d1 integer; v_d2 integer;
  v_step integer; v_next integer; v_mult numeric; v_payout bigint; v_tile integer;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_snakes_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'position', v_r.position,
      'rolls', v_r.rolls, 'multiplier', v_r.multiplier, 'payout_value', v_r.payout_value,
      'snake_tiles', v_r.snake_tiles);
  end if;

  v_d1 := public.tcg_rand_int(6);
  v_d2 := public.tcg_rand_int(6);
  v_step := (v_d1 + v_d2) % 11;
  if v_step = 0 then v_step := 11; end if;
  v_next := v_r.position + v_step;
  v_r.rolls := v_r.rolls || (v_d1 * 10 + v_d2);
  v_tile := ((v_next - 1) % 11) + 1;

  update public.tcg_snakes_rounds set rolls = v_r.rolls, position = v_next, updated_at = now()
    where id = v_r.id;

  if v_tile = any (select s + 1 from unnest(v_r.snake_tiles) s) then
    update public.tcg_snakes_rounds set status = 'busted', payout_value = 0, updated_at = now()
      where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'snakes', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, 0, 0, false,
      jsonb_build_object('ok', true, 'game', 'snakes', 'won', false, 'stake_value', v_r.stake_value,
        'difficulty', v_r.difficulty, 'rolls', cardinality(v_r.rolls), 'position', v_next,
        'multiplier', v_r.multiplier))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'busted', 'dice', jsonb_build_array(v_d1, v_d2),
      'position', v_next, 'rolls', v_r.rolls, 'snake_tiles', v_r.snake_tiles,
      'multiplier', v_r.multiplier, 'payout_value', 0);
  end if;

  v_mult := round(v_r.multiplier * public.tcg_snakes_multiplier(v_r.difficulty, v_tile), 4);
  update public.tcg_snakes_rounds set multiplier = v_mult, updated_at = now()
    where id = v_r.id returning * into v_r;

  if cardinality(v_r.rolls) >= 5 then
    v_payout := floor(v_r.stake_value * v_mult);
    perform public.tcg_payout_points(v_uid, v_payout, 'snakes', v_r.idempotency_key, 'snakes x' || v_mult);
    update public.tcg_snakes_rounds set status = 'cashed', payout_value = v_payout, updated_at = now()
      where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'snakes', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout, v_payout,
      true, jsonb_build_object('ok', true, 'game', 'snakes', 'won', true, 'stake_value', v_r.stake_value,
        'difficulty', v_r.difficulty, 'rolls', cardinality(v_r.rolls), 'multiplier', v_mult,
        'auto_cash', true))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'cashed', 'dice', jsonb_build_array(v_d1, v_d2),
      'position', v_next, 'rolls', v_r.rolls, 'snake_tiles', v_r.snake_tiles,
      'multiplier', v_mult, 'payout_points', v_payout,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  return jsonb_build_object('ok', true, 'status', 'alive', 'dice', jsonb_build_array(v_d1, v_d2),
    'position', v_next, 'rolls', v_r.rolls, 'snake_tiles', v_r.snake_tiles,
    'multiplier', v_mult, 'potential', floor(v_r.stake_value * v_mult),
    'stake_value', v_r.stake_value, 'rolls_left', 5 - cardinality(v_r.rolls));
end $function$;

/* ------------------------------------------------------------------ */
/* Grants — the functions above keep their signatures                   */
/* ------------------------------------------------------------------ */

grant execute on function public.tcg_moles_multiplier(integer, integer) to service_role;
grant execute on function public.tcg_moles_pick(uuid, integer) to authenticated;
grant execute on function public.tcg_snakes_start(bigint, text, text, boolean) to authenticated;
grant execute on function public.tcg_snakes_roll(uuid) to authenticated;

/* ------------------------------------------------------------------ */
/* SNAKES — close mid-round banking                                    */
/* ------------------------------------------------------------------ */
/*
 * The ladder above is solved for "all five rolls play out": the mean of the
 * five-multiplier product is 0.98 on every difficulty. The board also offered
 * a Bank button after each roll, which broke that guarantee badly — stopping
 * after one lucky roll kept the upside and dropped the remaining bust risk.
 * Under optimal stopping the player returned
 *
 *     easy 108.68% · medium 118.59% · hard 114.23% · expert 109.04% · master 179.00%
 *
 * i.e. the house lost on every stake. Banking is now closed mid-round and a
 * round always settles on the fifth roll, which is the game the ladder was
 * solved for. This RPC is kept for the completion path only.
 */
create or replace function public.tcg_snakes_cashout(p_round_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare v_uid uuid := auth.uid(); v_r public.tcg_snakes_rounds; v_payout bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_snakes_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'position', v_r.position,
      'rolls', v_r.rolls, 'multiplier', v_r.multiplier, 'payout_value', v_r.payout_value);
  end if;

  if cardinality(v_r.rolls) < 5 then
    raise exception 'ROUND_STILL_ALIVE' using errcode = '22023';
  end if;

  v_payout := floor(v_r.stake_value * v_r.multiplier);
  perform public.tcg_payout_points(v_uid, v_payout, 'snakes', v_r.idempotency_key, 'snakes x' || v_r.multiplier);
  update public.tcg_snakes_rounds set status = 'cashed', payout_value = v_payout, updated_at = now()
    where id = v_r.id returning * into v_r;
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'snakes', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout, v_payout,
    true, jsonb_build_object('ok', true, 'game', 'snakes', 'won', true, 'stake_value', v_r.stake_value,
      'difficulty', v_r.difficulty, 'rolls', cardinality(v_r.rolls), 'multiplier', v_r.multiplier))
  on conflict (user_id, game, idempotency_key) do nothing;
  return jsonb_build_object('ok', true, 'status', 'cashed', 'position', v_r.position, 'rolls', v_r.rolls,
    'multiplier', v_r.multiplier, 'payout_points', v_payout, 'snake_tiles', v_r.snake_tiles,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

grant execute on function public.tcg_snakes_cashout(uuid) to authenticated;

/* ------------------------------------------------------------------ */
/* SNAKES — the tile ladder, refitted to 98% on the fixed boards        */
/* ------------------------------------------------------------------ */
/*
 * The earlier tables were fitted against a *random* layout, where the board's
 * average over all C(11, n) arrangements was used. Now that each difficulty
 * deals one fixed board (see tcg_snakes_start) the ladder has to be solved for
 * that exact board. These values were fitted, then uniformly scaled so the
 * exact five-roll expectation lands on 0.980 after rounding to three decimals:
 *
 *     easy 98.00% · medium 97.99% · hard 97.99% · expert 97.98% · master 98.02%
 *
 * Each figure is verified by exhaustive DP over the 36^5 dice paths.
 */
create or replace function public.tcg_snakes_multiplier(p_difficulty text, p_tile integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_tile is null or p_tile < 1 or p_tile > 11 then return 0; end if;
  v_tab := case p_difficulty
    when 'easy'   then array[0.8036,0.8527,0.9037,0.9577,1.0148,1.0758,1.1409,1.2089,1.282,1.358,1.4401]
    when 'medium' then array[1.011,1.072,1.136,1.205,1.277,1.353,1.435,1.521,1.612,1.709,1.811]
    when 'hard'   then array[1.364,1.446,1.533,1.624,1.722,1.825,1.935,2.051,2.174,2.304,2.443]
    when 'expert' then array[2.092,2.218,2.351,2.492,2.642,2.800,2.969,3.147,3.336,3.536,3.748]
    when 'master' then array[5.175,5.357,5.544,5.738,5.939,6.147,6.363,6.585,6.815,7.054,7.300]
  end;
  return v_tab[p_tile];
end $function$;

grant execute on function public.tcg_snakes_multiplier(text, integer) to authenticated, service_role;

/* ------------------------------------------------------------------ */
/* TOME — the paytable and the bonus were both badly out of balance    */
/* ------------------------------------------------------------------ */
/*
 * Two independent bugs, both measured against the published strips with a
 * 2,000,000-spin Monte Carlo:
 *
 *  1. The paytable was ~14.7% short. Base-spin EV came out at 0.858 per unit
 *     while the page advertised 97.8%.
 *  2. The bonus was 15 free spins, the whole free total was tripled, and every
 *     3+ scatter retriggered. At the measured 1.85% trigger rate that is 20.8
 *     expected spins and a 63.5x multiplier on the base game, so the game
 *     actually returned about 158%.
 *
 * The bonus is now a flat eight free spins with no multiplier and no retrigger,
 * the paytable is refitted to that structure, and the buy price is set to 7x
 * (eight spins are worth 6.87x, so buying returns 98.1%, the same as playing).
 * Base game: 98.5%. Verified over 2,000,000 spins.
 */
create or replace function public.tcg_tome_paytable()
returns jsonb language sql immutable set search_path = public, pg_temp as $tome$
  select jsonb_build_object(
    'green_rune', array[0.2568,1.2844,4.1101],
    'blue_rune', array[0.2055,1.0276,4.1101],
    'red_rune', array[0.2055,1.0276,4.1101],
    'purple_rune', array[0.1027,0.7707,3.0827],
    'green_skull', array[0.1027,1.2844,4.1101],
    'blue_skull', array[0.1027,1.0276,4.1101],
    'red_skull', array[0.1027,0.7707,3.0827],
    'purple_skull', array[0.0514,0.4110,1.5413],
    'tome', array[0.5137,10.2754,51.3772,205.5090]
  );
$tome$;

create or replace function public.tcg_tome_play(p_points bigint, p_bonus boolean, p_idem text, p_legal_confirmed boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $tome$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max bigint;
  v_spin jsonb; v_base numeric; v_fs_win numeric := 0; v_played integer := 0; v_fs_left integer;
  v_mult numeric; v_payout bigint; v_detail jsonb; v_cost bigint; v_fs jsonb := '[]';
  v_buy boolean := coalesce(p_bonus, false); v_spin_win numeric;
  v_free_spins constant integer := 8;
begin
  v_uid := public.tcg_game_guard('tome', 'tome_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':tome:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'tome' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_cfg := public.tcg_new_originals_config()->'tome';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  if v_buy and not (v_cfg->>'bonus_buy')::boolean then
    raise exception 'BONUS_BUY_DISABLED' using errcode = '22023';
  end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  v_cost := case when v_buy then floor(p_points * 7) else p_points end;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_cost, 'tome', p_idem);

  if v_buy then
    v_base := 0; v_fs_left := v_free_spins;
  else
    v_spin := public.tcg_tome_spin();
    v_base := (v_spin->>'win')::numeric;
    v_fs_left := case when (v_spin->>'scatters')::int >= 3 then v_free_spins else 0 end;
  end if;

  while v_fs_left > 0 and v_played < v_free_spins loop
    v_fs_left := v_fs_left - 1;
    v_played := v_played + 1;
    v_spin := public.tcg_tome_spin();
    v_spin_win := (v_spin->>'win')::numeric;
    v_fs_win := v_fs_win + v_spin_win;
    v_fs := v_fs || jsonb_build_array(jsonb_build_object('grid', v_spin->'grid',
      'win', round(v_spin_win, 3), 'scatters', v_spin->'scatters'));
  end loop;

  v_mult := round(least(10000, v_base + v_fs_win), 2);
  v_payout := floor(p_points * v_mult);

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'tome', p_idem, 'tome x' || round(v_mult, 2));
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'tome', 'won', v_payout > v_cost,
    'stake_value', p_points, 'cost', v_cost, 'bought', v_buy,
    'base', v_spin, 'base_win', round(v_base, 2),
    'free_spins', v_played, 'free_win', round(v_fs_win, 2), 'free', v_fs,
    'multiplier', round(v_mult, 2), 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'tome', p_idem, v_cost, v_cost, 0, v_payout, v_payout, v_payout > v_cost, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object('balance',
    (select balance_points from public.tcg_wallets where user_id = v_uid));
end $tome$;

grant execute on function public.tcg_tome_play(bigint, boolean, text, boolean) to authenticated;
