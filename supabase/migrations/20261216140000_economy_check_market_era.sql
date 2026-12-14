-- The standing economy check still measured the old rule (buyback RTP inside 70-90%). Since round
-- 55 the number that governs the shelf price is the *market* payout (78-90%) and the cash route is
-- a consequence of it. Two checks guard what actually went wrong: a day where buyback paid out more
-- than packs took in, and vault rows nobody can price.
--
-- Verified against the live database on 2026-12-13: empty pools 0, payout out of band 2 (fixed by
-- the fit in the same session), unreachable pool cards 0, phantom chase 0, packs without tiers 0,
-- bad price rows 0, bad pack prices 0, stuck queue 2, vault without price 0, quarantined vault
-- cards with no price 0. The historical blow-out (2026-12-11: 213,285 points of buyback against
-- 7,100 taken in by packs) falls outside the 3-day window by design - it is evidence, not an alarm.

create or replace function public.tcg_economy_check()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare r jsonb;
begin
  if not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  with checks as (
    select 1 as ord, 'empty_active_packs' as key, 'ซองขายอยู่ที่ไม่มีพูล' as label_th, 'Active packs with an empty pool' as label_en,
           (select count(*) from tcg_packs k where k.status='active' and not exists (select 1 from tcg_pack_pool pp where pp.pack_id=k.id and not pp.is_excluded)) as value, 0 as tolerance
    union all select 2, 'market_payout_out_of_band', 'ซองที่จ่ายคืนเป็นมูลค่าตลาดออกนอก 78–90%', 'Packs whose market payout is outside 78–90%',
           (select count(*) from public.tcg_pack_market_ev_table() e join tcg_packs p on p.id=e.pack_id
             where p.status='active' and (e.market_pct is null or e.market_pct < 78 or e.market_pct > 90)), 0
    union all select 3, 'unreachable_pool_cards', 'การ์ดในพูลที่ดึงไม่ได้', 'Pool cards with no weighted tier',
           (select count(*) from tcg_pack_pool pp join tcg_packs k on k.id=pp.pack_id and k.status='active'
             where not pp.is_excluded and not exists (select 1 from tcg_pack_tiers t join tcg_cards c on c.id=pp.card_id where t.pack_id=pp.pack_id and t.tier=c.rarity_tier and t.weight>0)), 0
    union all select 4, 'phantom_chase', 'การ์ดไฮไลต์ที่ไม่ได้อยู่ในพูล', 'Chase cards missing from the pool',
           (select count(*) from tcg_packs k join tcg_cards c on c.set_id=k.set_id and c.is_chase
             where k.status='active' and not exists (select 1 from tcg_pack_pool pp where pp.pack_id=k.id and pp.card_id=c.id and not pp.is_excluded)), 0
    union all select 5, 'active_without_tiers', 'ซองขายอยู่ที่ไม่มีเรตดรอป', 'Active packs without drop rates',
           (select count(*) from tcg_packs k where k.status='active' and not exists (select 1 from tcg_pack_tiers t where t.pack_id=k.id and t.weight>0)), 0
    union all select 6, 'bad_price_rows', 'การ์ดที่อ้างว่ามีราคาจริงแต่ราคาไม่ถูกต้อง', 'Cards tagged with a market price but none',
           (select count(*) from tcg_cards where price_source like 'tcgdex market%' and coalesce(market_price_thb,0) <= 0), 0
    union all select 7, 'bad_pack_prices', 'ซองที่ราคาต่ำกว่า 1 พอยต์', 'Packs priced below 1 point',
           (select count(*) from tcg_packs where status='active' and price_points < 1), 0
    union all select 8, 'stuck_price_queue', 'คำขอราคาค้างเกิน 10 นาที', 'Price requests stuck over 10 minutes',
           (select count(*) from tcg_price_requests where created_at < now() - interval '10 minutes'), 2
    union all select 9, 'payout_above_spend', 'วันไหนที่จ่าย buyback มากกว่าที่ขายซองได้ (3 วันล่าสุด)', 'Days where buyback paid out more than packs took in (last 3 days)',
           (select count(*) from (
              select created_at::date d,
                     sum(case when kind='pack_open' then -delta_points else 0 end) as spent,
                     sum(case when kind='buyback' then delta_points else 0 end) as paid
                from tcg_ledger
               where kind in ('pack_open','buyback') and created_at > now() - interval '3 days'
               group by 1
            ) x where x.spent > 0 and x.paid > x.spent * 1.05), 0
    union all select 10, 'vault_without_price', 'การ์ดในตู้เซฟที่ยังไม่มีราคาตลาด', 'Vault cards with no market price',
           (select count(*) from tcg_vault_items v join tcg_cards c on c.id=v.card_id
             where v.status='in_vault' and coalesce(c.market_price_thb,0) <= 0), 0
    union all select 11, 'unhonourable_vault', 'การ์ดในตู้เซฟที่ถูกกักและไม่มีราคา', 'Quarantined vault cards with no price',
           (select count(*) from tcg_vault_items v join tcg_cards c on c.id=v.card_id
             where v.status='in_vault' and c.quarantined and coalesce(c.market_price_thb,0) <= 0), 0
  )
  select jsonb_agg(jsonb_build_object('key', key, 'label_th', label_th, 'label_en', label_en, 'value', value, 'ok', value <= tolerance) order by ord)
    into r from checks;
  return jsonb_build_object('checked_at', now(), 'checks', r, 'all_ok', not exists (select 1 from jsonb_array_elements(r) e where (e->>'ok')::boolean = false));
end; $$;

revoke execute on function public.tcg_economy_check() from public, anon;
grant execute on function public.tcg_economy_check() to authenticated, service_role;
