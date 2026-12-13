-- Two fixes in the set-card list the collection book renders.
--
-- 1. ORDER BY nullif(local_id,'')::int raised 22P02 for every set that contains a Trainer
--    Gallery or promo number (TG01, TG22, SV226, ...). The book showed an empty "no cards
--    found" state instead of the set. The cast now runs only when the local id is numeric.
-- 2. Each row reports `in_pool`, so the book stops telling players a card "is in this set's
--    packs" when it is not. 241 cards with artwork sit outside every live pool (the sizing
--    pass drops cards it cannot afford); they are now labelled "not in packs".

drop function if exists public.tcg_set_cards(text);

create function public.tcg_set_cards(p_set_id text)
returns table (card_id text, species text, rarity text, rarity_tier text, image_small text, image_large text, market_price_thb numeric, buyback_points integer, is_chase boolean, local_id text, price_source text, in_pool boolean)
language sql
stable
security definer
set search_path to 'public','pg_temp'
as $$
  select c.id, c.name, c.rarity, c.rarity_tier, c.image_small, c.image_large, c.market_price_thb,
         c.buyback_points, c.is_chase, c.local_id, c.price_source,
         exists (select 1 from public.tcg_pack_pool pp join public.tcg_packs k on k.id = pp.pack_id
                  where pp.card_id = c.id and not pp.is_excluded and k.status = 'active') as in_pool
    from public.tcg_cards c
   where c.set_id = p_set_id
   order by case when c.local_id ~ '^[0-9]+$' then c.local_id::int end nulls last, c.local_id, c.name;
$$;
