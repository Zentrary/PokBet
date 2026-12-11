-- Keep the base spin separate from the last free spin in the response payload,
-- and return line details for each free spin so the client can light winning cells.
create or replace function public.tcg_tome_play(p_points bigint, p_bonus boolean, p_idem text, p_legal_confirmed boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $tome$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max bigint;
  v_spin jsonb; v_base_spin jsonb; v_base numeric := 0; v_fs_win numeric := 0; v_played integer := 0; v_fs_left integer;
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
    v_base := 0;
    v_fs_left := v_free_spins;
  else
    v_base_spin := public.tcg_tome_spin();
    v_spin := v_base_spin;
    v_base := (v_base_spin->>'win')::numeric;
    v_fs_left := case when (v_base_spin->>'scatters')::int >= 3 then v_free_spins else 0 end;
  end if;

  while v_fs_left > 0 and v_played < v_free_spins loop
    v_fs_left := v_fs_left - 1;
    v_played := v_played + 1;
    v_spin := public.tcg_tome_spin();
    v_spin_win := (v_spin->>'win')::numeric;
    v_fs_win := v_fs_win + v_spin_win;
    v_fs := v_fs || jsonb_build_array(jsonb_build_object(
      'grid', v_spin->'grid',
      'wins', v_spin->'wins',
      'win', round(v_spin_win, 3),
      'scatters', v_spin->'scatters'
    ));
  end loop;

  v_mult := round(least(10000, v_base + v_fs_win), 2);
  v_payout := floor(p_points * v_mult);

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'tome', p_idem, 'tome x' || round(v_mult, 2));
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'tome', 'won', v_payout > v_cost,
    'stake_value', p_points, 'cost', v_cost, 'bought', v_buy,
    'base', v_base_spin, 'base_win', round(v_base, 2),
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
