-- Eight second-wave games: Craps, Crazy Time, Big Six, Slots (one RPC per round) and
-- JetX, Pump, Spaceman, Goal (a committed crash ladder with a server-side cash-out).
--
-- Ships enabled, matching the other 43 cabinets already live: the lobby lists the eight
-- games, and a tile that refuses every bet reads as a broken cabinet. Every limit, edge and
-- ceiling below is still an admin knob (tcg_admin_upsert_settings) if any table needs to be
-- pulled. The browser only ever sends bet intentions; the dice, the wheel and the crash point
-- are drawn in the database.

insert into public.tcg_settings(key, value) values
  ('craps_enabled',     '1'::jsonb), ('craps_max_stake',     '10000'::jsonb),
  ('crazytime_enabled', '1'::jsonb), ('crazytime_max_stake', '10000'::jsonb),
  ('bigsix_enabled',    '1'::jsonb), ('bigsix_max_stake',    '10000'::jsonb),
  ('slots_enabled',     '1'::jsonb), ('slots_max_stake',     '10000'::jsonb),
  ('jetx_enabled',      '1'::jsonb), ('jetx_max_stake',      '10000'::jsonb),
  ('jetx_edge_percent', '2.5'::jsonb),  ('jetx_max_multiplier', '50'::jsonb),
  ('pump_enabled',      '1'::jsonb), ('pump_max_stake',      '10000'::jsonb),
  ('pump_edge_percent', '1'::jsonb),    ('pump_max_multiplier', '100'::jsonb),
  ('spaceman_enabled',  '1'::jsonb), ('spaceman_max_stake',  '10000'::jsonb),
  ('spaceman_edge_percent', '3'::jsonb), ('spaceman_max_multiplier', '25'::jsonb),
  ('goal_enabled',      '1'::jsonb), ('goal_max_stake',      '10000'::jsonb),
  ('goal_edge_percent', '2'::jsonb),    ('goal_max_multiplier', '40'::jsonb)
on conflict (key) do nothing;

-- Preserve the database's current list, including any legacy round types.
do $$
declare expr text;
begin
  select pg_get_expr(conbin, conrelid) into expr from pg_constraint
    where conrelid = 'public.tcg_game_rounds'::regclass and conname = 'tcg_game_rounds_game_check';
  if expr is null then raise exception 'Missing expected game round constraint'; end if;
  execute 'alter table public.tcg_game_rounds drop constraint tcg_game_rounds_game_check';
  execute format('alter table public.tcg_game_rounds add constraint tcg_game_rounds_game_check check ((%s) or game in (''craps'', ''crazytime'', ''bigsix'', ''slots'', ''jetx'', ''pump'', ''spaceman'', ''goal''))', expr);
end $$;

