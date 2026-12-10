-- Naga Fortune: admin-settable configuration + whole-point stakes.
--
-- The cabinet is a client-side demo slot, but its enable flag and staking range are stored
-- server-side so an operator can switch the game off or reprice it without a redeploy. Every
-- value is an integer: the wallet has no fractional points.

-- 1) Settings written by the admin registry through `tcg_admin_upsert_settings`.
insert into public.tcg_settings (key, value) values
  ('naga_fortune_enabled', '"1"'::jsonb),
  ('naga_fortune_min_bet', '1'::jsonb),
  ('naga_fortune_max_bet', '200'::jsonb),
  ('naga_fortune_default_bet', '10'::jsonb)
on conflict (key) do nothing;

-- 2) Typed read used by the lobby. Clamps exactly like the admin form:
--    min in 1..200, max in 1..200, max >= min, default clamped into [min, max].
create or replace function public.tcg_naga_fortune_config()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with bounds as (
    select
      least(200, greatest(1, public.tcg_setting_num('naga_fortune_min_bet', 1)))::int as min_bet,
      least(200, greatest(1, public.tcg_setting_num('naga_fortune_max_bet', 200)))::int as max_bet
  )
  select jsonb_build_object(
    'enabled',      public.tcg_game_enabled('naga_fortune_enabled'),
    'min_bet',      b.min_bet,
    'max_bet',      greatest(b.min_bet, b.max_bet),
    'default_bet',  least(greatest(b.min_bet, b.max_bet),
                          greatest(b.min_bet,
                                   public.tcg_setting_num('naga_fortune_default_bet', b.min_bet)))::int,
    'feature_buy_cost_x', 111,
    'ante_multiplier',    1.25,
    'free_spins',         jsonb_build_object('3', 12, '4', 15, '5', 18),
    'max_win_x',          20000,
    'rtp_standard',       96.3
  )
  from bounds b;
$$;

grant execute on function public.tcg_naga_fortune_config() to anon, authenticated, service_role;

-- 3) Fold the enable flag into the public games config so the hub can hide the tile without a
--    second round trip.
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
    'candy_wonder_enabled', public.tcg_game_enabled('candy_wonder_enabled'),
    'naga_fortune_enabled', public.tcg_game_enabled('naga_fortune_enabled')
  );
end $function$;

grant execute on function public.tcg_games_public_config() to anon, authenticated, service_role;
