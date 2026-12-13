-- Chase cards follow the money.
--
-- "Chase" used to be a hand-curated flag on 324 cards, which drifted away from what a
-- set is actually worth chasing once live Cardmarket/TCGplayer prices arrived (and left
-- 13 active packs with no chase card at all, so the pack page silently hid the section).
--
-- The chase of a set is now its three most valuable priced cards. Sets that do not have
-- enough priced cards yet keep their existing curation, so nothing disappears while the
-- price sync is still walking the catalogue.

create or replace function public.tcg_refresh_chase(p_per_set int default 3)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_mark int := 0;
  v_clear int := 0;
begin
  create temp table if not exists _chase_top (id text primary key, set_id text) on commit drop;
  truncate _chase_top;

  insert into _chase_top (id, set_id)
  with priced_sets as (
    select set_id
      from public.tcg_cards
     where price_source like 'tcgdex market%'
       and market_price_thb is not null
     group by set_id
    having count(*) >= p_per_set
  ), ranked as (
    select c.id,
           c.set_id,
           row_number() over (partition by c.set_id order by c.market_price_thb desc nulls last, c.id) rn
      from public.tcg_cards c
      join priced_sets s on s.set_id = c.set_id
     where c.price_source like 'tcgdex market%'
       and c.market_price_thb is not null
  )
  select id, set_id from ranked where rn <= p_per_set;

  with upd as (
    update public.tcg_cards c
       set is_chase = true
      from _chase_top t
     where c.id = t.id
       and coalesce(c.is_chase, false) = false
    returning 1
  ) select count(*) into v_mark from upd;

  with upd as (
    update public.tcg_cards c
       set is_chase = false
     where coalesce(c.is_chase, false) = true
       and exists (select 1 from _chase_top t2 where t2.set_id = c.set_id)
       and not exists (select 1 from _chase_top t where t.id = c.id)
    returning 1
  ) select count(*) into v_clear from upd;

  return jsonb_build_object('marked', v_mark, 'cleared', v_clear);
end;
$$;

comment on function public.tcg_refresh_chase(int) is
  'Mark the N most valuable priced cards of each set as chase; idempotent, keeps unpriced sets untouched.';

-- The nightly pipeline now runs: price → tier → chase → pack size → pack price → reactivate.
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
  v_core jsonb;
begin
  v_budget := p_max_price * p_target_rtp;
  v_align := public.tcg_align_rarity_by_price();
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
    'chase', v_chase,
    'budget_ev', v_budget,
    'core', v_core
  );
end;
$$;
