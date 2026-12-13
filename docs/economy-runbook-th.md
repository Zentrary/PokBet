# คู่มือเศรษฐกิจร้าน (ฉบับเจ้าของร้าน)

อัปเดตล่าสุด: 2026-12-13 · ใช้กับโปรเจกต์ `mzspbgebttteegyvztmf`

ทุกตัวเลขเศรษฐกิจอยู่ในฐานข้อมูล ไม่มีในฝั่งหน้าเว็บ หน้าเว็บแค่แสดงผล
ถ้าต้องการเปลี่ยนราคา/อัตราจ่าย ให้รัน SQL ผ่าน Supabase SQL Editor หรือให้หน้าแอดมินเรียก RPC ให้

---

## 1) ระบบทำงานเองทุกวันอย่างไร

| เวลา (UTC) | งาน | คำสั่งที่รัน |
|---|---|---|
| ทุกนาที | ดึงราคาการ์ดจาก tcgdex | `tcg_price_sync_apply()` + `tcg_price_sync_queue(400)` |
| 05:05 | เก็บราคาประจำวันลงประวัติ | `tcg_snapshot_prices(120)` |
| 05:10 | จัดระบบซองทั้งร้าน + คำนวณการ์ดไฮไลต์ใหม่ | `tcg_daily_fit()` → `tcg_fit_pack_sizes(0.79, 6000, 3, 10)` → `tcg_refresh_chase(3)` → `tcg_refresh_buyback_floors()` |
| ทุกนาที | ออกรางวัลหวยที่ถึงเวลา | `tcg_lottery_run_due()` |
| 03:17 | ล้างประวัติหวยเก่า | `tcg_lottery_purge_history()` |

`tcg_fit_pack_sizes` ทำ 7 ขั้นเรียงกันในครั้งเดียว:

1. `tcg_align_rarity_by_price()` — กำหนดระดับการ์ดจากราคาจริง
2. `tcg_ensure_pack_tiers()` — เติมน้ำหนักให้ทุกระดับที่มีการ์ดในพูล (การ์ดทุกใบต้องเปิดได้)
3. `tcg_refresh_chase(3)` — ตั้ง "การ์ดที่ตามล่า" = 3 ใบแพงสุดของแต่ละชุด
4. ย่อจำนวนใบต่อซอง (พื้น 3 ใบ) ให้ EV ไม่เกินงบ `เพดานราคา × RTP`
5. `tcg_reprice_packs_core()` — ตั้งราคาซอง = EV ÷ RTP
6. ตั้งสถานะซองจาก payout ที่วัดได้: 70–90% = ขาย, นอกช่วง = draft
7. ปิดซองที่ไม่มีใบให้เปิด (พูลว่าง)

ดูสถานะ cron ทั้งหมด:

```sql
select jobid, jobname, schedule, command from cron.job order by jobid;
```

---

## 2) คำสั่งที่ใช้บ่อย

```sql
-- รีไพรซ์ซองทั้งร้านเดี๋ยวนี้ (ปกติ cron ทำเองทุก 05:10) — ใช้ตัวเดียวกับ cron ดีที่สุด
select public.tcg_daily_fit();

-- ดูสุขภาพเศรษฐกิจรายซอง
select pack_name, cards_per_pack, price_points,
       round(pack_ev::numeric, 0) as ev,
       round(payout_pct::numeric, 1) as rtp
  from public.tcg_pack_ev_table()
 order by payout_pct desc;

-- ตรวจว่ามีซองไหนหลุดช่วง 70–90%
select count(*) filter (where payout_pct between 70 and 90) as in_band,
       count(*) as all_priced
  from public.tcg_pack_ev_table();

-- ราคาการ์ดครอบคลุมแค่ไหน
select count(*) filter (where price_source like 'tcgdex market%') as priced,
       count(*) filter (where price_source like 'tcgdex unavailable%') as no_data,
       count(*) filter (where price_source is null) as pending
  from public.tcg_cards;

-- เก็บ snapshot ราคาวันนี้ทันที (ไม่ต้องรอ 05:05)
select public.tcg_snapshot_prices(120);

-- ดูการ์ดที่ราคาเปลี่ยน 7 วัน (ต้องมีข้อมูลครบ 7 วันก่อน)
select card_id, price_then, price_now, pct_7d
  from public.tcg_v_price_delta
 order by abs(pct_7d) desc nulls last
 limit 20;
```

---

## 3) อยากเปลี่ยน RTP หรือเพดานราคา

 RTP เป้าหมายคือพารามิเตอร์แรกของ `tcg_fit_pack_sizes`:

```sql
-- ตัวอย่าง: เป้าจ่ายคืน 85% เพดาน 8,000 พอยต์ ขั้นต่ำ 3 ใบ ราคาต่ำสุด 10 พอยต์
select public.tcg_fit_pack_sizes(0.85, 8000, 3, 10);
```

