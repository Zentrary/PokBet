-- Expose the real market value on vault rows.
--
-- The opening screen, the pack EV maths and the repricing all run on tcgdex market
-- prices, but the vault only ever showed buyback points. Adding the price (and its
-- provenance) to the existing security_invoker view lets the vault show what the
-- collection is actually worth without opening tcg_cards to the client directly.
--
-- Column order keeps the original 18 columns first; the view is recreated with the
-- same security_invoker=true option it had before.

create or replace view public.tcg_v_vault with (security_invoker = true) as
select v.id,
       v.user_id,
       v.card_id,
       v.rarity_tier,
       v.status,
       v.buyback_points_snapshot,
       v.acquired_at,
       v.source_open_id,
       c.name as card_name,
       c.image_small,
       c.image_large,
       c.set_id,
       c.rarity,
       c.is_chase,
       t.name_th as tier_name_th,
       t.name_en as tier_name_en,
       t.color as tier_color,
       t.sort_order as tier_sort,
       c.market_price_thb,
       c.price_source,
       c.buyback_override
  from public.tcg_vault_items v
  join public.tcg_cards c on c.id = v.card_id
  left join public.tcg_rarity_tiers t on t.code = v.rarity_tier;
