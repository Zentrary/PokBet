# รายงานตรวจไฟล์ทั้งโฟลเดอร์ Dump (2026-12-14)

โฟลเดอร์: `Dump` = `1XYPZE2gEMyrCTmALhK7_Rmp8WzK-wZ4A`
(parent: `19Naacz0hUqCTP7B9pmmwnl0RD4ek5e-H` — มี `Dump` กับ `Treasures of Aztec`)

ทั้งหมดที่ตรวจแล้ว = **ทั้งสองกิ่ง** (`assets` และ `database`) ทุกโฟลเดอร์ย่อย รวม `session.log`

---

## 1. ภาพรวมว่ากองนี้คืออะไร

`session.log` (137 KB, 716 บรรทัด) คือ log ของโปรแกรมเก็บไฟล์ที่คุณรันไว้ — บอกทุกไฟล์ที่เซฟ พร้อมโดเมน/โฟลเดอร์ปลายทาง
สรุปได้ว่า **นี่คือ capture ของหน้าเว็บ `freedemoslotgames.com` ที่ฝังเดโม PG Soft ไว้** และตัวเกมที่รันคือ
**`treasures-aztec`** — ยืนยันจาก `verifySession.json`:

```json
{"geu":"game-api/treasures-aztec/", "gm":[{"gid":87, ...}], "tk":"50E263CC-…"}
```

ดังนั้นทุกไฟล์ในกองนี้เป็นของ Aztec จริง ไม่ใช่ของเกมอื่น

---

## 2. โครงสร้างและสิ่งที่อยู่ในแต่ละโฟลเดอร์

### 2.1 `assets/` (ของที่หน้าเว็บโหลดมาแสดง)

| โฟลเดอร์ | ไฟล์ | มีอะไร | ใช้ได้ไหม |
|---|---|---|---|
| `static.eajzzxhro.com` | 73 | **เสียงทั้งชุด (6 mp3 + 1 ogg)**, รูป hashed 66 ไฟล์ (png/jpg) | ✅ ใช้แล้ว — เสียงทั้ง 6 ตัว |
| `freedemoslotgames.com` | 33 | รูปเกมในล็อบบี้ (webp) + `treasures-of-aztec.webp` | ✅ ใช้ไทล์ล็อบบี้ |
| `api.f26xzzc7c.com` | 4 | **`Get.bin`, `Spin.bin`, `Spin.1.bin`, `Spin.2.bin`** = คำตอบจาก API เกม (PG binary) | ⛔ อ่านไม่ได้ (ดู §4) |
| `public.pg-demo.com` | 2 | `index-DND5U0Cw.css`, `something_wrong-…png` (หน้า error) | – |
| `static.pg-demo.com` | 0 | ว่าง | – |
| `static.rhzzzvqpd.com` | 0 | ว่าง | – |
| `m.pg-demo.com`, `m.eajzzxhro.com`, `m.rhzzzvqpd.com`, `api.8jkxzybcq.com`, `fonts.*`, `db.onlinewebfonts.com` | 0 | ว่าง (มีแต่โฟลเดอร์) | – |
| `unknown/` | 12 | รูป hashed (thumbnail/โปรโมต) | – |
| `unclassified/` | 0 | ว่าง | – |

### 2.2 `database/` (capture ของ request/response + ไฟล์เกม)

