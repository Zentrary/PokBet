-- 2026-12-05 · Remove the 13-game arcade expansion at the owner's request.
--
-- The thirteen games (fantan, scratch, megawheel, claw, penalty, coinpusher,
-- pachinko, goldminer, spacedodge, horseracing, rps, balloon, treasuremap) are
-- gone from the app: routes, components, covers, catalogue entries, admin
-- registry, stake builder, guides and page titles are all deleted in the same
-- change. This migration removes the server side for databases that already ran
-- 20261204000100_arcade_expansion_13.sql.
--
-- Everything is guarded, so the migration is a no-op on a database that never
-- received the expansion.
--
-- Deliberately NOT touched:
--   * tcg_game_rounds rows for those game names. They are the player's betting
--     history and the payout ledger references them; deleting them would rewrite
--     settled money. The rounds check constraint therefore keeps the legacy names
--     so old rows stay valid, even though no new row can be written for a game
--     whose RPC no longer exists.
--   * Historical migrations (they are the record of what shipped and when).

-- ---------------------------------------------------------------------------
-- 1. Drop the 21 RPCs the expansion added
-- ---------------------------------------------------------------------------
drop function if exists public.tcg_fantan_play(bigint, integer, text, boolean);
drop function if exists public.tcg_scratch_play(bigint, text, boolean);
drop function if exists public.tcg_megawheel_play(bigint, text, boolean);
drop function if exists public.tcg_claw_play(bigint, text, boolean);
drop function if exists public.tcg_coinpusher_play(bigint, text, boolean);
drop function if exists public.tcg_pachinko_play(bigint, text, boolean);
drop function if exists public.tcg_goldminer_play(bigint, text, boolean);
drop function if exists public.tcg_horseracing_play(bigint, integer, text, boolean);
drop function if exists public.tcg_rps_play(bigint, text, text, boolean);
drop function if exists public.tcg_penalty_start(bigint, text, boolean);
drop function if exists public.tcg_penalty_shoot(text, integer, text, boolean);
drop function if exists public.tcg_penalty_cashout(text, text, boolean);
drop function if exists public.tcg_spacedodge_start(bigint, text, boolean);
drop function if exists public.tcg_spacedodge_step(text, text, boolean);
drop function if exists public.tcg_spacedodge_cashout(text, text, boolean);
drop function if exists public.tcg_balloon_start(bigint, text, boolean);
drop function if exists public.tcg_balloon_pump(text, text, boolean);
drop function if exists public.tcg_balloon_cashout(text, text, boolean);
drop function if exists public.tcg_treasuremap_start(bigint, text, boolean);
drop function if exists public.tcg_treasuremap_step(text, text, boolean);
drop function if exists public.tcg_treasuremap_cashout(text, text, boolean);

-- ---------------------------------------------------------------------------
-- 2. Delete the 26 settings keys (enabled + max stake per game)
-- ---------------------------------------------------------------------------
delete from public.tcg_settings
where key in (
  'fantan_enabled', 'fantan_max_stake',
  'scratch_enabled', 'scratch_max_stake',
  'megawheel_enabled', 'megawheel_max_stake',
  'claw_enabled', 'claw_max_stake',
  'penalty_enabled', 'penalty_max_stake',
  'coinpusher_enabled', 'coinpusher_max_stake',
  'pachinko_enabled', 'pachinko_max_stake',
  'goldminer_enabled', 'goldminer_max_stake',
  'spacedodge_enabled', 'spacedodge_max_stake',
  'horseracing_enabled', 'horseracing_max_stake',
  'rps_enabled', 'rps_max_stake',
  'balloon_enabled', 'balloon_max_stake',
  'treasuremap_enabled', 'treasuremap_max_stake'
);

