-- Round 55, part 3: a pack drafted for "no market price" could never come back.
--
-- tcg_fit_pack_sizes() derived missing tier rows only for packs that were already 'active', and
-- it did so *before* it reopened drafts. A pack with a perfectly priced pool therefore had no
-- tier rows, no EV, and got drafted again every night (146 packs, 13k usable cards sitting in
-- pools nobody could buy). Tiers now come from the pool of any pack that is not archived, and
-- they are derived after the draft rows have been reopened.

create or replace function public.tcg_ensure_pack_tiers(p_weight numeric default 1)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v int := 0;
begin
  with missing as (
    select distinct pp.pack_id, c.rarity_tier as tier
      from public.tcg_pack_pool pp
      join public.tcg_cards c on c.id = pp.card_id
      join public.tcg_packs p on p.id = pp.pack_id
     where pp.is_excluded = false and p.status <> 'archived'
       and not exists (select 1 from public.tcg_pack_tiers t where t.pack_id = pp.pack_id and t.tier = c.rarity_tier)
  ), ins as (
    insert into public.tcg_pack_tiers (pack_id, tier, weight, min_guaranteed)
    select pack_id, tier, p_weight, 0 from missing
    on conflict (pack_id, tier) do nothing
    returning 1
  ) select count(*) into v from ins;
  return jsonb_build_object('tiers_added', v);
end; $$;

create or replace function public.tcg_fit_pack_sizes(p_margin numeric default 0.15, p_max_price integer default 20000, p_min_cards integer default 3, p_max_cards integer default 10, p_min_price integer default 10)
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

  -- Reopen before deriving tiers: a pack needs a tier row per rarity in its pool before an EV
  -- can exist, and a pack that was drafted for having no price must be allowed to earn one.
  update public.tcg_packs set status = 'active', updated_at = now() where status = 'draft';
  get diagnostics v_open = row_count;

  v_tiers := public.tcg_ensure_pack_tiers(1);
  v_chase := public.tcg_refresh_chase(3);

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
          where pp.pack_id = p.id and pp.is_excluded = false and not c.quarantined
       )
    returning 1
  ) select count(*) into v_empty from upd;

  return jsonb_build_object(
    'reopened', v_open, 'status_changed', v_set,
    'no_market_drafted', v_nomarket, 'empty_pool_drafted', v_empty,
    'quarantine', v_quarantine, 'align', v_align, 'tiers', v_tiers,
    'chase', v_chase, 'core', v_core
  );
end; $$;
