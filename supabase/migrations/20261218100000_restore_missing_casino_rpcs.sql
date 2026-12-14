-- 20261218100000_restore_missing_casino_rpcs.sql
-- Live DB audit (2026-12-18): several game RPCs that the client calls were never created in
-- production, so real-money play failed with a generic toast while demo play worked.
--   missing: tcg_fpc_play (น้ำเต้า ปู ปลา), tcg_hilothai_play (ไฮโลไทย),
--            tcg_craps_hand (แครปส์), tcg_casino_audit (admin audit table)
-- Definitions are copied verbatim from 20261213090000_five_new_casino_games.sql; that file
-- applied only partially on the live project. Re-running them here is idempotent.


create or replace function public.tcg_fpc_play(
  p_bets jsonb, p_idem text, p_legal boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_min bigint; v_max bigint; v_pay numeric; v_triple numeric;
  v_total bigint := 0; v_payout bigint := 0; v_detail jsonb; v_dice text[] := '{}';
  v_rows jsonb := '[]'::jsonb; v_key text; v_stake bigint; v_hits int; v_sym text;
  v_bet_total bigint;
  v_symbols text[] := array['prawn','crab','fish','rooster','gourd','tiger'];
begin
  v_uid := public.tcg_game_guard('fpc', 'fpc_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':fpc:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'fpc' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_min := public.tcg_setting_int('fpc_min_bet', 10, 1, 10000000);
  v_max := public.tcg_setting_int('fpc_max_bet', 50000, 1, 10000000);
  v_pay := least(1.6, greatest(0.5, public.tcg_setting_num('fpc_pay_per_die', 1.06)));
  v_triple := least(10, greatest(0, public.tcg_setting_num('fpc_triple_bonus', 2)));

  if p_bets is null or jsonb_typeof(p_bets) <> 'object' then raise exception 'INVALID_BETS' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_each_text(p_bets) b where not (b.key = any(v_symbols))) then
    raise exception 'INVALID_BETS' using errcode = '22023';
  end if;
  select coalesce(sum(greatest(0, (value)::numeric)::bigint), 0) into v_bet_total from jsonb_each_text(p_bets);
  v_total := v_bet_total;
  if v_total < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if v_total > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_total, 'fpc', p_idem);

  for i in 1..3 loop
    v_dice := v_dice || v_symbols[public.tcg_rand_int(6)];
  end loop;

  for i in 1..6 loop
    v_sym := v_symbols[i];
    v_stake := coalesce((p_bets->>v_sym)::bigint, 0);
    if v_stake > 0 then
      select count(*) into v_hits from unnest(v_dice) d where d = v_sym;
      if v_hits > 0 then
        v_payout := v_payout + floor(v_stake * (1 + v_pay * v_hits))::bigint
          + case when v_hits = 3 then floor(v_stake * v_triple)::bigint else 0 end;
      end if;
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'symbol', v_sym, 'stake', v_stake, 'hits', v_hits,
        'won', v_hits > 0,
        'payout', case when v_hits > 0
          then floor(v_stake * (1 + v_pay * v_hits))::bigint
               + case when v_hits = 3 then floor(v_stake * v_triple)::bigint else 0 end
          else 0 end));
    end if;
  end loop;

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'fpc', p_idem, 'fpc x' || coalesce(array_length(v_dice, 1), 3));
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'fpc',
    'dice', to_jsonb(v_dice), 'rows', v_rows,
    'stake_points', v_total, 'payout_points', v_payout,
    'won', v_payout > 0, 'pay_per_die', v_pay, 'triple_bonus', v_triple);

  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'fpc', p_idem, v_total, v_total, 0, v_payout, v_payout, v_payout > 0, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;