| โฟลเดอร์ | ไฟล์ | มีอะไร | ใช้ได้ไหม |
|---|---|---|---|
| `static.eajzzxhro.com` | **100+ (มีหน้าถัดไป)** | JSON import ของ Cocos: sidecar ของเสียง, config, sprite atlas, spine | ✅ **สำคัญสุด** — ได้ชื่อเสียงจริงจากที่นี่ |
| `unknown/` | 39 | JS bundle เกม (สูงสุด 2.2 MB) + `.bin` คู่กัน (ขนาดเท่ากันเป๊ะ = ไฟล์เดียวกันที่เซฟซ้ำ) | 🟡 obfuscate (ดู §3) |
| `api.f26xzzc7c.com` | 7 | `GetByResourcesTypeIds.json` (30 KB), `verifySession.json`, healthcheck | ✅ ยืนยันชื่อเกม |
| `public-api.pg-demo.com` | 1 | `GetTrialLaunchURLHTML.txt` = หน้า launcher ของ PG | – |
| `session.log` | 1 | log การเก็บไฟล์ 716 บรรทัด | ✅ แผนที่ของทั้งกอง |
| `freedemoslotgames.com` | 0 | ว่าง | – |
| ที่เหลือ (`m.*`, `static.pg-demo`, `static.rhzzzvqpd`, `api.8jkxzybcq`, `fonts.*`, `unclassified`) | 0 | ว่าง | – |

> **หมายเหตุ:** ไฟล์ที่ log บอกว่ามีแต่ **ไม่ได้อยู่ในไดรฟ์** เช่น `SlotGame5.html`, `index.e9b4d.js` (1.7 MB),
> `settings.492be.json` (41 KB), `initGame-cocos.js` — โปรแกรมเก็บเซฟลงเครื่องคุณแต่ไม่ได้อัปขึ้น Drive
> ถ้าต้องการชุดนี้ ต้องอัปโหลดเพิ่ม

---

## 3. 「ไฟล์โค้ดที่เข้ารหัส」 — ตรวจแล้วเป็นอะไร

`.bin` 39 ไฟล์ใน `database/unknown` **ไม่ได้เข้ารหัส** — เทียบขนาดแล้วตรงกับ `.js` เป๊ะ
(เช่น `138d6fc1af.78d5e.js` = 614,627 B = `5e604aa8-….bin` 614,627 B) แปลว่าเป็นไฟล์เดียวกันที่ถูกเซฟสองชื่อ

ตัว `.js` เป็น JavaScript ที่ผ่าน **javascript-obfuscator** (string array + `decodeURI` chain) ไม่ใช่ binary:

```
index.7084e.js  →  !(function(){'use strict';var tt=q;var hY={};hY[tt(0x59f)+tt(0x13df)…]=…
996b5422dd.js   →  grep "ways|reel|paytable|wild|scatter" = 0 ครั้ง (สตริงถูกเข้ารหัสใน array)
```

**สรุป:** เปิดอ่านได้แบบโค้ด แต่ถอดความหมายต้องรัน string-array decoder — งานแยก ประเมิน 1–3 วัน
และไม่จำเป็นต่อการทำเกม เพราะคณิตของเราเดินบน SQL ของเราเองอยู่แล้ว

---

## 4. API ของ PG (`Get.bin` / `Spin.bin`) อ่านได้แค่ไหน

- เปิดด้วย protobuf ตรง ๆ ไม่ได้ (field key แรกไม่ถูกต้อง), ไม่ใช่ gzip/brotli/zlib
- entropy ~77 ค่าจาก 256 → ข้อมูลมีโครงสร้าง แต่มี frame/XOR ครอบ
- **ต้องมี `.proto` schema ของ PG** ถึงจะถอดได้ — ไม่มีในกองนี้

ประโยชน์ที่ได้จริงตอนนี้: ยืนยันว่าเกมคือ `treasures-aztec` (gid 87) และ endpoint เป็น `game-api/treasures-aztec/`

---

## 5. ของดีที่ขุดออกมาได้ (และเอาไปใช้แล้ว)

### 5.1 ชื่อเสียงจริง — จาก sidecar JSON ของ Cocos

Cocos เขียนไฟล์ import ข้าง ๆ ทุกคลิป และในนั้นมี **ชื่อเดิมของคลิป**:

