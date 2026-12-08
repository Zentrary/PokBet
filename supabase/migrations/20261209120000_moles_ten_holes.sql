-- 2026-12-09 · Moles: seven holes → ten, laid out as a polygon.
--
-- The board is now a decagon with a centre plate, so the server has to know
-- about ten holes as well. Nothing about the game's return changes: every rung
-- is still 0.98 · C(10,j) / C(m,j), which keeps rung · P(reach) = 0.98 at each
-- cash-out point, i.e. the same 98% RTP the seven-hole build had. The rungs are
-- simply easier to reach (the top is now 246.96× at five moles instead of
-- 34.3×), and the ceiling stake stays where the config already puts it.
--
-- Only holes 0..9 are legal from now on. A round created by the older build
-- can still hold hole ids 0..6, so the pick and cash-out functions are replaced
-- too, not just the draw and the table.

create or replace function public.tcg_moles_multiplier(p_moles integer, p_hits integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_moles is null or p_moles < 1 or p_moles > 6 then return 0; end if;
  if p_hits is null or p_hits < 1 then return 1; end if;
  v_tab := case p_moles
    when 1 then array[9.80]
    when 2 then array[4.90, 44.10]
    when 3 then array[3.27, 14.70, 117.60]
    when 4 then array[2.45, 7.35, 29.40, 205.80]
    when 5 then array[1.96, 4.41, 11.76, 41.16, 246.96]
    else        array[1.63, 2.94, 5.88, 13.72, 41.16, 205.80]
  end;
  if p_hits > array_length(v_tab, 1) then return v_tab[array_length(v_tab, 1)]; end if;
  return v_tab[p_hits];
end $function$;

/* Start: draw the moles from ten holes instead of seven. */
create or replace function public.tcg_moles_start(
  p_points bigint, p_moles integer, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_cached public.tcg_moles_rounds; v_min bigint; v_max bigint;
  v_holes integer[];
begin
  v_uid := public.tcg_game_guard('moles', 'moles_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':moles:' || p_idem, 0));

  select * into v_cached from public.tcg_moles_rounds r
    where r.user_id = v_uid and r.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', v_cached.stake_value,
      'moles', v_cached.moles_count, 'hits', to_jsonb(v_cached.hits), 'status', v_cached.status,
      'replayed', true);
  end if;

  -- replaced round: untouched refunds, played forfeits
  for v_cached in select * from public.tcg_moles_rounds r
    where r.user_id = v_uid and r.status = 'alive' for update
  loop
    if cardinality(v_cached.hits) = 0 then
      perform public.tcg_payout_points(v_uid, v_cached.stake_value, 'moles', v_cached.idempotency_key,
        'moles refund (round replaced)');
      update public.tcg_moles_rounds set status = 'cancelled', payout_value = v_cached.stake_value,
        updated_at = now() where id = v_cached.id;
    else
      update public.tcg_moles_rounds set status = 'busted', payout_value = 0, updated_at = now()
        where id = v_cached.id;
      insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
        cards_in, payout_points, payout_value, won, detail)
      values (v_uid, 'moles', v_cached.idempotency_key, v_cached.stake_value, v_cached.points_in,
        0, 0, 0, false, jsonb_build_object('ok', true, 'game', 'moles', 'won', false,
          'stake_value', v_cached.stake_value, 'moles', v_cached.moles_count,
          'hits', cardinality(v_cached.hits), 'abandoned', true))
      on conflict (user_id, game, idempotency_key) do nothing;
    end if;
  end loop;

  v_cfg := public.tcg_new_originals_config()->'moles';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  if p_moles is null or p_moles < 1 or p_moles > 6 then raise exception 'INVALID_MOLES' using errcode = '22023'; end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  -- ten holes now (0..9)
  select array_agg(p) into v_holes
    from (select p from generate_series(0, 9) as p
          order by public.tcg_rand_int(1000000) limit p_moles) s;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'moles', p_idem);
  insert into public.tcg_moles_rounds (user_id, idempotency_key, stake_value, points_in,
    moles_count, mole_holes, hits, edge_percent)
  values (v_uid, p_idem, p_points, p_points, p_moles, v_holes, '{}'::integer[],
    (v_cfg->>'edge')::numeric)
  returning * into v_cached;

  return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', p_points,
    'moles', p_moles, 'hits', '[]'::jsonb, 'status', 'alive', 'multiplier', 1,
    'next_multiplier', public.tcg_moles_multiplier(p_moles, 1),
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

/* Pick: a mole is a hit, bare dirt ends the round, hole ids run 0..9. */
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

  if p_hole is null or p_hole < 0 or p_hole > 9 then raise exception 'HOLE_OUT_OF_RANGE' using errcode = '22023'; end if;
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

grant execute on function public.tcg_moles_start(bigint, integer, text, boolean) to authenticated;
grant execute on function public.tcg_moles_pick(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Self-check: the new table is 98% fair at every cash-out point, and the six
-- mole counts still fit inside ten holes.
-- ---------------------------------------------------------------------------
do $check$
declare
  v_moles integer;
  v_k integer;
  v_p numeric;
  v_i integer;
  v_expected numeric;
begin
  for v_moles in 1 .. 6 loop
    if v_moles > 10 then
      raise exception 'moles: % moles do not fit in ten holes', v_moles;
    end if;
    for v_k in 1 .. v_moles loop
      -- P(reach the k-th mole) = C(m,k)/C(10,k)
      v_p := 1;
      for v_i in 0 .. v_k - 1 loop
        v_p := v_p * ((v_moles - v_i)::numeric / (10 - v_i));
      end loop;
      v_expected := round(0.98 / v_p, 2);
      if abs(public.tcg_moles_multiplier(v_moles, v_k) - v_expected) > 0.011 then
        raise exception 'moles %: rung % pays %, fair value %',
          v_moles, v_k, public.tcg_moles_multiplier(v_moles, v_k), v_expected;
      end if;
    end loop;
  end loop;
  raise notice 'moles: all 21 rungs are 98%% fair over ten holes';
end $check$;