revoke all on function public.tcg_fpc_play(jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.tcg_fpc_play(jsonb, text, boolean) to authenticated;

create or replace function public.tcg_hilothai_play(
  p_bets jsonb, p_idem text, p_legal boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_min bigint; v_max bigint; v_total bigint := 0; v_payout bigint := 0;
  v_detail jsonb; v_dice int[]; v_sum int; v_triple boolean; v_counts int[];
  v_lowhigh numeric; v_oddeven numeric; v_s1 numeric; v_s2 numeric; v_s3 numeric;
  v_pair numeric; v_trip numeric; v_anytrip numeric;
  v_bet jsonb; v_type text; v_val int; v_pts bigint; v_mult numeric; v_rows jsonb := '[]'::jsonb;
  i int; v_hits int; v_sums jsonb;
begin
  v_uid := public.tcg_game_guard('hilothai', 'hilothai_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':hilothai:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'hilothai' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_min := public.tcg_setting_int('hilothai_min_bet', 10, 1, 10000000);
  v_max := public.tcg_setting_int('hilothai_max_bet', 50000, 1, 10000000);
  -- Each knob is clamped to the same window the admin form enforces, so a stale
  -- or hand-edited setting can never make the RPC pay outside the UI's range.
  v_lowhigh := least(10, greatest(0, public.tcg_setting_num('hilothai_lowhigh_payout', 1)));
  v_oddeven := least(10, greatest(0, public.tcg_setting_num('hilothai_oddeven_payout', 1)));
  v_s1 := least(10, greatest(0, public.tcg_setting_num('hilothai_single1_payout', 1)));
  v_s2 := least(20, greatest(0, public.tcg_setting_num('hilothai_single2_payout', 2)));
  v_s3 := least(30, greatest(0, public.tcg_setting_num('hilothai_single3_payout', 3)));
  v_pair := least(100, greatest(0, public.tcg_setting_num('hilothai_pair_payout', 10)));
  v_trip := least(1000, greatest(0, public.tcg_setting_num('hilothai_triple_payout', 150)));
  v_anytrip := least(500, greatest(0, public.tcg_setting_num('hilothai_anytriple_payout', 30)));
  v_sums := jsonb_build_object(
    4, 60, 5, 30, 6, 17, 7, 12, 8, 8, 9, 6, 10, 6,
    11, 6, 12, 6, 13, 8, 14, 12, 15, 17, 16, 30, 17, 60);

  if p_bets is null or jsonb_typeof(p_bets) <> 'array' then raise exception 'INVALID_BETS' using errcode = '22023'; end if;

  -- validate before taking a stake
  for v_bet in select * from jsonb_array_elements(p_bets) loop
    v_type := v_bet->>'type';
    v_val := nullif(v_bet->>'value', '')::int;
    v_pts := coalesce((v_bet->>'points')::bigint, 0);
    if v_pts < 0 then raise exception 'INVALID_BETS' using errcode = '22023'; end if;
    if v_type not in ('low','high','odd','even','single','pair','triple','anytriple','sum') then
      raise exception 'INVALID_BETS' using errcode = '22023';
    end if;
    if v_type in ('single','pair','triple') and (v_val is null or v_val < 1 or v_val > 6) then
      raise exception 'INVALID_BETS' using errcode = '22023';
    end if;
    if v_type = 'sum' and (v_val is null or v_val < 4 or v_val > 17) then
      raise exception 'INVALID_BETS' using errcode = '22023';
    end if;
    v_total := v_total + v_pts;
  end loop;

  if v_total < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if v_total > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_total, 'hilothai', p_idem);

  v_dice := array[public.tcg_rand_int(6), public.tcg_rand_int(6), public.tcg_rand_int(6)];
  v_sum := v_dice[1] + v_dice[2] + v_dice[3];
  v_triple := v_dice[1] = v_dice[2] and v_dice[2] = v_dice[3];
  v_counts := array[0,0,0,0,0,0];
  for i in 1..3 loop
    v_counts[v_dice[i]] := v_counts[v_dice[i]] + 1;
  end loop;

  for v_bet in select * from jsonb_array_elements(p_bets) loop
    v_type := v_bet->>'type';
    v_val := nullif(v_bet->>'value', '')::int;
    v_pts := coalesce((v_bet->>'points')::bigint, 0);
    v_mult := 0;
    if v_type = 'low' and not v_triple and v_sum between 4 and 10 then v_mult := 1 + v_lowhigh;
    elsif v_type = 'high' and not v_triple and v_sum between 11 and 17 then v_mult := 1 + v_lowhigh;
    elsif v_type = 'odd' and not v_triple and v_sum % 2 = 1 then v_mult := 1 + v_oddeven;
    elsif v_type = 'even' and not v_triple and v_sum % 2 = 0 then v_mult := 1 + v_oddeven;
    elsif v_type = 'single' then
      v_hits := v_counts[v_val];
      if v_hits = 1 then v_mult := 1 + v_s1;
      elsif v_hits = 2 then v_mult := 1 + v_s2;
      elsif v_hits = 3 then v_mult := 1 + v_s3; end if;
    elsif v_type = 'pair' and v_counts[v_val] = 2 then v_mult := 1 + v_pair;
    elsif v_type = 'triple' and v_triple and v_dice[1] = v_val then v_mult := 1 + v_trip;
    elsif v_type = 'anytriple' and v_triple then v_mult := 1 + v_anytrip;
    -- NB: the key must be cast to text — `jsonb ->> integer` is array-element access,
    -- which silently returns NULL for an object and would pay every sum bet 0.
    elsif v_type = 'sum' and v_sum = v_val then v_mult := coalesce((v_sums->>(v_val::text))::numeric, 0);
    end if;

    if v_pts > 0 then
      v_payout := v_payout + case when v_mult > 0 then floor(v_pts * v_mult)::bigint else 0 end;
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'type', v_type, 'value', v_val, 'points', v_pts,
        'multiplier', case when v_mult > 0 then v_mult else 0 end,
        'won', v_mult > 0,
        'payout', case when v_mult > 0 then floor(v_pts * v_mult)::bigint else 0 end));
    end if;
  end loop;

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'hilothai', p_idem, 'hilothai ' || v_sum);
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'hilothai',
    'dice', to_jsonb(v_dice), 'sum', v_sum, 'triple', v_triple, 'rows', v_rows,
    'stake_points', v_total, 'payout_points', v_payout, 'won', v_payout > 0);

  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'hilothai', p_idem, v_total, v_total, 0, v_payout, v_payout, v_payout > 0, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;
