# Naga Fortune — นาคาธารทรัพย์

สล็อตออริจินัลของเว็บ (ไม่ใช่เกมของผู้ให้บริการ) ขนาด **5×3 · 243 ways** พร้อมทุมเบิลแบบต่อเนื่อง
ไวลด์พญานาคคูณ x2/x3/x5 บันไดตัวคูณฟรีสปินที่ไม่รีเซ็ต ซื้อฟีเจอร์ 111 เท่า แอนเต้ +25% และแจ็คพอตไข่มุก 4 ระดับ

- Route: `/games/naga-fortune`
- โมดูล: `src/features/naga-fortune/**` + หน้า route เดียว ไม่แตะโค้ดสล็อต/กระเป๋าเดิมของเว็บ
- สถาปัตยกรรมเดียวกับ Candy Wonderland (Pixi v8 + GSAP + Zustand + Web Audio) แต่เป็นเกมใหม่ทั้งหมด

```
src/app/games/naga-fortune/page.tsx          route — ถือ GameController ตัวเดียว, ล็อกสกรอลล์
src/features/naga-fortune/components/
  GameCanvas.tsx                             Pixi stage + ResizeObserver + Ticker + FX + host
  Reel.tsx                                   รีลพูล 40 สไปรต์, GSAP landing
  SlotUI.tsx                                 shell 100dvh (แถบบน / แจ็คพอต / ผืนผ้าใบ / คอนโทรล)
  Modals.tsx                                 paytable, rules, history, stats, settings, buy, FS intro
  art.ts                                     วาดทุกสัญลักษณ์ + ฉากหลัง + กรอบ ด้วย Graphics
src/features/naga-fortune/lib/
  math-model.ts                              par sheet: น้ำหนักรีล, paytable, RTP, แจ็คพอต
  engine.ts                                  pure: 243 ways, wild mult, tumble, FS ladder, jackpot
  fsm.ts                                     FSM 7 เฟส + player store (persist)
  game-controller.ts                         ไทม์ไลน์รอบ + ฟรีสปินทั้งเซสชัน
  audio-manager.ts                           Web Audio ทั้งหมด (ไม่มีไฟล์เสียง)
scripts/simulate-naga.ts                     Monte Carlo harness
tests/naga-fortune/{engine,staking,controller}.test.ts
```

## เลขคณิต (วัดจากเครื่อง ไม่ใช่การเดา)

```bash
npx tsx scripts/simulate-naga.ts 200000
```

รัน 2,000,000 สปิน (ช่วงความเชื่อมั่น 95%):

| ค่า | ผลที่วัดได้ |
| --- | --- |
| RTP เกมหลักก่อนแจ็คพอต | **92.47% ±1.30** (หางยาวจากทุมเบิล) |
| เจแจ็คพอตบวกเพิ่ม | **+3.60%** (EV = 323.6× เดิมพัน ÷ 9,000) |
| **RTP เกมหลักรวมทั้งหมด** | **≈96.1%** (เป้า 96.2) |
| **RTP ซื้อฟีเจอร์ 111×** | **96.20% ±0.37** (เป้า 96.4) |
| ความถี่ฟรีสปิน | 1 ใน 344 สปิน |
| มูลค่าฟรีสปินเฉลี่ย | 106.8× ของเดิมพัน ต่อ 12.2 สปิน |
| Naga's Blessing | 1 ใน 450 สปิน (ไวลด์ 2–3 ตัว) |
| Max win | 20,000× ต่อรอบ (hard cap ในเอนจิน) |

Paytable ต่อเวย์คิดที่ `bet / 20` และตัวคูณ `PAY_SCALE = 2.90` ถูกปรับจากผลจำลอง — ถ้าแก้ table
ต้องรัน simulator ใหม่ เพราะ UI และเครื่องยนต์อ่านค่าเดียวกันจาก `math-model.ts`

## กติกา

