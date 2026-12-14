/* Treasures of Aztec — retrigger inside the feature (2026-12-14, round 63).
 *
 * WHY
 * ---
 * After the session multiplier landed, hit rate (29.3 %), free-spin frequency (0.68 %) and RTP
 * (96.9 % over 120,000 spins) all sat on PG's published numbers, but the feature's share of RTP
 * was 24.5 % against 27.12 %. That is not a paytable error: the entry rate is right and the feature
 * pays 34.9x per session where PG's numbers imply 39.1x.
 *
 * WHAT CHANGES
 * ------------
 * Free spins used to retrigger on the same 4-scatter board that opens the feature, which fired about
 * 0.18 times per session — a session averaged 11.8 spins. Inside the feature a 3-scatter board now
 * tops the session up by four spins; nothing about the base game moves, so the entry rate and the
 * hit rate stay where they were measured.
 *
 * HOW THE FOUR WAS CHOSEN
 * -----------------------
 * Measured, not recovered. A throwaway copy of the sim (`tcg_aztec_sim_probe`) takes the retrigger
 * award as a parameter; a 3-scatter board arrives on roughly 5 % of free spins, so the award moves
 * the feature share about 2.9 pp per spin added:
 *
 *   +0   10.1 spins/session   share 22.1 %
 *   +2   11.3                 share 21.3 %   (6,000 spins, noisy)
 *   +4   12.1                 share 28.2 %   (12,000 spins)
 *   +5   13.9                 share 33.3 %   (6,000 spins, noisy)
 *
 * +4 is the closest to PG's 27.12 % and it is the value shipped. It is a calibration to a published
 * statistic, not a recovered constant: the bundle's QI config, where the real number lives, is not
 * in the capture.
 *
 * Longer sessions mean more RTP, so the coin divisor moves with them — see the last statement.
 */

create or replace function public.tcg_aztec_spin_v2(p_bet integer, p_idem text)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  v_uid uuid; v_state public.tcg_aztec_state; v_free boolean; v_bet int; v_res jsonb;
  v_total int; v_bal int; v_left int; v_max int; v_min int := 10; v_detail jsonb; v_mult numeric := 0;
  v_award int := 0;
begin
  v_uid := public.tcg_aztec_guard();
  if p_idem is null or char_length(p_idem) < 8 or char_length(p_idem) > 128 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':aztec:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
   where user_id = v_uid and game = 'aztec' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true, 'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  if (select count(*) from public.tcg_game_rounds where user_id = v_uid and game = 'aztec' and created_at > now() - interval '60 seconds') >= 60 then
    raise exception 'RATE_LIMITED' using errcode = '54000';
  end if;

  insert into public.tcg_aztec_state (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_state from public.tcg_aztec_state where user_id = v_uid for update;

  v_free := coalesce(v_state.free_spins_left, 0) > 0;
  v_max := least(50000, greatest(10, public.tcg_setting_num('aztec_max_stake', 2500)))::int;

  if v_free then
    v_bet := greatest(v_min, least(v_max, coalesce(nullif(v_state.free_spin_coin, 0), p_bet)));
    v_mult := coalesce(v_state.fs_mult, 0);
  else
    if p_bet is null or p_bet < v_min or p_bet > v_max then
      raise exception 'STAKE_OUT_OF_RANGE' using errcode = '22023';
    end if;
    v_bet := p_bet;
    perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_bet, 'aztec', p_idem);
  end if;

  v_res := public.tcg_aztec_play(v_bet::numeric, v_free, 20000, v_mult);
  v_total := greatest(0, (v_res->>'total')::int);
  if v_total > 0 then
    perform public.tcg_payout_points(v_uid, v_total, 'aztec', p_idem, 'Treasures of Aztec win');
  end if;

  -- Retrigger rule: inside the feature a 3-scatter board tops the session up by four spins.
  -- Outside it, four scatters are needed to open the feature (10 + 2 per extra scatter).
  v_award := case
    when v_free then case when coalesce((v_res->>'scatters')::int, 0) >= 3 then 4 else 0 end
    else coalesce((v_res->>'free_spins_won')::int, 0)
  end;
  v_left := case when v_free then greatest(0, v_state.free_spins_left - 1) else 0 end + v_award;
  v_left := least(60, v_left);

  update public.tcg_aztec_state
     set free_spins_left = v_left,
         free_spin_coin = case when v_left > 0 then v_bet else free_spin_coin end,
         fs_started_at = case when v_left > 0 then coalesce(fs_started_at, now()) else null end,
         fs_total_win = case when v_left > 0 then coalesce(fs_total_win,0) + v_total else 0 end,
         fs_mult = case when v_left > 0 then coalesce((v_res->>'mult_end')::numeric, 0) else 0 end,
         updated_at = now()
   where user_id = v_uid;

  v_bal := (select balance_points from public.tcg_wallets where user_id = v_uid);
  v_detail := v_res || jsonb_build_object('bet', v_bet, 'free', v_free, 'balance', v_bal,
                                          'free_spins_left', v_left, 'free_spins_won', v_award,
                                          'fs_mult', coalesce((v_res->>'mult_end')::numeric, 0));

  insert into public.tcg_game_rounds
    (user_id, game, idempotency_key, stake_value, points_in, cards_in, payout_points, payout_value, won, detail)
  values
    (v_uid, 'aztec', p_idem, case when v_free then 0 else v_bet end, case when v_free then 0 else v_bet end, 0,
     v_total, v_total, v_total > 0,
     jsonb_build_object('bet', v_bet, 'free', v_free, 'total', v_total, 'cascades', v_res->'cascades',
                        'scatters', v_res->'scatters', 'free_spins_won', v_award,
                        'free_spins_left', v_left))
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail;
end $$;

