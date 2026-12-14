-- Round 55 (item 6): the catalogue is filled from the same source that prices it.
--
-- The audit compared tcg_cards against api.tcgdex.net:
--   * 4 English sets were missing entirely — jumbo (160 cards), rc Radiant Collection (25),
--     sp Sample (10), wp W Promotional (7) — plus 34 cards spread over mfb, tk-sm-l, mep, sm10;
--   * the Japanese catalogue was missing 200 of 204 sets, 18,949 cards, which is the half of the
--     hobby a Thai shop actually sells.
--
-- Until now the catalogue could only be seeded by hand, so it drifted. These four steps make it a
-- pipeline: read the set list, read each set's card list, insert what is missing, then give every
-- set without one a pack (draft, so the nightly fit prices it before it can be bought).
--
-- Cards arrive without a price; tcg_price_sync_queue() already treats price_source is null as
-- "read me", so they price themselves on the next pass.

create table if not exists public.tcg_catalogue_requests (
  id bigint generated always as identity primary key,
  kind text not null,
  lang text not null default 'en',
  set_id text,
  req_id bigint,
  created_at timestamptz not null default now()
);

create index if not exists tcg_catalogue_requests_kind_idx
  on public.tcg_catalogue_requests (kind, set_id);

alter table public.tcg_catalogue_requests enable row level security;

create or replace function public.tcg_catalogue_queue_sets(p_lang text default 'en')
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_req bigint;
begin
  v_req := net.http_get('https://api.tcgdex.net/v2/' || p_lang || '/sets');
  insert into public.tcg_catalogue_requests (kind, lang, req_id) values ('sets', p_lang, v_req);
  delete from public.tcg_catalogue_requests where created_at < now() - interval '6 hours';
  return jsonb_build_object('queued', 1, 'lang', p_lang);
end;
$$;

create or replace function public.tcg_catalogue_apply_sets()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_sets int := 0; v_done int := 0;
begin
  -- One request per language, so a set id can appear twice (en and ja share ids for the same
  -- print run). English wins the name; the row is inserted once.
  with resp as (
    select r.id, r.lang, h.content::jsonb as j
      from public.tcg_catalogue_requests r
      join net._http_response h on h.id = r.req_id
     where r.kind = 'sets' and h.status_code = 200 and h.content is not null and left(h.content, 1) = '['
  ), rows as (
    select e->>'id' as sid,
           coalesce(nullif(e->>'name', ''), e->>'id') as sname,
           coalesce((e->'cardCount'->>'total')::int, 0) as total,
           coalesce((e->'cardCount'->>'official')::int, 0) as official,
           nullif(e->>'logo', '') as logo,
           nullif(e->>'symbol', '') as symbol,
           resp.lang
      from resp, jsonb_array_elements(resp.j) e
     where e ? 'id'
  ), uniq as (
    select distinct on (sid) sid, sname, total, official, logo, symbol, lang
      from rows
     order by sid, (lang = 'en') desc
  ), ins as (
    insert into public.tcg_sets (id, name, total, printed_total, logo_url, symbol_url, source, synced_at, updated_at)
    select sid, sname, total, official, logo, symbol, 'tcgdex:' || lang, now(), now() from uniq
    on conflict (id) do update
      set total = greatest(coalesce(public.tcg_sets.total, 0), excluded.total),
          printed_total = greatest(coalesce(public.tcg_sets.printed_total, 0), excluded.printed_total),
          logo_url = coalesce(public.tcg_sets.logo_url, excluded.logo_url),
          symbol_url = coalesce(public.tcg_sets.symbol_url, excluded.symbol_url),
          synced_at = now(), updated_at = now()
    returning 1
  ) select count(*) into v_sets from ins;

  with done as (
    delete from public.tcg_catalogue_requests r
     using net._http_response h
     where h.id = r.req_id and r.kind = 'sets'
    returning 1
  ) select count(*) into v_done from done;

  return jsonb_build_object('sets_upserted', v_sets, 'requests_cleared', v_done);
end;
$$;