1. สัญลักษณ์ที่อยู่ติดกันจากรีลซ้ายสุด = หนึ่งเวย์ · ทุกตำแหน่งบนรีลนับรวม (3⁵ = 243)
2. **Naga Wild** แทนทุกสัญลักษณ์ยกเว้นไข่มุก และพกตัวคูณ x2/x3/x5 · ใช้ตัวคูณสูงสุดภายในเวย์เดียว
3. ชนะแล้วสัญลักษณ์ระเบิด → สัญลักษณ์ใหม่ตกลงมา → ไต่ตัวคูณ 1-1-2-3-5-8-12-20 (สูงสุด 10 ทุมเบิล)
4. **ไข่มุก 3/4/5** → 12/15/18 ฟรีสปิน + จ่าย x2/x5/x25 ของเดิมพัน · รีทริกเกอร์ +5 (+2 ต่อไข่มุกที่เกิน)
5. ในฟรีสปิน ตัวคูณ +1 ทุกทุมเบิลที่ชนะ และ +2 ทุกสปิน · ไม่รีเซ็ต · เพดาน x50
6. **Naga's Blessing** 1 ใน 450 สปิน: ใส่วิลด์ 2–3 ตัวลงบนกระดานก่อนประเมิน
7. **แอนเต้** +25% ของเดิมพัน · น้ำหนักไข่มุกบนรีล x2
8. **ซื้อฟีเจอร์** 111× ของเดิมพัน (รับประกัน 12 ฟรีสปิน)

## การเงิน

- เดโมบนเบราว์เซอร์เท่านั้น: ยอดเก็บใน `localStorage` (`naga-fortune:v1`) ไม่แตะกระเป๋าพอยต์จริง
- เดิมพันเป็นจำนวนเต็ม 1–200 พอยต์ (`normalizeBet`) · แอนเต้ปัดเป็นจำนวนเต็ม · ซื้อฟีเจอร์ปัดเป็นจำนวนเต็ม
- แจ็คพอตแสดงเป็นพูลที่โตขึ้น 1% ของทุกสเตก (แบ่ง Mini/Minor/Major/Grand) และจ่ายจากพูลที่แสดงจริง
- RTP ที่แสดงในหน้า stats เป็นค่าที่วัดจากรอบของผู้เล่นเอง

## ความทนทานของกราฟิก

เหมือนบทเรียนจาก Candy Wonderland: `preference: ["webgl","webgpu","canvas"]` เพื่อไม่ให้เครื่องที่บล็อก GPU
ได้แคนวาสว่าง และมี **pixel probe** หลังบูต 500ms — ถ้าไม่มีพิกเซลเลยจะสลับไป headless host
(สปิน/เดิมพัน/จ่ายเงินยังทำงานครบ) พร้อมข้อความอธิบายบนจอ

## แอดมิน

`src/components/admin/games-registry.ts` → shelf `slots`, บันทึกผ่าน `tcg_admin_upsert_settings`

| Key | ความหมาย |
| --- | --- |
| `naga_fortune_enabled` | เปิด/ปิดเกม |
| `naga_fortune_min_bet` | เดิมพันต่ำสุด (1–200, จำนวนเต็ม) |
| `naga_fortune_max_bet` | เดิมพันสูงสุด (1–200, ≥ ต่ำสุด) |
| `naga_fortune_default_bet` | เดิมพันเริ่มต้น (clamp อยู่ในช่วง) |

Migration: `supabase/migrations/20261210160000_naga_fortune_config.sql` (seed + `tcg_naga_fortune_config()` +
`tcg_games_public_config()` ที่พับธงเปิด/ปิดเข้าไปด้วย)

## รัน/ตรวจ

```bash
npm run dev                                   # http://localhost:3000/games/naga-fortune
npx vitest run tests/naga-fortune             # 32 tests
npx tsx scripts/simulate-naga.ts 500000        # RTP harness (มี CI 95%)
npx tsc --noEmit && npx next build
```

## หมายเหตุเรื่องลิขสิทธิ์

เกมนี้เป็น **ออริจินัล** — ศิลปะทุกชิ้นวาดด้วย Graphics ในโปรเจกต์, เสียงสังเคราะห์ด้วย Web Audio,
คณิตศาสตร์ออกแบบเองและวัดผลได้ ไม่ได้ดึงไฟล์ภาพ/เสียง/โค้ดของ PG Soft หรือค่ายอื่นมาใช้
สำหรับเกมของผู้ให้บริการจริง เส้นทางที่ถูกต้องคือ `/games/pgsoft` (seamless-wallet bridge ใน
`docs/pgsoft-integration.md`) ซึ่งโหลดเกมจากโดเมนของผู้ให้บริการตามสัญญา
