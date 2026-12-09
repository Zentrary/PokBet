# รายงานตรวจสอบสล็อต / Slot audit report

วันที่ 2026-12-09 · branch `arena/8d2275a7-pokbet`

---

## สรุปผู้บริหาร / Executive summary

**สาเหตุที่กดเข้าเกม Candy Wonderland แล้ว "ไม่มีอะไรให้เล่น":** ตัวเกมขอ graphics context แบบ
WebGL อย่างเดียว (`preference` เป็น array) ซึ่ง PixiJS v8 จะไม่ fallback ให้ ถ้าเครื่อง/เบราว์เซอร์
สร้าง WebGL ไม่ได้ `app.init` จะ reject ทั้งก้อน → ผมเขียน `boot()` ไว้แบบไม่มี `.catch`
ผลคือ **canvas ไม่ถูกวาดเลย และ `booted` ไม่เคยเป็น true → ปุ่มหมุนถูกล็อก** แต่ HTML รอบนอกยังเรนเดอร์
ครบ (top bar, jackpot, bet deck) — ตรงกับภาพที่ส่งมาตรงทุกจุด

**The blank cabinet was a swallowed renderer failure.** The stage asked for WebGL only; if the
device could not create a context, `app.init` rejected, `boot()` had no `.catch`, so nothing was
drawn and `booted` stayed `false` — locking the spin button while the surrounding chrome rendered
perfectly.

| # | รายการ / Item | สถานะ / Status |
| --- | --- | --- |
| 1 | เกม Candy Wonderland เล่นได้จริง / playable | **แก้แล้ว / Fixed** |
| 2 | เดิมพันขั้นต่ำ 1 พอยต์ เต็มจำนวน / whole-point bets | **แก้แล้ว / Fixed** |
| 3 | หลังบ้านตั้งค่าเกมใหม่ได้ / admin config | **เพิ่มแล้ว / Added** |
| 4 | Solara | **ปกติ / Working** |
| 5 | Aztec Gold | **ปกติ / Working** |
| 6 | Treasures of Aztec | **ปกติ / Working** |
| 7 | Candy Wonderland อาร์ต/คณิต/อนิเมชัน | **ปกติ / Working** |

---

## 1. Candy Wonderland — ทำไมจอว่าง และแก้อะไรไป / why it was blank, and the fix

### สาเหตุ / Root cause

```
// เดิม / before — GameCanvas.tsx
await app.init({ ..., preference: "webgl" });   // ← string ถูกใช้เป็น fallback chain… ไม่ใช่
```

โค้ดจริงส่ง **array** ซึ่ง PixiJS v8 ตีความว่า "เอาเฉพาะตัวนี้" (`autoDetectRenderer`):
ถ้า `isWebGLSupported()` เป็น false จะไม่มี renderer ถูกเลือก → `throw new Error("No available renderer…")`

แล้วปลายทาง:

```
boot().then(fn => ...)   // ← ไม่มี .catch() เลย / no rejection handler at all
```

ผลที่ผู้เล่นเห็น / what the player saw:

* `app.canvas` ไม่ถูก append → **กลางจอว่างเปล่า** (เห็นแค่ gradient พื้นหลังของ CSS)
* `onBoot()` ไม่เคยถูกเรียก → `booted = false` → `canSpin = booted && … = false` → **ปุ่มหมุนกดไม่ได้**
* ไม่มี error ขึ้นจอ ไม่มี toast ไม่มี log ที่ผู้เล่นเห็น → ดูเหมือน "เกมไม่มีอะไรให้เล่น"

### สิ่งที่แก้ / What was changed

1. **`RENDERER_PREFERENCE = ["webgl", "webgpu", "canvas"]`** — ใช้ GPU เมื่อมี, ถอยไป Canvas2D เมื่อไม่มี
   เกมจึงแสดงผลได้ทุกเครื่อง ไม่ใช่จอว่าง
2. **`boot()` มี `.catch()` จริง** — log สาเหตุ, ขึ้น panel อธิบาย, และติดตั้ง **headless host**
   เพื่อให้การหมุน/จ่ายเงิน/FSM ยังทำงาน
3. **`onBoot` ยิงในเส้นทาง fallback ด้วย** — ปุ่มหมุนไม่ถูกล็อกเพราะปัญหาการ์ดจอ
4. **Panel แจ้งผู้เล่น (TH/EN)** — "Reels paused on this device / หน้าจอนี้ไม่รองรับกราฟิก
   จึงปิดอนิเมชันวงล้อ แต่ยังเล่นได้ปกติ"

### พิสูจน์แล้ว / Verified

จำลอง renderer ล้มเหลว (WebGL ใช้ไม่ได้) แล้วรัน component จริง:

| | ก่อนแก้ / before | หลังแก้ / after |
| --- | --- | --- |
| host ส่งให้ controller | `null` | **มี / provided** |
| `onBoot` | ไม่ยิง | **ยิง / fired** |
| ปุ่มหมุน | ล็อก | **กดได้ / enabled** |
| หมุน 1 รอบ | ทำไม่ได้ | **+0.28, tumble 1 ครั้ง** |
| panel อธิบาย | ไม่มี | **แสดง / shown** |

