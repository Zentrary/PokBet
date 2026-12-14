-- Round 55, part 2: the price queue only ever asked the English endpoint.
--
-- Two consequences, both observed on the live queue:
--   1. every Japanese card (13,038 of them) answered 404 /en/cards/<id>, so it could never be
--      priced no matter how many times it was queued;
--   2. a 404 closes the request without writing anything, so the same card was queued again the
--      very next minute - 400 dead requests a minute, forever, and the queue never drained.
--
-- Now: the endpoint follows the card's own language, never-priced rows go first, and a card the
-- source has no price for is remembered as such instead of being retried every 60 seconds.

create or replace function public.tcg_price_sync_queue(p_limit integer default 400)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_n int := 0;
begin
  with target as (
    select c.id,
           'https://api.tcgdex.net/v2/' ||
             case when c.language = 'ja' then 'ja' else 'en' end ||
             '/cards/' || c.id as url
    from public.tcg_cards c
    where not exists (select 1 from public.tcg_price_requests r where r.card_id = c.id)
      and (c.price_source is null
        or (c.price_source not like 'tcgdex market%'
            and c.updated_at < now() - interval '30 days')
        or (c.price_source like 'tcgdex market%'
            and c.updated_at < now() - interval '1 day'))
    order by (c.price_source is null) desc, c.updated_at asc nulls first
    limit least(2000, greatest(1, p_limit))
  ), ins as (
    insert into public.tcg_price_requests (card_id, req_id)
    select t.id, net.http_get(t.url) from target t
    returning 1
  ) select count(*) into v_n from ins;
  return jsonb_build_object('queued', v_n);
end;
$$;

-- A 404 used to leave nothing behind, which is what made the loop endless. Mark it the same way
-- a 200-without-a-price is marked.
create or replace function public.tcg_price_sync_apply(p_eur_thb numeric default null, p_usd_thb numeric default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_eur numeric; v_usd numeric;
  v_priced int := 0; v_unavailable int := 0; v_cleared int := 0; v_variants int := 0;
begin
  v_eur := coalesce(p_eur_thb, public.tcg_fx_thb('EUR', 38.2));
  v_usd := coalesce(p_usd_thb, public.tcg_fx_thb('USD', 34.6));

  with resp as (
    select q.card_id, h.content::jsonb as j
      from public.tcg_price_requests q
      join net._http_response h on h.id = q.req_id
     where h.status_code = 200 and h.content is not null and left(h.content, 1) = '{'
  ), quotes as (
    insert into public.tcg_card_variant_prices (card_id, variant, price_thb, product_id, source, updated_at)
    select r.card_id, (e->>'variant'), (e->>'thb')::numeric,
           nullif(e->>'product_id','')::bigint, 'tcgdex', now()
      from resp r, jsonb_array_elements(public.tcg_price_quotes(r.j->'pricing', v_eur, v_usd)) e
    on conflict (card_id, variant) do update
      set price_thb = excluded.price_thb,
          product_id = excluded.product_id,
          source = excluded.source,
          updated_at = excluded.updated_at
    returning 1
  ) select count(*) into v_variants from quotes;

  with resp as (
    select q.card_id, h.content::jsonb as j
      from public.tcg_price_requests q
      join net._http_response h on h.id = q.req_id
     where h.status_code = 200 and h.content is not null and left(h.content, 1) = '{'
  ), priced as (
    select c.id,
           coalesce(rt.buyback_pct, 80) as pct,
           (r.j->>'image') as img,
           public.tcg_price_pick(r.j->'pricing', v_eur, v_usd, r.j->>'rarity') as thb,
           (select (e->>'variant')
              from jsonb_array_elements(public.tcg_price_quotes(r.j->'pricing', v_eur, v_usd)) e
             where (e->>'thb')::numeric = public.tcg_price_pick(r.j->'pricing', v_eur, v_usd, r.j->>'rarity')
             limit 1) as variant,
           coalesce(c.buyback_override, false) as pinned
      from resp r
      join public.tcg_cards c on c.id = r.card_id
      left join public.tcg_rarity_tiers rt on rt.code = c.rarity_tier
  ), upd as (
    update public.tcg_cards c
       set market_price_thb = round(greatest(1, p.thb), 2),
           buyback_points = case when p.pinned then greatest(1, c.buyback_points)
                                 else greatest(1, round(round(greatest(1, p.thb), 2) * p.pct / 100.0))::integer end,
           price_source = 'tcgdex market ' || to_char(now(), 'YYYY-MM-DD'),
           price_variant = p.variant,
           image_base = case when p.img like 'http%' then p.img || '/high.webp' else c.image_base end,
           image_small = case when p.img like 'http%' then p.img || '/low.webp' else c.image_small end,
           image_large = case when p.img like 'http%' then p.img || '/high.webp' else c.image_large end,
           image_status = case when p.img like 'http%' then 'ok' else c.image_status end,
           updated_at = now()
      from priced p
     where c.id = p.id and p.thb is not null and p.thb > 0
    returning c.id
  ) select count(*) into v_priced from upd;

  -- 200 with no quote, or a 404: either way the source has no market price for this card.
  with answered as (
    select q.card_id, h.status_code, h.content::jsonb as j
      from public.tcg_price_requests q
      join net._http_response h on h.id = q.req_id
     where h.status_code is not null
  ), mark as (
    update public.tcg_cards c
       set price_source = 'tcgdex unavailable ' || to_char(now(), 'YYYY-MM-DD'),
           updated_at = now()
      from answered a
     where c.id = a.card_id
       and (a.status_code <> 200
            or not (coalesce(public.tcg_price_pick(a.j->'pricing', v_eur, v_usd, a.j->>'rarity'), 0) > 0))
       and (c.price_source is null or c.price_source not like 'tcgdex market%')
    returning c.id
  ) select count(*) into v_unavailable from mark;

  with done as (
    delete from public.tcg_price_requests q
    using net._http_response h
    where h.id = q.req_id and (h.status_code is not null or q.created_at < now() - interval '10 minutes')
    returning 1
  ) select count(*) into v_cleared from done;

  return jsonb_build_object('priced', v_priced, 'unavailable', v_unavailable,
                            'cleared', v_cleared, 'variants', v_variants,
                            'eur_thb', v_eur, 'usd_thb', v_usd);
end;
$$;

revoke execute on function public.tcg_price_sync_queue(integer) from public, anon, authenticated;
grant execute on function public.tcg_price_sync_queue(integer) to service_role;
revoke execute on function public.tcg_price_sync_apply(numeric, numeric) from public, anon, authenticated;
grant execute on function public.tcg_price_sync_apply(numeric, numeric) to service_role;
