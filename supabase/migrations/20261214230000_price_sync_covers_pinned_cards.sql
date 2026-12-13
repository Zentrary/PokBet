-- Two long-standing holes in the price pipeline.
--
-- 1. Cards with a pinned buyback (buyback_override) were skipped by the queue, so 1,518 of
--    them — 1,489 in live packs — could never receive a real market price. The pin exists to
--    protect the *payout* decision, not to hide the market, so the queue now covers them and
--    apply keeps their buyback while still writing the market price and the source tag.
--
-- 2. The "unavailable" step ran in the same statement as the price update. A data-modifying
--    CTE cannot see another CTE's writes, so every card priced in that run was then tagged
--    'tcgdex unavailable' on top — 400 rows went out with a real price but an unavailable tag,
--    and because the queue skips anything matching 'tcgdex%' they would never be re-checked.
--    The tag is now written only for cards that came back without a usable price.
--
-- Repair applied with these functions: every 'tcgdex unavailable' row had its tag cleared so
-- the queue re-reads it (3,645 rows); the count of cards with a real price is now measured
-- after the drain instead of being assumed.

create or replace function public.tcg_price_sync_queue(p_limit int default 400)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_n int := 0;
begin
  with target as (
    select c.id
    from public.tcg_cards c
    where not exists (select 1 from public.tcg_price_requests r where r.card_id = c.id)
      and (c.price_source is null
        or c.price_source not like 'tcgdex%'
        or c.updated_at < now() - interval '1 day')
    order by c.updated_at asc nulls first
    limit least(400, greatest(1, p_limit))
  ), ins as (
    insert into public.tcg_price_requests (card_id, req_id)
    select t.id, net.http_get('https://api.tcgdex.net/v2/en/cards/' || t.id) from target t
    returning 1
  ) select count(*) into v_n from ins;
  return jsonb_build_object('queued', v_n);
end;
$$;

create or replace function public.tcg_price_sync_apply(p_eur_thb numeric default 38.2, p_usd_thb numeric default 34.6)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_priced int := 0; v_unavailable int := 0; v_cleared int := 0;
begin
  with resp as (
    select q.card_id, h.status_code, h.content::jsonb as j
    from public.tcg_price_requests q join net._http_response h on h.id = q.req_id
  ), calc as (
    select c.id, coalesce(rt.buyback_pct, 50) as pct, (r.j->>'image') as img,
      coalesce(
        (r.j->'pricing'->'cardmarket'->>'trend')::numeric * p_eur_thb,
        (r.j->'pricing'->'cardmarket'->>'avg30')::numeric * p_eur_thb,
        (r.j->'pricing'->'cardmarket'->>'avg')::numeric * p_eur_thb,
        (r.j->'pricing'->'tcgplayer'->'holofoil'->>'marketPrice')::numeric * p_usd_thb,
        (r.j->'pricing'->'tcgplayer'->'normal'->>'marketPrice')::numeric * p_usd_thb,
        (r.j->'pricing'->'tcgplayer'->'reverseHolofoil'->>'marketPrice')::numeric * p_usd_thb
      ) as thb,
      coalesce(c.buyback_override, false) as pinned
    from resp r join public.tcg_cards c on c.id = r.card_id
    left join public.tcg_rarity_tiers rt on rt.code = c.rarity_tier
    where r.status_code = 200 and r.j is not null and left(r.j::text, 1) = '{'
  ), priced as (
    select id, pct, img, thb, pinned from calc where thb is not null and thb > 0
  ), upd as (
    update public.tcg_cards c
       set market_price_thb = round(greatest(1, p.thb), 2),
           -- A pinned buyback is the owner's payout decision and outlives the price sync;
           -- everything else follows the tier percentage of the price we just read.
           buyback_points = case when p.pinned then greatest(1, c.buyback_points)
                                 else greatest(1, round(round(greatest(1, p.thb), 2) * p.pct / 100.0))::integer end,
           price_source = 'tcgdex market ' || to_char(now(), 'YYYY-MM-DD'),
           image_base = case when p.img like 'http%' then p.img || '/high.webp' else c.image_base end,
           image_small = case when p.img like 'http%' then p.img || '/low.webp' else c.image_small end,
           image_large = case when p.img like 'http%' then p.img || '/high.webp' else c.image_large end,
           image_status = case when p.img like 'http%' then 'ok' else c.image_status end,
           updated_at = now()
      from priced p where c.id = p.id
    returning c.id
  ) select count(*) into v_priced from upd;

  -- Only cards the source answered for without a usable price get the unavailable tag.
  -- (A data-modifying CTE cannot see the update above, so the priced list is repeated here.)
  with resp as (
    select q.card_id, h.status_code, h.content::jsonb as j
    from public.tcg_price_requests q join net._http_response h on h.id = q.req_id
  ), priced as (
    select c.id
    from resp r join public.tcg_cards c on c.id = r.card_id
    left join public.tcg_rarity_tiers rt on rt.code = c.rarity_tier
    where r.status_code = 200 and r.j is not null and left(r.j::text, 1) = '{'
      and coalesce(
        (r.j->'pricing'->'cardmarket'->>'trend')::numeric * p_eur_thb,
        (r.j->'pricing'->'cardmarket'->>'avg30')::numeric * p_eur_thb,
        (r.j->'pricing'->'cardmarket'->>'avg')::numeric * p_eur_thb,
        (r.j->'pricing'->'tcgplayer'->'holofoil'->>'marketPrice')::numeric * p_usd_thb,
        (r.j->'pricing'->'tcgplayer'->'normal'->>'marketPrice')::numeric * p_usd_thb,
        (r.j->'pricing'->'tcgplayer'->'reverseHolofoil'->>'marketPrice')::numeric * p_usd_thb
      ) > 0
  ), mark as (
    update public.tcg_cards c
       set price_source = 'tcgdex unavailable ' || to_char(now(), 'YYYY-MM-DD'),
           updated_at = now()
      from resp a
     where c.id = a.card_id
       and not exists (select 1 from priced p where p.id = c.id)
       and (c.price_source is null or c.price_source not like 'tcgdex market%')
    returning c.id
  ) select count(*) into v_unavailable from mark;

  with done as (
    delete from public.tcg_price_requests q
    using net._http_response h
    where h.id = q.req_id and (h.status_code is not null or q.created_at < now() - interval '10 minutes')
    returning 1
  ) select count(*) into v_cleared from done;

  return jsonb_build_object('priced', v_priced, 'unavailable', v_unavailable, 'cleared', v_cleared);
end;
$$;