-- ---------------------------------------------------------------------------
-- Public config
-- ---------------------------------------------------------------------------
create or replace function public.tcg_eight_games_config()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'craps_enabled',     public.tcg_game_enabled('craps_enabled'),
    'craps_max_stake',   least(100000, greatest(1, public.tcg_setting_num('craps_max_stake', 10000)))::bigint,
    'crazytime_enabled', public.tcg_game_enabled('crazytime_enabled'),
    'crazytime_max_stake', least(100000, greatest(1, public.tcg_setting_num('crazytime_max_stake', 10000)))::bigint,
    'bigsix_enabled',    public.tcg_game_enabled('bigsix_enabled'),
    'bigsix_max_stake',  least(100000, greatest(1, public.tcg_setting_num('bigsix_max_stake', 10000)))::bigint,
    'slots_enabled',     public.tcg_game_enabled('slots_enabled'),
    'slots_max_stake',   least(100000, greatest(1, public.tcg_setting_num('slots_max_stake', 10000)))::bigint,
    'jetx_enabled',      public.tcg_game_enabled('jetx_enabled'),
    'jetx_max_stake',    least(100000, greatest(1, public.tcg_setting_num('jetx_max_stake', 10000)))::bigint,
    'jetx_edge_percent', least(20, greatest(0, public.tcg_setting_num('jetx_edge_percent', 2.5))),
    'jetx_max_multiplier', least(1000, greatest(2, public.tcg_setting_num('jetx_max_multiplier', 50)))::int,
    'pump_enabled',      public.tcg_game_enabled('pump_enabled'),
    'pump_max_stake',    least(100000, greatest(1, public.tcg_setting_num('pump_max_stake', 10000)))::bigint,
    'pump_edge_percent', least(20, greatest(0, public.tcg_setting_num('pump_edge_percent', 1))),
    'pump_max_multiplier', least(1000, greatest(2, public.tcg_setting_num('pump_max_multiplier', 100)))::int,
    'spaceman_enabled',  public.tcg_game_enabled('spaceman_enabled'),
    'spaceman_max_stake', least(100000, greatest(1, public.tcg_setting_num('spaceman_max_stake', 10000)))::bigint,
    'spaceman_edge_percent', least(20, greatest(0, public.tcg_setting_num('spaceman_edge_percent', 3))),
    'spaceman_max_multiplier', least(1000, greatest(2, public.tcg_setting_num('spaceman_max_multiplier', 25)))::int,
    'goal_enabled',      public.tcg_game_enabled('goal_enabled'),
    'goal_max_stake',    least(100000, greatest(1, public.tcg_setting_num('goal_max_stake', 10000)))::bigint,
    'goal_edge_percent', least(20, greatest(0, public.tcg_setting_num('goal_edge_percent', 2))),
    'goal_max_multiplier', least(1000, greatest(2, public.tcg_setting_num('goal_max_multiplier', 40)))::int,
    'min_stake', (public.tcg_stake_config()->>'min_points')::bigint,
    'max_stake', (public.tcg_stake_config()->>'max_value')::bigint
  );
