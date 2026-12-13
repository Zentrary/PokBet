-- Pack status follows the measured payout, and empty packs never go on sale.
--
-- The first full price sync (19,160 cards) made two failure modes visible:
--   1. a draft pack was reactivated on a stale price while its true EV had exploded
--      (Pokémon Futsal 2020: 913% payout);
--   2. eight packs had zero pullable cards left (every card in the set lacked artwork),
--      so buying one raised PACK_POOL_EMPTY at open time.
--
-- tcg_fit_pack_sizes now: aligns tiers, adds missing tier weights, refreshes chase,
-- re-opens drafts, resizes, reprices, then sets each pack's status from its measured
-- payout (70–90% → active, otherwise draft) and drafts any pack with no pullable card.
-- Admin-controlled statuses (paused, sold_out, archived) are never touched.
--
-- The price floor also drops from 20 to 10 points: the cheapest energy set has an EV of
-- 11 points, so a 20-point floor left it at a 56% payout with no legal price.

create or replace function public.tcg_fit_pack_sizes(
  p_target_rtp numeric default 0.79,
  p_max_price int default 6000,
  p_min_cards int default 3,
  p_min_price int default 10
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_budget numeric;
  v_changed int := 0;
  v_open int := 0;
  v_set int := 0;
  v_empty int := 0;
  v_align jsonb;
  v_chase jsonb;
  v_tiers jsonb;
  v_core jsonb;
begin
  v_budget := p_max_price * p_target_rtp;
  v_align := public.tcg_align_rarity_by_price();
  v_tiers := public.tcg_ensure_pack_tiers(1);
  v_chase := public.tcg_refresh_chase(3);

  update public.tcg_packs set status = 'active' where status = 'draft';
  get diagnostics v_open = row_count;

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

  v_core := public.tcg_reprice_packs_core(p_target_rtp, p_max_price, p_min_price, true);

  with ev as (
    select pack_id, payout_pct from public.tcg_pack_ev_table() where payout_pct is not null
  )
  update public.tcg_packs p
     set status = case when e.payout_pct between 70 and 90 then 'active' else 'draft' end,
         updated_at = now()
    from ev e
   where p.id = e.pack_id
     and p.status in ('active','draft')
     and p.status is distinct from case when e.payout_pct between 70 and 90 then 'active' else 'draft' end;
  get diagnostics v_set = row_count;

  with upd as (
    update public.tcg_packs p
       set status = 'draft',
           updated_at = now()
     where p.status = 'active'
       and not exists (
         select 1 from public.tcg_pack_pool pp
          where pp.pack_id = p.id and pp.is_excluded = false
       )
    returning 1
  ) select count(*) into v_empty from upd;

  return jsonb_build_object(
    'resized', v_changed,
    'reopened', v_open,
    'status_changed', v_set,
    'empty_pool_drafted', v_empty,
    'align', v_align,
    'tiers', v_tiers,
    'chase', v_chase,
    'budget_ev', v_budget,
    'core', v_core
  );
end;
$$;

select cron.alter_job(
  (select jobid from cron.job where jobname = 'tcg-pack-reprice'),
  command => 'select public.tcg_fit_pack_sizes(0.79, 6000, 3, 10);'
);
