-- The card-economy panel now also says how much of the live catalogue the price source can
-- actually value.
--
-- 19 of the 207 live packs draw entirely on sets that tcgdex has no pricing for (mostly older
-- Japanese promos), and 3,155 pool cards in total have no market price. Those packs still work
-- and still balance to 79 % RTP on their buyback points, but nothing about them can be shown
-- as a market value — so the panel surfaces the coverage instead of implying it is complete.

create or replace function public.tcg_admin_card_economy()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare r jsonb;
begin
  if not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  select jsonb_build_object(
    'active_packs', (select count(*) from tcg_packs where status='active'),
    'draft_packs', (select count(*) from tcg_packs where status='draft'),
    'empty_active', (select count(*) from tcg_packs k where k.status='active' and not exists (select 1 from tcg_pack_pool pp where pp.pack_id=k.id and not pp.is_excluded)),
    'rtp_min', (select round(min(public.tcg_pack_rtp(id))*100,1) from tcg_packs where status='active'),
    'rtp_avg', (select round(avg(public.tcg_pack_rtp(id))*100,1) from tcg_packs where status='active'),
    'rtp_max', (select round(max(public.tcg_pack_rtp(id))*100,1) from tcg_packs where status='active'),
    'cards_total', (select count(*) from tcg_cards),
    'cards_priced', (select count(*) from tcg_cards where price_source like 'tcgdex market%'),
    'cards_unpriced', (select count(*) from tcg_cards where price_source is null),
    'snapshot_rows', (select count(*) from tcg_card_price_history),
    'snapshot_days', (select count(distinct captured_on) from tcg_card_price_history),
    'vault_market_value', (select coalesce(round(sum(c.market_price_thb)),0) from tcg_vault_items vi join tcg_cards c on c.id=vi.card_id where vi.status='in_vault' and c.price_source like 'tcgdex market%'),
    'opens_7d', (select coalesce(sum(quantity),0) from tcg_pack_opens where created_at >= now()-interval '7 days'),
    'points_spent_7d', (select coalesce(sum(cost_points),0) from tcg_pack_opens where created_at >= now()-interval '7 days'),
    'buyback_paid_7d', (select coalesce(sum(delta_points),0) from tcg_ledger where kind='buyback' and delta_points > 0 and created_at >= now()-interval '7 days'),
    'packs_without_prices', (select count(*) from tcg_packs k where k.status='active' and not exists (select 1 from tcg_pack_pool pp join tcg_cards c on c.id=pp.card_id where pp.pack_id=k.id and not pp.is_excluded and c.price_source like 'tcgdex market%')),
    'pool_cards_without_price', (select count(*) from tcg_pack_pool pp join tcg_packs k on k.id=pp.pack_id and k.status='active' join tcg_cards c on c.id=pp.card_id where not pp.is_excluded and c.price_source not like 'tcgdex market%'),
    'last_pull_at', (select max(created_at) from tcg_pack_opens)
  ) into r;
  return r;
end;
$$;