revoke all on function public.tcg_hilothai_play(jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.tcg_hilothai_play(jsonb, text, boolean) to authenticated;

create or replace function public.tcg_craps_hand(
  p_bets jsonb, p_idem text, p_legal boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp AS $function$
declare
  v_uid uuid; v_min bigint; v_max bigint; v_total bigint := 0; v_payout bigint := 0;
  v_detail jsonb; v_a int; v_b int; v_sum int; v_point int := null; v_rolls jsonb := '[]'::jsonb;
  v_pass bigint; v_dont bigint; v_field bigint; v_any7 bigint; v_craps bigint; v_yo bigint;
  v_aces bigint; v_twelve bigint; v_rows jsonb := '[]'::jsonb; v_last int; v_outcome text;
  v_first int; i int;
begin
  v_uid := public.tcg_game_guard('craps', 'craps_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':craps:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'craps' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_min := public.tcg_setting_int('craps_min_bet', 10, 1, 10000000);
  v_max := public.tcg_setting_int('craps_max_bet', 50000, 1, 10000000);

  v_pass := coalesce((p_bets->>'pass')::bigint, 0);
  v_dont := coalesce((p_bets->>'dontpass')::bigint, 0);
  v_field := coalesce((p_bets->>'field')::bigint, 0);
  v_any7 := coalesce((p_bets->>'any7')::bigint, 0);
  v_craps := coalesce((p_bets->>'anycraps')::bigint, 0);
  v_yo := coalesce((p_bets->>'yo')::bigint, 0);
  v_aces := coalesce((p_bets->>'aces')::bigint, 0);
  v_twelve := coalesce((p_bets->>'twelve')::bigint, 0);
  if least(v_pass, v_dont, v_field, v_any7, v_craps, v_yo, v_aces, v_twelve) < 0 then
    raise exception 'INVALID_BETS' using errcode = '22023';
  end if;
  v_total := v_pass + v_dont + v_field + v_any7 + v_craps + v_yo + v_aces + v_twelve;
  if v_total = 0 then raise exception 'INVALID_BETS' using errcode = '22023'; end if;
  if v_total < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if v_total > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_total, 'craps', p_idem);

  -- come-out
  v_a := public.tcg_rand_int(6); v_b := public.tcg_rand_int(6); v_first := v_a + v_b;
  v_rolls := jsonb_build_array(jsonb_build_object('a', v_a, 'b', v_b, 'sum', v_first, 'phase', 'comeout'));
  if not (v_first in (7, 11, 2, 3, 12)) then
    v_point := v_first;
    for i in 1..60 loop
      v_a := public.tcg_rand_int(6); v_b := public.tcg_rand_int(6); v_sum := v_a + v_b;
      v_rolls := v_rolls || jsonb_build_array(jsonb_build_object('a', v_a, 'b', v_b, 'sum', v_sum, 'phase', 'point'));
      exit when v_sum = v_point or v_sum = 7;
    end loop;
  end if;
  v_last := (v_rolls->-1->>'sum')::int;

  -- pass
  if v_pass > 0 then
    if v_first in (7, 11) then v_outcome := 'win'; v_payout := v_payout + v_pass * 2;
    elsif v_first in (2, 3, 12) then v_outcome := 'lose';
    elsif v_last = v_point then v_outcome := 'win'; v_payout := v_payout + v_pass * 2;
    else v_outcome := 'lose'; end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('id','pass','stake',v_pass,'outcome',v_outcome,
      'payout', case when v_outcome = 'win' then v_pass * 2 else 0 end));
  end if;

  -- don't pass
  if v_dont > 0 then
    if v_first = 12 then v_outcome := 'push'; v_payout := v_payout + v_dont;
    elsif v_first in (2, 3) then v_outcome := 'win'; v_payout := v_payout + v_dont * 2;
    elsif v_first in (7, 11) then v_outcome := 'lose';
    elsif v_last = 7 then v_outcome := 'win'; v_payout := v_payout + v_dont * 2;
    else v_outcome := 'lose'; end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('id','dontpass','stake',v_dont,'outcome',v_outcome,
      'payout', case when v_outcome = 'win' then v_dont * 2 when v_outcome = 'push' then v_dont else 0 end));
  end if;

  -- single-roll bets settle on the come-out
  if v_field > 0 then
    if v_first in (2, 12) then v_outcome := 'win'; v_payout := v_payout + v_field * 3;
    elsif v_first in (3, 4, 9, 10, 11) then v_outcome := 'win'; v_payout := v_payout + v_field * 2;
    else v_outcome := 'lose'; end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('id','field','stake',v_field,'outcome',v_outcome,
      'payout', case when v_outcome = 'win' then (case when v_first in (2,12) then v_field * 3 else v_field * 2 end) else 0 end));
  end if;
  if v_any7 > 0 then
    v_outcome := case when v_first = 7 then 'win' else 'lose' end;
    if v_outcome = 'win' then v_payout := v_payout + v_any7 * 5; end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('id','any7','stake',v_any7,'outcome',v_outcome,
      'payout', case when v_outcome = 'win' then v_any7 * 5 else 0 end));
  end if;
  if v_craps > 0 then
    v_outcome := case when v_first in (2,3,12) then 'win' else 'lose' end;
    if v_outcome = 'win' then v_payout := v_payout + v_craps * 8; end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('id','anycraps','stake',v_craps,'outcome',v_outcome,
      'payout', case when v_outcome = 'win' then v_craps * 8 else 0 end));
  end if;
  if v_yo > 0 then
    v_outcome := case when v_first = 11 then 'win' else 'lose' end;
    if v_outcome = 'win' then v_payout := v_payout + v_yo * 16; end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('id','yo','stake',v_yo,'outcome',v_outcome,
      'payout', case when v_outcome = 'win' then v_yo * 16 else 0 end));
  end if;
  if v_aces > 0 then
    v_outcome := case when v_first = 2 then 'win' else 'lose' end;
    if v_outcome = 'win' then v_payout := v_payout + v_aces * 31; end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('id','aces','stake',v_aces,'outcome',v_outcome,
      'payout', case when v_outcome = 'win' then v_aces * 31 else 0 end));
  end if;
  if v_twelve > 0 then
    v_outcome := case when v_first = 12 then 'win' else 'lose' end;
    if v_outcome = 'win' then v_payout := v_payout + v_twelve * 31; end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('id','twelve','stake',v_twelve,'outcome',v_outcome,
      'payout', case when v_outcome = 'win' then v_twelve * 31 else 0 end));
  end if;

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'craps', p_idem, 'craps ' || coalesce(v_point::text, 'natural'));
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'craps',
    'rolls', v_rolls, 'point', v_point, 'rows', v_rows,
    'stake_points', v_total, 'payout_points', v_payout, 'won', v_payout - v_total > 0);

  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'craps', p_idem, v_total, v_total, 0, v_payout, v_payout, v_payout - v_total > 0, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;
