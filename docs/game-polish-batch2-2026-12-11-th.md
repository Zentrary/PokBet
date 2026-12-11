# รายงานชุดที่ 2 — ยิงจุดโทษ 6 จุด, เมนูข้างใหม่, ล็อกหน้าจอไม่ให้เพี้ยน

**สาขา:** `arena/db7cc389-pokbet` · **ฐาน:** `30e83f6` (`main`) · ต่อจาก PR [#211](https://github.com/Zentrary/PokBet/pull/211)

ตรวจสอบ: `npx tsc --noEmit` ผ่าน · `npx eslint` ไฟล์ที่แตะ 0 error (เหลือ warning เดิมเรื่อง `<img>`) · `npx vitest run` **109/109** · `npx next build` ผ่าน · Playwright สแกน 10 หน้าหลักที่ 390 และ 1440 ไม่มี page error, ไม่มี overflow แนวนอน, ไม่มี `transform` ค้างบน `<body>`

---

## 1) สร้างสนามยิงจุดโทษใหม่ทั้งฉาก

ของเดิมเป็นกล่อง HTML ซ้อน SVG หลายชั้น ผู้รักษาประตูเป็นรูปถ่าย ตอนนี้ทั้งฉากเป็น **SVG เดียว 720×480** ใน `src/components/games/casino/penalty-pitch.tsx` (ไฟล์ใหม่)

- ท้องฟ้ายามค่ำ + อัฒจันทร์เป็นขั้น + ไฟสปอตไลต์ 4 ต้น (คานไฟเรืองแสงอ่อน ๆ ไม่ใช่รูปถ่าย)
- ประตูมีความลึกจริง: เสาด้านหน้า, ตาข่ายด้านหลัง, ตาข่ายข้างเอียงเข้าหาเสาก้านประตู, เงาใต้คาน
- ผู้รักษาประตูวาดด้วยข้อต่อ (ขา, แขน, ถุงมือ, ถุงเท้า, หัว) — ขยับตัวเบา ๆ ตอนยืน และพุ่งด้วย `transform` + `transition` 300 ms ตอนยิง
- ลูกบอลหมุนตอนลอย (`ball-spin`), หลังยิงเข้าเน็ตจะกระเพื่อม (`net-ripple`) พร้อมเศษหญ้า/ฝุ่นจาก `CoinSplash` เดิม
- ธีมสีเข้ม-เขียว แบบเดียวกับทั้งเว็บ (ไม่ได้เปลี่ยนโทน)

การ์ดมีเฟรมเดียว: สนามกินเต็มการ์ดขอบจรดขอบ ไม่มีเส้นซ้อน ไม่มีแถบขั้นตอน/แถบสถานะ (ตามชุดที่ 1)

## 2) ยิงได้ 6 จุด แทน 3 จุด

`src/lib/penalty.ts` เขียนใหม่ทั้งไฟล์:

| โซน | ป้ายไทย | ป้ายอังกฤษ |
|---|---|---|
| `tl` `tc` `tr` | บนซ้าย / บนกลาง / บนขวา | Top left / Top centre / Top right |
| `bl` `bc` `br` | ล่างซ้าย / ล่างกลาง / ล่างขวา | Low left / Low centre / Low right |

- ผู้รักษาประตูเลือก 1 ใน 6 โซนแบบสุ่มเท่ากัน → **ยิงเข้าประตู 5/6 (83.3%)**
- บันไดเดิมพัน: **1.15 · 1.38 · 1.66 · 1.99 · 2.39** (RTP 96% ทุกขั้น) — คำนวณจาก `0.96 / (5/6)^k`
- ตั้งค่า `penalty_scale_percent` (50–150) ปรับบันไดได้จากฝั่งเซิร์ฟเวอร์: 50% = 0.58/0.69/0.83/1.00/1.19, 150% ขั้นที่ 5 = 3.58
- ยังมีชื่อโซนแบบเก่า (`TARGETS`, `shotTarget` ฯลฯ) เป็น alias เพื่อไม่ให้โค้ดส่วนอื่นพัง

## 3) ผลลัพธ์ต้องตรงกับภาพ — จุดที่ผู้ใช้ติง

สาเหตุเดิม: ฝั่งเซิร์ฟเวอร์สุ่ม "เซฟ 10%" แยกจากโซนที่ผู้รักษาประตูโชว์บนจอ จึงเกิดภาพ "โกล์พุ่งซ้าย แต่ยิงกลางแล้วแพ้"

แก้ที่ต้นเหตุ: **ไม่มี Random เซฟอีกแล้ว** — เซฟเกิดเมื่อ `โซนที่ยิง === โซนที่โกล์เลือก` เท่านั้น ทั้งในไคลเอนต์ (`resolveShot` เป็นฟังก์ชันบริสุทธิ์) และในฐานข้อมูล

- `supabase/migrations/20261222000000_penalty_six_zones.sql` — RPC ใหม่ทั้งชุด: `tcg_penalty_shoot(p_round_idem, p_zone, p_idem, p_legal_confirmed)` เลือกโซนโกล์ด้วย `tcg_rand_int(6)`, เก็บ `detail` เป็น `shots / goals / status / last_shot`, คืน `status` (`active` / `settled` / `lost`) และ `ladder`
- ลูกที่ 5 ที่ไม่โดนเซฟจะจ่ายเงินอัตโนมัติ (ไม่ต้องกด cash out) และปิดรอบ
- **นำขึ้นฐานข้อมูลจริงแล้ว** และทดสอบยิงจริงในทรานแซกชัน (rollback): เริ่มเกม → ยิง `tc` (โกล์อยู่ `bl`) ได้ ×1.15 → ยิง `br` (โกล์ `tr`) ได้ ×1.38 → cash out จ่ายเงินถูกต้อง · เรียก cash out ก่อนยิงสักลูกได้ error `NO_GOALS_YET` · ยิงรอบที่ปิดแล้วได้ `ROUND_CLOSED` (ด่านถูกต้อง)

ฝั่งภาพ (แก้ในรอบนี้):
- ตอนเซฟ ผู้รักษาประตู **ค้างอยู่ที่จุดที่พุ่งไป** และลูกบอล **อยู่ในถุงมือ** (เดิมพอจบรอบ ระบบรีเซ็ตโกล์กลับกลางจอ + ลูกกลับไปจุดโทษ ทำให้ภาพขัดกับผล)
- วงแหวนสีชมพูที่บอก "โกล์เลือกโซนนี้" ย้ายไปตามถุงมือ ไม่ค้างที่จุดแตะ
- การพุ่งกลางประตูเป็น "กระโดด" ไม่ใช่ "ลอยขึ้นไปเหนือคาน" (เดิมหัวโผล่พ้นคาน)

## 4) ปุ่มเริ่มเกมล็อกหลังจบรอบ

เจอบั๊กตอนทดสอบ: `canStart` เช็ค `phase === "idle"` แต่พอรอบจบ สถานะเป็น `"result"` (การ์ดผลลัพธ์ยังโชว์อยู่) ทำให้ **กดเริ่มรอบใหม่ไม่ได้เลยหลังจบรอบแรก** แก้เป็น `phase !== "flying"` และรีเซ็ตสนามตอนกดเริ่ม

## 5) เมนูด้านข้างจัดกลุ่มใหม่

`src/components/app-shell.tsx` — เพิ่ม `NAV_GROUPS` ใช้ร่วมกันทั้งเรล桌面 และลิ้นชักมือถือ:

- **เล่น** — คาสิโน (`/games`), สล็อตตัวอย่าง, หวย (`/lottery`), Live Hits
- **สะสม** — ซองการ์ด (`/packs`), กล่องสุ่ม, โปเกเด็กซ์
- **ชุมชน** — กระดานผู้นำ (ไอคอนสีเหลืองอำพัน), วิธีเล่น, ช่วยเหลือ, ข้อกำหนด

แต่ละกลุ่มมีหัวข้อตัวเล็ก ๆ (`text-[9px] uppercase tracking-[0.18em]`) และรายการยังสูงขั้นต่ำ 44 px สำหรับนิ้ว (`min-h-11`) ไอคอน/ป้าย active เหมือนเดิม

## 6) ซูม/หมุนจอแล้วเว็บไม่เพี้ยนอีก

สาเหตุที่เป็นไปได้ 3 ทาง แก้ครบทั้ง 3:

1. **`transform` ค้างบน `<body>`** — `src/lib/win-animations.tsx` มี `useScreenShake` ที่เขียน `document.body.style.transform` แล้วไม่ล้างทิ้ง ทำให้ทุก `position: fixed` (แถบบน, แถบเล่นมือถือ) อ้าง body ที่ถูกเลื่อน → ลบฮุกนั้นออกทั้งก้อน
2. **ตัวคุมใหม่ `src/components/viewport-guard.tsx`** — ตรวจ `html`/`body` แล้วล้าง `transform / zoom / filter / perspective` ที่ค้าง, ล้าง `width/height` ที่ไม่ใช่ 100% และล้าง `overflow:hidden` **เฉพาะเมื่อไม่ได้ล็อกสกรอลล์อยู่** (ใช้ `isBodyScrollLocked()` ตัวใหม่ใน `src/components/ui.tsx` ที่นับ ref) ทำงานซ้ำหลัง `orientationchange / resize / pageshow / focus / visibilitychange`
3. **`viewport` ที่ meta** — `src/app/layout.tsx` เปลี่ยนจาก `maximumScale: 5, userScalable: true` เป็น `maximumScale: 1, userScalable: false` กันการซูมค้างจาก pinch

ทดสอบด้วย Playwright จริง: ใส่ `transform: translate(40px,30px)` + `overflow:hidden` ให้ `<body>` แล้วหมุนจอเป็น 844×390 → หลัง 700 ms ค่าทั้งคู่ถูกล้างเป็นค่าว่าง, overflow แนวนอน = 0

เพิ่มด้วย:
- ฟอร์มทุกช่อง (`input/select/textarea`) เป็นฟอนต์ 16 px บนจอ ≤767 px กัน iOS ซูมเองตอนโฟกัส
- ออบเจ็กต์เต็มจอ (`particles.tsx`, `win-animations.tsx`, `slot-mechanics.tsx`) เปลี่ยนจาก `100vw/100vh` เป็น `inset:0` + `100%` — `100vw` บนมือถือทำให้เกิดสกรอลล์แนวนอนและดันเลย์เอาต์เพี้ยนหลังหมุนจอ

## 7) ไฟล์ที่แตะในชุดนี้

ใหม่: `src/components/games/casino/penalty-pitch.tsx`, `src/components/viewport-guard.tsx`, `supabase/migrations/20261222000000_penalty_six_zones.sql`
แก้: `src/lib/penalty.ts`, `src/components/games/penalty-game.tsx`, `src/components/app-shell.tsx`, `src/lib/i18n.tsx` (export type `Translate`), `src/components/ui.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/lib/win-animations.tsx`, `src/lib/particles.tsx`, `src/lib/slot-mechanics.tsx`, `tests/lib/casino-tables.test.ts`

## 8) ยังค้างอยู่ / ข้อควรรู้

- เดโมบนโดเมน `tcg-bet.vercel.app` ยังเป็นบิลด์ก่อนชุดที่ 1 — ต้อง deploy ก่อนจึงจะเห็นของใหม่
- ยังไม่ได้ทดสอบบนอุปกรณ์จริง (iOS Safari / Android Chrome) — ที่ทดสอบคือ Chromium ที่จำลอง viewport, touch และการหมุนจอ
- `src/lib/polish.tsx` ยังเขียน `document.body.style.overflow` ตรง ๆ อยู่ (ตัวคุมใหม่ชดเชยให้แล้ว แต่ถ้ามีเวลาควรย้ายมาใช้ `useBodyScrollLock` ให้หมด)
