# Ayutthaya Gold (สมบัติอยุธยา) — PG-style wallet slot v1

เดท: 2026-12-10 · เกมไอดี `ayutthaya` · แยกโหมด **ทดลอง (demo)** และ **กระเป๋าเว็บ (site wallet)** ตามสถาปัตยกรรม wallet-slot มาตรฐานของ repo (เดียวกับ Solara/Aztec)

## 1. สิ่งที่ส่งมอบ

| ชิ้นส่วน | ไฟล์ |
|---|---|
| Math engine (pure, isomorphic) | `src/lib/ayutthaya.ts` |
| Wallet config/request/outcome | `src/lib/ayutthaya-wallet.ts` |
| Migration + settle RPC + selfcheck | `supabase/migrations/20261210090000_ayutthaya_gold_wallet.sql` |
| API route (service-role settlement) | `src/app/api/games/ayutthaya/route.ts` |
| Game UI (DOM/CSS, ไม่ใช้ WebGL) | `src/components/games/ayutthaya/ayutthaya-game.tsx` + `ayutthaya.css` |
| Page + metadata | `src/app/games/ayutthaya/page.tsx` |
| Art (cover + 5 symbol tiles) | `public/games/ayutthaya/*.png` |
| Guide steps | `public/guides/ayutthaya/step-1..4.webp` |
| Tests | `tests/slots/ayutthaya-math.test.ts`, `tests/slots/ayutthaya-wallet.test.ts`, `tests/slots/database.ts` |

## 2. กติกาเกม (v1)

- กระดาน **3×3**, จ่าย **5 แถวคงที่** (3 แถวตรง + 2 เส้นทแยง) · เดิมพัน 10/20/50/100/200/500 พอยต์
- สัญลักษณ์ 9 ชนิด (J Q K A lotus sword elephant prang wild) ถ่วงน้ำหนักต่อ 1,000 ช่อง
- **WILD** (แผ่นทอง) แทนได้ทุกสัญลักษณ์บนแถว; แถว WILD ล้วนจ่ายรางวัล WILD
- **Golden Respin ×10**: กระดานที่มีสัญลักษณ์เดียว (WILD ทดแทนได้) ชนะรางวัลรวม ×10 และได้ Respin ฟรี 1 ครั้ง ต่อเนื่องกันได้ → สูงสุด 8 สปินต่อรอบ
- รางวัลรวมทั้งรอบถูก cap ที่ **2,000 เท่า** ของเดิมพัน (ตัดจบโซ่ทันทีเมื่อถึงเพดาน)
- ตารางจ่ายเป็นตัวคูณของ **เดิมพันรวมต่อ 1 แถว** (เดิมพันแถว = เดิมพันรวม ÷ 5)

## 3. คณิตศาสตร์ — RTP ปิดรูป 97.0%

เซลล์สุ่มแบบ i.i.d. ดังนั้นปิดรูปได้ทั้งหมด (ไม่ใช่ Monte-Carlo):

- โอกาสถูกรางวัลแถว: `a_wild = w³`, `a_s = (p_s + w)³ − w³` (เหตุการณ์แยกจากกัน)
- `E[line] = Σ_s pay_s·a_s` (หน่วย: เท่าของเดิมพันรวม)
- โอกาส Golden: `q = Σ_s (p_s+w)⁹ − 7w⁹` (ตัดการนับซ้ำบอร์ด WILD ล้วน)
- `E[W·1_G] = Σ_s 5·(pay_s·a_s + pay_wild·w³)·(p_s+w)⁶ − 35·pay_wild·w⁹`
- รอบหนึ่ง = โซ่เรขาคณิต: `μ = E[W] + 9·E[W·1_G]`, `RTP = μ·(1−q⁸)/(1−q)`

ตารางจ่ายถูก **calibrate** จากชุดค่าสวย (2,3,5,8,15,35,80,200,500) ด้วยตัวคูณ f = 0.97/RTP_base แล้วปัดเศษ 6 ตำแหน่ง → `theoreticalRTP(100) = 0.969999993` (คลาดเคลื่อน < 7×10⁻⁹ จากเป้า) · ผลของ cap ต่อ RTP < 10⁻⁸ (ทุกรอบที่ถูก cap ต้องมี Golden หรือสามแถวบนพร้อมกัน)

`payout_percent` ของแอดมิน (50–100) คูณทุกรางวัลแบบเส้นตรง → RTP มีผล = `0.97 × payout_percent/100` **ปรับได้เฉพาะทิศทางลดเท่านั้น**

