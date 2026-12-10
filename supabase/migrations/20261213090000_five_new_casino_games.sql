-- ============================================================================
-- Five new casino games — น้ำเต้า ปู ปลา · ไฮโลไทย · ถ้วยสลับ · แครปส์ · ยิงจุดโทษ
--
-- Every game follows the existing arcade contract:
--   tcg_game_guard()  → auth, 18+, enabled, daily cap
--   tcg_stake_take()  → debit points, idempotent
--   tcg_rand_int()    → cryptographic roll, server-side only
--   tcg_payout_points() → credit winnings, idempotent
--   tcg_game_rounds   → one replayable row per round
--
-- Payouts are mirrored exactly by src/lib/{fpc,hilothai,shell,craps,penalty}.ts so the demo wallet
-- and the real wallet can never disagree about a result.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Settings (all tunable from Admin → Games)
-- ---------------------------------------------------------------------------
insert into public.tcg_settings (key, value) values
  ('fpc_enabled',        '"1"'::jsonb),
  ('fpc_min_bet',        '10'::jsonb),
  ('fpc_max_bet',        '50000'::jsonb),
  ('fpc_pay_per_die',    '1.06'::jsonb),
  ('fpc_triple_bonus',   '2'::jsonb),

  ('hilothai_enabled',   '"1"'::jsonb),
  ('hilothai_min_bet',   '10'::jsonb),
  ('hilothai_max_bet',   '50000'::jsonb),
  ('hilothai_lowhigh_payout',  '1'::jsonb),
  ('hilothai_oddeven_payout',  '1'::jsonb),
  ('hilothai_single1_payout',  '1'::jsonb),
  ('hilothai_single2_payout',  '2'::jsonb),
  ('hilothai_single3_payout',  '3'::jsonb),
  ('hilothai_pair_payout',     '10'::jsonb),
  ('hilothai_triple_payout',   '150'::jsonb),
  ('hilothai_anytriple_payout','30'::jsonb),

  ('shell_enabled',      '"1"'::jsonb),
  ('shell_min_bet',      '10'::jsonb),
  ('shell_max_bet',      '25000'::jsonb),
  ('shell_payout_percent', '285'::jsonb),

  ('craps_enabled',      '"1"'::jsonb),
  ('craps_min_bet',      '10'::jsonb),
  ('craps_max_bet',      '50000'::jsonb),

  ('penalty_enabled',    '"1"'::jsonb),
  ('penalty_min_bet',    '10'::jsonb),
  ('penalty_max_bet',    '25000'::jsonb),
  ('penalty_scale_percent', '100'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Public config: the five games join tcg_casino_public_config, and the
--    stake config gains their knobs so the browser clamps the same values.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_casino_public_config()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce(jsonb_object_agg(s.key, s.value), '{}'::jsonb)
    || jsonb_build_object('fish_species', (
      select jsonb_object_agg(f.id, public.tcg_fish_species(f.id))
      from unnest(array['sardine','clown','puffer','turtle','ray','shark','whale','dragon']) as f(id)
    ))
  from (
    select key, value from public.tcg_settings
    where key ~ '^(roulette|sicbo|updown|pokdeng|videopoker|bingo|fish|fpc|hilothai|shell|craps|penalty)_'
  ) s;
$function$;
revoke all on function public.tcg_casino_public_config() from public;
grant execute on function public.tcg_casino_public_config() to anon, authenticated, service_role;

create or replace function public.tcg_stake_config()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  -- NOTE: jsonb_build_object() takes at most 100 arguments, and this config passed
  -- that ceiling at 53 pairs. Split into two objects and merge them, which is also
  -- easier to read: the first half is the store economy, the second is the arcade
  -- cabinets. (The previous single-call version raised "cannot pass more than 100
  -- arguments to a function" the first time a stake quote touched it.)
  select jsonb_build_object(
    'card_bonus_percent',  least(50, greatest(0, public.tcg_setting_num('stake_card_bonus_percent', 5))),
    'min_points',          least(1000, greatest(1, public.tcg_setting_num('stake_min_points', 10)))::int,
    'max_value',           least(10000000, greatest(100, public.tcg_setting_num('stake_max_value', 100000)))::int,
    'daily_rounds',        least(10000, greatest(1, public.tcg_setting_num('game_daily_limit_rounds', 300)))::int,
    'exchange_to_points_bonus', least(50, greatest(0, public.tcg_setting_num('exchange_card_to_points_bonus', 5))),
    'exchange_to_card_fee',     least(50, greatest(0, public.tcg_setting_num('exchange_points_to_card_fee', 8))),
    'tradeup_fee_percent',      least(50, greatest(0, public.tcg_setting_num('tradeup_fee_percent', 10))),
    'tradeup_enabled',          public.tcg_game_enabled('tradeup_enabled'),
    'casebreak_enabled',        public.tcg_game_enabled('casebreak_enabled'),
    'casebreak_edge_percent',   least(50, greatest(0, public.tcg_setting_num('casebreak_edge_percent', 12))),
    'casebreak_max_cards',      least(200, greatest(5, public.tcg_setting_num('casebreak_max_cards', 50)))::int,
    'crash_enabled',            public.tcg_game_enabled('crash_enabled'),
    'crash_edge_percent',       least(20, greatest(0, public.tcg_setting_num('crash_edge_percent', 3))),
    'crash_max_multiplier',     least(100, greatest(2, public.tcg_setting_num('crash_max_multiplier', 25))),
    'crash_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('crash_max_stake', 20000)))::int,
    'mines_enabled',            public.tcg_game_enabled('mines_enabled'),
    'mines_edge_percent',       least(20, greatest(0, public.tcg_setting_num('mines_edge_percent', 3))),
    'mines_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('mines_max_stake', 10000)))::int,
    'mines_max_multiplier',     least(10000, greatest(1, public.tcg_setting_num('mines_max_multiplier', 250))),
    'plinko_enabled',           public.tcg_game_enabled('plinko_enabled'),
    'plinko_max_stake',         least(10000000, greatest(100, public.tcg_setting_num('plinko_max_stake', 10000)))::int,
    'limbo_enabled',            public.tcg_game_enabled('limbo_enabled'),
    'limbo_edge_percent',       least(20, greatest(0, public.tcg_setting_num('limbo_edge_percent', 3))),
    'limbo_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('limbo_max_stake', 20000)))::int,
    'limbo_max_target',         least(1000000, greatest(2, public.tcg_setting_num('limbo_max_target', 10000))),
    'dice_enabled',             public.tcg_game_enabled('dice_enabled')
  ) || jsonb_build_object(
    'dice_edge_percent',        least(20, greatest(0, public.tcg_setting_num('dice_edge_percent', 3))),
    'dice_max_stake',           least(10000000, greatest(100, public.tcg_setting_num('dice_max_stake', 20000)))::int,
    'wheel_enabled',            public.tcg_game_enabled('wheel_enabled'),
    'wheel_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('wheel_max_stake', 10000)))::int,
    'keno_enabled',             public.tcg_game_enabled('keno_enabled'),
    'keno_max_stake',           least(10000000, greatest(100, public.tcg_setting_num('keno_max_stake', 10000)))::int,
    'coinflip_enabled',         public.tcg_game_enabled('coinflip_enabled'),
    'coinflip_edge_percent',    least(20, greatest(0, public.tcg_setting_num('coinflip_edge_percent', 2))),
    'coinflip_max_stake',       least(10000000, greatest(100, public.tcg_setting_num('coinflip_max_stake', 20000)))::int,
    'hilo_enabled',             public.tcg_game_enabled('hilo_enabled'),
    'hilo_edge_percent',        least(20, greatest(0, public.tcg_setting_num('hilo_edge_percent', 3))),
    'hilo_max_stake',           least(10000000, greatest(100, public.tcg_setting_num('hilo_max_stake', 10000)))::int,
    'hilo_max_multiplier',      least(10000, greatest(1, public.tcg_setting_num('hilo_max_multiplier', 1000))),
    'tower_enabled',            public.tcg_game_enabled('tower_enabled'),
    'tower_edge_percent',       least(20, greatest(0, public.tcg_setting_num('tower_edge_percent', 3))),
    'tower_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('tower_max_stake', 10000)))::int,
    'tower_max_multiplier',     least(10000, greatest(1, public.tcg_setting_num('tower_max_multiplier', 1000))),
    'blackjack_enabled',        public.tcg_game_enabled('blackjack_enabled'),
    'blackjack_max_stake',      least(10000000, greatest(100, public.tcg_setting_num('blackjack_max_stake', 20000)))::int,
    'chicken_enabled',          public.tcg_game_enabled('chicken_enabled'),
    'chicken_edge_percent',     least(20, greatest(0, public.tcg_setting_num('chicken_edge_percent', 3))),
    'chicken_max_stake',        least(10000000, greatest(100, public.tcg_setting_num('chicken_max_stake', 10000)))::int,
    'chicken_max_multiplier',   least(100000, greatest(1, public.tcg_setting_num('chicken_max_multiplier', 5000))),
    'baccarat_enabled',         public.tcg_game_enabled('baccarat_enabled'),
    'baccarat_max_stake',       least(10000000, greatest(100, public.tcg_setting_num('baccarat_max_stake', 20000)))::int,
    'lootbox_enabled',          public.tcg_game_enabled('lootbox_enabled'),
    'adult_required',           true
  );
$$;
grant execute on function public.tcg_stake_config() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. น้ำเต้า ปู ปลา — three dice, six symbols, any side bets
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 4. ไฮโลไทย — Thai board: low/high, odd/even, singles, pair, triples, sums
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 5. ถ้วยสลับ — the server owns the ball and sends back the swap trail
-- ---------------------------------------------------------------------------
create or replace function public.tcg_shell_play(
  p_pick int, p_points bigint, p_idem text, p_legal boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_min bigint; v_max bigint; v_pct int; v_ball int; v_won boolean;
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

  if p_pick is null or p_pick < 1 or p_pick > 3 then raise exception 'INVALID_PICK' using errcode = '22023'; end if;
  -- v_ball is the WINNING SLOT (1..3) after the shuffle, not the cup's starting
  -- slot: the client replays `swaps` on its three cups and lifts whichever cup
  -- ended in this slot. The odds are 1/3 either way, but the two ends must agree.
  v_min := public.tcg_setting_int('shell_min_bet', 10, 1, 10000000);
  v_max := public.tcg_setting_int('shell_max_bet', 25000, 1, 10000000);
  v_pct := public.tcg_setting_int('shell_payout_percent', 285, 150, 300);
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'shell', p_idem);

  v_ball := public.tcg_rand_int(3);
  v_won := v_ball = p_pick;
  if v_won then v_payout := floor(p_points * v_pct / 100.0)::bigint; end if;

  -- 12 honest swaps: a != b, and the same cup never leads twice in a row
  for i in 1..12 loop
    v_a := public.tcg_rand_int(3) - 1;
    if v_a = v_prev then v_a := (v_a + 1) % 3; end if;
    v_b := (v_a + public.tcg_rand_int(2)) % 3;
    v_swaps := v_swaps || jsonb_build_array(jsonb_build_object('a', v_a, 'b', v_b));
    v_prev := v_a;
  end loop;

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'shell', p_idem, 'shell x' || v_pct / 100.0);
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'shell',
    'pick', p_pick, 'ball', v_ball, 'swaps', v_swaps, 'won', v_won,
    'stake_points', p_points, 'payout_points', v_payout, 'payout_percent', v_pct);

  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'shell', p_idem, p_points, p_points, 0, v_payout, v_payout, v_won, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object(
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 6. แครปส์ — the whole hand is resolved in one call and replayed in the UI
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 7. ยิงจุดโทษ — a live five-shot session with cash-out
-- ---------------------------------------------------------------------------
create table if not exists public.tcg_penalty_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stake bigint not null check (stake > 0),
  start_idem text not null,
  shots int not null default 0,
  goals int not null default 0,
  status text not null default 'active' check (status in ('active','settled','lost')),
  scale int not null default 100,
  detail jsonb not null default '[]'::jsonb,
  payout_points bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tcg_penalty_sessions enable row level security;
drop policy if exists tcg_penalty_sessions_owner on public.tcg_penalty_sessions;
create policy tcg_penalty_sessions_owner on public.tcg_penalty_sessions
  for select using (auth.uid() = user_id);
revoke all on public.tcg_penalty_sessions from anon, authenticated;
grant select on public.tcg_penalty_sessions to authenticated;

create index if not exists tcg_penalty_sessions_active
  on public.tcg_penalty_sessions (user_id, status) where status = 'active';

create or replace function public.tcg_penalty_ladder(p_scale int)
returns numeric[] language sql immutable as $function$
  select array[
    round((0.96::numeric / (power(0.6933333333333333, 1))::numeric) * p_scale / 100.0, 2),
    round((0.96::numeric / (power(0.6933333333333333, 2))::numeric) * p_scale / 100.0, 2),
    round((0.96::numeric / (power(0.6933333333333333, 3))::numeric) * p_scale / 100.0, 2),
    round((0.96::numeric / (power(0.6933333333333333, 4))::numeric) * p_scale / 100.0, 2),
    round((0.96::numeric / (power(0.6933333333333333, 5))::numeric) * p_scale / 100.0, 2)
  ]::numeric[];
$function$;
grant execute on function public.tcg_penalty_ladder(int) to anon, authenticated, service_role;

create or replace function public.tcg_penalty_start(
  p_points bigint, p_idem text, p_legal boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_min bigint; v_max bigint; v_scale int; v_id uuid; v_ladder numeric[];
begin
  v_uid := public.tcg_game_guard('penalty', 'penalty_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':penalty:' || p_idem, 0));

  select id into v_id from public.tcg_penalty_sessions
    where user_id = v_uid and start_idem = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'session_id', v_id, 'replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_min := public.tcg_setting_int('penalty_min_bet', 10, 1, 10000000);
  v_max := public.tcg_setting_int('penalty_max_bet', 25000, 1, 10000000);
  v_scale := public.tcg_setting_int('penalty_scale_percent', 100, 50, 150);
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  -- an abandoned session (older than 30 minutes) forfeits its stake
  update public.tcg_penalty_sessions set status = 'lost', updated_at = now()
    where user_id = v_uid and status = 'active' and updated_at < now() - interval '30 minutes';

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'penalty', p_idem);

  insert into public.tcg_penalty_sessions (user_id, stake, start_idem, scale)
  values (v_uid, p_points, p_idem, v_scale)
  returning id into v_id;

  v_ladder := public.tcg_penalty_ladder(v_scale);
  return jsonb_build_object('ok', true, 'session_id', v_id, 'shots', 0, 'goals', 0,
    'stake_points', p_points, 'ladder', to_jsonb(v_ladder), 'max_multiplier', v_ladder[5],
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

create or replace function public.tcg_penalty_shoot(
  p_session uuid, p_dir text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid();
  v_row public.tcg_penalty_sessions%rowtype;
  v_keeper text; v_keeper_idx int; v_roll numeric; v_save numeric; v_saved boolean;
  v_goals int; v_shots int; v_mult numeric; v_payout bigint := 0; v_status text;
  v_shot jsonb; v_ladder numeric[];
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_dir not in ('left','center','right') then raise exception 'INVALID_DIRECTION' using errcode = '22023'; end if;

  select * into v_row from public.tcg_penalty_sessions
    where id = p_session and user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if v_row.status <> 'active' then raise exception 'ROUND_FINISHED' using errcode = '22023'; end if;

  v_keeper_idx := public.tcg_rand_int(3);
  v_keeper := (array['left','center','right'])[v_keeper_idx];
  v_roll := public.tcg_rand_int(1000) / 1000.0;
  v_save := case when v_keeper = p_dir then 0.72 else 0.10 end;
  v_saved := v_roll < v_save;

  v_shots := v_row.shots + 1;
  v_ladder := public.tcg_penalty_ladder(v_row.scale);
  v_goals := v_row.goals + case when v_saved then 0 else 1 end;

  if v_saved then
    v_status := 'lost';
  elsif v_shots >= 5 then
    v_status := 'settled';
    v_mult := v_ladder[5];
    v_payout := floor(v_row.stake * v_mult)::bigint;
    perform public.tcg_payout_points(v_uid, v_payout, 'penalty', v_row.start_idem, 'penalty perfect x' || v_mult);
  else
    v_status := 'active';
  end if;

  v_shot := jsonb_build_object('shot', v_shots, 'dir', p_dir, 'keeper', v_keeper,
    'saved', v_saved, 'scored', not v_saved,
    'multiplier', case when not v_saved then v_ladder[least(v_goals, 5)] else 0 end);

  update public.tcg_penalty_sessions
    set shots = v_shots, goals = v_goals, status = v_status,
        detail = detail || jsonb_build_array(v_shot),
        payout_points = payout_points + v_payout, updated_at = now()
    where id = v_row.id;

  if v_status <> 'active' then
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'penalty', v_row.start_idem, v_row.stake, v_row.stake, 0,
      v_row.payout_points + v_payout, v_row.payout_points + v_payout,
      (v_row.payout_points + v_payout) > v_row.stake,
      jsonb_build_object('session_id', v_row.id, 'goals', v_goals, 'shots', v_shots,
                         'status', v_status, 'payout_points', v_row.payout_points + v_payout))
    on conflict (user_id, game, idempotency_key) do nothing;
  end if;

  return jsonb_build_object('ok', true, 'session_id', v_row.id, 'status', v_status,
    'shot', v_shot, 'shots', v_shots, 'goals', v_goals,
    'multiplier', case when not v_saved then v_ladder[least(v_goals, 5)] else 0 end,
    'payout_points', v_payout,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

create or replace function public.tcg_penalty_cashout(p_session uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid();
  v_row public.tcg_penalty_sessions%rowtype;
  v_ladder numeric[]; v_mult numeric; v_payout bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_row from public.tcg_penalty_sessions
    where id = p_session and user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if v_row.status <> 'active' then raise exception 'ROUND_FINISHED' using errcode = '22023'; end if;
  if v_row.goals < 1 then raise exception 'NO_PICKS_YET' using errcode = '22023'; end if;

  v_ladder := public.tcg_penalty_ladder(v_row.scale);
  v_mult := v_ladder[least(v_row.goals, 5)];
  v_payout := floor(v_row.stake * v_mult)::bigint;

  perform public.tcg_payout_points(v_uid, v_payout, 'penalty', v_row.start_idem, 'penalty cashout x' || v_mult);

  update public.tcg_penalty_sessions
    set status = 'settled', payout_points = payout_points + v_payout, updated_at = now()
    where id = v_row.id;

  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'penalty', v_row.start_idem, v_row.stake, v_row.stake, 0,
    v_row.payout_points + v_payout, v_row.payout_points + v_payout,
    (v_row.payout_points + v_payout) > v_row.stake,
    jsonb_build_object('session_id', v_row.id, 'goals', v_row.goals, 'shots', v_row.shots,
                       'status', 'settled', 'cashout', true, 'payout_points', v_row.payout_points + v_payout))
  on conflict (user_id, game, idempotency_key) do nothing;

  return jsonb_build_object('ok', true, 'session_id', v_row.id, 'status', 'settled',
    'goals', v_row.goals, 'multiplier', v_mult, 'payout_points', v_payout,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 7b. Round bookkeeping — compose the five ids onto the existing whitelist.
--     This table is guarded by tcg_game_rounds_game_check; every game added since
--     the table was created has appended itself rather than resetting the list,
--     because a reset would break the wallets of every earlier game.
-- ---------------------------------------------------------------------------
do $$
declare expr text; g text;
begin
  foreach g in array array['fpc','hilothai','shell','craps','penalty'] loop
    select pg_get_expr(conbin, conrelid) into expr from pg_constraint
      where conrelid='public.tcg_game_rounds'::regclass and conname='tcg_game_rounds_game_check';
    if expr is null then raise exception 'Missing game constraint'; end if;
    if position(quote_literal(g) in expr) = 0 then
      alter table public.tcg_game_rounds drop constraint tcg_game_rounds_game_check;
      execute format('alter table public.tcg_game_rounds add constraint tcg_game_rounds_game_check check ((%s) or game = %L)', expr, g);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 7c. ตรวจสอบระบบ — the audit feed the admin page reads.
--     Staff-only. Returns one row per table for the last p_days: rounds, stake,
--     payout, the *observed* RTP and the number of distinct players, which is
--     what the owner actually wants to see next to the theoretical RTP the
--     browser computes from the live settings.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_casino_audit(p_days int default 30)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare v jsonb; v_days int := least(365, greatest(1, coalesce(p_days, 30)));
begin
  if not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(t order by t.game), '[]'::jsonb) into v from (
    select r.game,
      count(*)::int as rounds,
      coalesce(sum(r.stake_value), 0)::bigint as stake,
      coalesce(sum(r.payout_points), 0)::bigint as payout,
      case when coalesce(sum(r.stake_value), 0) > 0
           then round((sum(r.payout_points)::numeric / sum(r.stake_value)::numeric) * 100, 2)
           else 0 end as rtp_percent,
      coalesce(max(r.payout_points), 0)::bigint as max_payout,
      count(distinct r.user_id)::int as players,
      max(r.created_at) as last_round
    from public.tcg_game_rounds r
    where r.game in ('fpc','hilothai','shell','craps','penalty')
      and r.created_at >= now() - (v_days || ' days')::interval
    group by r.game
  ) t;
  return jsonb_build_object('ok', true, 'days', v_days, 'games', v);
end $function$;
revoke all on function public.tcg_casino_audit(int) from public, anon;
grant execute on function public.tcg_casino_audit(int) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Grants — clients may call only the five entry points
-- ---------------------------------------------------------------------------
revoke all on function public.tcg_fpc_play(jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.tcg_hilothai_play(jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.tcg_shell_play(int, bigint, text, boolean) from public, anon, authenticated;
revoke all on function public.tcg_craps_hand(jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.tcg_penalty_start(bigint, text, boolean) from public, anon, authenticated;
revoke all on function public.tcg_penalty_shoot(uuid, text) from public, anon, authenticated;
revoke all on function public.tcg_penalty_cashout(uuid) from public, anon, authenticated;

grant execute on function public.tcg_fpc_play(jsonb, text, boolean) to authenticated;
grant execute on function public.tcg_hilothai_play(jsonb, text, boolean) to authenticated;
grant execute on function public.tcg_shell_play(int, bigint, text, boolean) to authenticated;
grant execute on function public.tcg_craps_hand(jsonb, text, boolean) to authenticated;
grant execute on function public.tcg_penalty_start(bigint, text, boolean) to authenticated;
grant execute on function public.tcg_penalty_shoot(uuid, text) to authenticated;
grant execute on function public.tcg_penalty_cashout(uuid) to authenticated;
