-- LIVE BUG (cron failed every minute from 2026-12-14 00:57): the mark-unavailable CTE cast every
-- response body to jsonb, including plain-text bodies. tcgdex answers a rate-limit notice as text
-- ("User ..."), and `h.content::jsonb` then aborted the whole apply run:
--   ERROR: invalid input syntax for type json / Token "User" is invalid
-- so no price was written and the request queue stopped draining.
--
-- Non-JSON bodies are now treated as "the source has no price", which is what they are.
--
-- Second defect in the same function: the cleanup step was
--   delete from tcg_price_requests q using net._http_response h where h.id = q.req_id and (...)
-- which is an inner join, so a request that never received any response row was never deleted.
-- Two such orphans (created 2026-12-13 10:07, cards exu-%3F and det1-25) sat in the queue for 15 h
-- and were re-requested every cycle; that is the stuck_price_queue = 2 key in tcg_economy_check.
-- Orphans older than 10 minutes are now marked unavailable (so the queue leaves them for 30 days)
-- and deleted unconditionally.
--
-- Verified live: cron runs at 01:03, 01:04, 01:0x succeeded; queue is 0 and stuck_price_queue is 0.

create or replace function public.tcg_price_sync_apply(p_eur_thb numeric default null, p_usd_thb numeric default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_eur numeric; v_usd numeric;
  v_priced int := 0; v_unavailable int := 0; v_cleared int := 0; v_variants int := 0; v_orphans int := 0;
begin
  v_eur := coalesce(p_eur_thb, public.tcg_fx_thb('EUR', 38.2));
  v_usd := coalesce(p_usd_thb, public.tcg_fx_thb('USD', 34.6));

  with resp as (
    select q.card_id, h.content::jsonb as j
      from public.tcg_price_requests q
      join net._http_response h on h.id = q.req_id
     where h.status_code = 200 and h.content is not null and left(btrim(h.content), 1) = '{'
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
     where h.status_code = 200 and h.content is not null and left(btrim(h.content), 1) = '{'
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

  with answered as (
    select q.card_id, h.status_code,
           case when h.content is not null and left(btrim(h.content), 1) = '{' then h.content::jsonb end as j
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
            or a.j is null
            or not (coalesce(public.tcg_price_pick(a.j->'pricing', v_eur, v_usd, a.j->>'rarity'), 0) > 0))
       and (c.price_source is null or c.price_source not like 'tcgdex market%')
    returning c.id
  ) select count(*) into v_unavailable from mark;

  -- requests that never received any response body at all
  with orphan as (
    update public.tcg_cards c
       set price_source = 'tcgdex unavailable ' || to_char(now(), 'YYYY-MM-DD'),
           updated_at = now()
      from public.tcg_price_requests q
     where c.id = q.card_id
       and q.created_at < now() - interval '10 minutes'
       and not exists (select 1 from net._http_response h where h.id = q.req_id)
       and (c.price_source is null or c.price_source not like 'tcgdex market%')
    returning c.id
  ) select count(*) into v_orphans from orphan;
  v_unavailable := v_unavailable + v_orphans;

  with done as (
    delete from public.tcg_price_requests q
     where q.created_at < now() - interval '10 minutes'
        or exists (select 1 from net._http_response h
                    where h.id = q.req_id and h.status_code is not null)
    returning 1
  ) select count(*) into v_cleared from done;

  return jsonb_build_object('priced', v_priced, 'unavailable', v_unavailable,
                            'cleared', v_cleared, 'variants', v_variants, 'orphans', v_orphans,
                            'eur_thb', v_eur, 'usd_thb', v_usd);
end; $$;