---

## 2. เดิมพันขั้นต่ำ 1 พอยต์ / minimum bet = 1 whole point

เว็บไม่มีทศนิยม แต่โค้ดเดิมมีบันไดเดิมพันเป็นเศษ:

```
// เดิม / before
const BET_STEPS = [0.1, 0.2, 0.5, 1, 2, …];      // ← 0.1 / 0.2 / 0.5
setBet: Math.max(0.1, Math.min(200, Math.round(bet * 100) / 100));
spinCost: Math.round(bet * 1.25 * 100) / 100;    // ante → 0.125
buyCost:  Math.round(bet * 100 * 100) / 100;
```

แก้เป็น / changed to:

```
export const MIN_BET = 1;
export const MAX_BET = 200;
export function normalizeBet(bet: number): number {   // ปัดเป็นจำนวนเต็ม + clamp
  if (!Number.isFinite(bet)) return MIN_BET;
  return Math.max(MIN_BET, Math.min(MAX_BET, Math.round(bet)));
}

const BET_STEPS = [1, 2, 3, 5, 10, 20, 30, 50, 75, 100, 150, 200];
spinCost = ante ? Math.round(bet * 1.25) : bet;        // 3 → 4 (เต็มจำนวน)
buyCost  = Math.round(normalizeBet(bet) * 100);        // 1 → 100
```

ครอบคลุมทุกทางเข้า / every entry point:

* บันไดเดิมพัน + ปุ่ม −/+ (ล็อกที่ 1 และ 200)
* ค่าเริ่มต้นเซสชัน (`bet: MIN_BET`)
* `hydrate()` — ค่าเก่าที่เคยบันทึกเป็น 0.6 จะถูกปัดเป็น 1
* ante (+25%) และซื้อฟีเจอร์ (100×)
* ช่องกรอกหลังบ้าน (ปฏิเสธทศนิยม)

เพิ่ม **4 unit tests** ล็อกพฤติกรรมนี้ (`tests/candy-wonder/staking.test.ts`)
→ รวม **30 tests ผ่านทั้งหมด**

---

## 3. หลังบ้านตั้งค่าเกมใหม่ / admin backend config

เพิ่ม entry `candy-wonder` ใน `src/components/admin/games-registry.ts` หมวดใหม่ **`slots`**
(หน้า `/admin/games` มี section "สล็อต / Slots" แล้ว):

| คีย์ / Key | ความหมาย / Meaning | ค่าเริ่มต้น |
| --- | --- | --- |
| `candy_wonder_enabled` | เปิด/ปิดเกม | `1` |
| `candy_wonder_min_bet` | เดิมพันต่ำสุด (1–200 เต็มจำนวน) | `1` |
| `candy_wonder_max_bet` | เดิมพันสูงสุด (≥ ต่ำสุด) | `200` |
| `candy_wonder_default_bet` | เดิมพันเริ่มต้น | `1` |

* บันทึกผ่าน `tcg_admin_upsert_settings` (กลไกเดิมของระบบ)
* **validate ฝั่งฟอร์ม**: ต้องเป็นจำนวนเต็ม 1–200, `min ≤ max`, `default` อยู่ในช่วง
* **migration ใหม่** `20261209160000_candy_wonder_config.sql`:
  seed ค่าเริ่มต้น, สร้าง `tcg_candy_wonder_config()` ที่ clamp ค่าแบบเดียวกับฟอร์ม
  (แก้มือใน DB ก็ยังไม่หลุดช่วง), และเติม `candy_wonder_enabled` ใน `tcg_games_public_config()`

---

## 4. ตรวจสล็อตทุกตัว / full slot audit

### Solara — `/games/solara` ✅

| หัวข้อ | ผล |
| --- | --- |
| หน้าโหลด | 200, 47 KB |
| อาร์ต | ครบ 8/8 — `jaguar, quetzal, serpent, sun, scatter, temple, symbols, cover` |
| Atlas | `symbols.json` + `symbols.webp` มีจริง |
| ตัวเลขบนจอ | ×1..×5 ladder, balance deck, bet — ตรงตามภาพ |
| หมายเหตุ | ใช้ `preference: ["webgl"]` เหมือนกัน แต่มี `catch` ใน `create()` แล้ว → ถ้า WebGL ไม่ได้จะ throw ขึ้น UI ไม่ใช่จอเงียบ |

### Aztec Gold — `/games/aztec-gold` ✅

| หัวข้อ | ผล |
| --- | --- |
| หน้าโหลด | 200, 37 KB |
| อาร์ต | procedural (ไม่พึ่งไฟล์ภายนอก) — จึงไม่มีปัญหา asset หาย |
| ตัวเลขบนจอ | bet 1,000 / network 5,000 / fixed 5,000 / balance 10,000 / 20 paylines — ครบตามภาพ |

