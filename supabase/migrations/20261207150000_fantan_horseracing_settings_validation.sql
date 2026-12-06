-- These names contain an underscore before v2, so the shared admin RPC's
-- older casino regex does not validate them. Enforce the same contract even
-- when a privileged client writes through a different settings entry point.
create or replace function public.tcg_validate_new_games_settings()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v numeric;
begin
  if new.key in ('fantan_v2_enabled', 'horseracing_v2_enabled') then
    if not (jsonb_typeof(new.value) = 'boolean' or
      (jsonb_typeof(new.value) = 'string' and (new.value #>> '{}') in ('0', '1'))) then
      raise exception 'NEW_GAME_ENABLED_MUST_BE_0_OR_1' using errcode = '22023';
    end if;
  elsif new.key in ('fantan_v2_max_stake', 'horseracing_v2_max_stake') then
    if jsonb_typeof(new.value) is distinct from 'number' then
      raise exception 'NEW_GAME_MAX_STAKE_MUST_BE_INTEGER' using errcode = '22023';
    end if;
    v := (new.value #>> '{}')::numeric;
    if v < 1 or v > 100000 or trunc(v) <> v then
      raise exception 'NEW_GAME_MAX_STAKE_OUT_OF_RANGE' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.tcg_validate_new_games_settings() from public, anon, authenticated;
drop trigger if exists tcg_validate_new_games_settings on public.tcg_settings;
create trigger tcg_validate_new_games_settings before insert or update of key, value on public.tcg_settings
  for each row execute function public.tcg_validate_new_games_settings();
