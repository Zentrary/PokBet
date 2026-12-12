# ชุดข้อมูลส่งต่อโปรเจกต์ (สำหรับให้ AI ตัวอื่นทำงานต่อ)

อัปเดต 13 ธ.ค. 2026 · สาขา `arena/db7cc389-pokbet`

> **อ่านก่อน:** ไฟล์นี้ **ไม่มีรหัส/คีย์จริง** อยู่ในนั้นเลย — มีแค่ **ชื่อตัวแปร** และ **ที่ไปเอา
> ค่า** เท่านั้น ห้ามใส่ค่า `SUPABASE_SERVICE_ROLE_KEY` หรือคีย์อื่นลงในแชท AI ทั่วไป
> (คีย์ service role ข้าม RLS ได้ทั้งหมด = เท่ากับให้กุญแจฐานข้อมูลทั้งลูก)

---

## 1) สรุปโปรเจกต์

- เว็บ **TCGBet** — Next.js 16.4.6 (App Router, Turbopack) + React 19.3.0 + TypeScript + Tailwind
- ฐานข้อมูล/Auth/Storage: **Supabase**
- โฮสต์: **Vercel** (`tcg-bet.vercel.app`)
- รีโป: `github.com/Zentrary/PokBet`
- ภาษาบังคับ: **ไทย + อังกฤษ ทุกข้อความ** (`src/lib/i18n.tsx`, ฟังก์ชัน `thText(th, en)`)

## 2) ไฟล์ env ที่มีในรีโป

ในรีโปมีไฟล์เดียวคือ **`.env.example`** (commit ได้, ค่าเป็นค่าว่าง/ตัวอย่าง)
ไฟล์ `.env.local` / `.env*` จริง **ถูก gitignore ไว้** และไม่มีอยู่ในเครื่องนี้

```
NEXT_PUBLIC_SUPABASE_URL=            # ← จาก Supabase → Project Settings → API
NEXT_PUBLIC_SUPABASE_ANON_KEY=       # ← ที่เดียวกัน (คีย์ public, ฝังในเบราว์เซอร์ได้)
SUPABASE_SERVICE_ROLE_KEY=           # ⚠ server-only ห้ามใช้ NEXT_PUBLIC_, ห้ามส่งในแชท
```

คีย์ที่เหลือเป็นของฟีเจอร์เสริม (ไม่ได้ใช้ = ปล่อยว่างได้):

```
NEXT_PUBLIC_SITE_URL
NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
NEXT_PUBLIC_BING_SITE_VERIFICATION
TRUEMONEY_ANGPAO_API_URL
TRUEMONEY_ANGPAO_API_KEY
TRUEMONEY_RECEIVER_PHONE
TRUEMONEY_VOUCHER_SECRET
SLOT_WALLET_IDEMPOTENCY_V2_ENABLED
TOPUP_IDEMPOTENCY_V2_ENABLED
AZTEC_GOLD_REAL_ENABLED
AZTEC_GOLD_MATH_APPROVED
AZTEC_GOLD_SESSION_SECRET
AZTEC_GOLD_APPROVED_REVISION
PGSOFT_OPERATOR_TOKEN
PGSOFT_SECRET_KEY
PGSOFT_PUBLIC_DOMAIN
PGSOFT_BTT_REAL
PGSOFT_BTT_DEMO
```

**ค่าจริงเอาได้จากที่ไหน**
1. **Supabase** → เลือกโปรเจกต์ → Settings → API → คัดลอก `Project URL` และ `anon public`
   (คีย์ `service_role` อยู่หน้าเดียวกัน แต่ให้เก็บไว้ใน Vercel เท่านั้น)
2. **Vercel** → โปรเจกต์ → Settings → Environment Variables → กด "Show" ทีละตัวเพื่อคัดลอก

## 3) ตัวระบุโปรเจกต์ (ไม่ใช่ความลับ)

- Supabase project ref: `mzspbgebttteegyvztmf` (โปรเจกต์เดียวกับที่ใช้พัฒนา)
- โฟลเดอร์ migration: `supabase/migrations/` (ไฟล์ล่าสุด `20261222000000_penalty_six_zones.sql`)
- เอกสารงานล่าสุด: `docs/site-fixes-2026-12-12-th.md`, `docs/game-redesign-2026-12-13-th.md`,
  `docs/game-tables-batch3-2026-12-11-th.md`

## 4) แผนที่โค้ดที่ AI ตัวต่อไปควรรู้

| เรื่อง | ไฟล์ |
|---|---|
| โครงหน้า/เมนู/หัวเว็บ | `src/components/app-shell.tsx` |
| หน้าแรก | `src/components/home-view.tsx` |
| เกมทั้งหมด (~37 บอร์ด) | `src/components/games/*.tsx` |
| กรอบเกม共用 (การ์ด + แผงเดิมพัน + mobile bar) | `src/components/arcade-ui.tsx` |
| ตาราง payout/คณิตศาสตร์ | `src/lib/arcade-tables.ts`, `src/lib/hilothai.ts`, `src/lib/fpc-*` |
| i18n | `src/lib/i18n.tsx` |
| Supabase client | `src/lib/supabase.ts` |
| กระเป๋าเดโม (ไม่แตะ DB) | `src/lib/demo.ts` |
| ลอตเตอรี่ | `src/components/lottery-view.tsx` (+ RPC `tcg_lottery_*`) |
| แอดมิน | `src/components/admin/*`, `src/app/admin/*` |
| สไตล์รวม | `src/app/globals.css` |

## 5) ตาราง/RPC หลักในฐานข้อมูล (ชื่อเท่านั้น)

ตาราง: `tcg_profiles`, `tcg_wallets`, `tcg_settings`, `tcg_ledger`,
`tcg_game_rounds`, `tcg_arcade_rounds`, `tcg_crash_rounds`, `tcg_mines_rounds`,
`tcg_lottery_draws`, `tcg_lottery_tickets`, `tcg_packs`, `tcg_pack_pool`, `tcg_pack_tiers`,
`tcg_cards`, `tcg_sets`, `tcg_series`, `tcg_rarity_tiers`, `tcg_v_*` (วิว), `tcg_loot_boxes`,
`tcg_topups`, `tcg_angpao_claims`, `tcg_coupons`, `tcg_withdrawals`, `tcg_addresses`,
`tcg_notifications`, `tcg_shipping_*`, `tcg_net_queue`, `slips`

RPC ที่เพิ่งเพิ่ม/แก้ล่าสุด: `tcg_lottery_winners_board`, `tcg_lottery_recent_winners`,
`tcg_lottery_next_key`, `tcg_lottery_ensure_draw`, `tcg_games_public_config`,
`tcg_new_originals_config`, `tcg_plinko_play`, `tcg_chicken_*`, `tcg_shell_play`

## 6) ข้อควรระวังเวลาให้ AI ตัวอื่นทำงานต่อ

- อย่าให้คีย์ `service_role` ไปอยู่ใน client code เด็ดขาด (`NEXT_PUBLIC_` = ห้าม)
- ถ้าเผลอส่งคีย์จริงในแชท ให้ **rotate** ใน Supabase (Settings → API → Reset) แล้วอัปเดต Vercel
- `.env.local` ต้องไม่ถูก commit (`.gitignore` มี `.env*` + `!.env.example` อยู่แล้ว)
- ก่อน deploy: `npx tsc --noEmit` → `npx eslint` → `npx vitest run` → `npx next build`
