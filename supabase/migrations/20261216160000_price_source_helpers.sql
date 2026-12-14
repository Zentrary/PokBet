-- BUG FOUND IN PRODUCTION, fixed here: tcg_quarantine_prices() began by clearing *every* quarantine
-- flag and then re-derived only the four reasons it owned. A card flagged `price_conflict` by the
-- referee rule was therefore un-quarantined on the very next fit run and went back into the pools
-- carrying its absurd price (XY192 Mew at 203,635 THB, Lugia at 152,841). Verified live: after one
-- fit, all ten flagged cards read quarantined = false with reason = null.
--
-- Fix: the function now clears only the reasons it owns, and the no_market_source rule accepts any
-- live source, not just the feed.
--
-- Three price sources are legitimate now: the feed, the referee's verdict and a human's manual
-- figure. Both helpers below exist so no rule has to guess with a LIKE pattern again. A verified
-- source (referee/manual) is never re-queued or overwritten by the crawl.

create or replace function public.tcg_price_is_live(p_source text)
returns boolean
language sql
immutable
as $$
  select p_source like 'tcgdex market%' or p_source like 'referee%' or p_source like 'manual%';
$$;

create or replace function public.tcg_price_is_verified(p_source text)
returns boolean
language sql
immutable
as $$
  select p_source like 'referee%' or p_source like 'manual%';
$$;

create or replace function public.tcg_quarantine_prices(p_shared_floor numeric default 500, p_school numeric default 1)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_digital int := 0; v_nosource int := 0; v_shared int := 0; v_low int := 0;
  v_cleared int := 0; v_pool_out int := 0; v_pool_in int := 0;
begin
  v_digital := public.tcg_mark_digital_sets();

  with c as (
    update public.tcg_cards set quarantined = false, quarantine_reason = null
     where quarantined
       and coalesce(quarantine_reason, '') in ('no_market_source','digital_only','shared_product','no_price')
    returning 1
  ) select count(*) into v_cleared from c;

  with u as (
    update public.tcg_cards
       set quarantined = true, quarantine_reason = 'no_market_source'
     where (not public.tcg_price_is_live(coalesce(price_source, ''))
            or market_price_thb is null or market_price_thb <= 0)
       and coalesce(quarantine_reason, '') <> 'price_conflict'
    returning 1
  ) select count(*) into v_nosource from u;

  with u as (
    update public.tcg_cards
       set quarantined = true, quarantine_reason = 'digital_only'
     where not is_physical and coalesce(quarantine_reason, '') <> 'price_conflict'
    returning 1
  ) select count(*) into v_digital from u;

  with dup as (
    select s.id
      from (
        select c.id, c.set_id, round(c.market_price_thb, 2) as p,
               count(*) over (partition by c.set_id, round(c.market_price_thb, 2)) as n
          from public.tcg_cards c
         where not c.quarantined and c.market_price_thb >= p_shared_floor
      ) s
     where s.n > 1
  ), u as (
    update public.tcg_cards c
       set quarantined = true, quarantine_reason = 'shared_product'
      from dup
     where c.id = dup.id and not c.quarantined
    returning 1
  ) select count(*) into v_shared from u;

  with u as (
    update public.tcg_cards
       set quarantined = true, quarantine_reason = 'no_price'
     where not quarantined and market_price_thb < p_school
    returning 1
  ) select count(*) into v_low from u;

  with out_rows as (
    update public.tcg_pack_pool pp
       set is_excluded = true, auto_excluded = true
      from public.tcg_cards c
     where c.id = pp.card_id and c.quarantined and not pp.is_excluded
    returning 1
  ) select count(*) into v_pool_out from out_rows;

  with in_rows as (
    update public.tcg_pack_pool pp
       set is_excluded = false, auto_excluded = false
     where pp.auto_excluded and pp.is_excluded
       and exists (select 1 from public.tcg_cards c where c.id = pp.card_id and not c.quarantined)
    returning 1
  ) select count(*) into v_pool_in from in_rows;

  return jsonb_build_object(
    'digitalisation', v_digital, 'cleared', v_cleared, 'no_market_source', v_nosource,
    'shared_product', v_shared, 'under_one_baht', v_low,
    'pool_slots_removed', v_pool_out, 'pool_slots_restored', v_pool_in,
    'quarantined_total', (select count(*) from public.tcg_cards where quarantined)
  );
end; $$;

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
      and not public.tcg_price_is_verified(c.price_source)
      and (c.price_source is null
        or (not public.tcg_price_is_live(c.price_source) and c.updated_at < now() - interval '30 days')
        or (c.price_source like 'tcgdex market%' and c.updated_at < now() - interval '1 day'))
    order by (c.price_source is null) desc, c.updated_at asc nulls first
    limit least(2000, greatest(1, p_limit))
  ), ins as (
    insert into public.tcg_price_requests (card_id, req_id)
    select t.id, net.http_get(t.url) from target t
    returning 1
  ) select count(*) into v_n from ins;
  return jsonb_build_object('queued', v_n);
end; $$;

revoke execute on function public.tcg_price_sync_queue(integer) from public, anon, authenticated;
grant execute on function public.tcg_price_sync_queue(integer) to service_role;
