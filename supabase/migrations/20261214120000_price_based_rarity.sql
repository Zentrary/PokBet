-- Real prices, real rarity.
--
-- The catalogue tier used to come from the source's rarity string. With live tcgdex
-- prices it is obvious that string is unreliable for promos: a "Common" Pokémon Center
-- promo is worth ~48,000 THB, and it sat in the common bucket, so it was pulled as
-- often as a 20 THB common and dragged whole pack pools' EV up until the pack had to be
-- shrunk or drafted.
--
-- This function re-derives the tier from the price bands measured on the priced
-- catalogue (p55 / p80 / p92 / p97 / p99 ≈ 40 / 250 / 1,000 / 3,750 / 11,000 THB) and
-- recomputes buyback points from the new tier's percentage. Cards with an admin
-- override keep both their tier and their buyback.
--
-- Called by tcg_fit_pack_sizes() before packs are resized and repriced, so the chain
-- price → tier → EV → pack price always runs in that order.

create or replace function public.tcg_align_rarity_by_price(
  p_common_max numeric default 40,
  p_uncommon_max numeric default 250,
  p_rare_max numeric default 1000,
  p_ultra_max numeric default 3750,
  p_illustration_max numeric default 11000
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v int := 0;
begin
  with band as (
    select c.id,
           case when c.market_price_thb < p_common_max then 'common'
                when c.market_price_thb < p_uncommon_max then 'uncommon'
                when c.market_price_thb < p_rare_max then 'rare'
                when c.market_price_thb < p_ultra_max then 'ultra'
                when c.market_price_thb < p_illustration_max then 'illustration'
                else 'secret' end as new_tier
      from public.tcg_cards c
     where c.market_price_thb is not null
       and c.price_source like 'tcgdex market%'
       and coalesce(c.buyback_override, false) = false
  ), upd as (
    update public.tcg_cards c
       set rarity_tier = b.new_tier,
           buyback_points = greatest(1, round(c.market_price_thb * rt.buyback_pct / 100.0))::integer
       -- updated_at is deliberately untouched: it marks the last price read, and the
       -- sync queue uses it to decide what is a day old.
      from band b
      join public.tcg_rarity_tiers rt on rt.code = b.new_tier
     where c.id = b.id
       and c.rarity_tier is distinct from b.new_tier
    returning 1
  )
  select count(*) into v from upd;
  return jsonb_build_object('retiered', v);
end;
$$;

comment on function public.tcg_align_rarity_by_price(numeric, numeric, numeric, numeric, numeric) is
  'Derive rarity tier from live market price bands so a 48,000 THB promo is not pulled as a common.';

-- tcg_fit_pack_sizes now runs the tier alignment first, then sizes and reprices packs.
create or replace function public.tcg_fit_pack_sizes(
  p_target_rtp numeric default 0.79,
  p_max_price int default 6000,
  p_min_cards int default 3
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_budget numeric;
  v_changed int := 0;
  v_back int := 0;
  v_align jsonb;
  v_core jsonb;
begin
  v_budget := p_max_price * p_target_rtp;
  v_align := public.tcg_align_rarity_by_price();

  with ev as (
    select e.pack_id,
           e.weighted_card_ev,
           e.cards_per_pack,
           greatest(p_min_cards, least(10, floor(v_budget / e.weighted_card_ev)::int)) as target_cards
      from public.tcg_pack_ev_table() e
      join public.tcg_packs p on p.id = e.pack_id
     where p.status <> 'archived'
       and e.weighted_card_ev > 0
  )
  update public.tcg_packs p
     set cards_per_pack = ev.target_cards,
         updated_at = now()
    from ev
   where p.id = ev.pack_id
     and ev.cards_per_pack is distinct from ev.target_cards
     and p.status <> 'archived';
  get diagnostics v_changed = row_count;

  v_core := public.tcg_reprice_packs_core(p_target_rtp, p_max_price, 20, true);

  update public.tcg_packs
     set status = 'active',
         updated_at = now()
   where status = 'draft'
     and price_points between 20 and p_max_price;
  get diagnostics v_back = row_count;

  return jsonb_build_object(
    'resized', v_changed,
    'reactivated', v_back,
    'align', v_align,
    'budget_ev', v_budget,
    'core', v_core
  );
end;
$$;
