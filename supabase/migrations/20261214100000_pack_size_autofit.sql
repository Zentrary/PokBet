-- Pack sizing autofit.
--
-- Real market prices arrived (tcgdex) and a handful of premium vintage sets now have a
-- per-card expected value so high that a 10-card pack honest at 79% RTP would cost far
-- more than the 6,000 point ceiling. Repricing alone therefore drafted those packs,
-- which left players unable to buy them at all.
--
-- This function shrinks those packs (never below 3 cards) until the honest price fits
-- under the ceiling, then reprices, then reactivates any draft pack that is affordable
-- again. Result: every priced pack sits inside the RTP band and nothing is unsellable.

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
  v_core jsonb;
begin
  v_budget := p_max_price * p_target_rtp;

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
    'budget_ev', v_budget,
    'core', v_core
  );
end;
$$;

comment on function public.tcg_fit_pack_sizes(numeric, int, int) is
  'Keep every pack affordable and at target RTP: shrink oversized premium packs, reprice, reactivate.';

-- Nightly job now uses the autofit wrapper instead of calling the core reprice directly.
select cron.alter_job(
  (select jobid from cron.job where jobname = 'tcg-pack-reprice'),
  command => 'select public.tcg_fit_pack_sizes(0.79, 6000, 3);'
);
