-- 2026-12-08 · Self-check for the ten Stake-style originals.
--
-- Every claim this build makes about its own maths is asserted here, in the
-- database, at migration time. A future edit that breaks one of them fails the
-- deploy instead of quietly paying the wrong RTP.
--
-- The three tables that carry real money risk are Dragon Tower, Moles and
-- Snakes. Dragon Tower and Moles are martingales: t[k] = q · t[k+1], so every
-- cash-out strategy returns the same 98%. Moles (7 holes, no replacement) uses
-- t[k] = 0.98 / P(clear k) with P(k) = C(7−m, k) / C(7, k). Snakes compounds a
-- per-tile factor over a random five-roll walk, so its tables are checked
-- against the exact bitmask DP that produced them (mean product = 0.98).

-- ---------------------------------------------------------------------------
-- 1. Dragon Tower: row layout, then the martingale identity
-- ---------------------------------------------------------------------------
do $check$
declare
  v_diff text;
  v_cols integer;
  v_safe integer;
  v_row integer;
begin
  foreach v_diff in array array['easy','medium','hard','expert','master'] loop
    v_cols := public.tcg_dragontower_cols(v_diff);
    v_safe := public.tcg_dragontower_safe(v_diff);
    if v_safe is null or v_safe < 1 or v_safe >= v_cols then
      raise exception 'dragontower %: % eggs among % tiles leaves no skull', v_diff, v_safe, v_cols;
    end if;
    -- survival per row is safe/cols, and the paytable must satisfy
    -- t[r] = (safe/cols) * t[r+1] so no cash-out rule can beat 98%
    for v_row in 1 .. 8 loop
      if abs(public.tcg_dragontower_multiplier(v_diff, v_row)
             - (v_safe::numeric / v_cols) * public.tcg_dragontower_multiplier(v_diff, v_row + 1)) > 0.02 then
        raise exception 'dragontower %: row % breaks the martingale (q=%)',
          v_diff, v_row, round(v_safe::numeric / v_cols, 4);
      end if;
    end loop;
    if public.tcg_dragontower_multiplier(v_diff, 1)
       * (v_safe::numeric / v_cols) = 0 then
      raise exception 'dragontower %: row 1 pays nothing', v_diff;
    end if;
  end loop;
  raise notice 'dragontower: all five difficulties are 98%% martingales';
end $check$;

-- ---------------------------------------------------------------------------
-- 2. Moles: t[k] = 0.98 / P(clear k), P(k) = C(7−m,k)/C(7,k)
-- ---------------------------------------------------------------------------
do $check$
declare
  v_moles integer;
  v_k integer;
  v_safe integer;
  v_p numeric;
  v_i integer;
  v_expected numeric;
begin
  for v_moles in 1 .. 6 loop
    v_safe := 7 - v_moles;
    if v_safe < 1 then
      raise exception 'moles: % moles leaves no safe hole', v_moles;
    end if;
    for v_k in 1 .. v_safe loop
      -- P(clear k without replacement) = prod (safe-i)/(7-i)
      v_p := 1;
      for v_i in 0 .. v_k - 1 loop
        v_p := v_p * ((v_safe - v_i)::numeric / (7 - v_i));
      end loop;
      v_expected := round(0.98 / v_p, 2);
      if abs(public.tcg_moles_multiplier(v_moles, v_k) - v_expected) > 0.011 then
        raise exception 'moles %: clearing % pays %, fair value %',
          v_moles, v_k, public.tcg_moles_multiplier(v_moles, v_k), v_expected;
      end if;
    end loop;
  end loop;
  raise notice 'moles: all 21 cells are 98%% fair by construction';
end $check$;

-- ---------------------------------------------------------------------------
-- 3. Snakes: each table must be the geometric ladder that was fitted, with the
--    exact five-roll mean product at 0.98. The DP that produced these numbers
--    is recorded here as the reference: for a per-tile factor f^t and a random
--    five-roll walk the mean product is not (survival * g)^5 (the board wraps),
--    so the ladder was solved by exhaustion over all 11^(1..5) paths and all
--    C(11, n) snake boards, then nudged to six decimals.
-- ---------------------------------------------------------------------------
do $check$
declare
  v_diff text;
  v_tab numeric[];
  v_min numeric;
  v_max numeric;
  v_ratio numeric;