| hash | ชื่อจริง | ยาว | เอาไปใช้เป็น |
|---|---|---|---|
| `499b7913-…6708d.mp3` | `general_audio` | 64.03 s | **ธนาคารเอฟเฟกต์ 52 ก้อน** (ไม่ใช่เพลง — ดู §5.6) |
| `7d1aa02e-…56f7b.mp3` | `bgm_mg` | 46.63 s | เพลงเกมหลัก |
| `1aab6017-…c7dea.mp3` | `bgm_fs` | 26.33 s | เพลงฟรีสปิน |
| `5b8bf74e-…f16d8.mp3` | `bgm_bigwin_main` | 22.82 s | เพลง big win (loop) |
| `31bf1f5d-…4ef1f.mp3` | `bgm_bigwin_end` | 7.49 s | ท้าย big win |
| `aef67769-…7dba1.mp3` | `ui_audio` | 5.04 s | 7 เสียงคลิก (วัดใหม่: 4.04/4.10/4.16/**4.30**/4.36/4.42/4.48 s) |
| `aa3271fac5.6b345.ogg` | (ไม่มี sidecar) | 5.4 kB | ยังไม่ใช้ |

ทั้งหมดถูกคัดลอกเข้า `public/games/aztec/sound/` และต่อเข้ากับเกมผ่าน
`src/components/games/aztec/aztec-audio.ts` (เล่นในเกมจริง: main → free → bigwin)

### 5.2 ภาษาไทยของเกม

`c74f8713ed.10f1e.json` = ไฟล์ภาษาของเกม มีคำอย่าง `CashWallet/FreeGameWallet/PointWallet` แปลไทยแล้ว
(「กระเป๋าเงินสด」「เกมฟรี」「กระเป๋าเงินคะแนน」) — ใช้เป็นคลังคำในหน้าจอได้

### 5.3 `s_w_*` คือ Spine ของ **ไวลด์** ไม่ใช่ของหญิง (แก้รอบ 70)

`ab81a31b-…b475f.json` = `sp.SkeletonData` ชื่อ **`s_wild_b_atlas_symbols`** มี 56 ชิ้น:
`s_w_body`, `s_w_head`, `s_w_headgear`, `s_w_eye_L/R`, `s_w_pupil_L/R`, `s_w_arm_R`, `s_w_forearm_L`, `s_w_leg_L/R`,
`s_w_cloth`, `s_w_earing_L/R`, `s_w_goldcoin`, `s_w_frame_T/L/R/B`, `s_w_fx_shine_01…03`, `s_w_fx_zoom`, `s_w_wild`,
และฝั่งสแคทเทอร์ `s_s_scatter`, `s_s_frame`, `s_s_frame_b`, `s_s_diamond_glow`, `s_s_fx_scatter_01…03`,
`s_s_fx_shine_01…04`, `s_s_fx_zoom`, บวก `fx_scatter_shine_00…14` และ `fx_starburst`

**ที่เคยสรุปผิด:** เอกสารนี้เคยเขียนว่า `s_w_*` เป็นชิ้นส่วนของ *เจ้าหญิง* — ที่จริงทั้งชุดคือ **ไวลด์**
(หญิงที่อยู่ในไวลด์ถูกตัดแยกชิ้นเพื่อทำท่ากะพริบ/ขยับตา) สัญลักษณ์หญิงจึงเป็นภาพนิ่ง `lady1.png` / `lady2.png`
และ skeleton มี 3 คลิป: `idle`, `spawn`, `win` — ใช้เวลาจริงของคลิป `win` แล้วในเกม (ดู C3 ในตารางความเหมือน)

**ที่ยังขาด:** เท็กซ์เชอร์ `symbols.png` (753×396 ตามที่ atlas อ้างถึง) ไม่อยู่ในกอง dump — มีแต่โครง ไม่มีภาพ

### 5.6 `general_audio` = ธนาคารเอฟเฟกต์ (วัดแล้ว ไม่ใช่เพลง)

ถอดรหัส mp3 แล้ววัด RMS ทุก 20 ms (เกณฑ์ 2 % ของพีค):

