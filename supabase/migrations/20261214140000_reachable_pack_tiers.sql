-- Every card in a pack pool must be pullable.
--
-- Price-based tiers move cards between rarity buckets as the catalogue syncs (a promo
-- that was "common" becomes "secret"). When a card lands in a tier the pack has no
-- weight for, it can never be pulled — yet the pack page still shows it among the
-- cards to chase. Seven packs and 87 cards were unreachable that way.
--
-- tcg_ensure_pack_tiers() gives any such missing tier a weight of 1 (rare, never
-- guaranteed), so a set's best card is always possible. It runs inside the nightly
-- pipeline, right after the tier alignment.

create or replace function public.tcg_ensure_pack_tiers(p_weight numeric default 1)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v int := 0;
begin
  with missing as (
    select distinct pp.pack_id, c.rarity_tier as tier
      from public.tcg_pack_pool pp
      join public.tcg_cards c on c.id = pp.card_id
      join public.tcg_packs p on p.id = pp.pack_id
     where pp.is_excluded = false
       and p.status = 'active'
       and not exists (
         select 1 from public.tcg_pack_tiers t
          where t.pack_id = pp.pack_id and t.tier = c.rarity_tier
       )
  ), ins as (
    insert into public.tcg_pack_tiers (pack_id, tier, weight, min_guaranteed)
    select pack_id, tier, p_weight, 0 from missing
    on conflict (pack_id, tier) do nothing
    returning 1
  )
  select count(*) into v from ins;
  return jsonb_build_object('tiers_added', v);
end;
$$;

comment on function public.tcg_ensure_pack_tiers(numeric) is
  'Give every tier present in a pack pool a (rare) weight so no card is unpullable.';

-- Pipeline order: price → tier → reachable tiers → chase → pack size → pack price → reactivate.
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
  v_chase jsonb;
  v_tiers jsonb;
  v_core jsonb;
begin
  v_budget := p_max_price * p_target_rtp;
  v_align := public.tcg_align_rarity_by_price();
  v_tiers := public.tcg_ensure_pack_tiers(1);
  v_chase := public.tcg_refresh_chase(3);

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
    'tiers', v_tiers,
    'chase', v_chase,
    'budget_ev', v_budget,
    'core', v_core
  );
end;
$$;

-- Daily refresh instead of every five days.
--
-- The queue now moves 400 cards a minute (pg_net, no rate limiting observed), so a full
-- 23,912-card sweep costs well under an hour. Re-reading the catalogue once a day keeps
-- pack EV, buyback and the displayed market values close to the real market, which is
-- what the player-facing prices promise.
create or replace function public.tcg_price_sync_queue(p_limit int default 400)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_n int := 0;
begin
  with target as (
    select c.id
      from public.tcg_cards c
     where coalesce(c.buyback_override, false) = false
       and not exists (select 1 from public.tcg_price_requests r where r.card_id = c.id)
       and (c.price_source is null
            or c.price_source not like 'tcgdex%'
            or c.updated_at < now() - interval '1 day')
     order by c.updated_at asc nulls first
     limit least(400, greatest(1, p_limit))
  ), ins as (
    insert into public.tcg_price_requests (card_id, req_id)
    select t.id, net.http_get('https://api.tcgdex.net/v2/en/cards/' || t.id) from target t
    returning 1
  )
  select count(*) into v_n from ins;
  return jsonb_build_object('queued', v_n);
end;
$$;
