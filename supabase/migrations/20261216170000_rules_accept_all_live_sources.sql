-- Follow-up to the price-source helpers: three rules still asked "does this price come from the
-- feed?" instead of "is this price live?", so a card priced by the referee or by a human was
-- treated as unpriced - never retiered, never eligible to become a chase card, and unable to make
-- its pack look sellable.
--
-- tcg_align_rarity_by_price, tcg_draft_unpriced_packs and tcg_refresh_chase now all call
-- tcg_price_is_live(). The align rule keeps its buyback_override guard, so a manually pinned
-- buyback is still never recalculated.
--
-- Verified live after the change: align retiered 10 cards (the referee-priced ones), chase marked 1
-- and cleared 10, no pack was newly drafted, and the fit left 219 packs active with 0 outside the
-- 78-90% band and cash RTP 73.6%.

create or replace function public.tcg_align_rarity_by_price(p_common_max numeric default 40, p_uncommon_max numeric default 250, p_rare_max numeric default 1000, p_ultra_max numeric default 3750, p_illustration_max numeric default 11000)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare v int := 0;
begin
  with band as (
    select c.id,
           case when c.market_price_thb < p_common_max then 'common'
                when c.market_price_thb < p_uncommon_max then 'uncommon'
                when c.market_price_thb < p_rare_max then 'rare'
                when c.market_price_thb < p_ultra_max then 'ultra'
                when c.market_price_thb < p_illustration_max then 'illustration'
                else 'secret' end as new_tier
      from public.tcg_cards c
     where c.market_price_thb is not null
       and public.tcg_price_is_live(c.price_source)
       and coalesce(c.buyback_override, false) = false
  ), upd as (
    update public.tcg_cards c
       set rarity_tier = b.new_tier,
           buyback_points = greatest(1, round(c.market_price_thb * rt.buyback_pct / 100.0))::integer
      from band b join public.tcg_rarity_tiers rt on rt.code = b.new_tier
     where c.id = b.id and c.rarity_tier is distinct from b.new_tier
    returning 1
  ) select count(*) into v from upd;
  return jsonb_build_object('retiered', v);
end; $$;

create or replace function public.tcg_draft_unpriced_packs()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare v_n int := 0;
begin
  with d as (
    update public.tcg_packs k set status='draft', updated_at=now()
     where k.status='active'
       and not exists (
         select 1 from public.tcg_pack_pool pp join public.tcg_cards c on c.id = pp.card_id
          where pp.pack_id = k.id and not pp.is_excluded
            and public.tcg_price_is_live(c.price_source)
            and coalesce(c.market_price_thb, 0) > 0)
    returning 1
  ) select count(*) into v_n from d;
  return jsonb_build_object('drafted', v_n);
end; $$;

create or replace function public.tcg_refresh_chase(p_per_set integer default 3)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare v_mark int := 0; v_clear int := 0;
begin
  create temp table if not exists _chase_top (id text primary key, set_id text) on commit drop;
  truncate _chase_top;
  insert into _chase_top (id, set_id)
  with pullable as (
    select distinct c.id, c.set_id, c.market_price_thb
      from public.tcg_cards c
      join public.tcg_pack_pool pp on pp.card_id = c.id and not pp.is_excluded
      join public.tcg_packs k on k.id = pp.pack_id and k.status = 'active'
     where public.tcg_price_is_live(c.price_source)
       and c.market_price_thb is not null
       and coalesce(c.image_status,'ok') = 'ok'
       and coalesce(c.image_small,'') <> ''
  ), priced_sets as (
    select set_id from pullable group by set_id having count(*) >= p_per_set
  ), ranked as (
    select p.id, p.set_id, row_number() over (partition by p.set_id order by p.market_price_thb desc nulls last, p.id) rn
      from pullable p join priced_sets s on s.set_id = p.set_id
  )
  select id, set_id from ranked where rn <= p_per_set;

  with upd as (
    update public.tcg_cards c set is_chase = true
      from _chase_top t
     where c.id = t.id and coalesce(c.is_chase, false) = false
    returning 1
  ) select count(*) into v_mark from upd;

  with upd as (
    update public.tcg_cards c set is_chase = false
     where coalesce(c.is_chase, false) = true
       and not exists (select 1 from _chase_top t where t.id = c.id)
    returning 1
  ) select count(*) into v_clear from upd;

  return jsonb_build_object('marked', v_mark, 'cleared', v_clear);
end; $$;
