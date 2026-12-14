-- Round 55 (item 3 + 4): one authoritative price per card, and a place to put the
-- prices we do not believe.
--
-- The audit found three classes of card carrying a number that is not a market price:
--   * 2,932 rows whose source has never quoted them ("tcgdex unavailable"), still holding
--     a price from an older seed — 417 of them above 500 THB, 249 of them sitting in packs
--     that are on sale;
--   * the whole Pokémon TCG Pocket catalogue (14 sets, ~2,300 cards) — a digital-only game
--     that has no physical card to ship, priced from invented flat values (four cards at
--     exactly 18,000 THB);
--   * cards that share one Cardmarket/TCGplayer product with another card, so four different
--     promos all read 212,010 THB (XY192 "Mew" is really ~$116). 259 rows above 1,000 THB
--     share a price to the cent with another row.
--
-- A quarantined card keeps its name and art (the collection book still shows it) but is never
-- pullable and never contributes to a pack's EV until someone re-prices it.

alter table public.tcg_cards
  add column if not exists quarantined boolean not null default false,
  add column if not exists quarantine_reason text,
  add column if not exists is_physical boolean not null default true,
  add column if not exists price_variant text,
  add column if not exists market_product_id bigint,
  add column if not exists language text not null default 'en';

create index if not exists tcg_cards_quarantined_idx on public.tcg_cards (quarantined);

-- Every quote we read for a card, kept side by side. The single number in
-- tcg_cards.market_price_thb is the printing we would actually hand over; this table is how
-- an operator can see why it was picked (and catch the next shared-product case).
create table if not exists public.tcg_card_variant_prices (
  card_id text not null references public.tcg_cards(id) on delete cascade,
  variant text not null,
  price_thb numeric,
  currency text,
  product_id bigint,
  source text,
  updated_at timestamptz not null default now(),
  primary key (card_id, variant)
);

alter table public.tcg_card_variant_prices enable row level security;

drop policy if exists "variant prices readable" on public.tcg_card_variant_prices;
create policy "variant prices readable"
  on public.tcg_card_variant_prices for select using (true);

-- tcg_pack_pool.is_excluded is also set by hand (art-not-ready cards), so quarantine gets its
-- own flag: clearing a quarantine only ever puts back what the quarantine itself took out.
alter table public.tcg_pack_pool
  add column if not exists auto_excluded boolean not null default false;

-- Pocket sets: digital cards that were never printed. Keep the rows for the collection book,
-- but they are not something a courier can carry.
create or replace function public.tcg_mark_digital_sets()
returns int
language sql
security definer
set search_path to 'public','pg_temp'
as $$
  with u as (
    update public.tcg_cards
       set is_physical = false
     where set_id in ('A1','A1a','A2','A2a','A2b','A3','A3a','A3b','A4','A4a',
                      'B1','B1a','B2','B2a','P-A')
       and is_physical
    returning 1
  ) select count(*)::int from u;
$$;

-- Re-derives quarantine from the current data. Idempotent: it clears first, so a card that got
-- a real price overnight comes back on its own.
create or replace function public.tcg_quarantine_prices(
  p_shared_floor numeric default 500,
  p_school numeric default 1
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_digital int := 0;
  v_nosource int := 0;
  v_shared int := 0;
  v_low int := 0;
  v_cleared int := 0;
  v_pool_out int := 0;
  v_pool_in int := 0;
begin
  v_digital := public.tcg_mark_digital_sets();

  -- 1. Start from a clean slate: nothing is quarantined unless a rule below says so.
  with c as (
    update public.tcg_cards set quarantined = false, quarantine_reason = null
     where quarantined
    returning 1
  ) select count(*) into v_cleared from c;

  -- 2. No live quote from the source.
  with u as (
    update public.tcg_cards
       set quarantined = true, quarantine_reason = 'no_market_source'
     where price_source is null
        or price_source not like 'tcgdex market%'
        or market_price_thb is null
        or market_price_thb <= 0
    returning 1
  ) select count(*) into v_nosource from u;

  -- 3. Digital-only cards are never physical stock, whatever the price says.
  with u as (
    update public.tcg_cards
       set quarantined = true, quarantine_reason = 'digital_only'
     where not is_physical
    returning 1
  ) select count(*) into v_digital from u;

  -- 4. Two different cards quoting the exact same price to the satang inside one set is the
  --    signature of one Cardmarket product being mapped onto several card ids.
  with dup as (
    select s.id
      from (
        select c.id, c.set_id, round(c.market_price_thb, 2) as p,
               count(*) over (partition by c.set_id, round(c.market_price_thb, 2)) as n
          from public.tcg_cards c
         where not c.quarantined
           and c.market_price_thb >= p_shared_floor
      ) s
     where s.n > 1
  ), u as (
    update public.tcg_cards c
       set quarantined = true, quarantine_reason = 'shared_product'
      from dup
     where c.id = dup.id and not c.quarantined
    returning 1
  ) select count(*) into v_shared from u;

  -- 5. A price under one baht cannot cover a stamp, let alone a card.
  with u as (
    update public.tcg_cards
       set quarantined = true, quarantine_reason = 'no_price'
     where not quarantined and market_price_thb < p_school
    returning 1
  ) select count(*) into v_low from u;

  -- 6. Push them out of every pack pool, and let back the ones a previous run pushed out.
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
    'digitalisation', v_digital,
    'cleared', v_cleared,
    'no_market_source', v_nosource,
    'shared_product', v_shared,
    'under_one_baht', v_low,
    'pool_slots_removed', v_pool_out,
    'pool_slots_restored', v_pool_in,
    'quarantined_total', (select count(*) from public.tcg_cards where quarantined)
  );
end;
$$;

-- Detail for the admin screen: which cards are held back and why.
create or replace function public.tcg_quarantine_report()
returns table(reason text, cards bigint, first_seen_id text, sample_name text, max_price numeric)
language sql
stable
security definer
set search_path to 'public','pg_temp'
as $$
  select coalesce(c.quarantine_reason, 'clean') as reason,
         count(*)::bigint,
         min(c.id),
         (array_agg(c.name order by c.market_price_thb desc nulls last))[1],
         max(c.market_price_thb)
    from public.tcg_cards c
   group by 1
   order by 2 desc;
$$;

revoke all on function public.tcg_quarantine_report() from public, anon, authenticated;
grant execute on function public.tcg_quarantine_report() to service_role;
revoke all on function public.tcg_quarantine_prices(numeric, numeric) from public, anon, authenticated;
grant execute on function public.tcg_quarantine_prices(numeric, numeric) to service_role;
