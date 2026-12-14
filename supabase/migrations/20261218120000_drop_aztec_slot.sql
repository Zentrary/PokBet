-- Treasures of Aztec was pulled from the product on 2026-12-18. The migrations that built it are
-- gone with the rest of the game; this file tears down the objects the databases that already ran
-- those migrations still carry. Everything is guarded, so a database created from scratch runs it
-- as a no-op.
--
-- Deliberately untouched:
--   * the older aztec-gold cabinet (`tcg_aztec_config`, `tcg_aztec_settle`, `tcg_aztec_gold_*`,
--     `tcg_slot_sessions`) — a different game, left exactly as it was;
--   * the rows in `tcg_game_rounds` and the points ledger that record spins players really made
--     — that is accounting history, not game furniture. The game-round check constraint keeps
--     allowing `game = 'aztec'` so those rows stay valid.

begin;

drop table if exists public.tcg_aztec_pay cascade;
drop table if exists public.tcg_aztec_weights cascade;
drop table if exists public.tcg_aztec_symbols cascade;
drop table if exists public.tcg_aztec_paytable cascade;
drop table if exists public.tcg_aztec_lines cascade;
drop table if exists public.tcg_aztec_state cascade;

do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname like 'tcg_aztec_%'
       -- the aztec-gold cabinet keeps its functions
       and p.proname not in (
         'tcg_aztec_settle',
         'tcg_aztec_gold_settle',
         'tcg_aztec_gold_real_enabled',
         'tcg_aztec_config_effective_enabled'
       )
  loop
    execute format('drop function if exists %s cascade', fn.sig);
  end loop;
end $$;

delete from public.tcg_settings
 where key in (
   'aztec_enabled', 'aztec_max_stake', 'aztec_coin_divisor', 'aztec_buy_multiple', 'aztec_p2tall'
 );

commit;
