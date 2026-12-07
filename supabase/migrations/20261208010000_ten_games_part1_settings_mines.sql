-- 2026-12-08 · Ten new Stake-style originals + Card Mines 5×4 → 5×5.
--
-- Built from docs/game-analysis.md (the approved list: Drill, Moles, Dragon Tower,
-- Snakes, Slide, Darts, Bars, Packs, Rock Paper Scissors, Tome of Life).
--
-- Conventions copied from the Card Mines migration and the arcade instant games:
--   * every RPC is security definer, opens with tcg_game_guard(), takes
--     (p_idem, p_legal_confirmed) and replays a stored result for a repeated key;
--   * stateless single-shot games settle through tcg_stake_take/tcg_payout_points and
--     write one tcg_game_rounds row;
--   * multi-step games (Moles, Dragon Tower, Snakes, Bars, RPS, Tome) keep a round
--     table whose secret columns (mole holes, mine rows, reel results) are revoked
--     from the player role — RLS hides rows, not columns;
--   * all maths lives in SQL so the browser never decides an outcome.
--
-- RTP by game (docs/game-analysis.md carries the derivations):
--   Drill 98% · Moles 98% · Dragon Tower 98% · Snakes 98% · Slide 98%
--   Darts 97.9–98.0% · Bars 97.6–98.4% · Packs 98.0% · RPS 98% · Tome of Life 97.8%
--
-- Everything ships DISABLED (<game>_enabled = 'false'); an administrator enables each
-- board after checking the stake caps and the family's risk appetite.

-- ---------------------------------------------------------------------------
-- 1. Settings
-- ---------------------------------------------------------------------------
insert into public.tcg_settings (key, value) values
  ('drill_enabled', 'false'::jsonb), ('drill_edge_percent', '2'::jsonb),
  ('drill_max_stake', '10000'::jsonb), ('drill_max_multiplier', '2000000'::jsonb),
  ('moles_enabled', 'false'::jsonb), ('moles_edge_percent', '2'::jsonb),
  ('moles_max_stake', '10000'::jsonb),
  ('dragontower_enabled', 'false'::jsonb), ('dragontower_edge_percent', '2'::jsonb),
  ('dragontower_max_stake', '10000'::jsonb),
  ('snakes_enabled', 'false'::jsonb), ('snakes_max_stake', '10000'::jsonb),
  ('slide_enabled', 'false'::jsonb), ('slide_edge_percent', '2'::jsonb),
  ('slide_max_stake', '10000'::jsonb), ('slide_max_target', '1000000'::jsonb),
  ('darts_enabled', 'false'::jsonb), ('darts_max_stake', '10000'::jsonb),
  ('bars_enabled', 'false'::jsonb), ('bars_max_stake', '10000'::jsonb),
  ('packs_enabled', 'false'::jsonb), ('packs_max_stake', '10000'::jsonb),
  ('rps_enabled', 'false'::jsonb), ('rps_edge_percent', '2'::jsonb),
  ('rps_max_stake', '10000'::jsonb), ('rps_max_rounds', '20'::jsonb),
  ('tome_enabled', 'false'::jsonb), ('tome_max_stake', '10000'::jsonb),
  ('tome_bonus_buy', 'true'::jsonb)
on conflict (key) do nothing;

