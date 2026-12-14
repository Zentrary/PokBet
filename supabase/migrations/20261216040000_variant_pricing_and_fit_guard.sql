-- Round 55 (item 5, part 2): see 20261216030000 for the live FX half.

-- Every quote the source gave us for this card, normalised to THB.
create or replace function public.tcg_price_quotes(p_pricing jsonb, p_eur numeric, p_usd numeric)
returns jsonb
language plpgsql
immutable
as $$
declare v_out jsonb := '[]'::jsonb; v_tcg jsonb := '[]'::jsonb;
begin
  if p_pricing is null then return v_out; end if;
  if jsonb_typeof(p_pricing->'cardmarket') = 'object' then
    if (p_pricing->'cardmarket'->>'trend') ~ '^[0-9]+(\.[0-9]+)?$' then
      v_out := v_out || jsonb_build_object('variant','cardmarket:trend',
        'thb', round((p_pricing->'cardmarket'->>'trend')::numeric * p_eur, 2),
        'product_id', (p_pricing->'cardmarket'->>'idProduct')::bigint);
    end if;
    if (p_pricing->'cardmarket'->>'trend-holo') ~ '^[0-9]+(\.[0-9]+)?$'
       and (p_pricing->'cardmarket'->>'trend-holo')::numeric > 0 then
      v_out := v_out || jsonb_build_object('variant','cardmarket:trend-holo',
        'thb', round((p_pricing->'cardmarket'->>'trend-holo')::numeric * p_eur, 2),
        'product_id', (p_pricing->'cardmarket'->>'idProduct')::bigint);
    end if;
    if (p_pricing->'cardmarket'->>'avg30') ~ '^[0-9]+(\.[0-9]+)?$' then
      v_out := v_out || jsonb_build_object('variant','cardmarket:avg30',
        'thb', round((p_pricing->'cardmarket'->>'avg30')::numeric * p_eur, 2),
        'product_id', (p_pricing->'cardmarket'->>'idProduct')::bigint);
    end if;
  end if;
  if jsonb_typeof(p_pricing->'tcgplayer') = 'object' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'variant','tcgplayer:' || e.key,
             'thb', round((e.value->>'marketPrice')::numeric * p_usd, 2),
             'product_id', nullif(e.value->>'productId','')::bigint)), '[]'::jsonb)
      into v_tcg
      from jsonb_each(p_pricing->'tcgplayer') e
      where jsonb_typeof(e.value) = 'object'
        and (e.value->>'marketPrice') ~ '^[0-9]+(\.[0-9]+)?$'
        and (e.value->>'marketPrice')::numeric > 0;
    v_out := v_out || v_tcg;
  end if;
  return v_out;
end;
$$;

create or replace function public.tcg_price_pick(
  p_pricing jsonb,
  p_eur numeric default 38.2,
  p_usd numeric default 34.6,
  p_rarity text default null
)
returns numeric
language sql
immutable
as $$
  with q as (
    select (e->>'variant') as variant, (e->>'thb')::numeric as thb
      from jsonb_array_elements(public.tcg_price_quotes(p_pricing, p_eur, p_usd)) e
  ), ranked as (
    select thb,
           case variant
             when 'tcgplayer:normal' then 10
             when 'tcgplayer:holofoil' then 12
             when 'tcgplayer:reverseHolofoil' then 14
             when 'cardmarket:trend' then case when coalesce(p_rarity,'') ilike '%holo%' then 22 else 20 end
             when 'cardmarket:trend-holo' then case when coalesce(p_rarity,'') ilike '%holo%' then 20 else 22 end
             when 'cardmarket:avg30' then 30
             else 40
           end as prio
      from q
     where thb is not null and thb > 0
  )
  select coalesce(
    (select thb from ranked order by prio, thb desc limit 1),
    (select percentile_cont(0.5) within group (order by thb) from ranked)
  );
$$;

create or replace function public.tcg_price_pick(p_pricing jsonb, p_eur_thb numeric default 38.2, p_usd_thb numeric default 34.6)
returns numeric
language sql
immutable
as $$ select public.tcg_price_pick(p_pricing, p_eur_thb, p_usd_thb, null::text); $$;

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
    select r.card_id,
           (e->>'variant'),
           (e->>'thb')::numeric,
           nullif(e->>'product_id','')::bigint,
           'tcgdex',
           now()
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
           (r.j->>'rarity') as rarity,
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

  with resp as (
    select q.card_id, h.content::jsonb as j
      from public.tcg_price_requests q
      join net._http_response h on h.id = q.req_id
     where h.status_code = 200 and h.content is not null and left(h.content, 1) = '{'
  ), mark as (
    update public.tcg_cards c
       set price_source = 'tcgdex unavailable ' || to_char(now(), 'YYYY-MM-DD'),
           updated_at = now()
      from resp a
     where c.id = a.card_id
       and not (coalesce(public.tcg_price_pick(a.j->'pricing', v_eur, v_usd, a.j->>'rarity'), 0) > 0)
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

revoke all on function public.tcg_price_sync_apply(numeric, numeric) from public, anon, authenticated;
grant execute on function public.tcg_price_sync_apply(numeric, numeric) to service_role;

-- Packs with no trusted price inside them can never be on the shelf.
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
  v_quarantine jsonb; v_align jsonb; v_tiers jsonb; v_chase jsonb; v_core jsonb;
  v_open int := 0; v_set int := 0; v_empty int := 0; v_nomarket int := 0;
begin
  if p_margin < 0.02 or p_margin > 0.45 then raise exception 'INVALID_MARGIN'; end if;

  v_quarantine := public.tcg_quarantine_prices();
  v_align := public.tcg_align_rarity_by_price();
  v_tiers := public.tcg_ensure_pack_tiers(1);
  v_chase := public.tcg_refresh_chase(3);

  update public.tcg_packs set status = 'active', updated_at = now() where status = 'draft';
  get diagnostics v_open = row_count;

  v_core := public.tcg_reprice_packs_market(p_margin, p_min_price, p_max_price, p_min_cards, p_max_cards, true);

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

  -- No trusted market price anywhere in the pool: nothing to price it against.
  with upd as (
    update public.tcg_packs p
       set status = 'draft', updated_at = now()
     where p.status = 'active'
       and not exists (select 1 from public.tcg_pack_market_ev_table() e where e.pack_id = p.id)
    returning 1
  ) select count(*) into v_nomarket from upd;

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
    'reopened', v_open, 'status_changed', v_set,
    'no_market_drafted', v_nomarket, 'empty_pool_drafted', v_empty,
    'quarantine', v_quarantine, 'align', v_align, 'tiers', v_tiers,
    'chase', v_chase, 'core', v_core
  );
end;
$$;

revoke all on function public.tcg_fit_pack_sizes(numeric, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.tcg_fit_pack_sizes(numeric, integer, integer, integer, integer) to service_role;