แล้วแก้ "ตัวห่อ" ให้ใช้ค่าเดียวกัน (cron job 6 เรียก `tcg_daily_fit()` อยู่แล้ว จึงไม่ต้องแตะ cron):

```sql
create or replace function public.tcg_daily_fit() returns jsonb
language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin
  return jsonb_build_object(
    'fit', public.tcg_fit_pack_sizes(0.85, 8000, 3, 10),
    'chase', public.tcg_refresh_chase(3));
end $$;

select public.tcg_daily_fit();  -- รันมือหนึ่งครั้งเพื่อดูผลทันที
```

ข้อควรรู้:

- RTP ต่ำลง = กำไรต่อซองมากขึ้น แต่ผู้เล่นได้คืนน้อยลง (ตอนนี้ 79%)
- เพดานราคาต่ำลง = ซองชุดพรีเมียมจะถูกย่อจำนวนใบหรือถูกพัก (draft) มากขึ้น
- ราคาต่ำสุด 10 พอยต์มีไว้ให้ซองถูกสุด (ชุด Energy) คิด RTP ได้ตรง

---

## 4) อัตรารับซื้อคืน (buyback)

ดู/แก้ได้ที่ตาราง `tcg_rarity_tiers`:

```sql
select code, name_th, buyback_pct from public.tcg_rarity_tiers order by sort_order;
```

ค่าปัจจุบัน: common 40 · uncommon 45 · rare 55 · ultra 65 · illustration 70 · secret 80 (% ของราคาตลาด)

- `buyback_points` ของการ์ดคำนวณจากการ์ดนั้น × % ของระดับ — ระบบคิดใหม่ทุกครั้งที่ tier เปลี่ยน
- การ์ดที่แอดมินตั้ง `buyback_override = true` จะ **ไม่ถูกแตะ** ทั้งราคาและจุดรับซื้อคืน
- การ์ดในคลังผู้เล่นบันทึก `buyback_points_snapshot` ตอนเปิด ถ้าอยากให้คิดตามราคาปัจจุบันตอนขาย
  ต้องแก้ `tcg_buyback_cards` (เป็นการตัดสินใจเชิงนโยบาย ไม่ควรแก้เองโดยไม่ปรึกษา)

---

## 5) เพิ่มชุดการ์ดใหม่

ทำผ่านหน้า **แอดมิน > ซิงก์** (ปุ่มเรียงตามลำดับ) หรือเรียกเองทีละขั้น:

```sql
select public.tcg_admin_sync('series_and_sets');
select public.tcg_admin_sync('ingest_sets');
select public.tcg_admin_sync('ingest_details');
select public.tcg_admin_sync('ingest_rarity', 8);
select public.tcg_admin_sync('finalize_cards');
select public.tcg_admin_sync('build_packs');
-- จากนั้นปล่อยให้คิวราคาทำงานเอง หรือเร่งด้วย
select public.tcg_admin_sync('price_queue', 400);
select public.tcg_admin_sync('price_apply');
select public.tcg_admin_sync('fit_packs');
```

---

## 6) ข้อควรระวัง

- **อย่ารัน `tcg_reprice_cards()`** — จะเขียนทับราคาที่ซิงก์มาจากตลาดจริงทั้งหมด
- **อย่าเปิดซองที่พูลว่าง** — ระบบตั้ง `draft` ให้เองแล้ว ถ้าไปสั่ง `active` มือ ผู้เล่นจะเจอ error ตอนกดเปิด
- **การ์ดที่ต้นทางไม่มีราคา** จะถูกตีตรา `tcgdex unavailable ...` และไม่ถูกถามซ้ำจนครบ 1 วัน
- **ราคาบนหน้าจอ** แสดงเฉพาะการ์ดที่ `price_source` ขึ้นต้นด้วย `tcgdex market` เท่านั้น —
  การ์ดที่ยังไม่มีราคาจริงจะไม่โชว์ตัวเลขใด ๆ (กันการแสดงเลขที่กุขึ้นมา)
- ถ้าคิวราคาค้าง ให้ดู `select * from net._http_response order by id desc limit 20;` และ
  `select count(*) from public.tcg_price_requests;`

---

## 7) ตัวเลขสุขภาพที่ควรดูทุกสัปดาห์

| ตัวชี้วัด | ค่าที่ดี |
|---|---|
| ซองที่ขายอยู่ (active) | ใกล้เคียงทั้งร้าน ลดลงได้ถ้ามีซองที่ EV เกินเพดาน |
| RTP ของซองที่ขาย | 78–80% (ตามเป้า 79%) |
| ซอง draft | น้อยกว่า 10 และทุกซองมีเหตุผล (EV เกิน หรือพูลว่าง) |
| การ์ดที่มีราคาจริง | มากกว่า 80% ของแคตตาล็อก |
| ซอง active ที่พูลว่าง | **0** |

## ตัวกันพลาด: `PACK_RTP_OUT_OF_BAND`