| ไฟล์ | ยาว | ก้อนที่พบ | ลักษณะ |
|---|---|---|---|
| `bgm_mg` | 46.60 s | **1 ก้อน** | เสียงต่อเนื่อง = เพลงจริง |
| `general_audio` | 64.00 s | **52 ก้อน** มีเงียบคั่น | ธนาคารเอฟเฟกต์ |
| `ui_audio` | 5.00 s | 11 ก้อน (4 อันแรกเบามาก + 7 คลิกที่ 4.04–4.48 s) | คลิก UI |

ท่อนที่เกมใช้ (วัด envelope / spectral centroid / flatness / peak-to-median ประกอบ):

| ท่า | offset | ยาว | หลักฐาน |
|---|---|---|---|
| spin whoosh | 28.13 s | 1.22 s | envelope บวมกลางคลิป, flatness 0.67 = เสียง broadband ไม่มีคีย์ |
| reel stop | 8.00 s | 0.16 s | centroid 385–686 Hz, flatness 0.17, peak/median 632 = ทุ้มลึก |
| cascade | 8.00 s | 0.55 s | ก้อนเดิม ปล่อยให้กังวาน |
| เหรียญ | 52.00 s | 0.60 s | envelope พีคช้า, centroid 2.2–4.1 kHz |
| แฟนแฟร์ฟรีสปิน | 9.00 s | 2.20 s | โจมตีสว่าง 4.6 kHz, ก้อนโทนเสียงยาวที่สุด |

วิธีวัดซ้ำ (ไม่ต้อง commit venv):

```bash
python3 -m venv /tmp/av && /tmp/av/bin/pip install -q miniaudio numpy
/tmp/av/bin/python -c "import miniaudio,numpy as np; d=miniaudio.decode_file('public/games/aztec/sound/general_audio.mp3',output_format=miniaudio.SampleFormat.FLOAT32,nchannels=1); a=np.frombuffer(d.samples,dtype=np.float32); print(len(a)/d.sample_rate)"
```

### 5.4 เครื่องมือที่เก็บไว้ให้ dev

- `scripts/dump-probe/audio-probe.mjs` — วัดความยาว/energetics ของ mp3 (ใช้ตัวนี้แยกเพลงกับเอฟเฟกต์)
- หมายเหตุ: ตัวสคริปต์เก่าแยกไม่ขาด — รอบ 70 จึงถอดรหัสด้วย `miniaudio` แล้วนับก้อนต่อไฟล์ (ดู §5.6)
- `scripts/dump-probe/audio-slice.mjs` — หา onset ในคลิปเดียวแล้วตัดเป็น WAV
- `scripts/dump-probe/pb-probe.mjs` — ไล่ protobuf แบบไม่มี schema

---

## 5.5 การตัด atlas (จบแล้ว รอบ 61)

ตัด `6833d1b4-….feb36.png` (1791×1286) ออกจากกันได้จริงด้วย `scripts/dump-probe/atlas-slice.py`:
แยก alpha > 24 → erode 1 px → run-length connected components → **62 เฟรม** (พิกัดทั้งหมดบันทึกไว้ใน
`docs/aztec-atlas-frames.json`)

**สิ่งที่พบ และสำคัญกว่ารอยตัด:** แอตลาสนี้ **ไม่ใช่ของใหม่** — เฟรมข้างในคือไฟล์ที่เราโหลดแยกชื่อมาแล้วครบ
(`h_block_back_a…d`, `h_*_mask_a/b`, `l_10/j/q/k/a`, `s_scatter_a/b`, `s_wild_a…d`, `s_gold_frame`,
`s_silver_frame`) เกมจึงไม่ต้องรอแอตลาสก้อนนี้เลย

ที่ยังติดจริง ๆ คือ **กองขยะที่ติดกัน**: บล็อกหินหลายสิบชิ้นวางชิดจน alpha เชื่อมเป็นก้อนเดียว
(ก้อน 890×1266 หนึ่งก้อน และ 348×654 อีกก้อน) — ถ้าจะแยกต้องรู้จุดตัดจาก rect table ซึ่งไม่มีในไดรฟ์
แต่ไม่จำเป็น เพราะไฟล์แยกชื่อมีอยู่แล้ว

