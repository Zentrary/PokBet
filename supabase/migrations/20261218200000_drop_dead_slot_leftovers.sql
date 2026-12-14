-- The last furniture of the two cabinets that no longer ship.
--
-- Solara was removed from the product earlier; unlike aztec-gold it still had a config table, an
-- audit table and two RPCs sitting in the database, plus two global switches
-- (`slots_public_enabled`, `slots_real_play_enabled`) that no line of code reads any more — the
-- whole `src/lib/slot` stack went with aztec-gold in 004fc68. Nothing here is reachable, so this
-- only removes dead weight.
--
-- History stays: `tcg_game_rounds` keeps its 5 rows under `game = 'solara'` and the points ledger
-- is untouched, exactly like the 124 rows under `game = 'aztec'`.

begin;

drop table if exists public.tcg_solara_config_audit cascade;
drop table if exists public.tcg_solara_config cascade;

do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'tcg_admin_solara_config',
         'tcg_solara_settle',
         'tcg_validate_solara_settings'
       )
  loop
    execute format('drop function if exists %s cascade', fn.sig);
  end loop;
end $$;

delete from public.tcg_settings
 where key in ('slots_public_enabled', 'slots_real_play_enabled');

commit;
