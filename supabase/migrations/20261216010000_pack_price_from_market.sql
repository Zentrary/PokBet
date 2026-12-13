-- Round 55 (item 1): a pack is priced off the market value of what is inside it, not off the
-- buyback points we would pay for those cards back.
--
-- Until now price_points = EV(buyback) / 0.79. Because buyback is a *bid* — 40–80% of market —
-- every pack on the shelf cost about 63% of the market value of its contents. Measured over the
-- live catalogue: 173 of 208 priced packs handed out cards worth more than the pack cost (median
-- 1.24x, worst 1.56x). Anyone who could take the cards out physically — or sell them anywhere
-- but here — was guaranteed a profit, and shipping is exactly the feature waiting to be switched
-- on. The same maths also made the admin RTP panel read a healthy 79% while the real payout was
-- over 100%.
--
-- From here: price = market EV / (1 - margin). The margin (15% by default) is the house's cut for
-- stocking, shipping and risk. When the required price would exceed the ceiling the pack is made
-- smaller — one card at a time down to p_min_cards — and if even that cannot be sold profitably it
-- leaves the shelf.

create or replace function public.tcg_pack_market_ev_table()
returns table(
  pack_id uuid,
  pack_name text,
  price_points integer,
  cards_per_pack integer,
  per_card_market numeric,
  market_ev numeric,
  market_pct numeric,
  per_card_buyback numeric,
  buyback_ev numeric,
  buyback_pct numeric
)
language sql stable security definer set search_path = 'public','pg_temp'
as $function$
  with pool as (
    select pp.pack_id, c.rarity_tier as tier,
           avg(c.market_price_thb) as mkt,
           avg(coalesce(c.buyback_points, 1)) as bb
      from public.tcg_pack_pool pp
      join public.tcg_cards c on c.id = pp.card_id
     where coalesce(pp.is_excluded, false) = false
       and not c.quarantined
       and coalesce(c.market_price_thb, 0) > 0
     group by 1, 2
  ), tiers as (
    select t.pack_id, t.tier, t.weight
      from public.tcg_pack_tiers t
      join pool p on p.pack_id = t.pack_id and p.tier = t.tier
     where t.weight > 0
  ), wsum as (
    select pack_id, sum(weight) as sw from tiers group by 1
  ), ev as (
    select pk.id, pk.name, pk.price_points as pp, pk.cards_per_pack as cpp,
           sum((t.weight / w.sw) * p.mkt) as per_mkt,
           sum((t.weight / w.sw) * p.bb)  as per_bb
      from public.tcg_packs pk
      join tiers t on t.pack_id = pk.id
      join wsum w on w.pack_id = pk.id
      join pool p on p.pack_id = t.pack_id and p.tier = t.tier
     where pk.status <> 'archived'
     group by pk.id, pk.name, pk.price_points, pk.cards_per_pack
  )
  select id, name, pp, cpp,
         round(per_mkt, 2),
         round(per_mkt * cpp, 2),
         round(per_mkt * cpp / greatest(pp, 1) * 100, 1),
         round(per_bb, 2),
         round(per_bb * cpp, 2),
         round(per_bb * cpp / greatest(pp, 1) * 100, 1)
    from ev;
$function$;

revoke all on function public.tcg_pack_market_ev_table() from public, anon;
grant execute on function public.tcg_pack_market_ev_table() to authenticated, service_role;

create or replace function public.tcg_reprice_packs_market(
  p_margin numeric default 0.15,
  p_min_price integer default 10,
  p_max_price integer default 20000,
  p_min_cards integer default 3,
  p_max_cards integer default 10,
  p_apply boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_row record;
  v_cards int;
  v_price int;
  v_priced int := 0;
  v_shrunk int := 0;
  v_drafted int := 0;
  v_skipped int := 0;
  v_drafted_names text[] := '{}';
begin
  if p_margin < 0.02 or p_margin > 0.45 then raise exception 'INVALID_MARGIN'; end if;
  if p_max_cards < p_min_cards then raise exception 'INVALID_CARD_RANGE'; end if;
  if p_max_price < p_min_price then raise exception 'INVALID_PRICE_RANGE'; end if;

  for v_row in
    select e.pack_id, e.pack_name, e.per_card_market, e.cards_per_pack,
           pk.status as pack_status
      from public.tcg_pack_market_ev_table() e
      join public.tcg_packs pk on pk.id = e.pack_id
  loop
    if coalesce(v_row.per_card_market, 0) <= 0 then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    -- How many cards still fit under the ceiling at a healthy margin.
    v_cards := least(p_max_cards,
                     greatest(p_min_cards,
                              floor(p_max_price * (1 - p_margin) / v_row.per_card_market)::int));
    v_price := ceil(v_row.per_card_market * v_cards / (1 - p_margin))::int;

    if v_price > p_max_price then
      -- The cheapest legal size is still above the ceiling: this pool is too rich to sell.
      if p_apply and v_row.pack_status = 'active' then
        update public.tcg_packs set status = 'draft', updated_at = now() where id = v_row.pack_id;
      end if;
      v_drafted := v_drafted + 1;
      v_drafted_names := v_drafted_names || v_row.pack_name;
      continue;
    end if;

    v_price := greatest(p_min_price, least(p_max_price, v_price));
    if p_apply then
      update public.tcg_packs
         set price_points = v_price,
             cards_per_pack = v_cards,
             updated_at = now()
       where id = v_row.pack_id
         and (price_points is distinct from v_price or cards_per_pack is distinct from v_cards);
    end if;
    if v_cards < coalesce(v_row.cards_per_pack, v_cards) then v_shrunk := v_shrunk + 1; end if;
    v_priced := v_priced + 1;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'applied', p_apply,
    'margin', p_margin,
    'priced', v_priced,
    'shrunk', v_shrunk,
    'drafted', v_drafted,
    'skipped_no_market', v_skipped,
    'drafted_names', to_jsonb(v_drafted_names)
  );
