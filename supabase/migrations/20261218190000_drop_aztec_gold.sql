-- The aztec-gold cabinet left the product on 2026-12-18: it had no route, no lobby tile and no
-- admin page any more, so its backend was unreachable code. Its migrations are gone with it; this
-- file tears down the objects the live database still carried.
--
-- Kept on purpose: the ledgers. `tcg_game_rounds` holds 124 rows under `game = 'aztec'` (the
-- earlier cabinet's real spins) and the points ledger is untouched — those are accounting, and the
-- table's game check constraint keeps allowing 'aztec' so the rows stay valid.

begin;

drop table if exists public.tcg_aztec_config_audit cascade;
drop table if exists public.tcg_aztec_config cascade;
drop table if exists public.tcg_slot_sessions cascade;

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
         'tcg_admin_aztec_config',
         'tcg_aztec_config_effective_enabled',
         'tcg_aztec_settle',
         'tcg_aztec_gold_settle',
         'tcg_aztec_gold_real_enabled',
         'tcg_validate_aztec_gold_settings'
       )
  loop
    execute format('drop function if exists %s cascade', fn.sig);
  end loop;
end $$;

commit;
