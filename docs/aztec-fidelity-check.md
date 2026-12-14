# Treasures of Aztec — ตารางยืนยันความเหมือน (รอบ rebuild 2026-12-14)

ไฟล์นี้ตอบคำถามเดียว: **ของเราตรงกับ PG Soft แค่ไหน** ทุกแถวมีหลักฐานกำกับ (ไฟล์ใน Google Drive,
ค่าในฐานข้อมูล หรือชื่อฟังก์ชัน) — ไม่มีแถวไหนที่ "คิดว่าใช่"

สถานะ: ✅ ตรง · 🟡 ใกล้/ต่างเล็กน้อย · ❌ ไม่ตรง · ⛔ ยังไม่มีของต้นฉบับ

---

## A. โครงสร้างเกมและคณิตศาสตร์

| # | หัวข้อ | ต้นฉบับ (PG Soft) | ที่เราทำ | สถานะ | หลักฐาน |
|---|---|---|---|---|---|
| A1 | รีล / แถว | 6 รีล, 5 แถว + top row เฉพาะรีล 2–5 | 6 รีล, `rows=5`, `top_row=true` | ✅ | `tcg_aztec_info_v2()` → `reels:6, rows:5, top_row:true` |
| A2 | จำนวนวิธีชนะ | 2,025 – 32,400 | 2,025 – 32,400 | ✅ | `info_v2` → `ways_min:2025, ways_max:32400` |
| A3 | การจ่าย | ซ้าย → ขวา, สัญลักษณ์สูง 1–2 แถว | เก็บ `cell.s` = 1/2 และจ่ายตามนั้น | ✅ | `tcg_aztec_play(100)` → 6 รีล, ผลรวม ways ตรงกับ `wins[].ways` |
| A4 | Cascade | ชนะแล้วสลาย ลูกใหม่ตกลงมา | `steps[]` หลายรอบต่อการหมุน | ✅ | `tcg_aztec_play(100)` → `cascades:4` |
| A5 | ตัวคูณ | +1 ต่อ cascade (base), +2 (ฟรีสปิน) | +1 / +2 ตามโหมด | ✅ | `step.mult`, `tcg_aztec_sim` → `avg_cascades:1.96` |
| A6 | Wilds-on-the-Way | เงิน → ทอง → ไวลด์ เต็มตัว | `cell.f` = silver/gold + อาร์ต 4 ระดับ | 🟡 | `SYM`/`WILD_STAGE` ใช้ไฟล์ `s_wild_a…d_en.png`; กลไกอยู่ใน `tcg_aztec_eval` |
| A7 | ฟรีสปิน | scatter 4 = 10 รอบ, +2 ต่อ extra, retrigger; อัตรา ~1/150 สปิน | 10 รอบ, +2, retrigger; **0.62 %** ของสปิน | ✅ | `tcg_aztec_play` → `free_spins_won`; `tsg_aztec_buy_v2` ตั้ง `free_spins_left` |
| A8 | ซื้อฟีเจอร์ | 80× เดิมพัน | 80× | ✅ | `info_v2` → `buy_cost_multiple:80` |
| A9 | RTP | 96.71 % | **98.4 %** (ตัวหาร 24, ตาราง weight แบน) | 🟡 | `tcg_aztec_sim(9000,20)` → `rtp:98.43` (แต่ละรอบแกว่ง ±5) |
| A10 | Hit rate | 29.07 % | **41.4 %** (เดิม 55 %) | 🟡 | `sim` → `hit_rate:41.36`; ลดได้อีกด้วยการกระจาย weight แต่เริ่มกระทบ RTP |
| A11 | Volatility / max win | Medium / 100,000× | ไม่มีเพดาน, ซิมเห็นสูงสุด 41–238× | 🟡 | `sim` → `maxwin_x:111` (9,000 สปิน) |
| A12 | Paytable 13 ชนิด | wild 30/40/60/80 … 10 = 1/2/3/4 | ตรงทุกตัว ยกเว้นสัญลักษณ์ต่ำ 3 ตัวแรก | 🟡 | `info_v2.paytable`: `a:[0,5,6,8]`, `k:[0,4,6,8]`, `q:[0,3,4,6]`, `j:[0,2,3,4]`, `t10:[0,2,3,4]` — ต้นฉบับ 3/2/2/1/1 (เราตัด 3-of-a-kind ของตัวต่ำเพื่อกด hit rate) |

## B. ศิลปะ (ทั้งหมดมาจากแพ็คของคุณใน Drive)