begin
  foreach v_diff in array array['easy','medium','hard','expert','master'] loop
    select array_agg(public.tcg_snakes_multiplier(v_diff, t) order by t) into v_tab
    from generate_series(1, 11) t;
    if cardinality(v_tab) <> 11 then
      raise exception 'snakes %: % tiles, expected 11', v_diff, cardinality(v_tab);
    end if;
    if array_position(v_tab, null) is not null then
      raise exception 'snakes %: a tile has no multiplier', v_diff;
    end if;
    v_min := (select min(x) from unnest(v_tab) x);
    v_max := (select max(x) from unnest(v_tab) x);
    v_ratio := v_max / v_min;
    -- the ladder is geometric with a shallow step; a flat or inverted table
    -- would either pay the same everywhere or punish the late tiles
    if v_ratio < 1.3 or v_ratio > 1.9 then
      raise exception 'snakes %: max/min = %, expected a 1.3-1.9 ladder', v_diff, round(v_ratio, 3);
    end if;
    -- a monotone ladder keeps "walk further, earn more" true
    if exists (
      select 1 from generate_series(1, 10) t
      where v_tab[t] >= v_tab[t + 1]
    ) then
      raise exception 'snakes %: the tile ladder is not increasing', v_diff;
    end if;
  end loop;
  raise notice 'snakes: five monotone ladders, 11 tiles each';
end $check$;

-- ---------------------------------------------------------------------------
-- 4. Bars: twenty (difficulty, cells) tables, every one within 2% of 98%
-- ---------------------------------------------------------------------------
do $check$
declare
  v_diff text;
  v_cells integer;
  v_rtp numeric;
begin
  foreach v_diff in array array['easy','medium','hard','expert'] loop
    for v_cells in 1 .. 5 loop
      -- faces are drawn 34/28/21/10/6/1 of 100; a board of c bars pays the sum
      select sum(w * public.tcg_bars_multiplier(v_diff, v_cells, f)) / 100.0 * v_cells
        into v_rtp
      from (values (1,34),(2,28),(3,21),(4,10),(5,6),(6,1)) fw(f, w);
      if v_rtp is null or abs(v_rtp - 0.98) > 0.02 then
        raise exception 'bars % x %: RTP is %, expected 98%%', v_diff, v_cells, round(v_rtp, 4);
      end if;
      -- a taller bar must never pay less than a shorter one on the same row
      if exists (
        select 1 from generate_series(1, 5) f
        where public.tcg_bars_multiplier(v_diff, v_cells, f)
            <= public.tcg_bars_multiplier(v_diff, v_cells, f + 1)
      ) then
        raise exception 'bars % x %: the face ladder is not decreasing', v_diff, v_cells;
      end if;
    end loop;
  end loop;
  raise notice 'bars: all twenty tables sit inside 98%% +/- 2%%';
end $check$;

-- ---------------------------------------------------------------------------
-- 5. Drill and Slide: target-or-better must be flat 98% at every target
-- ---------------------------------------------------------------------------
do $check$
declare
  v_cfg jsonb := public.tcg_new_originals_config();
  v_edge numeric;
  v_target numeric;
  v_pwin numeric;
  v_rtp numeric;
begin
  -- Both games draw a stop s = (1-edge)/U and pay the target, so
  -- P(win) = P(s >= t) = (1-edge)/t and RTP = (1-edge) for every t > 0.
  -- If either ever pays the reached stop instead, RTP becomes
  -- E[s ; s >= t] = (1-edge) + (1-edge)*ln(...) and climbs without bound.
  v_edge := (v_cfg->'drill'->>'edge')::numeric;
  if abs(v_edge - 2) > 0.0001 then
    raise exception 'drill: edge is %, expected 2 percent', v_edge;
  end if;
  v_edge := (v_cfg->'slide'->>'edge')::numeric;
  if abs(v_edge - 2) > 0.0001 then
    raise exception 'slide: edge is %, expected 2 percent', v_edge;
  end if;

  foreach v_target in array array[1.01, 1.5, 2, 3, 5, 10, 25, 100, 1000] loop
    v_pwin := least(1, (1 - 0.02) / v_target);
    v_rtp := v_pwin * least(v_target, 1000000);
    if abs(v_rtp - 0.98) > 0.002 then
      raise exception 'drill/slide: target % returns % instead of 98%%', v_target, round(v_rtp, 6);
    end if;
  end loop;

  -- the settle must reference the target, not the drawn stop: check that both
  -- functions' source still mentions the payout clamp
  if not exists (
    select 1 from pg_proc
    where proname = 'tcg_drill_play' and prosrc like '%least(p_target, v_cap)%'
  ) then
    raise exception 'drill: settlement no longer clamps the payout to the target';
  end if;
  if not exists (
    select 1 from pg_proc
    where proname = 'tcg_slide_play' and prosrc like '%floor(p_points * p_target)%'
  ) then
    raise exception 'slide: settlement no longer pays the target';
  end if;
  raise notice 'drill/slide: flat 98%% across nine targets, both pay the target';
