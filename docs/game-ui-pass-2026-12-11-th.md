# รายงานการแก้ไข UI เกมพอยต์ — 11 ธ.ค. 2026

**สาขา:** `arena/db7cc389-pokbet` · **คอมมิต:** `152631c` · **PR:** [#211](https://github.com/Zentrary/PokBet/pull/211)
(PR #210 ถูก merge ไปแล้ว จึงเปิด PR ใหม่สำหรับชุดงานนี้)

สรุปตัวเลข: **20 ไฟล์ · +105 / −383 บรรทัด** — ลบมากกว่าเพิ่ม เพราะเป็นการรื้อของซ้ำ/ของที่ไม่ต้องใช้ ไม่ใช่การสร้างใหม่

การตรวจสอบ: `npx tsc --noEmit` ผ่าน · `npx eslint` ทุกไฟล์ที่แตะ 0 error (เหลือแต่ warning เดิม ๆ เรื่อง `<img>`/particle ที่มีมาก่อนแล้ว) · `npx vitest run` **108/108** · `npm run build` ผ่าน · สแกน Playwright **ทั้ง 41 หน้า `/games/*`** ที่ความกว้าง 1440 ไม่มี page error, ไม่มี overflow แนวนอน, ไม่มีรูปพื้นหลังใน `main`, ไม่มีบรรทัด index, ปุ่มเสียงมีตัวเดียว

---

## 1) ลบแถบขั้นตอน (1 เดิมพัน 2 สลับ 3 เลือก) และแถบสถานะใต้โต๊ะ

**เกมถ้วยสลับ — `src/components/games/shell-game.tsx`**
- ลบ `<ol>` แถบขั้นตอนที่อยู่เหนือโต๊ะทั้งบล็อก (รวมตัวแปร `steps` และ `activeStep` ที่ไม่ถูกใช้แล้ว)
- ลบ `TableStatus` (แถบคำบรรยายใต้โต๊ะ) ทั้งก้อน พร้อม props ที่ส่งให้มัน
- `stage` เดิมห่อด้วย `RoomGlow` + `LampCone` ตอนนี้เหลือ `<>` ตรง ๆ: `{scene}` + `<div role="status" aria-live="polite" className="sr-only">` (บรรทัด 714) — ผู้เล่น screen reader ยังได้ยินสถานะ แต่ตาไม่เห็นแถบแล้ว
- import ที่ไม่ใช้ถูกตัดออก: `RoomGlow`, `LampCone`, `TableStatus` เหลือ `MousePointerClick` + `{ CoinSplash, ChipStack }`

**เกมอื่น — ทำเหมือนกันทั้งระบบ**
- `craps-game.tsx`, `fpc-game.tsx`, `hilothai-game.tsx`, `penalty-game.tsx`: ลบ `<TableStatus>` ออกทุกจุด
- `src/components/games/casino/stage.tsx`: ลบตัวคอมโพเนนต์ `TableStatus`, type `TableStatusState` และ `TABLE_STATUS_TONES` ทิ้งทั้งก้อน (−2,110 ตัวอักษร) เพื่อไม่ให้หยิบกลับมาใช้ซ้ำโดยไม่ตั้งใจ
- ผลข้างเคียงที่แก้ให้เรียบร้อย: `CircleDot` (craps), `Dices` (fpc), ตัวแปร `rtp` (fpc — ข้อมูล RTP ยังอยู่ในแผงเดิมบรรทัด 578 แล้ว) และ import `fpcRtp` ที่ไม่ถูกใช้ ถูกเอาออก

## 2) เหลือกรอบเดียว และทำให้ใหญ่ขึ้น

- **ถ้วยสลับ** (`shell-game.tsx:389`): การ์ดโต๊ะเดิมมี `rounded-[1.1rem] border border-[#e0b268]/20` ซ้อนอยู่ในการ์ดหลัก → เหลือ `relative mx-auto aspect-[4/5] w-full overflow-hidden ... sm:aspect-[4/3]` ผ้าสีเขียวไหลถึงขอบการ์ด เหลือเส้นขอบเส้นเดียว
- **ยิงจุดโทษ** (`penalty-game.tsx:375`): ถอด `rounded-[1.1rem]` ของตัวห่อ `casino-fx` ออก สนามชนขอบการ์ดพอดี
- **ไฮโลไทย / แครปส์ / น้ำเต้าปูปลา**: ตัวห่อ `casino-fx` เดิมเป็น flex item ในแนวนอน จึงหดเหลือความกว้างตามเนื้อหา — วัดได้ **498px ในการ์ด 774px** (มีที่ว่างด้านขวาโหว่) แก้โดยเติม `w-full` ให้ทั้งสามเกม → วัดใหม่ได้ **774×761 / 774×608 / 774×576**
- ขนาดที่วัดได้จริงหลังแก้ (เฉพาะที่เปลี่ยน):

| เกม | 360 | 390 | 820 (iPad แนวตั้ง) | 1180 (iPad แนวตั้ง/แนวนอน) | 1440 |
|---|---|---|---|---|---|
| ถ้วยสลับ | 326×408 | 356×445 | 770×578 | 514×570 | 774×581 |
| ยิงจุดโทษ | – | 356×267 | 770×578 | – | 774×581 |
| ไฮโลไทย | – | 356×780 | 770×761 | – | 774×761 |

`scrollWidth === innerWidth` ทุกความกว้าง (ไม่มี overflow แนวนอน), การ์ดกว้างกว่าพื้นที่เกมแค่ 2px (เส้นขอบ 1px สองข้าง) = **กรอบเดียว**

## 3) ปุ่มเสียงเหลือตัวเดียว (ข้าง TH/EN)

- `src/components/arcade-ui.tsx`: ลบ `GameSoundToggle` ทั้งคอมโพเนนต์ (รวม import `Volume2/VolumeX`, `setSoundEnabled`, `unlockAudio`, `useSoundEnabled`) — ไม่เหลือปุ่มเสียงในหน้าเกมเลย
- `crash-game.tsx`, `mines-game.tsx`: ลบ import + การเรียก `<GameSoundToggle />` ออกด้วย
- ปุ่มเดียวที่เหลือคือในหัวเว็บ `app-shell.tsx:309` (ข้าง TH/EN)
- **เพิ่มที่จำเป็นหนึ่งจุด:** ปุ่มในหัวเว็บซ่อนที่จอเล็ก (`hidden ... sm:flex`) เดิมเกมมีปุ่มของตัวเองบนมือถือ พอเอาออกผู้ใช้มือถือจะไม่มีทางปิดเสียงเลย → เพิ่มปุ่มเดียวกันในลิ้นชักเมนู (ที่เดียวที่มือถือเห็น) ที่ `app-shell.tsx:505` โดยใส่ `sm:hidden`
  → วัดจริงที่ 390: ก่อนเปิดเมนู **ไม่มี** ปุ่มเสียงบนจอ (0×0), เปิดเมนูแล้วมี **1 ปุ่ม 44×44**; ที่ 820/1440 มีปุ่มเดียวในหัวเว็บ 36×36 — **ไม่เคยมีสองปุ่มบนจอพร้อมกัน**

## 4) ไม่มีภาพถ่ายเป็นพื้นหลังในเกมไหนเลย

- `src/components/points-game-experience.tsx`: ลบ `<img>` ฉากหลัง (`points-game-environment__backdrop`) และลบ CSS ที่ตายแล้วทั้งบล็อก; `sceneStyle` ไม่ส่ง `--points-scene-image` / `--points-scene-focus` อีก
- `src/app/globals.css:1467` `.points-game-frame`: เดิมมีชั้น `var(--points-scene-image, none)` เป็นพื้นหลัง → ตอนนี้เหลือ `radial-gradient (accent) + linear-gradient (มืด) + #191d25` คือสีพื้นเว็บล้วน
- ลบ CSS ที่ไม่ถูกใช้แล้ว: `.points-game-environment__backdrop`, `...__backdrop img`, `...__backdrop::after` (+ media query) และ `.points-game-identity*` ทั้งชุด
- `fishing-game.tsx:496`: ภาพแนวปะการัง → ไล่เฉดน้ำ `radial-gradient(120% 90% at 50% 0%, #0b6c7a … #021c26)`
- `new-casino-game.tsx`: ถอด `<div className="bg-cover">` ที่เป็นภาพปกของฟานถัน/แข่งม้าออก
- ตรวจซ้ำแบบอัตโนมัติทั้ง 41 เส้นทาง: ไม่มี element ใดใน `main` ที่มี `background-image: url(...)` หรือ `<img>/<video>` ขนาดเกิน 100×100 ยกเว้นสไปรท์ปลา/ไก่ที่ยังใช้ในการเล่นจริง (ไม่ใช่พื้นหลัง)

## 5) ยิงจุดโทษ: ไม่มีรูปผู้รักษาประตู และสนามใหญ่เต็มพื้นที่

- รูปผู้รักษาประตูออกไป เหลือผู้รักษาประตูวาดด้วย SVG (ถุงมือ+เสื้อ+ขา) อยู่กลางประตู
- เวทีเดิมห่อ SVG ขนาด 640×480 ด้วย `shrink-wrap` → SVG กว้างแค่ **366×275** ในการ์ด 774px
- ตอนนี้ `<div className="casino-fx relative w-full overflow-hidden">` + `<div className="relative w-full">` ทำให้ SVG กว้าง **774×581** เต็มการ์ด (มือถือ 356×267)
- แถบสถานะใต้สนาม ("พร้อมเริ่ม… / รอผลลูกยิงนี้…") ถูกลบตามข้อ 1

## 6) ไม่มีคำอธิบายใต้ชื่อเกม (ทั้งล็อบบี้และในเกม)

- ล็อบบี้: `src/components/game-tile.tsx` — ลบ `<p>` คำอธิบายใต้ชื่อการ์ด เหลือ `ภาพปก + ชื่อ` (`h3` บรรทัด 97) + ปุ่ม Play
- ในเกม: `arcade-ui.tsx` หัวเกมเหลือ `<h1>` อย่างเดียว (บรรทัด 150) — prop `sub` ยังรับไว้แต่ไม่ถูกวาดแล้ว
- ลบในเกมที่มีหัวของตัวเอง/ส่ง `sub` เข้ามา: `crash-game.tsx`, `mines-game.tsx`, `card-upgrade-game.tsx`, `casebreak-game.tsx`, `lootbox-game.tsx`, `tradeup-game.tsx`
- ตรวจทั้ง 41 หน้า: ไม่มี `<p>` คำอธิบายใต้ `h1` เหลืออยู่

## 7) ลูกบอลอยู่กลางถ้วยพอดีทุกตำแหน่ง

- สาเหตุเดิม: Tailwind v4 แปลง `-translate-x-1/2` เป็น CSS property `translate` ซึ่ง**บวกเพิ่ม**กับ `transform` ที่เขียน inline (`scale(0.72)` ตอนซ่อน) ลูกบอลจึงเยื้อง
- แก้โดยเปลี่ยนเป็น flex wrapper จัดกลาง (`left-1/2` + `-translate-x-1/2` บน wrapper ที่ไม่มี transform inline) แล้วลูกบอลข้างในจัดกลางด้วย flex
- วัดที่ 1440: wrapper cx = ball cx = **430 / 652 / 874** ทั้งสามถ้วย (ตรงเป๊ะทั้ง 3 ช่อง)

## 8) ไม่มีบรรทัด `เกมพอยต์ | 10 / 37` เหนือชื่อเกม

- `src/components/points-game-experience.tsx`: ลบ `PointGameIdentity` ทั้งคอมโพเนนต์ (รวม import `useI18n` ที่ไม่ใช้แล้ว)
- `globals.css`: ลบ `.points-game-identity`, `__live`, `__divider`, `__rank`
- ตอนนี้หัวเกม = ปุ่มย้อนกลับ + `<h1>` ชื่อเกม + สวิตช์ โหมดจริง/เดโม เท่านั้น
- ตรวจทั้ง 41 หน้า: ไม่พบข้อความรูปแบบ `n / 3x` ในหัวเกมอีก

## 9) สิ่งที่ทดสอบเพิ่มเพื่อกันการถอยหลัง

`tests/lib/points-games.test.ts` ปรับให้ตรงกับดีไซน์ใหม่ — เดิมบังคับว่าทุกเกมต้องมี `ArcadeLayout|PointGameIdentity` (จะพังทันทีที่ลบ index line) ตอนนี้ตรวจว่า:

- ทุกเกมมีชื่อหน้า (`ArcadeLayout` หรือ `<h1>`), มี `MobilePlayBar`, มี `result=`
- **ห้าม**มี `GameSoundToggle` (ปุ่มเสียงซ้ำ), `PointGameIdentity` (บรรทัด index), `TableStatus` (แถบสถานะ) กลับเข้ามาในไฟล์เกม

## หมายเหตุการตรวจที่เจอระหว่างทาง

- ตอนแรกดูเหมือนหน้า `/games/pokdeng` ยังมีภาพโต๊ะจริงอยู่ แต่สืบจนชัดว่าเป็น **CSS cache เก่าของ Turbopack** (ไฟล์ที่เซิร์ฟเวอร์ส่งมาไม่มี `url()` แล้ว แต่ chunk ยังเป็นของก่อนแก้) แก้โดยลบ `.next` แล้วสตาร์ทใหม่ — หลังนั้นวัดได้ `background-image` ไม่มี `url()` และภาพโต๊ะหายจริง
- ไฟล์รายงานนี้ (`report-game-ui-pass-th.md`) ไม่ได้ commit เข้า PR เพื่อไม่ให้ปนกับโค้ด
