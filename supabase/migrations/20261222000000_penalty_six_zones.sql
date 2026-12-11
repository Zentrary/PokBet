-- ---------------------------------------------------------------------------
-- ยิงจุดโทษ — six spots, one keeper, one answer.
--
-- The board now uses the six spots every bookmaker uses
--   tl / tc / tr  (top row)  ·  bl / bc / br  (bottom row)
-- and the keeper covers exactly one of them. A goal is any other spot, so the picture
-- (keeper dives to X, ball goes to Y) can never disagree with the settlement.
--
-- This replaces the 1..5 "direction" generation that was deployed before: it scored on a
-- flat 48% roll and used 1.92^goals, so a central shot could be "saved" by a keeper who
-- dived to a corner. The ladder here is the same one src/lib/penalty.ts renders:
--   m(k) = 0.96 / (5/6)^k  →  1.15 · 1.38 · 1.66 · 1.99 · 2.39  (96% RTP per rung)
-- ---------------------------------------------------------------------------

create or replace function public.tcg_penalty_ladder(p_scale int default 100)
returns numeric[] language sql immutable as $function$
  select array[
    round(0.96::numeric / power((5.0 / 6.0)::numeric, 1) * p_scale / 100.0, 2),
    round(0.96::numeric / power((5.0 / 6.0)::numeric, 2) * p_scale / 100.0, 2),
    round(0.96::numeric / power((5.0 / 6.0)::numeric, 3) * p_scale / 100.0, 2),
    round(0.96::numeric / power((5.0 / 6.0)::numeric, 4) * p_scale / 100.0, 2),
    round(0.96::numeric / power((5.0 / 6.0)::numeric, 5) * p_scale / 100.0, 2)
  ]::numeric[];
$function$;

