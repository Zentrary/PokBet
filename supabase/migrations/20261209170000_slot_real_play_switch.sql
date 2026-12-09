-- Slot real-account kill switch.
--
-- The four slots still have unresolved issues, so points-staked play must be closable for all of
-- them from one place. Demo play stays open. The flag is enforced server-side, not just hidden in
-- the UI: a stale browser that still offers the site wallet must still be refused.
--
-- Storage matches the rest of the settings table: a JSON string read by `#>> '{}'`.

insert into public.tcg_settings (key, value) values
  ('slots_real_play_enabled', '"0"'::jsonb)
on conflict (key) do nothing;

-- Public read: the lobby needs it to label the tiles, the game screens to refuse real play.
create or replace function public.tcg_slots_real_play_enabled()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select lower(coalesce(
    (select s.value #>> '{}' from public.tcg_settings s
      where s.key = 'slots_real_play_enabled'), '0'))
    in ('1','true','on','yes');
$$;

grant execute on function public.tcg_slots_real_play_enabled() to anon, authenticated, service_role;

-- Re-expose it alongside the other public game config so a client can learn the gate in the same
-- round trip it already makes for the stake config.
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
    'slots_real_play_enabled', public.tcg_slots_real_play_enabled()
  );
end $function$;

grant execute on function public.tcg_games_public_config() to anon, authenticated, service_role;

-- Belt and braces: the per-game settlement configs also honour the switch. A client that cached
-- `enabled: true` before the operator closed the gate must still be refused at the database, so
-- each slot's read function reports the gate as closed while the global switch is off.
--
-- These are additive guards: when the global gate is open they behave exactly as before.

create or replace function public.tcg_aztec_config_effective_enabled()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select c.enabled from public.tcg_aztec_config c where c.id), false)
     and public.tcg_slots_real_play_enabled();
$$;

create or replace function public.tcg_solara_config_effective_enabled()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select c.enabled from public.tcg_solara_config c where c.id), false)
     and public.tcg_slots_real_play_enabled();
$$;

grant execute on function public.tcg_aztec_config_effective_enabled() to anon, authenticated, service_role;
grant execute on function public.tcg_solara_config_effective_enabled() to anon, authenticated, service_role;

-- Aztec Gold keeps its config in one jsonb row; surface an effective flag next to it.
create or replace function public.tcg_aztec_gold_real_enabled()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select c.enabled from public.tcg_aztec_gold_config c where c.id), false)
     and public.tcg_slots_real_play_enabled();
$$;

grant execute on function public.tcg_aztec_gold_real_enabled() to anon, authenticated, service_role;
