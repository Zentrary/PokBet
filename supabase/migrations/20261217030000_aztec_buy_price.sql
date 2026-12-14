/* Treasures of Aztec — the price of the feature (2026-12-14, round 61).
 *
 * THE BUG
 * -------
 * The buy button charged 80x the bet while the bought feature — the same ten spins the scatter
 * awards — is measured at 19.1x the bet on average (tcg_aztec_sim: 0.85 % of spins award the
 * feature and the feature carries 16.8 % of a 96.71 % RTP, so 0.168 x 96.71 / 0.0085 = 19.1x).
 * Buying therefore returned 19.1 / 80 = 24 % RTP: three quarters of every purchase vanished.
 *
 * WHY 80x COULD NOT BE KEPT
 * -------------------------
 * PG Soft's own published numbers do not reconcile with an 80x ticket. Take them at face value:
 * feature hit 0.67 %, feature share of RTP 27.12 %. That is 0.2712 x 0.9671 / 0.0067 = 39.1x per
 * feature. An 80x ticket paying 39.1x is a 47 % RTP slot. For the ticket to be fair the feature
 * would have to be worth ~77x, which would make the feature ~53 % of RTP, not 27 %.
 * At least one of the three published numbers has to be about something else, so the machine is
 * priced from what this build actually pays rather than from a number that cannot be true.
 *
 * THE FIX
 * -------
 * Fair price = feature value / target RTP = 19.1 / 0.9671 = 19.7 -> 20x, exposed as the setting
 * `aztec_buy_multiple` so it can be moved without a deploy if the maths changes.
 *
 * If the 80x label matters more than the payout, set aztec_buy_multiple back to 80 and expect the
 * feature to return 24 %.
 */

insert into public.tcg_settings (key, value) values ('aztec_buy_multiple', '20'::jsonb)
on conflict (key) do update set value = excluded.value;

create or replace function public.tcg_aztec_info_v2()
returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select jsonb_build_object(
    'enabled', public.tcg_game_enabled('aztec_enabled'),
    'rtp', 96.71,
    'reels', 6, 'rows', 5, 'top_row', true,
    'ways_min', 2025, 'ways_max', 32400,
    'min_bet', 10,
    'max_bet', least(50000, greatest(10, public.tcg_setting_num('aztec_max_stake', 2500)))::int,
    'buy_cost_multiple', greatest(1, floor(public.tcg_setting_num('aztec_buy_multiple', 20)))::int,
    'coin_divisor', greatest(1, public.tcg_setting_num('aztec_coin_divisor', 12.3)),
    'paytable', (select jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'pays', p.pays,
                                                     'wild', p.wild, 'scatter', p.scatter)
                                 order by p.pays[4] desc, p.code) from public.tcg_aztec_pay p)
  );
$$;

create or replace function public.tcg_aztec_buy_v2(p_bet integer, p_idem text)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  v_uid uuid; v_cost int; v_max int; v_bal int; v_mult int;
begin
  v_uid := public.tcg_aztec_guard();
  if p_idem is null or char_length(p_idem) < 8 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':aztec-buy:' || p_idem, 0));
  v_max := least(50000, greatest(10, public.tcg_setting_num('aztec_max_stake', 2500)))::int;
  if p_bet is null or p_bet < 10 or p_bet > v_max then
    raise exception 'STAKE_OUT_OF_RANGE' using errcode = '22023';
  end if;
  v_mult := greatest(1, floor(public.tcg_setting_num('aztec_buy_multiple', 20)))::int;
  v_cost := p_bet * v_mult;
  if (select balance_points from public.tcg_wallets where user_id = v_uid) < v_cost then
    raise exception 'INSUFFICIENT_FUNDS' using errcode = '22023';
  end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_cost, 'aztec', p_idem);
  insert into public.tcg_aztec_state (user_id) values (v_uid) on conflict (user_id) do nothing;
  update public.tcg_aztec_state
     set free_spins_left = greatest(coalesce(free_spins_left, 0), 0) + 10,
         free_spin_coin = p_bet, fs_started_at = now(), fs_total_win = 0, updated_at = now()
   where user_id = v_uid;
  v_bal := (select balance_points from public.tcg_wallets where user_id = v_uid);
  return jsonb_build_object('bought', true, 'cost', v_cost, 'free_spins_left', 10,
                            'buy_multiple', v_mult, 'balance', v_bal);
end $$;
