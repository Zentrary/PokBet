-- Round 55, part 5: a referee for the price.
--
-- One price per card is only trustworthy if something independent can disagree with it.
-- pokemontcg.io publishes the same TCGplayer/Cardmarket products through its own pipeline, so a
-- sample of it acts as a referee. Its list endpoint answers 502, so rows are fetched one card at a
-- time, most valuable first, and flagged only in the direction that costs money: a stored price
-- more than 3x above *both* referee currencies cannot be a market move.
--
-- Measured on the top 39 cards by value: median ratio to the more generous referee currency is
-- 1.10 (so prices agree in general), while the median ratio to the cheaper currency is 5.32 -
-- i.e. TCGplayer USD quotes run far below Cardmarket EUR on vintage cards, which is why only the
-- generous side is used for the 3x rule.

create table if not exists public.tcg_pnm_quotes (
  card_id text primary key,
  name text,
  image_small text,
  usd numeric,
  eur numeric,
  checked_at timestamptz not null default now()
);

alter table public.tcg_pnm_quotes enable row level security;

create table if not exists public.tcg_pnm_requests (
  req_id bigint primary key,
  card_id text not null,
  created_at timestamptz not null default now()
);

alter table public.tcg_pnm_requests enable row level security;

create or replace function public.tcg_pnm_queue(p_limit integer default 60)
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
     where c.language = 'en'
       and coalesce(c.market_price_thb, 0) > 0
       and not exists (select 1 from public.tcg_pnm_requests r where r.card_id = c.id)
       and not exists (select 1 from public.tcg_pnm_quotes q
                        where q.card_id = c.id and q.checked_at > now() - interval '7 days')
     order by c.market_price_thb desc
     limit least(500, greatest(1, p_limit))
  ), ins as (
    insert into public.tcg_pnm_requests (req_id, card_id)
    select net.http_get('https://api.pokemontcg.io/v2/cards/' || t.id), t.id from target t
    returning 1
  ) select count(*) into v_n from ins;
  return jsonb_build_object('queued', v_n);
end; $$;

create or replace function public.tcg_pnm_apply()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_saved int := 0; v_cleared int := 0;
begin
  with resp as (
    select r.card_id, h.content::jsonb as j
      from public.tcg_pnm_requests r
      join net._http_response h on h.id = r.req_id
     where h.status_code = 200 and h.content is not null and left(h.content, 1) = '{'
  ), vals as (
    select card_id,
           (j->'data'->>'name') as name,
           (j->'data'->'images'->>'small') as image_small,
           greatest(
             coalesce((j->'data'->'tcgplayer'->'prices'->'holofoil'->>'market')::numeric, 0),
             coalesce((j->'data'->'tcgplayer'->'prices'->'normal'->>'market')::numeric, 0),
             coalesce((j->'data'->'tcgplayer'->'prices'->'reverseHolofoil'->>'market')::numeric, 0),
             coalesce((j->'data'->'tcgplayer'->'prices'->'1stEditionHolofoil'->>'market')::numeric, 0)
           ) as usd,
           coalesce((j->'data'->'cardmarket'->'prices'->>'averageSellPrice')::numeric, 0) as eur
      from resp
  ), up as (
    insert into public.tcg_pnm_quotes (card_id, name, image_small, usd, eur, checked_at)
    select card_id, name, image_small, nullif(usd, 0), nullif(eur, 0), now() from vals
    on conflict (card_id) do update
      set name = excluded.name,
          image_small = excluded.image_small,
          usd = excluded.usd,
          eur = excluded.eur,
          checked_at = excluded.checked_at
    returning 1
  ) select count(*) into v_saved from up;

  with done as (
    delete from public.tcg_pnm_requests r
     using net._http_response h
     where h.id = r.req_id and (h.status_code is not null or r.created_at < now() - interval '10 minutes')
    returning 1
  ) select count(*) into v_cleared from done;

  return jsonb_build_object('saved', v_saved, 'cleared', v_cleared);
end; $$;

create or replace view public.tcg_pnm_conflicts as
  select c.id, c.name, c.price_source, c.market_price_thb,
         q.usd, q.eur,
         round(least(coalesce(q.usd * public.tcg_fx_thb('USD', 34.6), 1e12),
                     coalesce(q.eur * public.tcg_fx_thb('EUR', 38.2), 1e12)), 2) as lo_thb,
         round(greatest(coalesce(q.usd * public.tcg_fx_thb('USD', 34.6), 0),
                        coalesce(q.eur * public.tcg_fx_thb('EUR', 38.2), 0)), 2) as hi_thb,
         round(c.market_price_thb / greatest(1, least(coalesce(q.usd * public.tcg_fx_thb('USD', 34.6), 1e12),
                                                      coalesce(q.eur * public.tcg_fx_thb('EUR', 38.2), 1e12))), 2) as ratio_low,
         round(c.market_price_thb / greatest(1, greatest(coalesce(q.usd * public.tcg_fx_thb('USD', 34.6), 0),
                                                         coalesce(q.eur * public.tcg_fx_thb('EUR', 38.2), 0))), 2) as ratio_high,
         q.checked_at
    from public.tcg_cards c
    join public.tcg_pnm_quotes q on q.card_id = c.id
   where coalesce(c.market_price_thb, 0) > 0
     and (q.usd is not null or q.eur is not null);

create or replace function public.tcg_pnm_flag_conflicts(p_ratio numeric default 3)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_flagged int := 0;
begin
  with bad as (
    select id from public.tcg_pnm_conflicts where ratio_high > p_ratio
  ), upd as (
    update public.tcg_cards c
       set quarantined = true,
           quarantine_reason = 'price_conflict',
           updated_at = now()
      from bad b
     where c.id = b.id and c.quarantined = false
    returning 1
  ) select count(*) into v_flagged from upd;
  return jsonb_build_object('flagged', v_flagged);
end; $$;

revoke execute on function public.tcg_pnm_queue(integer) from public, anon, authenticated;
revoke execute on function public.tcg_pnm_apply() from public, anon, authenticated;
revoke execute on function public.tcg_pnm_flag_conflicts(numeric) from public, anon, authenticated;
grant execute on function public.tcg_pnm_queue(integer) to service_role;
grant execute on function public.tcg_pnm_apply() to service_role;
grant execute on function public.tcg_pnm_flag_conflicts(numeric) to service_role;

select cron.schedule('tcg-second-source-check', '40 4 * * *', $$select public.tcg_pnm_apply(); select public.tcg_pnm_queue(200); select public.tcg_pnm_flag_conflicts(3);$$);
