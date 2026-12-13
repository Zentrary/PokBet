-- The price the shop trusts is now the median of every market signal, not the first one.
--
-- tcgdex returns cardmarket (EUR) and tcgplayer (USD) blocks. The old chain preferred
-- cardmarket.trend, and that single field is sometimes garbage: M Rayquaza EX (xy7-98) came
-- back with trend 0.02 EUR (≈ ฿0.76) while the same response carried avg 193.98, avg30 1042.37
-- and a tcgplayer holo market price of 1102.88 USD. The shop would then have shown ฿1 as the
-- "market value" of a card it pays 31,187 points for.
--
-- tcg_price_pick() converts every available signal to THB and returns their median, so one
-- wild field cannot move the price. Apply also stops failing on transport errors: pg_net
-- writes plain-text bodies ("error ...") for failed requests, and casting those to jsonb made
-- the whole minute's run fail (observed: job 5 "failed" with invalid input syntax for type json).

create or replace function public.tcg_price_pick(p_pricing jsonb, p_eur_thb numeric default 38.2, p_usd_thb numeric default 34.6)
returns numeric
language sql
immutable
as $$
  select percentile_cont(0.5) within group (order by v)
  from unnest(array[
    (p_pricing->'cardmarket'->>'trend')::numeric * p_eur_thb,
    (p_pricing->'cardmarket'->>'avg30')::numeric * p_eur_thb,
    (p_pricing->'cardmarket'->>'avg')::numeric * p_eur_thb,
    (p_pricing->'cardmarket'->>'trend-holo')::numeric * p_eur_thb,
    (p_pricing->'cardmarket'->>'avg30-holo')::numeric * p_eur_thb,
    (p_pricing->'tcgplayer'->'holofoil'->>'marketPrice')::numeric * p_usd_thb,
    (p_pricing->'tcgplayer'->'normal'->>'marketPrice')::numeric * p_usd_thb,
    (p_pricing->'tcgplayer'->'reverseHolofoil'->>'marketPrice')::numeric * p_usd_thb
  ]) as v
  where v is not null and v > 0;
$$;

create or replace function public.tcg_price_sync_apply(p_eur_thb numeric default 38.2, p_usd_thb numeric default 34.6)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_priced int := 0; v_unavailable int := 0; v_cleared int := 0;
begin
  -- net._http_response also holds transport errors whose body is plain text, so the JSON is
  -- only cast once the row is known to be a 200 with an object body.
  with resp as (
    select q.card_id, h.content::jsonb as j
    from public.tcg_price_requests q join net._http_response h on h.id = q.req_id
    where h.status_code = 200 and h.content is not null and left(h.content, 1) = '{'
  ), priced as (
    select c.id, coalesce(rt.buyback_pct, 50) as pct, (r.j->>'image') as img,
           public.tcg_price_pick(r.j->'pricing', p_eur_thb, p_usd_thb) as thb,
           coalesce(c.buyback_override, false) as pinned
    from resp r join public.tcg_cards c on c.id = r.card_id
    left join public.tcg_rarity_tiers rt on rt.code = c.rarity_tier
  ), upd as (
    update public.tcg_cards c
       set market_price_thb = round(greatest(1, p.thb), 2),
           buyback_points = case when p.pinned then greatest(1, c.buyback_points)
                                 else greatest(1, round(round(greatest(1, p.thb), 2) * p.pct / 100.0))::integer end,
           price_source = 'tcgdex market ' || to_char(now(), 'YYYY-MM-DD'),
           image_base = case when p.img like 'http%' then p.img || '/high.webp' else c.image_base end,
           image_small = case when p.img like 'http%' then p.img || '/low.webp' else c.image_small end,
           image_large = case when p.img like 'http%' then p.img || '/high.webp' else c.image_large end,
           image_status = case when p.img like 'http%' then 'ok' else c.image_status end,
           updated_at = now()
      from priced p where c.id = p.id and p.thb is not null and p.thb > 0
    returning c.id
  ) select count(*) into v_priced from upd;

  with resp as (
    select q.card_id, h.content::jsonb as j
    from public.tcg_price_requests q join net._http_response h on h.id = q.req_id
    where h.status_code = 200 and h.content is not null and left(h.content, 1) = '{'
  ), mark as (
    update public.tcg_cards c
       set price_source = 'tcgdex unavailable ' || to_char(now(), 'YYYY-MM-DD'),
           updated_at = now()
      from resp a
     where c.id = a.card_id
       and not (coalesce(public.tcg_price_pick(a.j->'pricing', p_eur_thb, p_usd_thb), 0) > 0)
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

-- The catalogue is re-read in bigger batches so a full refresh fits inside half an hour.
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
    limit least(2000, greatest(1, p_limit))
  ), ins as (
    insert into public.tcg_price_requests (card_id, req_id)
    select t.id, net.http_get('https://api.tcgdex.net/v2/en/cards/' || t.id) from target t
    returning 1
  ) select count(*) into v_n from ins;
  return jsonb_build_object('queued', v_n);
end;
$$;

select cron.alter_job(5, command := 'select public.tcg_price_sync_apply(); select public.tcg_price_sync_queue(1000);');
