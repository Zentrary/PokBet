-- Seasonal theme: operator-set decoration that every visitor sees, with no per-user control.
--
-- `site_theme`  : default | christmas | newyear | halloween | songkran
-- `site_fx_enabled`: "1" mounts the particle layer, "0" keeps the colours only.
--
-- The value is clamped inside a security-definer function, so a hand-edited row can never inject an
-- unknown theme name into the client.

insert into public.tcg_settings (key, value) values
  ('site_theme', '"default"'::jsonb),
  ('site_fx_enabled', '"1"'::jsonb)
on conflict (key) do nothing;

create or replace function public.tcg_site_theme_config()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $function$
  with t as (
    select lower(btrim(coalesce(public.tcg_setting_text('site_theme', 'default'), 'default'))) as raw
  )
  select jsonb_build_object(
    'theme', case when t.raw in ('christmas', 'newyear', 'halloween', 'songkran') then t.raw else 'default' end,
    'effects', public.tcg_game_enabled('site_fx_enabled')
  )
  from t;
$function$;

grant execute on function public.tcg_site_theme_config() to anon, authenticated, service_role;

-- One round trip for the shell: fold both keys into the public config that anon already reads.
create or replace function public.tcg_games_public_config()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare v_uid uuid := auth.uid(); v_confirmed timestamptz; v_cfg jsonb; v_theme jsonb;
begin
  v_cfg := public.tcg_stake_config();
  v_theme := public.tcg_site_theme_config();
  if v_uid is not null then
    select p.adult_confirmed_at into v_confirmed from public.tcg_profiles p where p.id = v_uid;
  end if;
  return v_cfg || jsonb_build_object(
    'adult_confirmed', v_confirmed is not null,
    'candy_wonder_enabled', public.tcg_game_enabled('candy_wonder_enabled'),
    'naga_fortune_enabled', public.tcg_game_enabled('naga_fortune_enabled'),
    'slots_public_enabled', public.tcg_game_enabled('slots_public_enabled'),
    'site_theme', v_theme -> 'theme',
    'site_fx_enabled', (v_theme ->> 'effects')::boolean
  );
end $function$;

grant execute on function public.tcg_games_public_config() to anon, authenticated, service_role;

-- Keep the stored shape the same "1"/"0" the rest of the settings use.
update public.tcg_settings
   set value = to_jsonb(case when value #>> '{}' = '1' then '1' else '0' end)
 where key = 'site_fx_enabled';
