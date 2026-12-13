-- Two gaps found while chasing the last 19 unpriced packs.
--
-- 1. tcg_price_pick() only read a fixed list of TCGplayer variant keys
--    (holofoil / normal / reverseHolofoil). Older WOTC-era sets come back from
--    tcgdex under other names (unlimited-holofoil, 1st-edition-holofoil, ...), so
--    a card that clearly had a market price was stored as "unavailable".
--    The picker now reads every object inside `pricing.tcgplayer` and takes the
--    median of all quoted values, same as it does for Cardmarket.
--
-- 2. A pack whose pool has no card with a live market price has no honest RTP.
--    tcg_draft_unpriced_packs() pulls those packs off sale, and tcg_daily_fit()
--    calls it last so a nightly fit can never put one back on the shelf.
--
-- Result of the first run: 271 cards re-priced (20,707 -> 20,978), gym1 and gym2
-- back in band, and 17 packs drafted because nothing in them has a market price
-- at source (14 Pokemon TCG Pocket sets plus bwp / p-a / sma). Their old prices
-- were invented from seed values, so they are no longer sellable.

create or replace function public.tcg_price_pick(p_pricing jsonb, p_eur_thb numeric default 38.2, p_usd_thb numeric default 34.6)
returns numeric
language sql
immutable
as $$
  select percentile_cont(0.5) within group (order by v)
  from (
    select (p_pricing->'cardmarket'->>'trend')::numeric * p_eur_thb as v
    union all select (p_pricing->'cardmarket'->>'avg30')::numeric * p_eur_thb
    union all select (p_pricing->'cardmarket'->>'avg')::numeric * p_eur_thb
    union all select (p_pricing->'cardmarket'->>'trend-holo')::numeric * p_eur_thb
    union all select (p_pricing->'cardmarket'->>'avg30-holo')::numeric * p_eur_thb
    union all select (e.value->>'marketPrice')::numeric * p_usd_thb
      from jsonb_each(
        case when jsonb_typeof(p_pricing->'tcgplayer') = 'object'
             then p_pricing->'tcgplayer' else '{}'::jsonb end) e
     where jsonb_typeof(e.value) = 'object'
  ) s
  where v is not null and v > 0;
$$;

create or replace function public.tcg_draft_unpriced_packs()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_n int := 0;
begin
  with d as (
    update public.tcg_packs k set status = 'draft', updated_at = now()
     where k.status = 'active'
       and not exists (
         select 1 from public.tcg_pack_pool pp
           join public.tcg_cards c on c.id = pp.card_id
          where pp.pack_id = k.id
            and not pp.is_excluded
            and c.price_source like 'tcgdex market%')
    returning 1
  ) select count(*) into v_n from d;
  return jsonb_build_object('drafted', v_n);
end;
$$;

create or replace function public.tcg_daily_fit()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare f jsonb; c jsonb; b jsonb; u jsonb;
begin
  f := public.tcg_fit_pack_sizes(0.79, 6000, 3, 10);
  c := public.tcg_refresh_chase(3);
  b := public.tcg_refresh_buyback_floors();
  u := public.tcg_draft_unpriced_packs();
  return jsonb_build_object('fit', f, 'chase', c, 'buyback_floors', b, 'unpriced', u);
end;
$$;
