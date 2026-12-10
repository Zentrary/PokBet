# PG Soft seamless-wallet bridge — รวมเกมของผู้ให้บริการเข้าเว็บอย่างถูกลิขสิทธิ์

เดท: 2026-12-10 · เส้นทาง `/games/pgsoft` · ทำงานแบบ **demo + กระเป๋าพอยต์จริง** ทั้งคู่

## 1. หลักการสำคัญ (ทำไมไม่ดูดไฟล์เกมจากเว็บเดโม่)

คาสิโนที่ถูกลิขสิทธิ์ **ไม่มีใครเก็บไฟล์เกมของ PG Soft ไว้บนเซิร์ฟเวอร์ตัวเอง** — เกมทั้งหมดโหลดใน `<iframe>` จากโดเมนของผู้ให้บริการ (เช่น `launch.pgsoft-games.com`) ผ่าน launch URL ที่ออกให้ตามสัญญา ส่วนเว็บที่ "ดูดไฟล์เกม/เสียงจากเดโม่มาโฮสต์เอง" คือรูปแบบของ ghost casino ที่ผิดกฎหมายลิขสิทธิ์ชัดเจน (และมักพบว่าคณิตศาสตร์ถูกดัดแปลง) — ระบบนี้จึงสร้างเป็น **สะพานเชื่อมต่อแบบ official** ตามเอกสาร *PGSoft Integration Guide — Seamless Wallet mode (v2.4.x)* แทน

**หลักการ:** เกมรันบนเซิร์ฟเวอร์ของผู้ให้บริการ · ระบบของเราคือ operator wallet — ทุกการเดิมพันผู้ให้บริการเรียก wallet API ของเราแบบ real-time (balance/debit/credit/rollback) · ระบบพอยต์เดิมคือ source of truth

## 2. สิ่งที่ส่งมอบ

| ชิ้นส่วน | ไฟล์ |
|---|---|
| Config + sessions + idempotent txns + wallet RPCs | `supabase/migrations/20261210140000_pgsoft_wallet.sql` |
| Launch URL builder + credential verification (server-only) | `src/lib/pgsoft/server.ts`, `src/lib/pgsoft/types.ts` |
| เปิดเซสชันเกม | `src/app/api/games/pgsoft/launch/route.ts` |
| VerifySession (PG Soft เรียกหาเรา) | `src/app/api/games/pgsoft/verify-session/route.ts` |
| Wallet callbacks (get_balance/debit/credit/rollback) | `src/app/api/games/pgsoft/callback/route.ts` |
| Sandbox provider client (เกมจำลองเล่นได้จริง) | `src/app/api/games/pgsoft/mock/game/route.ts` |
| ล็อบบี้ + iframe launcher | `src/components/games/pgsoft/pgsoft-lobby.tsx` + `pgsoft.css`, `src/app/games/pgsoft/page.tsx` |
| Tests (PGlite + route contract) | `tests/pgsoft/{database,wallet,routes}.test.ts` |

## 3. สัญญา API ตามเอกสาร PGSoft Integration Guide

**เปิดเกม (ฝั่งเราสร้าง URL — URL scheme mode):**

```
{PgSoftPublicDomain}/{GameId}/?btt={real|demo}&ot={operator_token}&ops={session_guid}&l={lang}
```

`ops` = GUID ที่เราสร้าง (เก็บใน `tcg_pgsoft_sessions.player_session`) · web-lobby แบบรวมทุกเกม: `{domain}/web-lobby/games?ot=&ops=&l=`

**PG Soft เรียก API ของเรา (Operator Provided API, form-urlencoded):**

| Endpoint ของเรา | เมื่อไร | พารามิเตอร์หลัก |
|---|---|---|
| `POST /api/games/pgsoft/verify-session` | ผู้เล่นเปิดเกม | `operator_token`, `secret_key`, `operator_player_session`, `game_id`, `ip`, `bet_type` |
| `POST /api/games/pgsoft/callback` | ทุกธุรกรรม (seamless wallet) | `action` = `get_balance` / `debit` / `credit` / `rollback` + `round_id`, `txn_id`, `amount`, `session` |

การตอบกลับเป็นรูปแบบ `{errorcode: 0, balance, ...}` — ตารางรหัส error อยู่ใน `src/app/api/games/pgsoft/callback/route.ts` (**หมายเหตุ:** ชื่อฟิลด์/รหัส error ที่แน่นอนให้ปรับตาม PDF สัญญาที่ได้รับหลังเซ็นข้อตกลง — mapping อยู่ในไฟล์เดียว)

