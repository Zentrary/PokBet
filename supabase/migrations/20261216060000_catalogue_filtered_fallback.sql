-- Round 55 (item 6, fallback): the per-set endpoint answers `cards: []` for a handful of
-- oddball sets (jumbo, rc, sp, wp — oversized, Radiant Collection, Sample, W Promotional), so the
-- usual import path cannot see them even though the source knows every card. The catalogue
-- endpoint with a set filter does list them, so those sets get their own request shape.

create or replace function public.tcg_catalogue_queue_cards_filtered(
  p_lang text default 'en',
  p_limit int default 20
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
       and coalesce(s.source, 'tcgdex') <> case when p_lang = 'en' then 'tcgdex:ja' else 'tcgdex:en' end
       and (select count(*) from public.tcg_cards c where c.set_id = s.id) < s.total
       and not exists (
         select 1 from public.tcg_catalogue_requests r
          where r.set_id = s.id and r.created_at > now() - interval '1 day'
       )
     order by s.total asc
     limit least(60, greatest(1, p_limit))
  ), ins as (
    insert into public.tcg_catalogue_requests (kind, lang, set_id, req_id)
    select 'cards_filtered', p_lang, t.id,
           net.http_get('https://api.tcgdex.net/v2/' || p_lang || '/cards?set=' || t.id
                        || '&pagination:itemsPerPage=250')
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
set search_path = 'public','pg_temp'
as $$
declare v_added int := 0; v_done int := 0;
begin
  with resp as (
    select r.id, r.kind, r.lang, r.set_id,
           case when left(h.content, 1) = '[' then h.content::jsonb
                else h.content::jsonb->'cards' end as cards
      from public.tcg_catalogue_requests r
      join net._http_response h on h.id = r.req_id
     where r.kind in ('cards', 'cards_filtered')
       and h.status_code = 200
       and h.content is not null
       and left(h.content, 1) in ('{', '[')
  ), flat as (
    select resp.set_id, resp.lang, e
      from resp, jsonb_array_elements(resp.cards) e
     where jsonb_typeof(resp.cards) = 'array'
  ), ins as (
    insert into public.tcg_cards (
      id, set_id, name, local_id, image_base, image_small, image_large,
      image_status, language, price_source, updated_at
    )
    select f.e->>'id',
           f.set_id,
           coalesce(nullif(f.e->>'name', ''), f.e->>'id'),
           coalesce(f.e->>'localId', ''),
           case when f.e->>'image' like 'http%' then f.e->>'image' end,
           case when f.e->>'image' like 'http%' then (f.e->>'image') || '/low.webp' end,
           case when f.e->>'image' like 'http%' then (f.e->>'image') || '/high.webp' end,
           case when f.e->>'image' like 'http%' then 'ok' else 'unknown' end,
           f.lang,
           null,
           now()
      from flat f
     where f.e ? 'id'
       and f.set_id is not null
       and not exists (select 1 from public.tcg_cards c where c.id = f.e->>'id')
    on conflict (id) do nothing
    returning 1
  ) select count(*) into v_added from ins;

  with done as (
    delete from public.tcg_catalogue_requests r
     using net._http_response h
     where h.id = r.req_id and r.kind in ('cards', 'cards_filtered')
    returning 1
  ) select count(*) into v_done from done;

  return jsonb_build_object('cards_added', v_added, 'requests_cleared', v_done);
end;
$$;

revoke all on function public.tcg_catalogue_queue_cards_filtered(text, int) from public, anon, authenticated;
grant execute on function public.tcg_catalogue_queue_cards_filtered(text, int) to service_role;