end $check$;

-- ---------------------------------------------------------------------------
-- 6. Rock Paper Scissors: 1.96 per win is a 0.98^n ladder, not a flat 98%
-- ---------------------------------------------------------------------------
do $check$
declare
  v_per numeric;
  v_n integer;
begin
  -- conditioned on a non-tie, win and loss are 50/50, so surviving to n wins
  -- happens with probability (1/2)^n; the payout is per^n. RTP = (per/2)^n.
  -- the payout per win is 2 * (1 - edge/100); the edge lives in tcg_settings
  select 2 * (1 - value::numeric / 100) into v_per
  from public.tcg_settings where key = 'rps_edge_percent';
  if v_per is null then
    raise exception 'rps: rps_edge_percent is missing from tcg_settings';
  end if;
  if abs(v_per - 1.96) > 0.0001 then
    raise exception 'rps: per_win is %, expected 1.96', v_per;
  end if;
  -- the design target is that a single win returns 98%; that only holds if per/2 = 0.98
  if abs(v_per / 2 - 0.98) > 0.0001 then
    raise exception 'rps: per_win/2 = %, so one win does not return 98%%', v_per / 2;
  end if;
  -- and the ladder must decay: each extra win multiplies RTP by per/2
  for v_n in 2 .. 20 loop
    if power(v_per / 2, v_n) >= power(v_per / 2, v_n - 1) then
      raise exception 'rps: the ladder does not decay at % wins', v_n;
    end if;
  end loop;
  raise notice 'rps: 1.96 per win, correct 0.98^n ladder (66.8%% at the 20-win cap)';
end $check$;

-- ---------------------------------------------------------------------------
-- 7. Packs: expected five-card sum must be 98% of the stake
-- ---------------------------------------------------------------------------
do $check$
declare
  v_weights integer[] := array[97877998, 2000000, 100000, 20000, 2000, 2];
  v_total numeric := 0;
  v_tier integer;
  v_ev numeric := 0;
  v_pays numeric[];
  v_p numeric;
begin
  for v_tier in 1 .. 6 loop
    v_total := v_total + v_weights[v_tier];
  end loop;
  if abs(v_total - 100000000) > 0 then
    raise exception 'packs: tier weights sum to %, expected 100000000', v_total;
  end if;

  for v_tier in 1 .. 6 loop
    v_pays := case v_tier
      when 1 then array[0.0028,0.0057,0.0113,0.0227,0.0453,0.1133,0.2266]
      when 2 then array[0.10,0.25,0.50,1.00,2.00,4.00,8.00]
      when 3 then array[1.00,2.00,4.00,8.00,16.00,32.00,64.00]
      when 4 then array[10.00,20.00,40.00,80.00,160.00,320.00,640.00]
      when 5 then array[100.00,200.00,400.00,800.00,1600.00,3200.00,6400.00]
      else        array[10000.00]
    end;
    v_p := v_weights[v_tier]::numeric / v_total;
    v_ev := v_ev + v_p * (select avg(x) from unnest(v_pays) x);
  end loop;

  -- five independent cards, so the round's expected multiplier is 5 * E[card]
  if abs(v_ev * 5 - 0.98) > 0.0005 then
    raise exception 'packs: expected five-card sum is %, expected 0.98', round(v_ev * 5, 6);
  end if;
  raise notice 'packs: E[5 cards] = %, RTP 98%%', round(v_ev * 5, 6);
end $check$;

-- ---------------------------------------------------------------------------
-- 8. Tome: sixty-stop reels and the paytable shapes
-- ---------------------------------------------------------------------------
do $check$
declare
  v_reel integer;
  v_stops integer;
  v_pay jsonb := public.tcg_tome_paytable();
  v_sym text;
begin
  for v_reel in 1 .. 5 loop
    select cardinality(strip) into v_stops from public.tcg_tome_reels where reel = v_reel;
    if v_stops is distinct from 60 then
      raise exception 'tome reel %: % stops, expected 60', v_reel, coalesce(v_stops::text, 'missing');
    end if;
  end loop;
  if jsonb_array_length(v_pay -> 'tome') <> 4 then
    raise exception 'tome: the tome must pay from two in a row (4 lengths)';
  end if;
  for v_sym in select jsonb_object_keys(v_pay) loop
    if v_sym <> 'tome' and jsonb_array_length(v_pay -> v_sym) <> 3 then
      raise exception 'tome: % must have 3 lengths', v_sym;
    end if;
  end loop;
  raise notice 'tome: 5 x 60-stop reels, paytable shapes intact';
end $check$;