ถ้าเปิดซองแล้วขึ้น error นี้ แปลว่าซองนั้นคำนวณ RTP ได้อยู่นอกวง 55–95% (เช่น การ์ดในซองราคาพุ่ง
หลังการซิงก์ราคา) ระบบจะไม่ยอมขายซองนั้นจนกว่าจะแก้:

```sql
select slug, status, round(public.tcg_pack_rtp(id)*100,1) as rtp_pct
from tcg_packs where status <> 'archived'
order by rtp_pct desc nulls first;

select public.tcg_daily_fit();  -- จัดขนาด+ราคาใหม่ทั้งระบบ แล้วคำนวณการ์ดไฮไลต์ใหม่
```

ปกติ cron `tcg-pack-reprice` (05:10) จะแก้ให้เองก่อนที่ผู้เล่นจะเจอ

## สุขภาพเศรษฐกิจในคลิกเดียว

เปิด `/admin/sync` → การ์ด "ตรวจสุขภาพเศรษฐกิจ" → กด "ตรวจเลย"
ได้ผล 8 ข้อ (ค่าเป็น 0 = ดี) ใช้แทนการไล่ SQL มือได้เลย:

```sql
select jsonb_pretty(public.tcg_economy_check());
```

## ราคาตลาดคิดจากอะไร

`tcg_price_sync_apply` เรียก `tcg_price_pick(pricing)` ซึ่งแปลงทุกสัญญาณเป็นบาทแล้วใช้ค่ามัธยฐาน:

- Cardmarket (EUR→บาท): `trend`, `avg30`, `avg`, `trend-holo`, `avg30-holo`
- TCGplayer (USD→บาท): `holofoil`, `normal`, `reverseHolofoil` (marketPrice)

สัญญาณไหนหายไปก็ข้าม · ค่าเดียวที่เพี้ยนไม่ทำให้ราคาทั้งใบเพี้ยน
ถ้าทั้งใบไม่มีสัญญาณเลย → ติดแท็ก `tcgdex unavailable` และไม่โชว์ ฿ ให้ผู้เล่น

**พอยต์ขายคืน:**
- การ์ดปกติ = ราคา × `buyback_pct` ของระดับ rarity (secret 80 · illustration 70 · ultra 65 · rare 55 · uncommon 45 · common 40)
- การ์ดที่ปักพอยต์ (`buyback_override`) = ใช้ค่าที่ปักไว้จนกว่าจะมีราคาจริง แล้วปักจะถูกยกเลิกอัตโนมัติเมื่อรันสคริปต์ยกเลิก
- พอยต์ที่ผู้เล่นได้ไปแล้วถูก snapshot ไว้เป็น **ขั้นต่ำ** ตอนเปิดซอง และถ้าราคาตลาดขึ้น ระบบจะปรับขึ้นให้ตามนโยบาย (ไม่เคยลดลง)

## ซองที่ต้นทางไม่มีราคาตลาด (ตอนนี้ 19 ซอง)

บางชุด (โปรโมชันญี่ปุ่นเก่า ฯลฯ) tcgdex ไม่มีข้อมูลราคาเลย — ซองพวกนี้ยังขายได้
แต่การ์ดจะโชว์แค่พอยต์ขายคืน ไม่มี ฿ (ระบบไม่กุราคาขึ้นมาเอง)
ดูจำนวนล่าสุดได้ที่การ์ด "เศรษฐกิจการ์ด" หน้าแอดมิน หรือ

```sql
select slug, price_points from tcg_packs k
where k.status='active' and not exists (
  select 1 from tcg_pack_pool pp join tcg_cards c on c.id=pp.card_id
  where pp.pack_id=k.id and not pp.is_excluded and c.price_source like 'tcgdex market%')
order by slug;
```

ถ้าไม่ต้องการขายชุดที่ไม่มีราคาตลาด ให้ตั้ง `status='draft'` เฉพาะซองเหล่านั้น

## กล่องสุ่ม: ตรวจว่ายังได้สเปกไหม

```sql
select public.tcg_loot_spec_check();
```

คืนค่าทีละกล่องว่า จำนวนไอเทม, จำนวนไอเทมที่มูลค่าไม่เกินราคากล่อง, ชื่อไทย/อังกฤษครบไหม,
รูปในเครื่องครบไหม, EV ถ่วงน้ำหนัก และผ่านเกณฑ์หรือไม่ (`failing` ต้องเป็น 0)

- กล่องชุดใหม่ (`cohort = starter`): 15–18 ไอเทม, อย่างน้อยครึ่งหนึ่งมูลค่า ≤ ราคากล่อง
- กล่องรุ่นเก่า (`cohort = vault`): 12–40 ไอเทม บันได rarity หนักกว่า
- ทั้งสองแบบ: EV 0.70–0.95 เท่าของราคา, ทุกชิ้นมีรูปในเครื่องและมีชื่อทั้งสองภาษา
