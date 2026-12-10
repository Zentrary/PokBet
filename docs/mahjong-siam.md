# Mahjong Siam (มาจองสยาม) — original 2,000-ways tumbling slot

เกมสล็อตต้นฉบับในสไตล์ "Mahjong Ways" — บอร์ดกระเบื้อง 4-5-5-5-4 (2,000 วิธี),
 tumble ต่อเนื่อง, กรอบทองเปลี่ยนเป็น WILD, ตัวคูณ x1→x5 (x2→x10 ในฟรีสปิน),
 Scatter 3 ตัว = ฟรีสปิน 10/12/14 ครั้ง (retrigger +5), รางวัลสูงสุด 2,000×
 **โค้ดและ artwork เป็นของทีมพัฒนาทั้งหมด ไม่มีการใช้ไฟล์/ภาพของผู้พัฒนารายอื่น**

## 1. คณิตศาสตร์ (engine: `src/lib/mahjong.ts`)

| ค่า | หมายเหตุ |
|---|---|
| กระดาน | 5 วงล้อ แถว 4-5-5-5-4 = 23 เซลล์ / 2,000 ways |
| วิธีชนะ | สัญลักษณ์เดียวกัน 3+ ช่อง จากซ้าย (WILD แทนได้ทุกตัวยกเว้น Scatter) |
| Tumble | ชุดที่ชนะหายไป + ตัวใหม่ตกลงมา; กรอบทอง (วงล้อ 2-4) ที่ชนะเปลี่ยนเป็น WILD ทันที |
| ตัวคูณ | base x1→x2→x3→x5 ตามลำดับ cascade · free spins x2→x4→x6→x10 |
| Scatter | 3/4/5 ตัว = ฟรีสปิน 10/12/14 (สูงสุด 14) · retrigger +5 |
| แคป | เซสชันหนึ่งรอบจ่ายไม่เกิน 2,000× เงินเดิมพัน (`MAX_SESSION_MULTIPLIER`) |
| RTP | **97.0%** (calibrated — `RTP_CALIBRATION = 0.2432`) |
| Bet | มูลค่า [0.5,1,2,5] × ระดับ [1..10] × 20 = 10..1,000 (`MAHJONG_VALID_BETS`) |

การยืนยัน RTP ทำโดย Monte Carlo แบบ seeded (`scripts/simulate-mahjong.ts`) ไม่ใช่
 closed-form — tumbling + free-spin chain ไม่สามารถกระจายได้ในรูปสมการ ผลวัดจริง:

```
npx tsx scripts/simulate-mahjong.ts 500000 20261210
# RTP ≈ 0.970, hit ≈ 44% (cascade-inclusive), bonus ≈ 1/43 spins
```

การทดสอบ `tests/slots/mahjong-math.test.ts` ปัก tolerance 0.90–1.04 ไว้รอบ
 60k sessions เพื่อดัก regression ของตารางจ่าย/น้ำหนัก.

## 2. Wallet (server-authoritative)

สถาปัตยกรรมเดียวกับ Ayutthaya Gold (PR #195):

- `wallet.play(bet)` → `POST /api/games/mahjong` พร้อม `Idempotency-Key`
- **server สุ่มผลเอง** (CSPRNG `node:crypto.randomInt`) แล้ว settle ทันที —
  browser ไม่เคยสร้างผลลัพธ์
- `settleSlotWallet` → RPC `tcg_mahjong_settle(p_uid, p_idem, p_bet, p_revision, p_outcome)`
  (service_role only): advisory lock → idempotent replay → eligibility →
  enabled/revision → bet whitelist → balance → daily limit → **shape check
  ของ outcome ทั้งก้อนใน SQL** (grid 4/5/5/5/4, สัญลักษณ์ 17 ตัว,
  stepPay = basePay × mult ตรงเป๊ะ, scatter 10/12/14, Σ pay) แล้วค่อยย้ายเงิน
- `payout = floor(bet × pay)` โดย `pay` = session multiplier (หน่วย total-bet)
  × `payout_percent` (admin ปรับได้ 50–100 ลดได้อย่างเดียว)
- ตาราง: `tcg_mahjong_config` (disabled by default) + `tcg_mahjong_config_audit`;
  ประวัติอยู่ใน `tcg_game_rounds` (game = `'mahjong'`) + `tcg_ledger`

เปิดใช้จริง: `select public.tcg_admin_mahjong_config(revision, true, max_stake, 100);`

## 3. UI (ตามภาพอ้างอิงที่ผู้ใช้ส่งมา)

- Splash: มังกรทอง + กระเบื้อง, ปุ่ม "เริ่มต้น" สีคอรัล + loading bar "กำลังโหลดเกม x%"
- กระดาน: 5 คอลัมน์ (4/5/5/5/4), แถบ "2000 วิธี", ตัวคูณหยก x1 x2 x3 x5,
  ribbon "อัตราการคูณเงินรางวัลสูงสุด x10 เท่า"
- แผงผู้เล่น: avatar | ยอดเงิน | TCG badge | เงินเดิมพัน | $ —
  เมนู: เสียง / ตารางการจ่ายรางวัล / กติกา / ประวัติ / ออก
- Bet dialog "ตั้งค่าเดิมพัน": 4 แท็บ (มูลค่า/ระดับ/สูงสุด/จำนวน) + ล้อ
  `coin × level × 20 = total` + ปุ่ม เดิมพันสูงสุด / ยืนยัน
- Quick bet: ชิป 10/30/50/80/1000 + ปุ่ม "เริ่ม"
- ปุ่มสปินหยกขนาดใหญ่: mute / − / spin / + / auto
- Tiles เป็น SVG ต้นฉบับ 17 หน้า (`mahjong-tiles.tsx`), artwork พื้นหลัง/
  splash/cover สร้างใหม่ทั้งหมด (`public/games/mahjong/`)

## 4. โครงสร้างไฟล์

```
src/lib/mahjong.ts                         engine + RNG + demo save
src/lib/mahjong-wallet.ts                  config/request/outcome validators
src/app/api/games/mahjong/route.ts         server-authoritative settle route
src/app/games/mahjong/page.tsx             page + metadata
src/components/games/mahjong/
  mahjong-game.tsx                         game shell + dialogs + playback
  mahjong-tiles.tsx                        original SVG tile faces
  mahjong.css                              reference-matching chrome
supabase/migrations/20261210180000_mahjong_wallet.sql
tests/slots/mahjong-math.test.ts           13 tests (layout/RTP/bets)
tests/slots/mahjong-wallet.test.ts         9 tests (validators/RPC security)
tests/slots/mahjong-database.ts            PGlite fixture
scripts/simulate-mahjong.ts                seeded Monte Carlo
```

## 5. วิธีรัน/ตรวจสอบ

```bash
npx tsx scripts/simulate-mahjong.ts 500000 20261210   # RTP ≈ 0.97
npx vitest run tests/slots/mahjong-math.test.ts tests/slots/mahjong-wallet.test.ts
npm run dev                                            # /games/mahjong
```

Real play: ล็อกอิน → เลือกกระเป๋าเว็บใน SlotEntryGate → แตะ SPIN
 (ต้องเปิด `slots_real_play_enabled` + `tcg_mahjong_config.enabled` ก่อน)
