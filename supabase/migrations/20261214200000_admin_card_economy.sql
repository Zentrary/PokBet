-- One RPC that answers "is the card economy healthy?" for the admin dashboard.
--
-- The dashboard could already see money, but not whether the catalogue side is sound:
-- how many packs are actually live, whether their RTP is still in band, how much of the
-- catalogue has a real price, whether the nightly snapshot is still growing, and what the
-- players' vaults are worth. Staff only (tcg_is_staff).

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
    'last_pull_at', (select max(created_at) from tcg_pack_opens)
  ) into r;
  return r;
end;
$$;
