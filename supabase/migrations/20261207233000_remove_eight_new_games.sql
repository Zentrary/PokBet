-- Remove the eight second-wave cabinets (Craps, Crazy Time, Big Six, Slots, JetX, Pump,
-- Spaceman, Goal) at the owner's request. They shipped in 20261207210000_eight_new_games,
-- were applied to production, and are now withdrawn: the boards did not meet the quality bar.
--
-- This drops the RPCs, the crash-ladder table, the 24 settings and the round history those
-- games wrote, and puts the game check back to exactly what it was before they arrived.
-- Applied to production on 2026-12-07; 20 round rows and 32 ledger rows (all from the
-- admin test account, no real players) were removed with it.

begin;

delete from public.tcg_game_rounds
 where game in ('craps','crazytime','bigsix','slots','jetx','pump','spaceman','goal');

delete from public.tcg_ledger
 where kind in ('craps','crazytime','bigsix','slots','jetx','pump','spaceman','goal');

delete from public.tcg_settings
 where key ~ '^(craps|crazytime|bigsix|slots|jetx|pump|spaceman|goal)_';

-- Signatures as created in the original migration.
drop function if exists public.tcg_eight_play(text, integer, bigint, text, boolean);
drop function if exists public.tcg_eight_wheel_play(text, jsonb, text, boolean);
drop function if exists public.tcg_eight_guard(text);
drop function if exists public.tcg_eight_games_config();
drop function if exists public.tcg_crash_family_start(text, bigint, text, boolean);
drop function if exists public.tcg_crash_family_step(uuid);
drop function if exists public.tcg_crash_family_cashout(uuid);
drop function if exists public.tcg_crash_family_abandon(uuid, text);
drop function if exists public.tcg_crash_family_death_step(numeric, integer);

drop table if exists public.tcg_crash_family_rounds cascade;

-- Back to the pre-eight-games check: the original legacy list plus the Fan Tan / horse pack.
alter table public.tcg_game_rounds drop constraint if exists tcg_game_rounds_game_check;
alter table public.tcg_game_rounds add constraint tcg_game_rounds_game_check check (
  game = any (array['tradeup','casebreak','crash','exchange','mines','plinko','limbo','dice','wheel','keno','coinflip','hilo','tower','blackjack','chicken','baccarat','lootbox','slot','fruit-reels','roulette','sicbo','updown','pokdeng','videopoker','bingo','fish','fantan','scratch','megawheel','claw','penalty','coinpusher','pachinko','goldminer','spacedodge','horseracing','rps','balloon','treasuremap']::text[])
  or game = any (array['fantan_v2','horseracing_v2']::text[])
);

commit;