### Treasures of Aztec — `/games/aztec` ✅

| หัวข้อ | ผล |
| --- | --- |
| หน้าโหลด | 200, 54 KB |
| อาร์ต | ตรวจครบ **18/18** เท็กซ์เจอร์ที่ `renderer.ts` โหลด ทั้งหมดมีใน `public/games/aztec/media/` (gold, mask, bird, serpent, jade, flower, A, K, Q, J, 10, wild, scatter, block1-4, frame) |
| หมายเหตุ | มี texture เกินในโฟลเดอร์ (background, chassis, header, controls…) = ไม่เป็นปัญหา |

### Candy Wonderland — `/games/candy-wonder` ✅ (หลังแก้)

| หัวข้อ | ผล |
| --- | --- |
| หน้าโหลด | 200, 59 KB |
| อาร์ต | procedural ล้วน (`art.ts`, Pixi `Graphics`) — ไม่มี URL ภายนอก จึงพังจาก asset ไม่ได้ |
| คณิต | RTP 96.50%, hit 24.8%, 25,000× cap — ยืนยันด้วย Monte Carlo ใน test suite |
| ตัวเลขบนจอ | MINI 10 / MINOR 50 / MAJOR 250 / GRAND 2,000, balance 10,000, bet deck — ครบตามภาพ |
| การหมุน | พิสูจน์แล้วว่า settle ครบ (win, tumble, FSM กลับ IDLE) แม้ในการ์ดจอเสีย |
| ค่าเดิมพัน | เต็มจำนวน 1–200 แล้ว |

---

## 5. ข้อจำกัดที่ต้องแจ้งตามตรง / Honest limitations

1. **ไม่มีเบราว์เซอร์จริงในเครื่องตรวจสอบนี้** — sandbox ไม่มี Chromium/Firefox, ติดตั้งไม่ได้
   (ไม่มีสิทธิ์ root, mirror ถูกบล็อก) จึง **ไม่ได้เห็นภาพเรนเดอร์จริงด้วยตา**
   สิ่งที่ทำได้คือ: รัน component จริงผ่าน React 19 + jsdom, จำลอง WebGL ล้มเหลว,
   ตรวจ bundle ที่ serve จริง, และตรวจ asset ทุกไฟล์
2. **ยังไม่ได้ยืนยันด้วยตาว่า WebGL บนเครื่องคุณคือสาเหตุ** — ผมแก้ *ระดับความล้มเหลว* ให้
   (ไม่ว่าจะล้มเพราะอะไร เกมต้องไม่จอว่างและต้องเล่นได้) แต่ถ้าอยากรู้สาเหตุตรงตัว
   เปิด DevTools (F12) → Console แล้วดูว่ามีข้อความ `[candy-wonder] Pixi stage failed to start: …`
   หรือไม่ — ตอนนี้เราจะเห็นสาเหตุแล้ว (เมื่อก่อนเงียบสนิท)
3. **Migration ยังไม่ apply** — ต้องรัน `supabase db push` หรือ apply
   `20261209160000_candy_wonder_config.sql` ก่อน ค่าหลังบ้านจึงจะทำงาน
4. **Candy Wonderland ยังเป็นเดโมฝั่ง client** (`demoOnly`) — ยังไม่ผูกกับกระเป๋าพอยต์จริง
   ตามดีไซน์เดิม ส่วน Solara / Aztec มี wallet RPC ของตัวเองแล้ว

---

## 6. ไฟล์ที่แก้ / files changed

| ไฟล์ | การเปลี่ยนแปลง |
| --- | --- |
| `src/features/candy-wonder/components/GameCanvas.tsx` | renderer fallback chain, `.catch`, headless host, panel แจ้งเตือน |
| `src/features/candy-wonder/lib/fsm.ts` | `MIN_BET`, `MAX_BET`, `normalizeBet()`, ค่าเริ่มต้น 1, ante/buy เป็นเต็มจำนวน |
| `src/features/candy-wonder/components/SlotUI.tsx` | บันไดเดิมพันเต็มจำนวน, `points()` formatter, ล็อกปุ่ม −/+ |
| `src/components/admin/games-registry.ts` | entry `candy-wonder` + หมวด `slots` + validation |
| `src/app/admin/games/page.tsx` | section "สล็อต / Slots" |
| `supabase/migrations/20261209160000_candy_wonder_config.sql` | seed settings + `tcg_candy_wonder_config()` + public flag |
| `tests/candy-wonder/staking.test.ts` | 4 tests ใหม่ |
| `docs/CANDY_WONDER.md` | เอกสาร renderer fallback / staking / admin |

**ตรวจผ่าน / checks:** `tsc --noEmit` ✅ · `eslint` ✅ (เหลือแต่ warning เดิม) ·
`vitest` **30/30** ✅ · routes ทั้ง 5 ตอบ 200 ✅ · dev log ไม่มี error ✅