grant execute on function public.tcg_penalty_ladder(int) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- start: unchanged signature, richer payload (ladder + shots + session id)
-- ---------------------------------------------------------------------------
create or replace function public.tcg_penalty_start(
  p_points bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max_stake bigint; v_detail jsonb;
  v_scale int := 100; v_ladder numeric[];
begin
  v_uid := public.tcg_game_guard('penalty', 'penalty_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':penalty:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'penalty' and idempotency_key = p_idem;
  if found then return v_detail || jsonb_build_object('replayed', true); end if;

  v_cfg := public.tcg_stake_config();
  v_min := (v_cfg->>'min_points')::bigint;
  v_max_stake := (v_cfg->>'penalty_max_stake')::bigint;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  v_scale := coalesce((v_cfg->>'penalty_scale_percent')::int, 100);
  v_scale := greatest(50, least(150, v_scale));
  v_ladder := public.tcg_penalty_ladder(v_scale);

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'penalty', p_idem);

  v_detail := jsonb_build_object(
    'ok', true, 'game', 'penalty', 'stake_value', p_points, 'stake', p_points,
    'session_id', p_idem, 'shots', 0, 'goals', 0, 'scale', v_scale,
    'ladder', to_jsonb(v_ladder), 'max_multiplier', v_ladder[5],
    'multiplier', 1, 'active', true);

  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'penalty', p_idem, p_points, p_points, 0, 0, 0, false, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- shoot: one zone out of six, keeper covers one, save only on an exact match
-- ---------------------------------------------------------------------------
drop function if exists public.tcg_penalty_shoot(text, integer, text, boolean);

create or replace function public.tcg_penalty_shoot(
  p_round_idem text, p_zone text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_row record;
  v_zones text[] := array['tl','tc','tr','bl','bc','br'];
  v_keeper text; v_saved boolean;
  v_goals int; v_shots int; v_scale int; v_ladder numeric[];
  v_mult numeric := 0; v_payout bigint := 0; v_status text; v_detail jsonb; v_shot jsonb;
begin
  v_uid := public.tcg_game_guard('penalty', 'penalty_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;

  select * into v_row from public.tcg_game_rounds
    where user_id = v_uid and game = 'penalty' and idempotency_key = p_round_idem for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if coalesce((v_row.detail->>'active')::boolean, false) is distinct from true then
    raise exception 'ROUND_CLOSED' using errcode = '22023';
  end if;
  if p_zone is null or not (p_zone = any (v_zones)) then
    raise exception 'INVALID_ZONE' using errcode = '22023';
  end if;

  v_shots := coalesce((v_row.detail->>'shots')::int, 0) + 1;
  v_goals := coalesce((v_row.detail->>'goals')::int, 0);
  v_scale := coalesce((v_row.detail->>'scale')::int, 100);
  v_ladder := public.tcg_penalty_ladder(v_scale);

  -- One uniform draw for the keeper. The same value drives the animation client-side,
  -- because it is echoed back in the payload.
  v_keeper := v_zones[public.tcg_rand_int(6)];
  v_saved := (p_zone = v_keeper);
  if not v_saved then v_goals := v_goals + 1; end if;

  if v_saved then
    v_status := 'lost';
  elsif v_shots >= 5 then
    v_status := 'settled';
    v_mult := v_ladder[5];
    v_payout := floor(v_row.stake_value * v_mult)::bigint;
    perform public.tcg_payout_points(v_uid, v_payout, 'penalty', p_round_idem, 'penalty perfect x' || v_mult);
  else
    v_status := 'active';
    v_mult := v_ladder[least(v_goals, 5)];
  end if;

  v_shot := jsonb_build_object(
    'zone', p_zone, 'dir', p_zone, 'keeper', v_keeper,
    'saved', v_saved, 'scored', not v_saved,
    'multiplier', v_mult, 'shot', v_shots);

  v_detail := v_row.detail || jsonb_build_object(
    'goals', v_goals, 'shots', v_shots, 'status', v_status,
    'active', (v_status = 'active'),
    'multiplier', case when v_status = 'lost' then 0 else v_mult end,
    'last_shot', v_shot,
    'payout_points', coalesce((v_row.detail->>'payout_points')::bigint, 0) + v_payout);

  update public.tcg_game_rounds
    set detail = v_detail,
        payout_points = coalesce((v_row.detail->>'payout_points')::bigint, 0) + v_payout,
        payout_value = coalesce((v_row.detail->>'payout_points')::bigint, 0) + v_payout,
        won = (coalesce((v_row.detail->>'payout_points')::bigint, 0) + v_payout) > v_row.stake_value
    where id = v_row.id;

  return jsonb_build_object(
    'ok', true, 'session_id', p_round_idem, 'status', v_status,
    'shot', v_shot, 'shots', v_shots, 'goals', v_goals,
    'multiplier', v_mult, 'payout_points', v_payout,
    'ladder', to_jsonb(v_ladder),
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- cashout: bank the current rung (needs at least one goal)
-- ---------------------------------------------------------------------------
create or replace function public.tcg_penalty_cashout(
  p_round_idem text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_row record; v_goals int; v_scale int; v_ladder numeric[];
  v_mult numeric; v_payout bigint; v_detail jsonb;
begin
  v_uid := public.tcg_game_guard('penalty', 'penalty_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;

  select * into v_row from public.tcg_game_rounds
    where user_id = v_uid and game = 'penalty' and idempotency_key = p_round_idem for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if coalesce((v_row.detail->>'active')::boolean, false) is distinct from true then
    raise exception 'ROUND_CLOSED' using errcode = '22023';
  end if;

  v_goals := coalesce((v_row.detail->>'goals')::int, 0);
  if v_goals < 1 then raise exception 'NO_GOALS_YET' using errcode = '22023'; end if;

  v_scale := coalesce((v_row.detail->>'scale')::int, 100);
  v_ladder := public.tcg_penalty_ladder(v_scale);
  v_mult := v_ladder[least(v_goals, 5)];
  v_payout := floor(v_row.stake_value * v_mult)::bigint;

  perform public.tcg_payout_points(v_uid, v_payout, 'penalty', p_idem, 'penalty cashout x' || v_mult);

  v_detail := v_row.detail || jsonb_build_object(
    'active', false, 'status', 'settled', 'multiplier', v_mult, 'payout_points', v_payout);

  update public.tcg_game_rounds
    set detail = v_detail, payout_points = v_payout, payout_value = v_payout, won = (v_payout > stake_value)
    where id = v_row.id;

  return jsonb_build_object(
    'ok', true, 'status', 'settled', 'goals', v_goals, 'multiplier', v_mult,
    'payout_points', v_payout,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

grant execute on function public.tcg_penalty_start(bigint, text, boolean) to authenticated, service_role;
grant execute on function public.tcg_penalty_shoot(text, text, text, boolean) to authenticated, service_role;
grant execute on function public.tcg_penalty_cashout(text, text, boolean) to authenticated, service_role;
