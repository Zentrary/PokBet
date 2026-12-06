-- ============================================================================
-- Economy report — the facts the panel needs to explain itself
-- ============================================================================
-- The old report only exposed `over_target` (a count) and `hot_packs` (the top 8
-- payers). The panel then wrote "14 packs pay back over 90% — press apply to
-- re-price them", which is wrong twice: 90% was a hard-coded number unrelated to
-- the operator's own target, and "apply" re-prices *packs*, while the cause is the
-- card prices inside those pools.
--
-- Added:
--   target_pct        the operator's own pack target (settings)
--   median_payout_pct half the packs sit below this — a fairer summary than mean
--   over_90           count above 90% (the hard risk line)
--   over_90_names     their names, so the warning can name the culprits
--   over_packs        packs above target+5, with payout + price
--   cards             total cards on file
--   cards_overridden  cards priced by hand (tcg_reprice_cards skips them)
--   upgrade_min_chance  the floor the tune form needs (was missing → fell back to 5)
-- ============================================================================
create or replace function public.tcg_economy_report_core(p_limit integer default 20)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $function$
  with e as (select * from public.tcg_pack_ev_table()),
  target as (
    select coalesce(
      nullif((select value #>> '{}' from public.tcg_settings where key = 'pack_payout_target_percent'), '')::numeric,
      70
    ) as pct
  ),
  hot as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', pack_name, 'price', price_points, 'ev', round(pack_ev),
      'payout_pct', payout_pct) order by payout_pct desc), '[]'::jsonb) j
    from (select * from e order by payout_pct desc limit greatest(1, least(50, p_limit))) x
  ),
  over as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', pack_name, 'payout_pct', payout_pct, 'price', price_points)
      order by payout_pct desc), '[]'::jsonb) j
    from (
      select * from e
      where payout_pct > (select pct from target) + 5
      order by payout_pct desc limit 12
    ) x
  ),
  over90 as (
    select coalesce(jsonb_agg(pack_name order by payout_pct desc), '[]'::jsonb) j
    from (select * from e where payout_pct > 90 order by payout_pct desc limit 8) x
  )
  select jsonb_build_object(
    'packs', (select count(*) from e),
    'avg_payout_pct', (select round(avg(payout_pct), 1) from e),
    'min_payout_pct', (select round(min(payout_pct), 1) from e),
    'max_payout_pct', (select round(max(payout_pct), 1) from e),
    'median_payout_pct', (select round(percentile_cont(0.5) within group (order by payout_pct)::numeric, 1) from e),
    'target_pct', (select pct from target),
    'over_target', (select count(*) from e where payout_pct > (select pct from target) + 5),
    'over_90', (select count(*) from e where payout_pct > 90),
    'over_packs', (select j from over),
    'over_90_names', (select j from over90),
    'cheapest', (select min(price_points) from e),
    'priciest', (select max(price_points) from e),
    'avg_price', (select round(avg(price_points)) from e),
    'active_packs', (select count(*) from public.tcg_packs where status = 'active'),
    'draft_packs', (select count(*) from public.tcg_packs where status = 'draft'),
    'pack_target_percent', (select value from public.tcg_settings where key = 'pack_payout_target_percent'),
    'upgrade_difficulty', (select value from public.tcg_settings where key = 'upgrade_difficulty'),
    'upgrade_max_chance', (select value from public.tcg_settings where key = 'upgrade_max_chance'),
    'upgrade_min_chance', (select value from public.tcg_settings where key = 'upgrade_min_chance'),
    'upgrade_enabled', (select value from public.tcg_settings where key = 'upgrade_enabled'),
    'card_avg_buyback', (select round(avg(buyback_points), 1) from public.tcg_cards),
    'card_max_buyback', (select max(buyback_points) from public.tcg_cards),
    'cards', (select count(*) from public.tcg_cards),
    'cards_overridden', (select count(*) from public.tcg_cards where coalesce(buyback_override, false)),
    'cards_20k_plus', (select count(*) from public.tcg_cards where buyback_points >= 20000),
    'buyback_fee_percent', (select public.tcg_buyback_fee_percent()),
    'hot_packs', (select j from hot)
  );
$function$;

revoke all on function public.tcg_economy_report_core(integer) from public, anon, authenticated;
grant execute on function public.tcg_economy_report_core(integer) to service_role;