-- Card Mines keeps its settings; only the board size changes.
update public.tcg_settings set value = to_jsonb(24)
 where key = 'mines_mine_limit' and (value #>> '{}')::numeric < 24;
insert into public.tcg_settings (key, value) values ('mines_mine_limit', '24'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Shared config: one master switch + one stake cap per new board
-- ---------------------------------------------------------------------------
create or replace function public.tcg_new_originals_config()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'min_points', (public.tcg_stake_config()->>'min_points')::bigint,
    'daily_rounds', (public.tcg_stake_config()->>'daily_rounds')::int,
    'drill', jsonb_build_object(
      'enabled', public.tcg_game_enabled('drill_enabled'),
      'edge',    least(10, greatest(0, public.tcg_setting_num('drill_edge_percent', 2))),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('drill_max_stake', 10000)))::bigint,
      'max_multiplier', least(2000000, greatest(2, public.tcg_setting_num('drill_max_multiplier', 2000000)))),
    'moles', jsonb_build_object(
      'enabled', public.tcg_game_enabled('moles_enabled'),
      'edge',    least(10, greatest(0, public.tcg_setting_num('moles_edge_percent', 2))),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('moles_max_stake', 10000)))::bigint),
    'dragontower', jsonb_build_object(
      'enabled', public.tcg_game_enabled('dragontower_enabled'),
      'edge',    least(10, greatest(0, public.tcg_setting_num('dragontower_edge_percent', 2))),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('dragontower_max_stake', 10000)))::bigint),
    'snakes', jsonb_build_object(
      'enabled', public.tcg_game_enabled('snakes_enabled'),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('snakes_max_stake', 10000)))::bigint),
    'slide', jsonb_build_object(
      'enabled', public.tcg_game_enabled('slide_enabled'),
      'edge',    least(10, greatest(0, public.tcg_setting_num('slide_edge_percent', 2))),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('slide_max_stake', 10000)))::bigint,
      'max_target', least(4294967000, greatest(2, public.tcg_setting_num('slide_max_target', 1000000)))),
    'darts', jsonb_build_object(
      'enabled', public.tcg_game_enabled('darts_enabled'),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('darts_max_stake', 10000)))::bigint),
    'bars', jsonb_build_object(
      'enabled', public.tcg_game_enabled('bars_enabled'),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('bars_max_stake', 10000)))::bigint),
    'packs', jsonb_build_object(
      'enabled', public.tcg_game_enabled('packs_enabled'),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('packs_max_stake', 10000)))::bigint),
    'rps', jsonb_build_object(
      'enabled', public.tcg_game_enabled('rps_enabled'),
      'edge',    least(10, greatest(0, public.tcg_setting_num('rps_edge_percent', 2))),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('rps_max_stake', 10000)))::bigint,
      'max_rounds', least(20, greatest(1, public.tcg_setting_num('rps_max_rounds', 20)))::int),
    'tome', jsonb_build_object(
      'enabled', public.tcg_game_enabled('tome_enabled'),
      'max_stake', least(10000000, greatest(100, public.tcg_setting_num('tome_max_stake', 10000)))::bigint,
      'bonus_buy', public.tcg_game_enabled('tome_bonus_buy'))
  );
$$;
revoke all on function public.tcg_new_originals_config() from public, anon;
grant execute on function public.tcg_new_originals_config() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Ledger learns the ten names (preserve whatever the cascade built)
-- ---------------------------------------------------------------------------
do $$
declare expr text;
begin
  select pg_get_expr(conbin, conrelid) into expr from pg_constraint
    where conrelid = 'public.tcg_game_rounds'::regclass and conname = 'tcg_game_rounds_game_check';
  if expr is null then raise exception 'Missing expected game round constraint'; end if;
  execute 'alter table public.tcg_game_rounds drop constraint tcg_game_rounds_game_check';
  execute format($f$
    alter table public.tcg_game_rounds add constraint tcg_game_rounds_game_check
      check ((%s) or game in ('drill','moles','dragontower','snakes','slide',
                              'darts','bars','packs','rps','tome'))
    $f$, expr);
end $$;

-- ---------------------------------------------------------------------------
-- 4. Card Mines: 20 → 25 tiles, 1–24 mines
--    multiplier() is already parameterised by p_tiles, so only the entry point and
--    the table default move. Live rounds keep their stored `tiles` (20) and settle
--    with the old maths — no backfill.
-- ---------------------------------------------------------------------------
alter table public.tcg_mines_rounds alter column tiles set default 25;