**การตรวจสอบ (ทุกอย่างรันได้จริง):**

```bash
npx vitest run tests/slots      # 28 tests: RTP closed-form, เทียบ enum 729 กรณีต่อแถว,
                                # binomial identity, engine invariants 20k รอบ, settle security
npx vitest run                  # ทั้ง repo 181 tests
npx tsc --noEmit                # type-check
npx next build                  # production build
```

- `tests/slots/ayutthaya-math.test.ts` พิสูจน์: RTP = 97.0% ±1e-6, เส้นจ่ายเท่ากับ exhaustive enumeration ทั้ง 729 คอมโบ, paytable/weights ใน SQL selfcheck **ตรงกับค่าใน TS ทุกตัว** (กัน drift)
- Migration มี **deploy selfcheck** คำนวณสูตรเดียวกันใน plpgsql แล้ว `raise exception` ทันทีถ้าค่า literal คลาดจาก 97.0% > 0.0005
- `tests/slots/ayutthaya-wallet.test.ts` รัน migration จริงบน PGlite: settle atomic, idempotent replay (ฟรี, ไม่หักซ้ำ), IDEMPOTENCY_CONFLICT เมื่อ key เดียวแต่ bet ต่าง, GAME_DISABLED/CONFIG_CHANGED/INVALID_BET/INSUFFICIENT_POINTS/ACCOUNT_INELIGIBLE/DAILY_LIMIT_REACHED, outcome shape validation 10 กรณี (จ่ายจริงไม่ขยับเลยถ้า outcome ไม่ผ่าน), สิทธิ์ service_role เท่านั้น, admin config + audit

## 4. ความปลอดภัย (locked principles)

- Settle เป็น `security definer` ที่ **revoke จาก public/anon/authenticated** — มีแค่ service_role (route) เท่านั้นที่เรียกได้; ผู้เล่นไม่เคยยิง RPC เงินตรง
- Idempotency: `p_idem` บังคับ `^[a-zA-Z0-9_-]{16,100}$` + advisory xact lock ต่อผู้เล่น → replay ได้ฟรี หัก/จ่าย/ledger/round รวมกันใน transaction เดียว
- Route: body ≤ 2048 ไบต์ (bounded stream), input allowlist เข้มงวด (ปฏิเสธ key เกิน), `Idempotency-Key` ต้องตรงกับ `idem` (case-insensitive), ผลสุ่มสร้างจาก CSPRNG ฝั่งเซิร์ฟเวอร์ (`node:crypto.randomInt`) และ validate โครงสร้างก่อนเขียน DB
- Real play ถูก gate สองชั้น: `slotsRealPlayOpen` (global) + `tcg_ayutthaya_config.enabled` (per-game, **default false** — migration ship มาแบบปิด)
- Daily limit `game_daily_limit_rounds` (default 300) ตรวจนับตามผู้เล่นต่อเกมต่อวัน
- ไม่มี secret ฝั่ง client; demo ใช้เครดิต localStorage ล้วน ไม่แตะกระเป๋าจริง

## 5. การ deploy

1. รัน migration `20261210090000_ayutthaya_gold_wallet.sql` (selfcheck จะหยุดทันทีถ้าค่า RTP เพี้ยน)
2. เกมจะขึ้น lobby ทันทีในโหมด **ทดลอง**; โหมดกระเป๋าจริงเปิดโดยแอดมินผ่าน `tcg_admin_ayutthaya_config(revision, enabled, max_stake, payout_percent)` (audit ทุกครั้ง, revision ต้องตรงปัจจุบัน)
3. ตรวจสอบ: `select * from tcg_ayutthaya_config` → `enabled=true` แล้วลอง 1 รอบจริงด้วย bet 10 ผ่านหน้าเกม

## 6. หมายเหตุ

- ไม่ใช้ชื่อ/ตราสินค้า PG Soft ใดๆ — เป็นเกมต้นฉบับสไตล์ 3×3 พร้อม Golden Respin; หน้าคู่มือระบุชัดว่าไม่ใช่เกมทางการของ PG
- ไม่อ้าง RNG/RTP ที่ผ่านการรับรอง (ไม่มี certified lab); ตัวเลข 97.0% เป็นค่าทางคณิตศาสตร์ของตารางฐาน พร้อมสูตรและหลักฐานในบทความนี้
- Guide step images สร้างเป็นภาพประกอบ UI (Playwright capture ใช้ไม่ได้ในสภาพแวดล้อม build นี้); ข้อความใน `game-guide-visuals.ts` อธิบายปุ่มจริงในเกมตาม accessible name
