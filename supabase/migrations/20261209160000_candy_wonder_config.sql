-- Candy Wonderland: admin-settable configuration + whole-point stakes.
--
-- The slot itself is a client-side demo, but its knobs are stored server-side so an operator can
-- enable/disable the game and pin the staking range without a redeploy. Every value here is an
-- integer: the wallet has no fractional points, so 0.1 / 0.5 style stakes are not representable.
--
-- Bounds are clamped inside the RPCs (not only in the admin form) so a hand-edited row can never
-- hand the browser a stake the ledger would refuse.

-- 1) The settings the registry writes through `tcg_admin_upsert_settings`.
-- `tcg_settings.value` is jsonb; `tcg_game_enabled` unwraps it with `#>> '{}'`, so the toggle is
-- stored as a JSON string and the numbers as JSON numbers.
insert into public.tcg_settings (key, value) values
  ('candy_wonder_enabled', '"1"'::jsonb),
  ('candy_wonder_min_bet', '1'::jsonb),
  ('candy_wonder_max_bet', '200'::jsonb),
  ('candy_wonder_default_bet', '1'::jsonb)
on conflict (key) do nothing;

-- 2) The typed read used by the game page. Clamps exactly like the admin form:
--    min in 1..200, max in 1..200, max >= min, default clamped into [min, max].
create or replace function public.tcg_candy_wonder_config()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with bounds as (
    select
      least(200, greatest(1, public.tcg_setting_num('candy_wonder_min_bet', 1)))::int as min_bet,
      least(200, greatest(1, public.tcg_setting_num('candy_wonder_max_bet', 200)))::int as max_bet
  )
  select jsonb_build_object(
    'enabled',      public.tcg_game_enabled('candy_wonder_enabled'),
    'min_bet',      b.min_bet,
    'max_bet',      greatest(b.min_bet, b.max_bet),
    'default_bet',  least(greatest(b.min_bet, b.max_bet),
                          greatest(b.min_bet,
                                   public.tcg_setting_num('candy_wonder_default_bet', b.min_bet)))::int,
    'feature_buy_cost_x', 100,
    'max_win_x',          25000,
    'rtp_standard',       96.5
  )
  from bounds b;
$$;

grant execute on function public.tcg_candy_wonder_config() to anon, authenticated, service_role;

-- 3) The lobby needs to know the game exists but may be switched off. Fold the flag into the
--    public config so the hub can hide the tile without a second round trip.
create or replace function public.tcg_games_public_config()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare v_uid uuid := auth.uid(); v_confirmed timestamptz; v_cfg jsonb;
begin
  v_cfg := public.tcg_stake_config();
  if v_uid is not null then
    select p.adult_confirmed_at into v_confirmed from public.tcg_profiles p where p.id = v_uid;
  end if;
  return v_cfg || jsonb_build_object(
    'adult_confirmed', v_confirmed is not null,
    'candy_wonder_enabled', public.tcg_game_enabled('candy_wonder_enabled')
  );
end $function$;

grant execute on function public.tcg_games_public_config() to anon, authenticated, service_role;