## 4. ความปลอดภัยของระบบเงิน (idempotency ทุกจุด)

- `tcg_pgsoft_txns` มี `provider_txn` เป็น primary key → **retried debit/credit เล่นซ้ำฟรี ไม่มีทางหัก/จ่ายซ้ำ**
- `rollback` ของเดิมพันที่ไม่เคยมาถึง → บันทึก **tombstone** ไว้ใน slot ของ txn เดิม แล้วตอบสำเร็จ (ตามสัญญา provider) — เดิมพันที่มาช้าภายหลังถูกปฏิเสธ (`DEBIT_REVERSED`) ไม่มีทางถูกหัก
- `rollback` ซ้ำของเดิมพันเดิม → ตอบ replay สำเร็จ (provider retry จนกว่าจะ ack) เงินคืนครั้งเดียวเสมอ
- ทุก RPC เป็น `security definer` + revoke จาก `public/anon/authenticated` — เรียกได้เฉพาะ `service_role` (route เท่านั้น)
- Credentials เทียบแบบ constant-time (`timingSafeEqual`); sandbox client ไม่มี secret จึงเล่นได้เฉพาะตอน `mode='sandbox'` และจำกัดอยู่ที่ user ของ session ตัวเอง
- โหมดทดลอง **ไม่แตะกระเป๋าจริง** (เครดิตฟรีในตัวเกม) ตามมาตรฐานวงการ
- Real play ถูก gate สองชั้น: `slotsRealPlayOpen` + `tcg_pgsoft_config.enabled` (default `false`)

## 5. Sandbox — เล่นได้จริงวันนี้

โดยไม่ต้องมี API key ใดๆ ระบบจะเสิร์ฟ **sandbox provider client** (`mock/game`) ซึ่งเป็นเกม 3×3 ต้นฉบับ (ไม่ใช่เกมของ PG Soft) ที่พูดสัญญา wallet เดียวกันเป๊ะ: กด SPIN → `debit` → สุ่มผล → `credit` (หรือ `rollback` เมื่อเกิดข้อผิดพลาด) → ยอดพอยต์อัปเดตจริงผ่านระบบเดิมของเว็บ

## 6. ขั้นตอนนำขึ้นจริงกับเกม PG Soft (1 เกมขึ้นไป)

1. **ติดต่อธุรกิจ PG Soft** ที่ pgsoft.com (ส่วน business/partnership) หรือผ่าน **game aggregator** ที่มี PG Soft ในแคตตาล็อก (เช่น SoftSwiss, EveryMatrix, NuxGame) — ได้ `operator_token`, `secret_key`, `{PgSoftPublicDomain}` และเอกสาร Integration Guide ฉบับทางการ
2. ตั้งค่า env (ดู `.env.example`): `PGSOFT_OPERATOR_TOKEN`, `PGSOFT_SECRET_KEY`, `PGSOFT_PUBLIC_DOMAIN`, `PGSOFT_BTT_REAL`, `PGSOFT_BTT_DEMO`
3. รัน migration `20261210140000_pgsoft_wallet.sql` แล้วเปิดระบบ: `select tcg_admin_pgsoft_config(revision, true, true, 'live', max_stake)`
4. เปิด `https://your-domain/api/games/pgsoft/verify-session` และ `/callback` ให้ IP ของผู้ให้บริการเข้าถึงได้ (ทำ IP allowlist ที่ proxy/firewall ตาม PDF สัญญา)
5. ทดสอบ conformance กับ testbed ของผู้ให้บริการ (duplicate debits, rollback, disconnects) — ชุดทดสอบของเรา (`tests/pgsoft/`) ครอบคลุมพฤติกรรมเดียวกันนี้บน PGlite แล้ว
6. เกม Fortune Tiger / Fortune Rabbit / Wild Bandito / Mahjong Ways 2 ในล็อบบี้จะโหลดจากโดเมนผู้ให้บริการทันทีที่ `mode='live'`

## 7. วิธีรัน/ตรวจสอบ

```bash
npx vitest run tests/pgsoft   # 9 tests: wallet RPC idempotency matrix (PGlite + migration จริง),
                              # tombstone/DEBIT_REVERSED, gates, grants, route contract, launch URL
npx vitest run                # ทั้ง repo 190/190
npx tsc --noEmit              # ผ่าน
npx next build                # ผ่าน
npm run dev                   # เปิด /games/pgsoft → เลือกเกม → เล่น demo ได้ทันที
```
