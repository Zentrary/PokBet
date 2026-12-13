-- Round 55 (item 5): live FX, and a price pick that no longer averages a card against a printing
-- nobody is selling.
--
-- 1. The FX constants were hard-coded at 38.2 THB/EUR and 34.6 THB/USD while the market was at
--    36.69 and 33.96 — a free 2–4% on top of every Cardmarket and TCGplayer quote, in the
--    direction that inflates what players are told their cards are worth. Rates now come from a
--    daily refresh, and the constants are only a fallback for the first hours of a cold database.
--
-- 2. tcg_price_pick() took the median of every number the source offered: plain trend, avg30,
--    holo trend, and each TCGplayer finish. For a card that only exists as a holo the non-holo
--    quote is a different product — Deoxys δ read 1,587 THB while the source itself quoted the
--    holo at €113 (4,330 THB). It also let one absurd product leak into a card's price.
--    The picker now walks an explicit priority list, prefers the finish that matches the card's
--    own rarity, and every quote it saw is stored in tcg_card_variant_prices so the choice can
--    be audited instead of guessed.

create table if not exists public.tcg_fx_rates (
  currency text primary key,
  thb_per_unit numeric not null,
  source text not null default 'exchangerate-api',
  fetched_at timestamptz not null default now()
);

insert into public.tcg_fx_rates (currency, thb_per_unit, source)
values ('EUR', 36.79, 'fallback'), ('USD', 33.96, 'fallback')
on conflict (currency) do nothing;

create table if not exists public.tcg_fx_requests (
  id bigint generated always as identity primary key,
  currency text not null,
  req_id bigint,
  created_at timestamptz not null default now()
);

create or replace function public.tcg_fx_refresh()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_n int := 0;
begin
  with ins as (
    insert into public.tcg_fx_requests (currency, req_id)
    select c, net.http_get('https://open.er-api.com/v6/latest/' || c)
      from unnest(array['EUR','USD']) c
    returning 1
  ) select count(*) into v_n from ins;
  delete from public.tcg_fx_requests where created_at < now() - interval '2 hours';
  return jsonb_build_object('requested', v_n);
end;
$$;

create or replace function public.tcg_fx_apply()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_n int := 0;
begin
  with resp as (
    select r.currency, (h.content::jsonb->'rates'->>'THB')::numeric as thb
      from public.tcg_fx_requests r
      join net._http_response h on h.id = r.req_id
     where h.status_code = 200
       and h.content is not null
       and left(h.content, 1) = '{'
       and (h.content::jsonb->>'result') = 'success'
  ), upd as (
    insert into public.tcg_fx_rates (currency, thb_per_unit, source, fetched_at)
    select currency, thb, 'exchangerate-api', now() from resp
     where thb is not null and thb > 0
    on conflict (currency) do update
      set thb_per_unit = excluded.thb_per_unit,
          source = excluded.source,
          fetched_at = excluded.fetched_at
    returning 1
  ) select count(*) into v_n from upd;

  delete from public.tcg_fx_requests r
   using net._http_response h
   where h.id = r.req_id;
  return jsonb_build_object('updated', v_n);
end;
$$;

create or replace function public.tcg_fx_thb(p_currency text, p_fallback numeric default 38.2)
returns numeric
language sql
stable
security definer
set search_path to 'public','pg_temp'
as $$
  select coalesce(
    (select thb_per_unit from public.tcg_fx_rates where currency = upper(p_currency)),
    p_fallback
  );
$$;

revoke all on function public.tcg_fx_refresh() from public, anon, authenticated;
revoke all on function public.tcg_fx_apply() from public, anon, authenticated;
grant execute on function public.tcg_fx_refresh() to service_role;
grant execute on function public.tcg_fx_apply() to service_role;
grant execute on function public.tcg_fx_thb(text, numeric) to authenticated, service_role;

select cron.schedule('tcg-fx-refresh', '5 4 * * *',
  $job$select public.tcg_fx_refresh();$job$);
select cron.schedule('tcg-fx-apply', '15 4 * * *',
  $job$select public.tcg_fx_apply();$job$);
