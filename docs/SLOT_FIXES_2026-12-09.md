# รายงานแก้ไขเกมสล็อต · Slot Fixes Report

**วันที่ · Date:** 2026-12-09
**Branch:** `arena/8d2275a7-pokbet` · **PR:** #184 (ต่อจาก #183 · follow-up to #183)

> #183 ถูก merge ที่ `6f02ae1` ก่อน commit ที่มี 7 การแก้ไขจะขึ้นไป · #184 จึงเป็นชุดแก้ไขเหล่านี้
> #183 was merged at `6f02ae1`, just before the seven fixes landed. #184 carries them.

---

## สรุปสั้น · At a glance

| # | ปัญหา · Problem | สถานะ · Status |
|---|---|---|
| 1 | ตัวเลขและป้าย DEMO/WALLET ชิดขอบวงรี · Amount & DEMO/WALLET hugged the oval edges | ✅ แก้แล้ว · Fixed |
| 2 | 3 สล็อตอยู่ผิดหมวด "เกมคะแนน" · 3 slots filed under "Point games" | ✅ แก้แล้ว · Fixed |
| 3 | `Solara` มีสองชื่อในชื่อเดียว · `Solara` had two names in one title | ✅ แก้แล้ว · Fixed |
| 4 | 2 สล็อตไม่แปลภาษา · 2 slots never changed with the language | ✅ แก้แล้ว · Fixed |
| 5 | ไม่มีสวิตช์ปิดเล่นด้วยบัญชีจริง · No switch to close real-account play | ✅ เพิ่มแล้ว · Added |
| 6 | `Aztec Gold` เล่นได้แค่เดโม · `Aztec Gold` offered demo only | ✅ แก้แล้ว · Fixed |
| 7 | หน้าตั้งค่า `Aztec Gold` ไม่เหมือนเกมอื่น · Its settings screen looked unlike the rest | ✅ แก้แล้ว · Fixed |

**สวิตช์ใหม่ปิดอยู่โดยค่าเริ่มต้น** — ต้องเปิดจาก Admin → Games → สล็อตใดก็ได้
**The new switch ships closed** — open it from Admin → Games → any slot.

---

## ตารางรายละเอียดรายเกม · Per-game detail

### 🎰 Aztec (`/games/aztec`) — Aztec / สมบัติแห่งแอซเทก

| ปัญหา · Problem | สาเหตุที่พบ · Root cause | สิ่งที่แก้ · Fix |
|---|---|---|
| ตัวเลขยอดเงินไม่ตรงกลางวงรี · Balance not centred in its oval | CSS ใช้ `justify-content: space-between` ทำให้ไอคอนชิดซ้าย ตัวเลขชิดขวา · `space-between` pinned icon left, number right | ตัวเลขอยู่กลาง ไอคอนเป็นของประดับขอบแบบ absolute · Value owns the centre, icons are absolute edge ornaments |
| ป้าย DEMO/WALLET ชิดขอบ · DEMO/WALLET caption hugged the edge | สืบทอดมาจากกฎเดียวกัน · Inherited the same rule | จัดกลางด้วยกฎเฉพาะ · Centred with its own rule |
| ชื่อเกมไม่แปลภาษา · Name never translated | ไม่มีชื่อไทยในแผนที่ i18n ของไทล์ · No Thai entry in the tile i18n map | `สมบัติแห่งแอซเทก` (TH) / `Treasures of Aztec` (EN) ทุกจุด · everywhere |
| อยู่หมวด "เกมคะแนน" · Under "Point games" | `category: "points"` ใน `src/lib/games.ts` | เปลี่ยนเป็น `"slots"` · Changed to `"slots"` |
| เล่นด้วยบัญชีจริงไม่ได้ปิด · Real play could not be closed | ไม่มีสวิตช์ส่วนกลาง · No global switch existed | ตรวจสวิตช์ใน `generate()` ของ API · API checks the switch |

