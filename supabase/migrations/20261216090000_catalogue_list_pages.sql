-- Round 55, part 4: the last gap in the catalogue, and how far it can actually be closed.
--
-- 90 sets advertise a card count but answer `cards: []` on their own endpoint (every Japanese set
-- does this), so the per-set importer could not fill them. The flat card list can be paged
-- (/v2/{lang}/cards?pagination:page=N&pagination:itemsPerPage=250), so this walks it and inserts
-- every id the source knows.
--
-- Measured after walking both languages end to end (90 pages ja, 95 pages en, 37,500 rows seen):
-- 163 Japanese cards and 1 English card were added, and the shortfall only moved from 6,262 to
-- 6,256. The remaining cards are not published by the source at all: /v2/ja/sets/S4a reports
-- total 190 with cards [], /v2/ja/cards/S4a-001 is 404, the flat list never yields an S4a id, and
-- GraphQL set(id:"S4a") returns null. Nothing else can be imported without a second data source.

create table if not exists public.tcg_catalogue_list_requests (
  req_id bigint primary key,
  lang text not null,
  page integer not null,
  created_at timestamptz not null default now()
);

alter table public.tcg_catalogue_list_requests enable row level security;

create or replace function public.tcg_catalogue_queue_list(p_lang text, p_page integer, p_size integer default 250)
returns bigint
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_id bigint;
begin
  v_id := net.http_get(
    'https://api.tcgdex.net/v2/' || case when p_lang = 'ja' then 'ja' else 'en' end ||
    '/cards?pagination:page=' || greatest(1, p_page) ||
    '&pagination:itemsPerPage=' || least(500, greatest(1, p_size)));
  insert into public.tcg_catalogue_list_requests (req_id, lang, page) values (v_id, p_lang, p_page);
  return v_id;
end; $$;

create or replace function public.tcg_catalogue_apply_list()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_seen int := 0; v_added int := 0; v_pages int := 0;
begin
  with answered as (
    select r.req_id, r.lang, h.content::jsonb as j
      from public.tcg_catalogue_list_requests r
      join net._http_response h on h.id = r.req_id
     where h.status_code = 200 and h.content is not null and left(h.content, 1) = '['
  ), rows as (
    select a.lang, (e->>'id') as id, (e->>'name') as name
      from answered a, jsonb_array_elements(a.j) e
  ), ins as (
    insert into public.tcg_cards (id, name, set_id, language, image_status, updated_at)
    select r.id, r.name, regexp_replace(r.id, '-[^-]+$', ''), r.lang, 'unknown', now()
      from rows r
    on conflict (id) do nothing
    returning 1
  ) select count(*) into v_added from ins;

  with answered as (
    select r.req_id, h.content::jsonb as j
      from public.tcg_catalogue_list_requests r
      join net._http_response h on h.id = r.req_id
     where h.status_code is not null and h.content is not null and left(h.content,1) = '['
  ) select count(*), coalesce(sum(jsonb_array_length(a.j)), 0) into v_pages, v_seen from answered a;

  delete from public.tcg_catalogue_list_requests r
   using net._http_response h
   where h.id = r.req_id and h.status_code is not null;

  return jsonb_build_object('pages', v_pages, 'seen', v_seen, 'added', v_added);
end; $$;

revoke execute on function public.tcg_catalogue_queue_list(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.tcg_catalogue_apply_list() from public, anon, authenticated;
grant execute on function public.tcg_catalogue_queue_list(text, integer, integer) to service_role;
grant execute on function public.tcg_catalogue_apply_list() to service_role;
