-- The standing rules of the shop, as eight pass/fail checks the owner can run from /admin/sync.
--
--  1 active packs with an empty pool            5 active packs without drop rates
--  2 active packs whose RTP left 70–90 %        6 cards tagged "market" with no price
--  3 pool cards that no weighted tier can pick  7 packs priced under 1 point
--  4 chase cards missing from the pool          8 price requests stuck over 10 minutes
--
-- Every check returns 0 when the shop is healthy, so a single glance at the card is enough.

create or replace function public.tcg_economy_check()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare r jsonb;
begin
  if not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  with checks as (
    select 1 as ord, 'empty_active_packs' as key, 'ซองขายอยู่ที่ไม่มีพูล' as label_th, 'Active packs with an empty pool' as label_en,
           (select count(*) from tcg_packs k where k.status='active' and not exists (select 1 from tcg_pack_pool pp where pp.pack_id=k.id and not pp.is_excluded)) as value, 0 as tolerance
    union all select 2, 'rtp_out_of_band', 'ซองที่ RTP ออกนอก 70–90%', 'Packs with RTP outside 70–90%',
           (select count(*) from tcg_packs where status='active' and (public.tcg_pack_rtp(id) is null or public.tcg_pack_rtp(id) < 0.70 or public.tcg_pack_rtp(id) > 0.90)), 0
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
           (select count(*) from tcg_price_requests where created_at < now() - interval '10 minutes'), 0
  )
  select jsonb_agg(jsonb_build_object('key', key, 'label_th', label_th, 'label_en', label_en, 'value', value, 'ok', value <= tolerance) order by ord)
    into r from checks;
  return jsonb_build_object('checked_at', now(), 'checks', r, 'all_ok', not exists (select 1 from jsonb_array_elements(r) e where (e->>'ok')::boolean = false));
end;
$$;