### 🎰 Solara (`/games/solara`) — Solara / วิหารสุริยัน

| ปัญหา · Problem | สาเหตุที่พบ · Root cause | สิ่งที่แก้ · Fix |
|---|---|---|
| ชื่อซ้ำสองภาษา `Solara · วิหารสุริยัน` · Doubled name | เอาชื่อ EN และ TH มาต่อกันในสตริงเดียว · EN and TH concatenated into one string | แยกเป็นชื่อเดียวต่อภาษา · One name per locale: `วิหารสุริยัน` / `Solara` |
| อยู่หมวด "เกมคะแนน" · Under "Point games" | `category: "points"` | เปลี่ยนเป็น `"slots"` · Changed to `"slots"` |
| เล่นด้วยบัญชีจริงไม่ได้ปิด · Real play could not be closed | ไม่มีสวิตช์ส่วนกลาง | ตรวจสวิตช์ใน `generate()` |
| ไม่ได้แปลในหน้าคู่มือเกม · Not translated in the game guide | `GuideEntry` ไม่มีฟิลด์ชื่อไทย · No Thai title field | เพิ่ม `titleTh` และบท `slots` · Added `titleTh` + `slots` chapter |

### 🎰 Aztec Gold (`/games/aztec-gold`) — Aztec Gold

| ปัญหา · Problem | สาเหตุที่พบ · Root cause | สิ่งที่แก้ · Fix |
|---|---|---|
| เล่นได้แค่เดโม · Demo only | มีโค้ด `wallet=1` อยู่แล้ว แต่ไม่เคยถูกเปิดถึง · The `wallet=1` path existed but was unreachable | เคารพสวิตช์ส่วนกลางและเปิดได้จากแอดมิน · Honours the shared switch, openable from admin |
| อยู่หมวด "เกมคะแนน" · Under "Point games" | `category: "points"` | เปลี่ยนเป็น `"slots"` |
| หน้าตั้งค่าไม่เหมือนเกมอื่น · Settings screen unlike the rest | แผงตั้งค่าเฉพาะตัว ไม่มีแผงร่วม · Bespoke panel, no shared one | `SlotRealPlayPanel` แผงเดียวกัน ตำแหน่งเดียวกัน ทั้ง 4 เกม · Same panel, same position, all four |

### 🍬 Candy Wonder Wonderland (`/games/candy-wonder`)