create or replace function public.tcg_catalogue_queue_cards(
  p_lang text default 'en',
  p_limit int default 40
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_n int := 0;
begin
  with target as (
    select s.id
      from public.tcg_sets s
     where coalesce(s.total, 0) > 0
       and (select count(*) from public.tcg_cards c where c.set_id = s.id) < s.total
       and not exists (
         select 1 from public.tcg_catalogue_requests r
          where r.kind = 'cards' and r.set_id = s.id
       )
     order by s.release_date desc nulls last, s.id
     limit least(120, greatest(1, p_limit))
  ), ins as (
    insert into public.tcg_catalogue_requests (kind, lang, set_id, req_id)
    select 'cards', p_lang, t.id,
           net.http_get('https://api.tcgdex.net/v2/' || p_lang || '/sets/' || t.id)
      from target t
    returning 1
  ) select count(*) into v_n from ins;
  return jsonb_build_object('queued', v_n, 'lang', p_lang);
end;
$$;

create or replace function public.tcg_catalogue_apply_cards()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_added int := 0; v_done int := 0;
begin
  with resp as (
    select r.id, r.lang, r.set_id, h.content::jsonb as j
      from public.tcg_catalogue_requests r
      join net._http_response h on h.id = r.req_id
     where r.kind = 'cards'
       and h.status_code = 200
       and h.content is not null
       and left(h.content, 1) = '{'
  ), ins as (
    insert into public.tcg_cards (
      id, set_id, name, local_id, image_base, image_small, image_large,
      image_status, language, price_source, updated_at
    )
    select e->>'id',
           resp.set_id,
           coalesce(nullif(e->>'name', ''), e->>'id'),
           coalesce(e->>'localId', ''),
           case when e->>'image' like 'http%' then e->>'image' end,
           case when e->>'image' like 'http%' then (e->>'image') || '/low.webp' end,
           case when e->>'image' like 'http%' then (e->>'image') || '/high.webp' end,
           case when e->>'image' like 'http%' then 'ok' else 'unknown' end,
           resp.lang,
           null,
           now()
      from resp, jsonb_array_elements(resp.j->'cards') e
     where e ? 'id'
       and not exists (select 1 from public.tcg_cards c where c.id = e->>'id')
    on conflict (id) do nothing
    returning 1
  ) select count(*) into v_added from ins;

  with done as (
    delete from public.tcg_catalogue_requests r
     using net._http_response h
     where h.id = r.req_id and r.kind = 'cards'
    returning 1
  ) select count(*) into v_done from done;

  return jsonb_build_object('cards_added', v_added, 'requests_cleared', v_done);
end;
$$;

-- Every set gets a pack, and every pack gets its pool and one tier row per rarity that is in it.
create or replace function public.tcg_catalogue_create_packs()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_packs int := 0; v_pool int := 0; v_tiers int := 0;
begin
  with ins as (
    insert into public.tcg_packs (slug, name, name_en, set_id, status, price_points, cards_per_pack, guarantees)
    select s.id, 'ซอง ' || s.name, s.name, s.id, 'draft', 199, 10, '{"min_rare_plus":1}'::jsonb
      from public.tcg_sets s
     where not exists (select 1 from public.tcg_packs p where p.set_id = s.id)
       and exists (select 1 from public.tcg_cards c where c.set_id = s.id)
    on conflict (slug) do nothing
    returning 1
  ) select count(*) into v_packs from ins;

  with ins as (
    insert into public.tcg_pack_pool (pack_id, card_id, multiplier, is_excluded)
    select p.id, c.id, 1, (c.image_status <> 'ok')
      from public.tcg_packs p
      join public.tcg_cards c on c.set_id = p.set_id
     where p.status <> 'archived'
       and not c.quarantined
       and not exists (select 1 from public.tcg_pack_pool pp where pp.pack_id = p.id and pp.card_id = c.id)
    returning 1
  ) select count(*) into v_pool from ins;

  with ins as (
    insert into public.tcg_pack_tiers (pack_id, tier, weight, min_guaranteed)
    select distinct pp.pack_id, c.rarity_tier, coalesce(rt.default_weight, 1), 0
      from public.tcg_pack_pool pp
      join public.tcg_cards c on c.id = pp.card_id
      left join public.tcg_rarity_tiers rt on rt.code = c.rarity_tier
     where c.rarity_tier is not null
       and not pp.is_excluded
       and not exists (
         select 1 from public.tcg_pack_tiers t
          where t.pack_id = pp.pack_id and t.tier = c.rarity_tier
       )
    on conflict (pack_id, tier) do nothing
    returning 1
  ) select count(*) into v_tiers from ins;

  return jsonb_build_object('packs_created', v_packs, 'pool_cards_added', v_pool, 'tiers_added', v_tiers);
end;
$$;

create or replace function public.tcg_catalogue_run(p_lang text default 'en', p_batches int default 6)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare i int; a jsonb; b jsonb; c jsonb;
begin
  a := public.tcg_catalogue_queue_sets(p_lang);
  return jsonb_build_object('queued_sets', a, 'note', 'call tcg_catalogue_apply_all() a few seconds later');
end;
$$;

revoke all on function public.tcg_catalogue_queue_sets(text) from public, anon, authenticated;
revoke all on function public.tcg_catalogue_apply_sets() from public, anon, authenticated;
revoke all on function public.tcg_catalogue_queue_cards(text, int) from public, anon, authenticated;
revoke all on function public.tcg_catalogue_apply_cards() from public, anon, authenticated;
revoke all on function public.tcg_catalogue_create_packs() from public, anon, authenticated;
revoke all on function public.tcg_catalogue_run(text, int) from public, anon, authenticated;
grant execute on function public.tcg_catalogue_queue_sets(text) to service_role;
grant execute on function public.tcg_catalogue_apply_sets() to service_role;
grant execute on function public.tcg_catalogue_queue_cards(text, int) to service_role;
grant execute on function public.tcg_catalogue_apply_cards() to service_role;
grant execute on function public.tcg_catalogue_create_packs() to service_role;
grant execute on function public.tcg_catalogue_run(text, int) to service_role;