end;
$$;

revoke all on function public.tcg_reprice_packs_market(numeric, integer, integer, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.tcg_reprice_packs_market(numeric, integer, integer, integer, integer, boolean) to service_role;

-- The nightly fit now runs the chain market-price → tier → EV → shelf price.
drop function if exists public.tcg_fit_pack_sizes(numeric, integer, integer, integer);

create or replace function public.tcg_fit_pack_sizes(
  p_margin numeric default 0.15,
  p_max_price integer default 20000,
  p_min_cards integer default 3,
  p_max_cards integer default 10,
  p_min_price integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_quarantine jsonb;
  v_align jsonb;
  v_tiers jsonb;
  v_chase jsonb;
  v_core jsonb;
  v_open int := 0;
  v_set int := 0;
  v_empty int := 0;
begin
  if p_margin < 0.02 or p_margin > 0.45 then raise exception 'INVALID_MARGIN'; end if;

  v_quarantine := public.tcg_quarantine_prices();
  v_align := public.tcg_align_rarity_by_price();
  v_tiers := public.tcg_ensure_pack_tiers(1);
  v_chase := public.tcg_refresh_chase(3);

  -- A pack we drafted ourselves last night is allowed back on the shelf so tonight's numbers
  -- decide again. Admin statuses (paused, sold_out, archived) are never touched.
  update public.tcg_packs set status = 'active', updated_at = now() where status = 'draft';
  get diagnostics v_open = row_count;

  v_core := public.tcg_reprice_packs_market(p_margin, p_min_price, p_max_price, p_min_cards, p_max_cards, true);

  -- Status follows the measured market payout of the shelf price, not the buyback payout.
  with ev as (
    select pack_id, market_pct from public.tcg_pack_market_ev_table() where market_pct is not null
  )
  update public.tcg_packs p
     set status = case when e.market_pct between 78 and 90 then 'active' else 'draft' end,
         updated_at = now()
    from ev e
   where p.id = e.pack_id
     and p.status in ('active', 'draft')
     and p.status is distinct from case when e.market_pct between 78 and 90 then 'active' else 'draft' end;
  get diagnostics v_set = row_count;

  -- No pullable card left: never let a pack reach the shop in that state.
  with upd as (
    update public.tcg_packs p
       set status = 'draft', updated_at = now()
     where p.status = 'active'
       and not exists (
         select 1 from public.tcg_pack_pool pp
           join public.tcg_cards c on c.id = pp.card_id
          where pp.pack_id = p.id
            and pp.is_excluded = false
            and not c.quarantined
       )
    returning 1
  ) select count(*) into v_empty from upd;

  return jsonb_build_object(
    'reopened', v_open,
    'status_changed', v_set,
    'empty_pool_drafted', v_empty,
    'quarantine', v_quarantine,
    'align', v_align,
    'tiers', v_tiers,
    'chase', v_chase,
    'core', v_core
  );
end;
$$;

revoke all on function public.tcg_fit_pack_sizes(numeric, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.tcg_fit_pack_sizes(numeric, integer, integer, integer, integer) to service_role;

-- The admin "reprice" button used to run the buyback engine; route it through the market engine so
-- a click can no longer undo the fix.
create or replace function public.tcg_reprice_packs_core(
  p_target numeric default 0.70,
  p_max_price integer default 20000,
  p_min_price integer default 10,
  p_apply boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
begin
  return public.tcg_reprice_packs_market(
    greatest(0.02, least(0.45, 1 - p_target)),
    p_min_price,
    p_max_price,
    3,
    10,
    p_apply
  );
end;
$$;

create or replace function public.tcg_daily_fit()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare a jsonb; f jsonb; c jsonb; b jsonb; u jsonb;
begin
  a := public.tcg_release_art_ready_cards();
  f := public.tcg_fit_pack_sizes(0.15, 20000, 3, 10, 10);
  c := public.tcg_refresh_chase(3);
  b := public.tcg_refresh_buyback_floors();
  u := public.tcg_draft_unpriced_packs();
  return jsonb_build_object('art_release', a, 'fit', f, 'chase', c, 'buyback_floors', b, 'unpriced', u);
end;
$$;

select cron.alter_job(6, command := 'select public.tcg_daily_fit();');