$$;
revoke all on function public.tcg_eight_games_config() from public;
grant execute on function public.tcg_eight_games_config() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Shared guard for the eight games
-- ---------------------------------------------------------------------------
create or replace function public.tcg_eight_guard(p_game text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $function$
declare v_uid uuid;
begin
  v_uid := public.tcg_game_guard(p_game, p_game || '_enabled');
  -- The public site's terms require age 20; keep the stricter floor for the new games.
  if not exists (select 1 from public.tcg_profiles where id = v_uid and status = 'active' and age >= 20) then
    raise exception 'AGE_RESTRICTED' using errcode = '42501';
  end if;
  return v_uid;
end $function$;
revoke all on function public.tcg_eight_guard(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Instant games: craps and slots
-- ---------------------------------------------------------------------------
create or replace function public.tcg_eight_play(
  p_game text, p_choice integer, p_stake bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max bigint; v_old jsonb; v_detail jsonb;
  v_payout bigint := 0; v_won boolean; v_stake bigint := coalesce(p_stake, 0);
  v_rolls int[]; v_first int; v_point int; v_outcome text; v_mult integer;
  v_d int; v_weights int[] := array[26,22,18,14,9,6,3,2];
  v_pay int[][] := array[
    array[12,38,132], array[12,38,132], array[14,53,192], array[22,67,264],
    array[26,108,396], array[53,216,1080], array[108,408,2640], array[264,1080,5280]];
  v_lines int[][] := array[
    array[1,1,1,1,1], array[0,0,0,0,0], array[2,2,2,2,2], array[0,1,2,1,0],
    array[2,1,0,1,2], array[0,0,1,0,0], array[2,2,1,2,2], array[1,0,0,0,1],
    array[1,2,2,2,1], array[1,0,1,0,1], array[1,2,1,2,1], array[0,1,0,1,0],
    array[2,1,2,1,2], array[0,1,1,1,0], array[2,1,1,1,2], array[1,1,0,1,1],
    array[1,1,2,1,1], array[0,0,2,0,0], array[2,2,0,2,2], array[1,0,2,0,1]];
  v_grid int[]; v_r int; v_acc int; v_sym int; v_first_sym int; v_count int;
  v_per_line bigint; v_line_win jsonb := '[]'::jsonb; v_i int; v_reel int;
begin
  if p_game is null or p_game not in ('craps','slots') then raise exception 'INVALID_GAME' using errcode = '22023'; end if;
  if p_idem is null or char_length(p_idem) < 8 or char_length(p_idem) > 128 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  v_uid := public.tcg_eight_guard(p_game);
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_game || ':eight', 0));

  select detail into v_old from public.tcg_game_rounds
    where user_id = v_uid and game = p_game and idempotency_key = p_idem;
  if found then
    if (v_old->>'choice')::int is distinct from p_choice or (v_old->>'stake_value')::bigint is distinct from v_stake then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode = '22023';
    end if;
    return v_old || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_cfg := public.tcg_eight_games_config();
  v_min := (v_cfg->>'min_stake')::bigint;
  v_max := least((v_cfg->>'max_stake')::bigint, (v_cfg->>(p_game || '_max_stake'))::bigint);
  if v_stake < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if v_stake > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_stake, p_game, p_idem);

  if p_game = 'craps' then
    if p_choice not in (1, 2) then raise exception 'INVALID_CHOICE' using errcode = '22023'; end if;
    v_first := public.tcg_new_games_random(6) + public.tcg_new_games_random(6);
    v_rolls := array[v_first];
    v_point := null; v_outcome := null;
    if p_choice = 1 then
      if v_first in (7, 11) then v_outcome := 'win';
      elsif v_first in (2, 3, 12) then v_outcome := 'lose';
      else v_point := v_first; end if;
    else
      if v_first in (7, 11) then v_outcome := 'lose';
      elsif v_first in (2, 3) then v_outcome := 'win';
      elsif v_first = 12 then v_outcome := 'push';
      else v_point := v_first; end if;
    end if;
    if v_point is not null then
      for v_i in 1..40 loop
        v_d := public.tcg_new_games_random(6) + public.tcg_new_games_random(6);
        v_rolls := v_rolls || v_d;
        if v_d = v_point then v_outcome := case when p_choice = 1 then 'win' else 'lose' end; exit; end if;
        if v_d = 7 then v_outcome := case when p_choice = 1 then 'lose' else 'win' end; exit; end if;
      end loop;
    end if;
    if v_outcome is null then v_outcome := 'lose'; end if;
    v_mult := case v_outcome when 'win' then 2 when 'push' then 1 else 0 end;
    v_payout := v_stake * v_mult;
    v_detail := jsonb_build_object('rolls', to_jsonb(v_rolls), 'point', v_point, 'outcome', v_outcome);
  else
    if p_choice is distinct from 1 then raise exception 'INVALID_CHOICE' using errcode = '22023'; end if;
    v_grid := '{}'::int[];
    for v_i in 0..14 loop
      -- tcg_new_games_random() tops out at 64, and the symbol weights total 100 (26+22+18+14+9+6+3+2),
      -- so the 1..100 draw is built from two uniform halves of 50.
      v_r := public.tcg_new_games_random(50) - 1 + 50 * (public.tcg_new_games_random(2) - 1) + 1;
      v_acc := 0; v_sym := 7;
      for v_reel in 0..7 loop
        v_acc := v_acc + v_weights[v_reel + 1];
        if v_r <= v_acc then v_sym := v_reel; exit; end if;
      end loop;
      v_grid := v_grid || v_sym;
    end loop;
    v_per_line := v_stake / 20;
    v_payout := 0; v_line_win := '[]'::jsonb;
    for v_i in 0..19 loop
      v_first_sym := v_grid[v_lines[v_i + 1][1] + 1];
      v_count := 1;
      for v_reel in 1..4 loop
        if v_grid[v_reel * 3 + v_lines[v_i + 1][v_reel + 1] + 1] = v_first_sym then
          v_count := v_count + 1;
        else exit; end if;
      end loop;
      if v_count >= 3 then
        v_payout := v_payout + v_per_line * v_pay[v_first_sym + 1][v_count - 2];
        v_line_win := v_line_win || jsonb_build_array(jsonb_build_object(
          'line', v_i, 'symbol', v_first_sym, 'count', v_count,
          'multiplier', v_pay[v_first_sym + 1][v_count - 2],
          'payout', v_per_line * v_pay[v_first_sym + 1][v_count - 2]));
      end if;
    end loop;
    v_detail := jsonb_build_object('grid', to_jsonb(v_grid), 'paylines', v_line_win);
  end if;

  v_won := v_payout > v_stake;
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, p_game, p_idem, p_game || ' win');
  end if;
  v_detail := v_detail || jsonb_build_object(
    'ok', true, 'game', p_game, 'choice', p_choice, 'stake_value', v_stake,
    'payout_points', v_payout, 'net', v_payout - v_stake, 'won', v_won);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, p_game, p_idem, v_stake, v_stake, 0, v_payout, v_payout, v_won, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object('replayed', false,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;
revoke all on function public.tcg_eight_play(text, integer, bigint, text, boolean) from public, anon;
grant execute on function public.tcg_eight_play(text, integer, bigint, text, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Wheels: Crazy Time and Big Six (multi-bet)
-- ---------------------------------------------------------------------------
create or replace function public.tcg_eight_wheel_play(
  p_game text, p_bets jsonb, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max bigint; v_old jsonb; v_detail jsonb;
  v_segments text[]; v_payouts numeric[];
  v_bet jsonb; v_choice int; v_points bigint; v_total bigint := 0;
  v_clean jsonb := '[]'::jsonb; v_seg int; v_label text; v_mult numeric; v_won bigint;
  v_payout bigint := 0; v_settled jsonb := '[]'::jsonb; v_top numeric := 1; v_bonus numeric := 1;
  v_bonus_tables jsonb; v_bonus_id text; v_r numeric; v_acc numeric;
  v_top_table jsonb; v_i int;
begin
  if p_game is null or p_game not in ('crazytime','bigsix') then raise exception 'INVALID_GAME' using errcode = '22023'; end if;
  if p_idem is null or char_length(p_idem) < 8 or char_length(p_idem) > 128 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  v_uid := public.tcg_eight_guard(p_game);
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_game || ':wheel', 0));

  v_cfg := public.tcg_eight_games_config();
  v_min := (v_cfg->>'min_stake')::bigint;
  v_max := least((v_cfg->>'max_stake')::bigint, (v_cfg->>(p_game || '_max_stake'))::bigint);

  if p_bets is null or jsonb_typeof(p_bets) <> 'array' or jsonb_array_length(p_bets) < 1 or jsonb_array_length(p_bets) > 8 then
    raise exception 'INVALID_BETS' using errcode = '22023';
  end if;
  for v_bet in select value from jsonb_array_elements(p_bets) loop
    v_choice := case when coalesce(v_bet->>'c', '') ~ '^[0-9]+$' then (v_bet->>'c')::int else 0 end;
    v_points := case when coalesce(v_bet->>'p', '') ~ '^[0-9]+$' then (v_bet->>'p')::bigint else 0 end;
    if v_choice < 1 or v_choice > 8 then raise exception 'INVALID_BET' using errcode = '22023'; end if;
    if v_points <= 0 then raise exception 'INVALID_BET' using errcode = '22023'; end if;
    v_total := v_total + v_points;
    if v_total > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
    v_clean := v_clean || jsonb_build_array(jsonb_build_object('c', v_choice, 'p', v_points));
  end loop;
  if v_total < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;

  select detail into v_old from public.tcg_game_rounds
    where user_id = v_uid and game = p_game and idempotency_key = p_idem;
  if found then
    if (v_old->>'stake_value')::bigint is distinct from v_total then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode = '22023';
    end if;
    return v_old || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_total, p_game, p_idem);

  -- segment tables, identical to src/lib/new-games.ts
  if p_game = 'bigsix' then
    v_segments := array['1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1',
                        '2','2','2','2','2','2','2','2','2','2','2','2','2','2','2',
                        '5','5','5','5','5','5','5',
                        '10','10','10','10',
                        '20','20','J','L'];
    v_payouts := array[2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,
                       3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,
                       6,6,6,6,6,6,6,
                       11,11,11,11,
                       21,21,41,41];
  else
    v_segments := array['1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1','1',
                        '2','2','2','2','2','2','2','2','2','2','2','2','2',
                        '5','5','5','5','5','5','5',
                        '10','10','10','10',
                        'CF','CF','CF','CF','CH','CH','PK','PK','CT'];
    v_payouts := array[2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,
                       3.4,3.4,3.4,3.4,3.4,3.4,3.4,3.4,3.4,3.4,3.4,3.4,3.4,
                       6,6,6,6,6,6,6,
                       11,11,11,11,
                       0,0,0,0,0,0,0,0,0];
  end if;

  v_seg := public.tcg_new_games_random(54);
  v_label := v_segments[v_seg];
  v_mult := v_payouts[v_seg];

  -- Top Slot (Crazy Time): a multiplier that lifts the winning payout.
  if p_game = 'crazytime' then
    v_top_table := jsonb_build_array(
      jsonb_build_object('m', 1, 'w', 915), jsonb_build_object('m', 2, 'w', 50),
      jsonb_build_object('m', 3, 'w', 20), jsonb_build_object('m', 5, 'w', 10),
      jsonb_build_object('m', 10, 'w', 5));
    -- 1..1000 from three bounded draws: (0..9)*100 + (0..9)*10 + (0..9) + 1.
    v_r := (public.tcg_new_games_random(10) - 1) * 100
         + (public.tcg_new_games_random(10) - 1) * 10
         + public.tcg_new_games_random(10);
    v_acc := 0; v_top := 1;
    for v_i in 0..4 loop
      v_acc := v_acc + (v_top_table->v_i->>'w')::numeric;
      if v_r <= v_acc then v_top := (v_top_table->v_i->>'m')::numeric; exit; end if;
    end loop;
  end if;

  -- bonus round draw
  if v_mult = 0 then
    v_bonus_tables := jsonb_build_object(
      'coinflp', jsonb_build_array(jsonb_build_object('m',2,'w',30),jsonb_build_object('m',5,'w',30),jsonb_build_object('m',10,'w',20),jsonb_build_object('m',20,'w',12),jsonb_build_object('m',50,'w',8)),
      'cashhunt', jsonb_build_array(jsonb_build_object('m',5,'w',30),jsonb_build_object('m',10,'w',30),jsonb_build_object('m',20,'w',20),jsonb_build_object('m',50,'w',12),jsonb_build_object('m',100,'w',8)),
      'pachinko', jsonb_build_array(jsonb_build_object('m',5,'w',30),jsonb_build_object('m',10,'w',30),jsonb_build_object('m',20,'w',20),jsonb_build_object('m',50,'w',12),jsonb_build_object('m',100,'w',8)),
      'crazytime', jsonb_build_array(jsonb_build_object('m',10,'w',31),jsonb_build_object('m',20,'w',30),jsonb_build_object('m',50,'w',20),jsonb_build_object('m',100,'w',12),jsonb_build_object('m',200,'w',7)));
    v_bonus_id := case v_label when 'CF' then 'coinflp' when 'CH' then 'cashhunt' when 'PK' then 'pachinko' else 'crazytime' end;
    -- 1..100 from two bounded draws of 50.
    v_r := (public.tcg_new_games_random(50) - 1 + 50 * (public.tcg_new_games_random(2) - 1))::numeric;
    v_acc := 0; v_bonus := 1;
    for v_i in 0..4 loop
      v_acc := v_acc + (v_bonus_tables->v_bonus_id->v_i->>'w')::numeric;
      if v_r <= v_acc then v_bonus := (v_bonus_tables->v_bonus_id->v_i->>'m')::numeric; exit; end if;
    end loop;
    v_mult := v_bonus;
  end if;

  for v_bet in select value from jsonb_array_elements(v_clean) loop
    v_choice := (v_bet->>'c')::int;
    v_points := (v_bet->>'p')::bigint;
    if v_segments[v_seg] = (case v_choice
        when 1 then '1' when 2 then '2' when 3 then '5' when 4 then '10'
        when 5 then 'CF' when 6 then 'CH' when 7 then 'PK' when 8 then 'CT' end) then
      v_won := floor(v_points * v_mult * v_top / 10) * 10;
      v_payout := v_payout + v_won;
      v_settled := v_settled || jsonb_build_array(jsonb_build_object(
        'choice', v_choice, 'points', v_points, 'multiplier', v_mult * v_top, 'payout', v_won));
    end if;
  end loop;

  v_detail := jsonb_build_object(
    'segment', v_seg, 'label', v_label, 'top_multiplier', v_top,
    'bonus_multiplier', case when v_bonus > 1 then v_bonus else null end,
    'bets', v_settled, 'stake_value', v_total);
  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, p_game, p_idem, p_game || ' win');
  end if;
  v_detail := v_detail || jsonb_build_object(
    'ok', true, 'game', p_game, 'payout_points', v_payout, 'net', v_payout - v_total,
    'won', v_payout > v_total);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, p_game, p_idem, v_total, v_total, 0, v_payout, v_payout, v_payout > v_total, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object('replayed', false,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;
revoke all on function public.tcg_eight_wheel_play(text, jsonb, text, boolean) from public, anon;
grant execute on function public.tcg_eight_wheel_play(text, jsonb, text, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Crash family: JetX, Pump, Spaceman, Goal
-- ---------------------------------------------------------------------------
create table if not exists public.tcg_crash_family_rounds (
  id uuid primary key default gen_random_uuid(),
  game text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  stake_value bigint not null,
  points_in bigint not null default 0,
  cards_in integer not null default 0,
  crash_step integer not null,
  max_step integer not null,
  edge_percent numeric not null,
  death_step integer not null,
  survives_to integer not null default 0,
  payout_value bigint not null default 0,
  status text not null default 'alive' check (status in ('alive','busted','cashed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists tcg_crash_family_rounds_idem
  on public.tcg_crash_family_rounds (game, user_id, idempotency_key);
create index if not exists tcg_crash_family_rounds_open
  on public.tcg_crash_family_rounds (user_id, game, status) where status = 'alive';

alter table public.tcg_crash_family_rounds enable row level security;
drop policy if exists "own crash family read" on public.tcg_crash_family_rounds;
create policy "own crash family read" on public.tcg_crash_family_rounds
  for select using (user_id = auth.uid() or public.tcg_is_staff());
revoke all on public.tcg_crash_family_rounds from anon;
grant select on public.tcg_crash_family_rounds to authenticated;

create or replace function public.tcg_crash_family_death_step(p_edge numeric, p_max_step integer)
returns integer language sql volatile security definer set search_path = public, pg_temp as $$
  with r as (
    -- uniform on (0,1]; three bounded draws because tcg_new_games_random caps at 64
    select greatest(((public.tcg_new_games_random(10) - 1)
          + 10 * (public.tcg_new_games_random(10) - 1)
          + 100 * (public.tcg_new_games_random(10) - 1))::numeric / 1000, 0.001) as u
  ),
  -- p_edge is a percentage (2.5 = 2.5%); the 0.1%–50% bound applies to the fraction,
  -- not to the raw percentage, or every table's edge would clamp to 0.5%.
  s as (select 1 - least(0.5, greatest(0.001, p_edge / 100)) as surv),
  -- Death rung K = floor(ln(u) / ln(surv)); K = 0 means the round dies before the first rung.
  -- P(K > s) = surv^(s+1), so a cash-out at rung s (multiplier surv^-s) returns
  -- surv^(s+1) * surv^-s = surv in expectation — that one extra factor of surv is the whole
  -- house edge; without it every cash-out returns exactly 100%.
  geo as (select floor(ln(u) / ln(surv))::int as k from r, s)
  select least(greatest(coalesce(k, p_max_step), 0), p_max_step) from geo;
$$;
revoke all on function public.tcg_crash_family_death_step(numeric, integer) from public, anon, authenticated;

create or replace function public.tcg_crash_family_start(
  p_game text, p_points bigint, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_edge numeric; v_max_mult int; v_max_stake bigint; v_max_step int;
  v_death int; v_stake bigint := coalesce(p_points, 0); v_r public.tcg_crash_family_rounds;
begin
  if p_game is null or p_game not in ('jetx','pump','spaceman','goal') then
    raise exception 'INVALID_GAME' using errcode = '22023'; end if;
  if p_idem is null or char_length(p_idem) < 8 or char_length(p_idem) > 128 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501'; end if;
  v_uid := public.tcg_eight_guard(p_game);
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_game || ':family', 0));

  select * into v_r from public.tcg_crash_family_rounds r
    where r.game = p_game and r.user_id = v_uid and r.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'round_id', v_r.id, 'game', p_game,
      'stake_value', v_r.stake_value, 'max_step', v_r.max_step, 'step', v_r.survives_to,
      'status', v_r.status, 'multiplier', null, 'replayed', true);
  end if;

  -- one live round per player and game; an abandoned round is closed first
  perform public.tcg_crash_family_abandon(v_uid, p_game);

  v_cfg := public.tcg_eight_games_config();
  v_edge := (v_cfg->>(p_game || '_edge_percent'))::numeric;
  v_max_mult := (v_cfg->>(p_game || '_max_multiplier'))::int;
  v_max_stake := least((v_cfg->>'max_stake')::bigint, (v_cfg->>(p_game || '_max_stake'))::bigint);
  if v_stake < (v_cfg->>'min_stake')::bigint then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if v_stake > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  v_max_step := greatest(1, floor(ln(v_max_mult) / ln(1 / (1 - least(0.5, greatest(0.001, v_edge / 100)))))::int);

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_stake, p_game, p_idem);
  v_death := public.tcg_crash_family_death_step(v_edge, v_max_step);

  insert into public.tcg_crash_family_rounds (game, user_id, idempotency_key, stake_value, points_in,
    cards_in, crash_step, max_step, edge_percent, death_step)
  values (p_game, v_uid, p_idem, v_stake, v_stake, 0, 0, v_max_step, v_edge, v_death)
  returning * into v_r;

  return jsonb_build_object('ok', true, 'round_id', v_r.id, 'game', p_game,
    'stake_value', v_stake, 'max_step', v_max_step, 'step', 0, 'status', 'alive',
    'multiplier', 1.00, 'next_multiplier', round((1 / (1 - v_edge / 100))::numeric, 4),
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;
revoke all on function public.tcg_crash_family_start(text, bigint, text, boolean) from public, anon;
grant execute on function public.tcg_crash_family_start(text, bigint, text, boolean) to authenticated, service_role;

create or replace function public.tcg_crash_family_step(p_round_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid(); v_r public.tcg_crash_family_rounds; v_mult numeric; v_survive boolean;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_crash_family_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'game', v_r.game, 'status', v_r.status, 'step', v_r.survives_to,
      'multiplier', round(power(1 / (1 - v_r.edge_percent / 100), v_r.survives_to), 4),
      'payout_value', v_r.payout_value);
  end if;

  v_survive := (v_r.survives_to + 1) < v_r.death_step;
  if v_survive then
    update public.tcg_crash_family_rounds
      set survives_to = survives_to + 1, crash_step = survives_to + 1, updated_at = now()
      where id = v_r.id returning * into v_r;
    v_mult := round(power(1 / (1 - v_r.edge_percent / 100), v_r.survives_to), 4);
    return jsonb_build_object('ok', true, 'game', v_r.game, 'status', 'alive', 'step', v_r.survives_to,
      'multiplier', v_mult, 'payout_value', floor(v_r.stake_value * v_mult),
      'next_multiplier', round(power(1 / (1 - v_r.edge_percent / 100), v_r.survives_to + 1), 4));
  else
    update public.tcg_crash_family_rounds
      set status = 'busted', crash_step = survives_to + 1, payout_value = 0, updated_at = now()
      where id = v_r.id returning * into v_r;
    v_mult := round(power(1 / (1 - v_r.edge_percent / 100), v_r.survives_to), 4);
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in, cards_in,
      payout_points, payout_value, won, detail)
    values (v_r.user_id, v_r.game, v_r.idempotency_key, v_r.stake_value, v_r.points_in, v_r.cards_in,
      0, 0, false, jsonb_build_object('ok', true, 'game', v_r.game, 'won', false,
        'stake_value', v_r.stake_value, 'step', v_r.survives_to, 'multiplier', v_mult))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'game', v_r.game, 'status', 'busted', 'step', v_r.survives_to,
      'multiplier', v_mult, 'payout_value', 0);
  end if;
end $function$;
revoke all on function public.tcg_crash_family_step(uuid) from public, anon;
grant execute on function public.tcg_crash_family_step(uuid) to authenticated, service_role;

create or replace function public.tcg_crash_family_cashout(p_round_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid(); v_r public.tcg_crash_family_rounds; v_payout bigint; v_mult numeric;
  v_cfg jsonb; v_max numeric; v_result jsonb;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_crash_family_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  if v_r.status = 'cashed' then
    return jsonb_build_object('ok', true, 'game', v_r.game, 'status', 'cashed',
      'payout_points', v_r.payout_value,
      'multiplier', round(v_r.payout_value::numeric / greatest(v_r.stake_value, 1), 4));
  end if;
  if v_r.status <> 'alive' then raise exception 'ROUND_NOT_ALIVE' using errcode = '22023'; end if;
  if v_r.survives_to = 0 then raise exception 'NOTHING_TO_CASH' using errcode = '22023'; end if;

  v_mult := round(power(1 / (1 - v_r.edge_percent / 100), v_r.survives_to), 4);
  v_cfg := public.tcg_eight_games_config();
  v_max := (v_cfg->>(v_r.game || '_max_multiplier'))::numeric;
  if v_max is not null and v_mult > v_max then v_mult := v_max; end if;
  v_payout := least(floor(v_r.stake_value * v_mult), 100000000);

  perform public.tcg_payout_points(v_r.user_id, v_payout, v_r.game, v_r.idempotency_key,
    v_r.game || ' cash-out ×' || v_mult);
  update public.tcg_crash_family_rounds
    set status = 'cashed', payout_value = v_payout, updated_at = now() where id = v_r.id;

  v_result := jsonb_build_object('ok', true, 'game', v_r.game, 'won', true, 'status', 'cashed',
    'step', v_r.survives_to, 'multiplier', v_mult, 'stake_value', v_r.stake_value,
    'payout_points', v_payout, 'payout_value', v_payout,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in, cards_in,
    payout_points, payout_value, won, detail)
  values (v_r.user_id, v_r.game, v_r.idempotency_key, v_r.stake_value, v_r.points_in, v_r.cards_in,
    v_payout, v_payout, true, v_result)
  on conflict (user_id, game, idempotency_key) do nothing;
  return v_result;
end $function$;
revoke all on function public.tcg_crash_family_cashout(uuid) from public, anon;
grant execute on function public.tcg_crash_family_cashout(uuid) to authenticated, service_role;

create or replace function public.tcg_crash_family_abandon(p_uid uuid, p_game text)
returns void language plpgsql security definer set search_path = public, pg_temp as $function$
declare v_r public.tcg_crash_family_rounds;
begin
  for v_r in select * from public.tcg_crash_family_rounds r
    where r.user_id = p_uid and r.game = p_game and r.status = 'alive' for update
  loop
    update public.tcg_crash_family_rounds set status = 'busted', payout_value = 0, updated_at = now()
      where id = v_r.id;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_r.user_id, v_r.game, v_r.idempotency_key, v_r.stake_value, v_r.points_in, v_r.cards_in,
      0, 0, false, jsonb_build_object('ok', true, 'game', v_r.game, 'won', false,
        'stake_value', v_r.stake_value, 'step', v_r.survives_to, 'abandoned', true))
    on conflict (user_id, game, idempotency_key) do nothing;
  end loop;
end $function$;
revoke all on function public.tcg_crash_family_abandon(uuid, text) from public, anon, authenticated;
