-- Site-wide slot shelf switch.
--
-- Every slot game stays in the codebase and in the routes; this flag only controls whether the
-- public site lists them and whether a direct URL opens. Admin → Games owns the switch, so nothing
-- has to be deleted to "close" the shelf and nothing has to be re-written to reopen it.

-- 1) Default: hidden. The operator turns the shelf on when the games are ready.
insert into public.tcg_settings (key, value) values
  ('slots_public_enabled', '"0"'::jsonb)
on conflict (key) do nothing;

-- 2) Expose it through the public config RPC so guests (anon) can read the flag without a policy
--    on tcg_settings. Same body as 20261210160000 plus the new key.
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
    'naga_fortune_enabled', public.tcg_game_enabled('naga_fortune_enabled'),
    'slots_public_enabled', public.tcg_game_enabled('slots_public_enabled')
  );
end $function$;

grant execute on function public.tcg_games_public_config() to anon, authenticated, service_role;

-- 3) Admin writes go through the existing settings RPC; keep the value in the same "1"/"0" shape
--    tcg_game_enabled() reads. Normalise any hand-edited JSON to a string.
update public.tcg_settings
   set value = to_jsonb(case when value #>> '{}' = '1' then '1' else '0' end)
 where key = 'slots_public_enabled';