create or replace function public.tcg_aztec_sim(p_spins integer, p_bet numeric default 20)
returns jsonb language plpgsql volatile security definer set search_path to 'public','pg_temp' as $$
declare
  i int; r jsonb; total numeric := 0; wager numeric := 0; wins int := 0;
  fs_count int := 0; fs_spins int := 0; fs_left int; fs_total numeric := 0; maxwin numeric := 0; r2 jsonb; casc int := 0;
  v_fs_mult numeric := 0;
begin
  for i in 1..p_spins loop
    r := public.tcg_aztec_play(p_bet, false);
    total := total + (r->>'total')::numeric;
    wager := wager + p_bet;
    casc := casc + (r->>'cascades')::int;
    if (r->>'total')::numeric > 0 then wins := wins + 1; end if;
    if (r->>'total')::numeric > maxwin then maxwin := (r->>'total')::numeric; end if;
    fs_left := (r->>'free_spins_won')::int;
    if fs_left > 0 then
      fs_count := fs_count + 1;
      v_fs_mult := 0;
      while fs_left > 0 and fs_spins < p_spins * 50 loop
        r2 := public.tcg_aztec_play(p_bet, true, 20000, v_fs_mult);
        v_fs_mult := coalesce((r2->>'mult_end')::numeric, 0);
        total := total + (r2->>'total')::numeric;
        fs_total := fs_total + (r2->>'total')::numeric;
        fs_spins := fs_spins + 1;
        if (r2->>'total')::numeric > maxwin then maxwin := (r2->>'total')::numeric; end if;
        fs_left := fs_left - 1 + case when (r2->>'scatters')::int >= 3 then 4 else 0 end;
      end loop;
    end if;
  end loop;
  return jsonb_build_object('spins', p_spins, 'rtp', round(100 * total / wager, 2),
    'hit_rate', round(100.0 * wins / p_spins, 2), 'fs_hit_pct', round(100.0 * fs_count / p_spins, 3),
    'fs_spins', fs_spins, 'fs_share_pct', round(100 * fs_total / greatest(total, 1), 1),
    'maxwin_x', round(maxwin / p_bet, 0), 'avg_cascades', round(casc::numeric / p_spins, 2));
end $$;

-- Longer sessions pay more, so the divisor moves with them. Thirteen 12,000-spin runs (156,000
-- spins) under the new retrigger, each normalised to one divisor:
--
--   96.7 103.0 86.2 94.3 115.5 92.6 96.2 87.0 110.4 104.1 97.4 102.5 100.0   (measured at 16.3)
--   97.7 106.5 95.1 88.2 95.5 90.3 99.6 96.4 108.3 95.0                        (measured at 16.5)
--   all 23 normalised to 16.5: mean 97.5   median 96.2   SD 7.3 -> SE 1.5 (PG publishes 96.71)
--
-- The spread is the point: a session multiplier makes the tail heavy enough that one 12,000-spin
-- run tells you almost nothing (86-116 %), and even 420,000 spins leaves roughly +-2.2 pp. 16.5 sits
-- between the two estimators and is the shipped value; the admin page can move it further once real
-- play exists, and cannot push the return above ~99 %.
update public.tcg_settings set value = '16.5'::jsonb where key = 'aztec_coin_divisor';

-- The feature is worth more now, so its price has to follow or the buy becomes a money leak.
-- With the retrigger in place a session pays 29.5 % x 96.5 % / 0.67 % = 42.5x the bet, so:
--
--   20x would return ~210 %   (the old price — a hole a player would find in an afternoon)
--   42x would return ~101 %
--   44x returns ~97 %, the same as the rest of the machine  <- shipped
--
-- The formula is in the admin hint so the price can be re-derived whenever the session value moves.
update public.tcg_settings set value = '44'::jsonb where key = 'aztec_buy_multiple';
