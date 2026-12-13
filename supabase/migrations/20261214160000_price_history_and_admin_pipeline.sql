-- Price history, honest market values, and the economy pipeline in the admin UI.
--
-- 1. Daily snapshots so a price change can be shown as a trend instead of a single
--    number, and so the owner has a record of how the market moved.
-- 2. tcg_set_cards now returns price_source: cards the sync could not price keep a
--    curve placeholder in market_price_thb, and a placeholder must never be shown to a
--    player as a "real market value".
-- 3. tcg_admin_sync gained the economy steps (price queue/apply, snapshot, tier align,
--    tier fill, chase, pack fit) so the owner can run the nightly chain by hand.

create table if not exists public.tcg_card_price_history (
  card_id text not null,
  captured_on date not null default current_date,
  market_price_thb numeric,
  buyback_points integer,
  rarity_tier text,
  primary key (card_id, captured_on)
);
create index if not exists tcg_card_price_history_day_idx on public.tcg_card_price_history (captured_on);

alter table public.tcg_card_price_history enable row level security;
drop policy if exists tcg_card_price_history_read on public.tcg_card_price_history;
create policy tcg_card_price_history_read on public.tcg_card_price_history for select using (true);
grant select on public.tcg_card_price_history to anon, authenticated;

create or replace function public.tcg_snapshot_prices(p_keep_days int default 120)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_ins int := 0;
  v_del int := 0;
begin
  with src as (
    select c.id, c.market_price_thb, c.buyback_points, c.rarity_tier
      from public.tcg_cards c
     where c.market_price_thb is not null
  ), ins as (
    insert into public.tcg_card_price_history (card_id, captured_on, market_price_thb, buyback_points, rarity_tier)
    select id, current_date, market_price_thb, buyback_points, rarity_tier from src
    on conflict (card_id, captured_on) do update
      set market_price_thb = excluded.market_price_thb,
          buyback_points = excluded.buyback_points,
          rarity_tier = excluded.rarity_tier
    returning 1
  )
  select count(*) into v_ins from ins;

  delete from public.tcg_card_price_history where captured_on < current_date - p_keep_days;
  get diagnostics v_del = row_count;

  return jsonb_build_object('snapshotted', v_ins, 'pruned', v_del);
end;
$$;

create or replace view public.tcg_v_price_delta with (security_invoker = true) as
select c.id as card_id,
       c.market_price_thb as price_now,
       h.market_price_thb as price_then,
       case when coalesce(h.market_price_thb, 0) > 0
            then round(((c.market_price_thb - h.market_price_thb) / h.market_price_thb * 100.0)::numeric, 1)
       end as pct_7d
  from public.tcg_cards c
  join public.tcg_card_price_history h
    on h.card_id = c.id and h.captured_on = current_date - 7
 where c.market_price_thb is not null;

grant select on public.tcg_v_price_delta to anon, authenticated;

-- Snapshot runs just before the nightly reprice so the two never race.
select cron.schedule('tcg-price-snapshot', '5 5 * * *', 'select public.tcg_snapshot_prices(120);');

drop function if exists public.tcg_set_cards(text);
create or replace function public.tcg_set_cards(p_set_id text)
returns table (
  card_id text, species text, rarity text, rarity_tier text,
  image_small text, image_large text, market_price_thb numeric,
  buyback_points integer, is_chase boolean, local_id text, price_source text
)
language sql
stable
security definer
set search_path to 'public','pg_temp'
as $$
  select c.id, c.name, c.rarity, c.rarity_tier, c.image_small, c.image_large,
         c.market_price_thb, c.buyback_points, c.is_chase, c.local_id, c.price_source
    from public.tcg_cards c
   where c.set_id = p_set_id
   order by nullif(c.local_id, '')::int nulls last, c.name;
$$;
grant execute on function public.tcg_set_cards(text) to anon, authenticated;

create or replace function public.tcg_admin_sync(p_step text, p_limit int default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_out jsonb;
begin
  if not public.tcg_is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  case p_step
    when 'pull' then v_out := to_jsonb(public.tcg_sync_pull());
    when 'series_and_sets' then v_out := public.tcg_sync_series_and_sets();
    when 'ingest_sets' then v_out := public.tcg_sync_ingest_sets();
    when 'ingest_details' then v_out := public.tcg_sync_ingest_details();
    when 'ingest_rarity' then v_out := public.tcg_sync_ingest_rarity(greatest(1, least(200, coalesce(p_limit, 8))));
    when 'finalize_cards' then v_out := public.tcg_sync_finalize_cards();
    when 'build_packs' then v_out := public.tcg_sync_build_packs(199, 40, 0);
    when 'price_queue' then v_out := public.tcg_price_sync_queue(coalesce(p_limit, 400));
    when 'price_apply' then v_out := public.tcg_price_sync_apply();
    when 'price_mark_unavailable' then v_out := public.tcg_price_sync_mark_unavailable();
    when 'snapshot_prices' then v_out := public.tcg_snapshot_prices(120);
    when 'align_tiers' then v_out := public.tcg_align_rarity_by_price();
    when 'ensure_tiers' then v_out := public.tcg_ensure_pack_tiers(1);
    when 'refresh_chase' then v_out := public.tcg_refresh_chase(3);
    when 'fit_packs' then v_out := public.tcg_fit_pack_sizes(0.79, 6000, 3, 10);
    else raise exception 'UNKNOWN_STEP' using errcode = '22023';
  end case;
  return jsonb_build_object('ok', true, 'step', p_step, 'result', v_out);
end;
$$;

-- Live feed shows the real value of a hit, so it needs the price provenance too.
-- price_source is appended last: CREATE OR REPLACE VIEW cannot reorder columns.
create or replace view public.tcg_v_recent_hits with (security_invoker = false) as
 SELECT i.id, i.created_at, i.rarity_tier, i.pack_id,
    pk.name AS pack_name, pk.slug AS pack_slug,
    c.id AS card_id, c.name AS card_name, c.image_small, c.image_large,
    c.set_id, c.set_id AS set_name_id, c.rarity, c.buyback_points, c.market_price_thb,
    t.name_th AS tier_name_th, t.name_en AS tier_name_en, t.color AS tier_color, t.vfx_level,
    CASE WHEN (pr.role = ANY (ARRAY['admin'::text, 'staff'::text])) OR pr.status <> 'active'::text THEN 'Player'::text
         ELSE COALESCE(NULLIF(pr.display_name, ''::text), pr.username::text, 'Collector'::text) END AS player_name,
    c.price_source
   FROM public.tcg_pull_items i
     JOIN public.tcg_cards c ON c.id = i.card_id
     JOIN public.tcg_packs pk ON pk.id = i.pack_id
     LEFT JOIN public.tcg_rarity_tiers t ON t.code = i.rarity_tier
     LEFT JOIN public.tcg_profiles pr ON pr.id = i.user_id
  WHERE (i.rarity_tier = ANY (ARRAY['ultra'::text, 'illustration'::text, 'secret'::text]))
    AND i.created_at > (now() - '30 days'::interval);
