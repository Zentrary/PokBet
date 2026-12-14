-- Item 2: ถ้วยสลับ runs 2–5 cups.
--
-- The old RPC was three-cup only (p_pick 1..3, a fixed 285% payout, twelve swaps over three
-- slots). The new signature takes p_cups and scales everything with it:
--   · payout percent = the admin's three-cup setting × cups / 3   (190 / 285 / 380 / 475%)
--     which holds the 95% RTP while fewer cups mean a small frequent win and more cups a big one
--   · the ball is drawn from 1..cups
--   · swap count scales the same way so the trail is just as hard to follow on five cups
-- The four-argument RPC is kept as a thin wrapper on three cups so an older client keeps its
-- exact odds.
create or replace function public.tcg_shell_play(
  p_pick int, p_points bigint, p_cups int, p_idem text, p_legal boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_min bigint; v_max bigint; v_pct int; v_ball int; v_won boolean;
  v_cups int; v_swaps_count int; v_base int;
  v_payout bigint := 0; v_detail jsonb; v_swaps jsonb := '[]'::jsonb;
  v_a int; v_b int; i int; v_prev int := -1;
begin
  v_uid := public.tcg_game_guard('shell', 'shell_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':shell:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'shell' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_cups := least(5, greatest(2, coalesce(p_cups, 3)));
  if p_pick is null or p_pick < 1 or p_pick > v_cups then raise exception 'INVALID_PICK' using errcode = '22023'; end if;
  v_min := public.tcg_setting_int('shell_min_bet', 10, 1, 10000000);
  v_max := public.tcg_setting_int('shell_max_bet', 25000, 1, 10000000);
  v_base := public.tcg_setting_int('shell_payout_percent', 285, 150, 300);
  v_pct := least(600, greatest(120, round(v_base * v_cups / 3.0)::int));
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'shell', p_idem);

  v_ball := public.tcg_rand_int(v_cups);
  v_won := v_ball = p_pick;
  if v_won then v_payout := floor(p_points * v_pct / 100.0)::bigint; end if;

  v_swaps_count := round(12 * v_cups / 3.0)::int;
  for i in 1..v_swaps_count loop
    v_a := public.tcg_rand_int(v_cups) - 1;
    if v_a = v_prev then v_a := (v_a + 1) % v_cups; end if;
    v_b := (v_a + public.tcg_rand_int(v_cups - 1) + 1) % v_cups;
    v_swaps := v_swaps || jsonb_build_array(jsonb_build_object('a', v_a, 'b', v_b));
    v_prev := v_a;
  end loop;

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'shell', p_idem, 'shell x' || v_pct / 100.0);
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'shell',
    'pick', p_pick, 'ball', v_ball, 'cups', v_cups, 'swaps', v_swaps, 'won', v_won,
    'stake_points', p_points, 'payout_points', v_payout, 'payout_percent', v_pct);

  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'shell', p_idem, p_points, p_points, 0, v_payout, v_payout, v_won, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

revoke all on function public.tcg_shell_play(int, bigint, int, text, boolean) from public, anon, authenticated;
grant execute on function public.tcg_shell_play(int, bigint, int, text, boolean) to authenticated;

create or replace function public.tcg_shell_play(
  p_pick int, p_points bigint, p_idem text, p_legal boolean
) returns jsonb language sql security definer set search_path = public, pg_temp as $function$
  select public.tcg_shell_play(p_pick, p_points, 3, p_idem, p_legal);
$function$;

revoke all on function public.tcg_shell_play(int, bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.tcg_shell_play(int, bigint, text, boolean) to authenticated;
