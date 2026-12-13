-- Real market prices for the card catalogue, pulled from inside Postgres.
--
-- The sandbox that authored this change has no outbound internet, and a laptop script only runs
-- when someone remembers to run it. pg_net is already enabled on this project, so the fetch lives
-- in the database and pg_cron keeps it running:
--
--   tcg_price_sync_queue(n)  → asks tcgdex for n cards that are unpriced or older than 5 days,
--                              storing card_id → net request id in tcg_price_requests
--   tcg_price_sync_apply()   → joins the finished responses, writes market_price_thb (Cardmarket
--                              EUR avg → THB, falling back to TCGplayer USD market), recomputes
--                              buyback_points from tcg_rarity_tiers.buyback_pct, and heals
--                              image_status='missing' rows with the scan URLs tcgdex returns
--
-- FX rates are inputs (defaults 38.2 THB/EUR, 34.6 THB/USD). Change them with:
--   select public.tcg_price_sync_apply(38.6, 34.9);
--   select cron.alter_job(5, command => 'select public.tcg_price_sync_apply(38.6, 34.9); select public.tcg_price_sync_queue(150);');
--
-- Rows an admin priced by hand (buyback_override = true) are never touched.
-- Undo: select cron.unschedule('tcg-price-sync');

create table if not exists public.tcg_price_requests (
  card_id text primary key references public.tcg_cards(id) on delete cascade,
  req_id bigint not null,
  created_at timestamptz not null default now()
);
alter table public.tcg_price_requests enable row level security;
revoke all on public.tcg_price_requests from anon, authenticated;

create or replace function public.tcg_price_sync_queue(p_limit int default 300)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_n int := 0;
begin
  with target as (
    select c.id
    from public.tcg_cards c
    where coalesce(c.buyback_override, false) = false
      and not exists (select 1 from public.tcg_price_requests r where r.card_id = c.id)
      and (c.price_source is null
        or c.price_source not like 'tcgdex%'
        or c.updated_at < now() - interval '5 days')
    order by c.updated_at asc nulls first
    limit least(400, greatest(1, p_limit))
  ), ins as (
    insert into public.tcg_price_requests (card_id, req_id)
    select t.id, net.http_get('https://api.tcgdex.net/v2/en/cards/' || t.id) from target t
    returning 1
  ) select count(*) into v_n from ins;
  return jsonb_build_object('queued', v_n);
end; $$;

create or replace function public.tcg_price_sync_apply(p_eur_thb numeric default 38.2, p_usd_thb numeric default 34.6)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_priced int := 0; v_cleared int := 0; v_unavailable int := 0;
begin
  with resp as (
    select q.card_id, h.status_code, h.content::jsonb as j
    from public.tcg_price_requests q join net._http_response h on h.id = q.req_id
  ), calc as (
    select c.id, coalesce(rt.buyback_pct, 50) as pct, (r.j->>'image') as img,
      coalesce(
        -- Cardmarket "trend" first: plain "avg" is dragged around by a single seller listing
        -- (a 43,930 THB Treecko taught us that), trend is the published smoothed price.
        (r.j->'pricing'->'cardmarket'->>'trend')::numeric * p_eur_thb,
        (r.j->'pricing'->'cardmarket'->>'avg30')::numeric * p_eur_thb,
        (r.j->'pricing'->'cardmarket'->>'avg')::numeric * p_eur_thb,
        (r.j->'pricing'->'tcgplayer'->'holofoil'->>'marketPrice')::numeric * p_usd_thb,
        (r.j->'pricing'->'tcgplayer'->'normal'->>'marketPrice')::numeric * p_usd_thb,
        (r.j->'pricing'->'tcgplayer'->'reverseHolofoil'->>'marketPrice')::numeric * p_usd_thb
      ) as thb
    from resp r join public.tcg_cards c on c.id = r.card_id
    left join public.tcg_rarity_tiers rt on rt.code = c.rarity_tier
    where r.status_code = 200 and r.j is not null and left(r.j::text, 1) = '{'
  ), upd as (
    update public.tcg_cards c
       set market_price_thb = round(greatest(1, p.thb), 2),
           buyback_points = greatest(1, round(round(greatest(1, p.thb), 2) * p.pct / 100.0))::integer,
           price_source = 'tcgdex market ' || to_char(now(), 'YYYY-MM-DD'),
           image_base = case when p.img like 'http%' then p.img || '/high.webp' else c.image_base end,
           image_small = case when p.img like 'http%' then p.img || '/low.webp' else c.image_small end,
           image_large = case when p.img like 'http%' then p.img || '/high.webp' else c.image_large end,
           image_status = case when p.img like 'http%' then 'ok' else c.image_status end,
           updated_at = now()
      from calc p where c.id = p.id and p.thb is not null and p.thb > 0
    returning c.id
  ) select count(*) into v_priced from upd;

  -- Cards the source answered for but has no price for (404, or a set with no market data).
  -- Tagging them stops the queue from re-requesting the same dead ids every two minutes.
  with answered as (
    select q.card_id from public.tcg_price_requests q join net._http_response h on h.id = q.req_id
  ), mark as (
    update public.tcg_cards c
       set price_source = 'tcgdex unavailable ' || to_char(now(), 'YYYY-MM-DD'),
           updated_at = now()
      from answered a
     where c.id = a.card_id
       and (c.price_source is null or c.price_source not like 'tcgdex market%')
    returning c.id
  ) select count(*) into v_unavailable from mark;

  with done as (
    delete from public.tcg_price_requests q
    using net._http_response h
    where h.id = q.req_id and (h.status_code is not null or q.created_at < now() - interval '10 minutes')
    returning 1
  ) select count(*) into v_cleared from done;

  return jsonb_build_object('priced', v_priced, 'cleared', v_cleared);
end; $$;

revoke all on function public.tcg_price_sync_queue(int) from public, anon, authenticated;
revoke all on function public.tcg_price_sync_apply(numeric, numeric) from public, anon, authenticated;
grant execute on function public.tcg_price_sync_queue(int) to service_role;
grant execute on function public.tcg_price_sync_apply(numeric, numeric) to service_role;

-- 150 cards every two minutes ≈ 4,500/hour through the catalogue, then a slow 5-day refresh.
select cron.schedule(
  'tcg-price-sync',
  '*/2 * * * *',
  $job$select public.tcg_price_sync_apply(); select public.tcg_price_sync_queue(150);$job$
);
