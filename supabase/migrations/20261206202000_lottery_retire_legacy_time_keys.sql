-- ============================================================================
-- Lottery — retire the two fixed slot times
-- ============================================================================
-- The lottery moved from two fixed slots (noon / midnight) to N evenly spaced
-- draws driven by `lottery_draws_per_day` (1–24). The admin screen no longer has
-- inputs for `lottery_draw_time_noon` / `lottery_draw_time_midnight` and no
-- function reads them any more, so they are removed to keep the settings table
-- matching what the operator can actually see and edit.
-- ============================================================================
delete from public.tcg_settings
  where key in ('lottery_draw_time_noon', 'lottery_draw_time_midnight');