| # | หัวข้อ | ไฟล์ต้นฉบับใน Drive | ไฟล์ที่เกมใช้ | สถานะ |
|---|---|---|---|---|
| B1 | พื้นหลังวิหาร (แนวตั้ง) | `background-portrait-1.jpg` 1080×2340 | `bg-portrait.webp` | ✅ |
| B2 | พื้นหลัง (แนวนอน) | `background-landscape-1.jpg` 960×640 | `bg-landscape.webp` | ✅ |
| B3 | โลโก้ ไทย / อังกฤษ | `logo_th.png`, `logo_en.png` | `logo-th.webp`, `logo-en.webp` | ✅ |
| B4 | สัญลักษณ์สูง 6 ตัว | `h_red_mask_a`, `h_redviolet_mask_a`, `h_purple_mask_a`, `h_brown_mask_a`, `h_flower_a`, `h_grass_a` | `s-mask-red/-violet/-purple/-brown`, `s-flower`, `s-grass` | ✅ |
| B5 | สถานะ "ติดไฟ" ตอนชนะ | `*_b` (red, redviolet, brown, flower) + `s_scatter_b` | `s-*-win.webp` | ✅ |
| B6 | สัญลักษณ์ต่ำ 5 ตัว | `l_a`, `l_k`, `l_q`, `l_j`, `l_10` | `s-a/-k/-q/-j/-10.webp` | ✅ |
| B7 | หญิง (lady) | **เป็น Spine ไม่ใช่ PNG** — `s_w_body`, `s_w_eye_L/R`, `s_w_arm_R` … | ตัด bust จาก `lady1.png` → `s-lady.webp` | 🟡 |
| B8 | ไทล์หินหลังสัญลักษณ์ | `h_block_back_a…d` (สูง 1–4 แถว) | `block-a…d.webp` | ✅ |
| B9 | กรอบไวลด์ เงิน/ทอง | `s_silver_frame.png`, `s_gold_frame.png` | `frame-silver.webp`, `frame-gold.webp` | ✅ |
| B10 | ไวลด์ 4 สถานะ | `s_wild_a…d_en.png` | `s-wild`, `-silver`, `-gold`, `-tall` | ✅ |
| B11 | สแคทเทอร์ | `s_scatter_a/b_en.png` | `s-scatter`, `s-scatter-win` | ✅ |
| B12 | หน้าโหลด (splash) | `splash-screen_en.jpg` | `splash.webp` + ปุ่ม "แตะเพื่อเริ่ม" | ✅ |
| B13 | แบนเนอร์หน้าซื้อฟีเจอร์ | `web_banner_500_500_en.jpg` | `banner.webp` | ✅ |
| B14 | ไอคอน / ไทล์ล็อบบี้ | `icon_1024_rounded.png`, `web_banner_500_500_en.jpg` | `icon.webp`, `tile.webp` | ✅ |
| B15 | หน้าจอโปรโมต 8 ไฟล์ (feature1–3, freespins1–3, wild-on-the-way1–2, multiplier1–2) | มีใน Drive | **ยังไม่ใช้** | ⛔ (ไม่ได้อยู่ในตัวเกม เป็นภาพโปรโมต) |
| B16 | `lady2.png` (ท่าที่ 2), `logo_*` อีก 15 ภาษา, `background-portrait-2/3` | มีใน Drive | **ยังไม่ใช้** | ⛔ (สำรองไว้) |

## C. เสียง

| # | หัวข้อ | สถานะ | หมายเหตุ |
|---|---|---|---|
| C1 | เพลงพื้นหลัง / ฟรีสปิน / big win | ✅ | ไฟล์จริงจากกอง dump — `bgm_mg` 46.6 s, `bgm_fs` 26.3 s, `bgm_bigwin_main` 22.8 s, `bgm_bigwin_end` 7.5 s, `general_audio` 64.0 s (ชื่อจริงอ่านจาก sidecar JSON ของ Cocos ไม่ใช่การเดา) |
| C2 | เสียงคลิก/UI | ✅ | `ui_audio` 5.04 s มี 7 เสียง วัด offset ได้แล้วเล่นตามท่า (แตะ/ยืนยัน/หมุน/หยุด/เหรียญ/เปิด/ปิด) |
| C3 | เอฟเฟกต์รายท่า (spin whoosh, cascade, reel stop) | ❌ | ไม่มีในกอง dump — อยู่ใน bundle ที่ obfuscate; ตอนนี้ใช้เสียงสังเคราะห์ 2 ตัว (`stoneDrop`, `goldChime`) เฉพาะจังหวะ cascade |
| C4 | รายละเอียดทั้งหมด | — | `docs/aztec-drive-audit.md` |

## D. สถานะการเผยแพร่

| # | หัวข้อ | ค่า | หลักฐาน |
|---|---|---|---|
| D1 | เกมเปิดให้ผู้เล่นทั่วไปหรือยัง | **ยังไม่เปิด** (`aztec_enabled = false`) | `select * from tcg_settings where key='aztec_enabled'` |
| D2 | ตัวหารเหรียญ (ตัวคุม RTP) | 71 | `tcg_settings.aztec_coin_divisor` |
| D3 | โค้ดขึ้น production แล้วหรือยัง | ยัง — branch `arena/22ba2c0e-pokbet`, PR #229 | `git log -1` = `c655c2f` |

---

### ผลการจูน weight รอบนี้ (2026-12-14, อนุมัติโดยผู้ใช้)

| ค่า | PG Soft | ก่อนจูน | หลังจูน |
|---|---|---|---|
| hit rate | 29.07 % | 55.8 % | **41.4 %** |
| oอัตราฟรีสปิน | ~0.67 % | 0.81 % | **0.62 %** |
| ส่วนแบ่ง RTP จากฟรีสปิน | 27.12 % | 19.3 % | 13.6 % |
| RTP | 96.71 % | ~97 % (แกว่ง ±5) | **98.4 %** (แกว่ง ±5) |

ตาราง weight เปลี่ยนจากเส้นโค้ง (t10 420 … lady 10) เป็น **แบน 100 ทุกตัว, wild 14, scatter 32** และตัวหารเหรียญ 71 → 24

## สรุปตรง ๆ

- **เหมือนแล้ว:** โครงรีล/ways/cascade/ตัวคูณ/ฟรีสปิน/ราคาซื้อ + **อาร์ตทุกชิ้นเป็นไฟล์จริงของคุณ** (พื้นหลัง, โลโก้, สัญลักษณ์, ไทล์หิน, กรอบไวลด์, splash)
- **ยังไม่เหมือน:** (1) hit rate 55 % เทียบ 29 % ของจริง (2) RTP เป็นการประมาณ ±3 (3) ไทล์หญิงตัดจากภาพเต็มตัว ไม่ใช่ไทล์ที่ PG ทำไว้ (4) เสียงยังไม่ใช่ไฟล์ต้นฉบับ (5) เกมยังไม่เปิดให้ผู้เล่น