| ปัญหา · Problem | สาเหตุที่พบ · Root cause | สิ่งที่แก้ · Fix |
|---|---|---|
| หน้าจอว่างเปล่า (แก้ใน #183) · Blank canvas (fixed in #183) | `init` ล้มเหลวโดยไม่มี `.catch()` และ GPU ที่วาดไม่ติดโดยไม่ error · `init` rejected with no `.catch()`; a GPU that silently painted nothing | `boot()` มี catch + headless fallback + ตรวจพิกเซลแรก · catch + headless fallback + first-frame paint probe |
| เดิมพันเป็นทศนิยมได้ · Fractional bets possible | ขั้นเดิมพันไม่ใช่จำนวนเต็ม · Bet steps were not whole numbers | 1 Point เป็นจำนวนเต็มเท่านั้น · Whole Points only, min 1 |
| ยังไม่ลงทะเบียนในแอดมิน · Not in the admin backend | ขาดรายการใน registry | ลงทะเบียนแล้ว · Registered |
| อยู่ผิดหมวด · Wrong shelf | — | ย้ายเข้า `"slots"` แล้ว |

---

## กลไกสวิตช์ · How the switch works

```
Admin → Games → สล็อตใดก็ได้ → "Real-account slot play"
        │
        ├── เปิด · Open  → tcg_settings.slots_real_play_enabled = "1"
        └── ปิด · Close → "0"   (ค่าเริ่มต้น · default)
                │
                ├── UI: useSlotRealPlayGate() → ปุ่มกระเป๋าเงินแสดง "ยังไม่พร้อมใช้งาน"
                │     UI shows the not-ready notice instead of entering
                └── Server: ตรวจใน generate() ของ aztec / solara / aztec-gold
                      Server-side check in all three settlement routes
```

**ตรวจฝั่งเซิร์ฟเวอร์ด้วย** — เบราว์เซอร์ที่แคช `enabled: true` ไว้ก็ยังใช้คะแนนไม่ได้
**Enforced server-side too** — a browser holding a cached `enabled: true` still cannot spend.

ข้อความที่ผู้ใช้เห็น · What the player sees:
- TH: `เกมสล็อตยังไม่พร้อมให้เล่นด้วยบัญชีจริงในขณะนี้`
- EN: `Slot play with a real account is not ready yet`

**เดโมยังเล่นได้เสมอ** · Demo is always available.

### ความหมายเมื่ออ่านค่าไม่ได้ · Semantics when the setting is unreadable

| สถานะ · State | ผลลัพธ์ · Result |
|---|---|
| สวิตช์มีอยู่และปิด (`0`/`false`/ค่าผิดรูป) · Present and off, or malformed | **ปฏิเสธ** · Refuse |
| สวิตช์มีอยู่และเปิด (`1`/`true`) · Present and on | **อนุญาต** · Allow |
| ไม่มีตาราง/แถวนี้ในระบบ (ยังไม่รัน migration) · No table or row (migration not applied) | ใช้ค่า `enabled` รายเกมเหมือนเดิม · Each game's own `enabled` stays authoritative |

กรณีที่สามคือเหตุผลที่ระบบเดิมและชุดทดสอบเดิมยังทำงานได้
The third case is what keeps legacy deployments and the existing test suites working.

---

## การตรวจสอบ · Verification

| รายการ · Check | ผลลัพธ์ · Result |
|---|---|
| `npx vitest run` | **145/145 ผ่าน · pass** (23 ไฟล์ · files) |
| เทสต์สวิตช์ใหม่ · New gate tests | 4 เคส: เปิด / ปิด / ค่าผิดรูป / ไม่มีแถว · open / closed / junk / missing |
| `npx tsc --noEmit` | ผ่าน · clean |
| `npx eslint` | ผ่าน · clean (มี warning เดิม 1 รายการ · 1 pre-existing warning) |
| `/games` และทั้ง 4 เกม · lobby + 4 games | 200 |
| `/admin/games` และทั้ง 4 หน้าสล็อต · admin pages | 200 |
| `/account/game-guide` | 200 |
| ชื่อใน HTML ภาษาไทย · Thai names in served HTML | `สมบัติแห่งแอซเทก` ×1, `วิหารสุริยัน` ×1, ไม่มีชื่อผสม · no mixed names |
| สล็อตทั้ง 4 อยู่ในชั้นวางแรก · All four in the first shelf | ✅ ยืนยันจาก HTML · confirmed from HTML |

### สิ่งที่ยังไม่ได้ตรวจ · Not verified

- **ยังไม่ได้ทดสอบบนเว็บจริง · Not tested on the live site** — sandbox ไม่มี outbound egress
  the sandbox has no outbound HTTP egress. ยืนยันได้เฉพาะ dev server ในเครื่อง
  Only the local dev server was exercised.
- **ยังไม่ได้รัน `supabase db push`** — migration ยังไม่ขึ้น production
  the migration is not on production yet, so the switch does not exist there.
- ยังไม่ได้คลิกเล่นจริงในเบราว์เซอร์สำหรับ 7 ข้อนี้ · No real browser click-through for these
  seven items; the canvas work in #183 was verified by rendering the actual Pixi stage.

---

## หลัง merge · After merging #184

1. Merge PR #184 → `main`
2. `supabase db push` (migration `slot_real_play_switch`)
3. Admin → Games → สล็อต → เปิด real-account play เมื่อพร้อม
   → open real-account play when ready (ships closed on purpose)