### 5.7 แพ็คการตลาด (โฟลเดอร์ `1IqQ9mUN8hKM4NwRq_Tqr-NGJKLEJ_j_N`) — 88 ไฟล์ ของจริงครบชุด

รอบ 71 ต่อ Drive เข้าเครื่องได้แล้ว จึงเห็นโฟลเดอร์นี้ทั้งก้อน (ก่อนหน้านี้เห็นแต่ของที่ dump เก็บไว้)

| กลุ่ม | ไฟล์ | เอาไปทำอะไร |
|---|---|---|
| ไทล์ไวลด์ 1–4 แถว | `s_wild_a/b/c/d_en.png` (210×210 / 280 / 350 / 455) | `s-wild.webp`, `s-wild-2/3/4.webp` |
| สแคทเทอร์ | `s_scatter_a/b_en.png` (210×210 / 210×280) | `s-scatter.webp`, `s-scatter-2.webp` |
| ไพ่ | `l_10`, `l_a`, `l_j`, `l_k`, `l_q` (210×210) | `s-10/a/j/k/q.webp` |
| กรอบเงิน/ทอง | `s_silver_frame`, `s_gold_frame` (125×105) | `frame-silver/gold.webp` |
| ไทล์หิน 1–4 แถว + ไทล์ชนะ | `h_block_back_a…d`, `_a4/_a5/_a6` | `block-a…d`, `block-win4/5/6` + สลับสี 56 ใบ |
| มาสก์สัญลักษณ์สูง | `h_red_mask_a/b`, `h_redviolet_*`, `h_purple_*`, `h_brown_*`, `h_flower_*`, `h_grass_a` | แหล่งสีของไทล์ (ไม่ได้ใช้เป็นไทล์ตรง ๆ) |
| หน้าจอโปรโมต | 15 ไฟล์ 1080×1920 | `public/games/aztec/promo/` (720×1280, 1.7 MB) |
| โลโก้ 20 ภาษา | `logo_th`, `logo_en`, … | มี `logo-th.webp` ใช้อยู่ · ภาษาอื่นสำรอง |
| ไอคอน/พื้นหลัง | `icon_1024_rounded/square`, `background-landscape-1/2`, `background-portrait-1/2/3` | `icon.webp`, `bg-landscape.webp`, `bg-portrait.webp` |

**ยังไม่มีในโฟลเดอร์นี้:** เท็กซ์เชอร์ `symbols.png` (753×396) ของ Spine `s_wild_b_atlas_symbols` — ค้นทั้ง Drive ด้วยคำว่า `symbols` / `atlas` แล้วไม่พบ
จึงยังวาดเอฟเฟกต์แสงด้วย gradient (`azt-fx-*`) ตามจังหวะของคลิป `win` ที่ถอดได้

**สิ่งที่ยังต้องสร้างเอง:** สีประจำสัญลักษณ์ของไทล์หิน — แพ็คมีหินเทาอย่างเดียว จึงสร้างจากหินจริง + hue ที่สุ่มจากอาร์ตของสัญลักษณ์ (52 ไฟล์)

## 6. สิ่งที่ยังขาดถ้าจะให้ครบ 100%

1. `settings.492be.json` + `index.e9b4d.js` + `SlotGame5.html` — มีใน log แต่ไม่มีในไดรฟ์
2. `.proto` ของ PG API — ไม่มีในกองนี้ (ถอด `Spin.bin` ไม่ได้)
3. Spine runtime + `symbols.png` — ถ้าจะทำให้เจ้าหญิงขยับเหมือนจริง
4. ไฟล์เสียงเอฟเฟกต์รายท่า (spin whoosh, cascade) — ไม่อยู่ในกองนี้ อยู่ใน bundle ที่ obfuscate