create or replace function public.tcg_mines_start(
  p_points bigint, p_mines integer, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_cached public.tcg_mines_rounds;
  v_edge numeric; v_max_stake bigint; v_cap numeric; v_min bigint;
  v_positions integer[];
begin
  v_uid := public.tcg_game_guard('mines', 'mines_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':mines:' || p_idem, 0));

  select * into v_cached from public.tcg_mines_rounds r
    where r.user_id = v_uid and r.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', v_cached.stake_value,
      'tiles', v_cached.tiles, 'mines', v_cached.mines_count, 'picks', to_jsonb(v_cached.picks),
      'status', v_cached.status, 'payout_value', v_cached.payout_value, 'replayed', true);
  end if;

  perform public.tcg_mines_close_previous(v_uid);

  v_cfg := public.tcg_stake_config();
  v_edge := (v_cfg->>'mines_edge_percent')::numeric;
  v_max_stake := (v_cfg->>'mines_max_stake')::bigint;
  v_cap := (v_cfg->>'mines_max_multiplier')::numeric;
  v_min := (v_cfg->>'min_points')::bigint;

  -- CHANGED (2026-12-08): 25-tile board (5×5), up to 24 mines
  if p_mines is null or p_mines < 1 or p_mines > 24 then raise exception 'INVALID_MINES' using errcode = '22023'; end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max_stake then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  -- crypto-shuffled sample without replacement: order 25 tiles by crypto ints, take M
  select array_agg(p) into v_positions
    from (select p from generate_series(0, 24) as p
          order by public.tcg_rand_int(1000000) limit p_mines) s;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'mines', p_idem);

  insert into public.tcg_mines_rounds (user_id, idempotency_key, stake_value, points_in,
    tiles, mines_count, mine_positions, picks, edge_percent)
  values (v_uid, p_idem, p_points, p_points, 25, p_mines, v_positions, '{}'::integer[], v_edge)
  returning * into v_cached;

  return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', v_cached.stake_value,
    'tiles', 25, 'mines', p_mines, 'picks', to_jsonb(v_cached.picks), 'status', 'alive',
    'multiplier', 1,
    'next_multiplier', public.tcg_mines_multiplier(25, p_mines, 1, v_edge, v_cap),
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;
grant execute on function public.tcg_mines_start(bigint, integer, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Shared maths (internal only — no client grants)
-- ---------------------------------------------------------------------------

/** Uniform draw in [0,1) with 8 decimal places, from crypto bytes. */
create or replace function public.tcg_rand_unit()
returns numeric language plpgsql volatile security definer set search_path = public, pg_temp as $function$
begin
  return public.tcg_rand_int(100000000)::numeric / 100000000;
end $function$;

/** Weighted pick from parallel arrays; weights are integers (parts per total). */
create or replace function public.tcg_pick_weighted(p_weights integer[])
returns integer language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare v_total integer; v_roll integer; v_acc integer := 0; i integer;
begin
  select coalesce(sum(w), 0) into v_total from unnest(p_weights) w;
  if v_total <= 0 then raise exception 'INVALID_WEIGHTS'; end if;
  v_roll := public.tcg_rand_int(v_total);
  for i in 1 .. array_length(p_weights, 1) loop
    v_acc := v_acc + p_weights[i];
    if v_roll <= v_acc then return i; end if;
  end loop;
  return array_length(p_weights, 1);
end $function$;

/**
 * Dragon Tower multiplier for reaching `p_row` rows.
 * Base 1.96^n on Hard; the five tables are 0.98-adjustments of the same ladder so a
 * player who clears every row is paid ≈98% of the fair 4^9 odds.
 */
create or replace function public.tcg_dragontower_multiplier(p_difficulty text, p_row integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare
  v_tab numeric[];
begin
  -- Easy 4 tiles/3 safe (1.333×), Medium 3/2 (1.500×), Hard 2/1 (2.000×),
  -- Expert 3/1 (3.000×), Master 4/1 (4.000×) — every table is (cols/safe)^row × 0.98.
  if p_row is null or p_row < 1 or p_row > 9 then return 1; end if;
  v_tab := case p_difficulty
    when 'easy'   then array[1.31,1.74,2.32,3.10,4.13,5.51,7.34,9.79,13.05]
    when 'medium' then array[1.47,2.21,3.31,4.96,7.44,11.16,16.74,25.12,37.67]
    when 'hard'   then array[1.96,3.92,7.84,15.68,31.36,62.72,125.44,250.88,501.76]
    when 'expert' then array[2.94,8.82,26.46,79.38,238.14,714.42,2143.26,6429.78,19289.34]
    else               array[3.92,15.68,62.72,250.88,1003.52,4014.08,16056.32,64225.28,256901.12]
  end;
  return v_tab[p_row];
end $function$;

/** Safe tiles in one Dragon Tower row for a difficulty. */
create or replace function public.tcg_dragontower_safe(p_difficulty text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case p_difficulty when 'easy' then 3 when 'medium' then 2
                          when 'hard' then 1 when 'expert' then 1 else 1 end;
$$;

/** Tiles in one Dragon Tower row for a difficulty. */
create or replace function public.tcg_dragontower_cols(p_difficulty text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case p_difficulty when 'easy' then 4 when 'medium' then 3
                          when 'hard' then 2 when 'expert' then 3 else 4 end;
$$;

/** Moles payout for `p_moles` moles hidden after `p_hits` safe holes (0 = busted).
 *
 *  Seven holes, no replacement: P(clear k) = C(7-m, k) / C(7, k). The table is
 *  0.98 / P(k) so the payout is a martingale on survival and every cash-out
 *  strategy returns the same 98%. An earlier table compounded a per-mole ratio
 *  that assumed sampling WITH replacement and its row labels were reversed,
 *  which paid between 114% and 19,216% depending on the mole count.
 */
create or replace function public.tcg_moles_multiplier(p_moles integer, p_hits integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_hits is null or p_hits < 1 then return 1; end if;
  if p_moles < 1 or p_moles > 6 then return 0; end if;
  v_tab := case p_moles
    when 1 then array[1.14,1.37,1.72,2.29,3.43,6.86]
    when 2 then array[1.37,2.06,3.43,6.86,20.58]
    when 3 then array[1.72,3.43,8.57,34.30]
    when 4 then array[2.29,6.86,34.30]
    when 5 then array[3.43,20.58]
    else        array[6.86]
  end;
  if p_hits > cardinality(v_tab) then return v_tab[cardinality(v_tab)]; end if;
  return v_tab[p_hits];
end $function$;

/** Snakes tile multiplier for a difficulty and a board index (1–11).
 *
 *  The board wraps, so survival is not (1-n/11)^5 and the mean product of a
 *  five-roll walk is not (survival * g)^5 either. These ladders were solved by
 *  exhaustion over every five-roll path and every C(11, n) snake board, then
 *  nudged to six decimals so each table's mean product is exactly 0.98. An
 *  earlier table was solved against (1-n/11)^5 and paid 87%-91%.
 */
create or replace function public.tcg_snakes_multiplier(p_difficulty text, p_tile integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_tile is null or p_tile < 1 or p_tile > 11 then return 0; end if;
  v_tab := case p_difficulty
    when 'easy'   then array[0.803,0.852,0.903,0.957,1.014,1.075,1.140,1.208,1.281,1.357,1.439]
    when 'medium' then array[1.011,1.072,1.136,1.205,1.277,1.353,1.435,1.521,1.612,1.709,1.811]
    when 'hard'   then array[1.364,1.446,1.533,1.624,1.722,1.825,1.935,2.051,2.174,2.304,2.443]
    when 'expert' then array[2.092,2.218,2.351,2.492,2.642,2.800,2.968,3.146,3.335,3.535,3.747]
    else               array[5.187,5.369,5.557,5.751,5.953,6.161,6.377,6.600,6.831,7.070,7.317]
  end;
  return v_tab[p_tile];
end $function$;

/**
 * Bars: the value on one of the six bar faces. `p_difficulty` scales the ladder,
 * `p_cells` divides it (a round pays the sum of the chosen cells, so more cells
 * must pay less each). 98% RTP lands within rounding at every combination.
 */
create or replace function public.tcg_bars_multiplier(p_difficulty text, p_cells integer, p_face integer)
returns numeric language plpgsql immutable set search_path = public, pg_temp as $function$
declare v_tab numeric[];
begin
  if p_cells is null or p_cells < 1 or p_cells > 5 then return 0; end if;
  if p_face is null or p_face < 1 or p_face > 6 then return 0; end if;
  v_tab := case p_difficulty
    when 'easy' then case p_cells
      when 1 then array[0.40,0.60,1.20,1.51,3.01,9.04]
      when 2 then array[0.20,0.30,0.60,0.75,1.51,4.52]
      when 3 then array[0.13,0.20,0.40,0.50,1.00,3.01]
      when 4 then array[0.10,0.15,0.30,0.38,0.75,2.26]
      else        array[0.08,0.12,0.24,0.30,0.60,1.81] end
    when 'medium' then case p_cells
      when 1 then array[0.33,0.53,1.17,1.52,3.37,11.91]
      when 2 then array[0.17,0.26,0.59,0.76,1.68,5.95]
      when 3 then array[0.11,0.18,0.39,0.51,1.12,3.97]
      when 4 then array[0.08,0.13,0.29,0.38,0.84,2.98]
      else        array[0.07,0.11,0.23,0.30,0.67,2.38] end
    when 'hard' then case p_cells
      when 1 then array[0.27,0.46,1.12,1.50,3.69,15.40]
      when 2 then array[0.13,0.23,0.56,0.75,1.85,7.70]
      when 3 then array[0.09,0.15,0.37,0.50,1.23,5.13]
      when 4 then array[0.07,0.11,0.28,0.37,0.92,3.85]
      else        array[0.05,0.09,0.22,0.30,0.74,3.08] end
    else case p_cells
      when 1 then array[0.21,0.38,1.05,1.45,3.97,19.53]
      when 2 then array[0.11,0.19,0.53,0.73,1.98,9.76]
      when 3 then array[0.07,0.13,0.35,0.48,1.32,6.51]
      when 4 then array[0.05,0.10,0.26,0.36,0.99,4.88]
      else        array[0.04,0.08,0.21,0.29,0.79,3.91] end
  end;
  return v_tab[p_face];
end $function$;