-- ---------------------------------------------------------------------------
-- 3. Public stake config loses the 13 games again
-- ---------------------------------------------------------------------------
create or replace function public.tcg_stake_config()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'card_bonus_percent',  least(50, greatest(0, public.tcg_setting_num('stake_card_bonus_percent', 5))),
    'min_points',          least(1000, greatest(1, public.tcg_setting_num('stake_min_points', 10)))::int,
    'max_value',           least(10000000, greatest(100, public.tcg_setting_num('stake_max_value', 100000)))::int,
    'daily_rounds',        least(10000, greatest(1, public.tcg_setting_num('game_daily_limit_rounds', 300)))::int,
    'exchange_to_points_bonus', least(50, greatest(0, public.tcg_setting_num('exchange_card_to_points_bonus', 5))),
    'exchange_to_card_fee',     least(50, greatest(0, public.tcg_setting_num('exchange_points_to_card_fee', 8))),
    'tradeup_fee_percent',      least(50, greatest(0, public.tcg_setting_num('tradeup_fee_percent', 10))),
    'tradeup_enabled',          public.tcg_game_enabled('tradeup_enabled'),
    'casebreak_enabled',        public.tcg_game_enabled('casebreak_enabled'),
    'casebreak_edge_percent',   least(50, greatest(0, public.tcg_setting_num('casebreak_edge_percent', 12))),
    'casebreak_max_cards',      least(200, greatest(5, public.tcg_setting_num('casebreak_max_cards', 50)))::int,
    'crash_enabled',            public.tcg_game_enabled('crash_enabled'),
    'crash_edge_percent',       least(20, greatest(0, public.tcg_setting_num('crash_edge_percent', 3))),
    'crash_max_multiplier',     least(100, greatest(2, public.tcg_setting_num('crash_max_multiplier', 25))),
    'crash_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('crash_max_stake', 20000)))::int,
    'mines_enabled',            public.tcg_game_enabled('mines_enabled'),
    'mines_edge_percent',       least(20, greatest(0, public.tcg_setting_num('mines_edge_percent', 3))),
    'mines_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('mines_max_stake', 10000)))::int,
    'mines_max_multiplier',     least(10000, greatest(1, public.tcg_setting_num('mines_max_multiplier', 250))),
    'plinko_enabled',           public.tcg_game_enabled('plinko_enabled'),
    'plinko_max_stake',         least(10000000, greatest(100, public.tcg_setting_num('plinko_max_stake', 10000)))::int,
    'limbo_enabled',            public.tcg_game_enabled('limbo_enabled'),
    'limbo_edge_percent',       least(20, greatest(0, public.tcg_setting_num('limbo_edge_percent', 3))),
    'limbo_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('limbo_max_stake', 20000)))::int,
    'limbo_max_target',         least(1000000, greatest(2, public.tcg_setting_num('limbo_max_target', 10000))),
    'dice_enabled',             public.tcg_game_enabled('dice_enabled'),
    'dice_edge_percent',        least(20, greatest(0, public.tcg_setting_num('dice_edge_percent', 3))),
    'dice_max_stake',           least(10000000, greatest(100, public.tcg_setting_num('dice_max_stake', 20000)))::int,
    'wheel_enabled',            public.tcg_game_enabled('wheel_enabled'),
    'wheel_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('wheel_max_stake', 10000)))::int,
    'keno_enabled',             public.tcg_game_enabled('keno_enabled'),
    'keno_max_stake',           least(10000000, greatest(100, public.tcg_setting_num('keno_max_stake', 10000)))::int,
    'coinflip_enabled',         public.tcg_game_enabled('coinflip_enabled'),
    'coinflip_edge_percent',    least(20, greatest(0, public.tcg_setting_num('coinflip_edge_percent', 2))),
    'coinflip_max_stake',       least(10000000, greatest(100, public.tcg_setting_num('coinflip_max_stake', 20000)))::int,
    'hilo_enabled',             public.tcg_game_enabled('hilo_enabled'),
    'hilo_edge_percent',        least(20, greatest(0, public.tcg_setting_num('hilo_edge_percent', 3))),
    'hilo_max_stake',           least(10000000, greatest(100, public.tcg_setting_num('hilo_max_stake', 10000)))::int,
    'hilo_max_multiplier',      least(10000, greatest(1, public.tcg_setting_num('hilo_max_multiplier', 1000))),
    'tower_enabled',            public.tcg_game_enabled('tower_enabled'),
    'tower_edge_percent',       least(20, greatest(0, public.tcg_setting_num('tower_edge_percent', 3))),
    'tower_max_stake',          least(10000000, greatest(100, public.tcg_setting_num('tower_max_stake', 10000)))::int,
    'tower_max_multiplier',     least(10000, greatest(1, public.tcg_setting_num('tower_max_multiplier', 1000))),
    'blackjack_enabled',        public.tcg_game_enabled('blackjack_enabled'),
    'blackjack_max_stake',      least(10000000, greatest(100, public.tcg_setting_num('blackjack_max_stake', 20000)))::int,
    'chicken_enabled',          public.tcg_game_enabled('chicken_enabled'),
    'chicken_edge_percent',     least(20, greatest(0, public.tcg_setting_num('chicken_edge_percent', 3))),
    'chicken_max_stake',        least(10000000, greatest(100, public.tcg_setting_num('chicken_max_stake', 10000)))::int,
    'chicken_max_multiplier',   least(100000, greatest(1, public.tcg_setting_num('chicken_max_multiplier', 5000))),
    'baccarat_enabled',         public.tcg_game_enabled('baccarat_enabled'),
    'baccarat_max_stake',       least(10000000, greatest(100, public.tcg_setting_num('baccarat_max_stake', 20000)))::int,
    'lootbox_enabled',          public.tcg_game_enabled('lootbox_enabled'),
    'adult_required',           true
  );
$$;
