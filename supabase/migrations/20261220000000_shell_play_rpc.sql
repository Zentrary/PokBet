-- Repair: ถ้วยสลับ's play entry point never reached this database.
--
-- The UI shipped in 20261213090000_five_new_casino_games.sql, but on the hosted project the
-- migration did not run (no tcg_shell_play, no shell_* settings), so every real-mode pick
-- died with `Could not find the function public.tcg_shell_play(p_idem, p_legal, p_pick,
-- p_points)` and the table showed "เกิดข้อผิดพลาด ลองอีกครั้ง".
--
-- Everything here is idempotent, so it is safe to run whether the five-games migration was
-- applied in full, in part, or not at all: `create or replace` for the function, and
-- `on conflict do nothing` for the seeded settings.
--
-- Order of play (the UI does the first two beats locally, the server owns the last one):
--   bet → reveal (red ball under the middle cup) → fast shuffle → pick → settle
-- The shuffle on screen is theatre: the winning slot is drawn when the pick arrives, so the
-- player cannot track the ball and a patched client gains nothing.

begin;

-- 1. Shell knobs. Defaults match DEFAULT_CASINO_CONFIG and src/lib/shell.ts.
insert into public.tcg_settings (key, value) values
  ('shell_enabled',        '"1"'::jsonb),
  ('shell_min_bet',        '10'::jsonb),
  ('shell_max_bet',        '25000'::jsonb),
  ('shell_payout_percent', '285'::jsonb)
on conflict (key) do nothing;

-- 2. The entry point.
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

revoke all on function public.tcg_shell_play(int, bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.tcg_shell_play(int, bigint, text, boolean) to authenticated;

-- 3. Round bookkeeping. `tcg_game_rounds_game_check` never learned about the five new
--    cabinets either, so the INSERT at the end of tcg_shell_play died with
--    "new row for relation tcg_game_rounds violates check constraint". Append the names
--    instead of resetting the list: a reset would drop every earlier game's rows.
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

-- 4. Expose the shell knobs to the browser (stake clamping) and to Admin → Games.
--    Same body as 20261213090000, only the key filter changed, so this only adds the
--    fpc/hilothai/shell/craps/penalty prefixes that migration introduced.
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

commit;
