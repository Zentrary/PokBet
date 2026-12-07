# รายงานตรวจระบบหวย — 6 ธันวาคม 2026

## ขอบเขตและข้อจำกัด
ตรวจ source code และ migrations ใน repository โดยสมมติว่า migration ล่าสุดถูกติดตั้งตามลำดับ แต่ยังไม่ได้ตรวจฐานข้อมูลหรือ deployment จริง ใน workspace ไม่มีค่าเชื่อมต่อ Supabase หรือฐานข้อมูลทดสอบ จึง **ไม่ได้ทดลองซื้อสลากจริง ไม่ได้ทดสอบการหัก/จ่ายพอยต์ การออกผล การจ่ายซ้ำ หรือ cron แบบ end-to-end** และไม่สามารถยืนยันสถานะ production ได้ รายการด้านล่างเป็นผลทดสอบเฉพาะส่วนที่รันได้และความเสี่ยงที่ตรวจพบจากโค้ด ไม่ใช่หลักฐานว่าปัญหาเกิดขึ้นแล้วใน production

## ปัญหาที่ควรแก้ก่อนใช้เงินจริงหรือพอยต์ที่มีมูลค่า

1. **วิกฤต — การออกรางวัลพร้อมกันอาจเปลี่ยนเลขหลังจ่ายรางวัล**: `tcg_lottery_trigger_draw` อ่านสถานะโดยไม่ล็อกแถว จากนั้น update โดยไม่มีเงื่อนไขว่าแถวยังไม่ถูกออก (`supabase/migrations/20261207010000_lottery_auto_settle.sql`, ส่วน 3) หาก cron และผู้ใช้เรียกพร้อมกัน ทั้งสองอาจเห็นสถานะยังไม่ออก คนแรกสุ่มและจ่ายรางวัล คนที่สองรอ update แล้วเขียนเลขใหม่ทับโดยสลากที่ settle แล้วไม่ถูกคำนวณใหม่ ผลประกาศจึงอาจไม่ตรงกับรางวัลที่จ่าย ต้องล็อกแถวและตรวจสถานะหลังล็อก พร้อมทดสอบ concurrency กับฐานข้อมูลจริง
2. **สูง — เปลี่ยนจำนวนงวดอาจเปลี่ยนเวลาของงวดเดิมหรือทำให้ cron ติด**: `tcg_lottery_draw_time` คำนวณจาก settings ปัจจุบัน และ `tcg_lottery_ensure_draw` ปรับ `draws_at` แม้แถวเก่ามีสลากหรือออกแล้ว (`20261206200000_lottery_timezone_and_reprice_fix.sql` ส่วน 1–2) เมื่อลดจำนวนงวด key ที่มี slot สูงกว่า setting ใหม่จะกลายเป็น invalid; `tcg_lottery_run_due` เรียก ensure โดยไม่แยกข้อผิดพลาดต่อรอบ (`20261207010000_lottery_auto_settle.sql` ส่วน 2) จึงเสี่ยง rollback งานรอบอื่นด้วย ควรเก็บเวลาและรุ่นตารางเป็น immutable ต่อรอบ และทดสอบเปลี่ยน setting ขณะมีสลากค้าง
3. **สูง — migration ลบสลากและผลหวยทั้งหมด**: `20261206200000_lottery_timezone_and_reprice_fix.sql` ส่วน 4 มี `delete from public.tcg_lottery_tickets` และ `delete from public.tcg_lottery_draws` โดยไม่มีเงื่อนไข หากรันบนฐานข้อมูลที่มีรายการอยู่จะสูญเสียข้อมูลสลาก/ผล ไม่ได้ยืนยันว่าเคยกระทบ production หรือไม่ ต้องตรวจประวัติ migration และสำรองข้อมูลก่อน replay/deploy ห้ามรันซ้ำโดยไม่ตรวจสอบ
4. **สูง — บุคคลทั่วไปสร้างงวดวันที่ใดก็ได้**: `tcg_lottery_ensure_draw` เป็น security definer เปิดให้ anon และรับ key ที่รูปแบบถูกต้องโดยไม่จำกัดช่วงเวลา (`20261206200000_lottery_timezone_and_reprice_fix.sql` ส่วน 2) สามารถเพิ่มแถวจำนวนมากได้ และหน้าประวัติโหลดเพียง 6 แถวโดยเรียง key (`src/components/lottery-view.tsx` บรรทัด 153–162) ทำให้แถวอนาคตบดบังผลล่าสุดได้ ควรจำกัดสิทธิ์ ช่วงวันที่ และปริมาณคำขอ

## ปัญหาหน้าจอและกติกา

5. **ยืนยันด้วยการรัน — เวลาแสดงผิดเมื่อจำนวนงวดไม่ใช่ 4**: `drawTimeLabel` เรียก `drawTimeFor(key)` โดยใช้ค่าเริ่มต้น 4 งวด (`src/lib/lottery.ts`) แทน config จริง เช่น ตั้ง 2 งวดต่อวัน key `2026-12-07-d1` ออกเวลาไทย 12:00 แต่แสดง 06:00 และฟังก์ชัน label อื่นก็ใช้ค่าเริ่มต้นเช่นกัน ประวัติเก่ายิ่งควรใช้ `draws_at` ที่บันทึกไว้
6. **ยืนยันด้วยการรัน — เรียง key แบบข้อความผิดเมื่อมีตั้งแต่ 11 งวด**: d9 เรียงก่อน d11 และ d10 เมื่อเรียงจากมากไปน้อย `loadDraws` เลือก 6 แถวล่าสุดด้วย `.order("key")` จึงอาจเลือกผลล่าสุดผิด ควรเรียงด้วย `draws_at` และ tie-breaker ที่เหมาะสม
7. **ตั้งค่าซื้อไม่ได้ต่อเนื่องได้**: เปิดให้ตั้งได้ 24 งวด/วัน (ทุก 60 นาที) และปิดรับก่อน 120 นาที (`src/app/admin/lottery/page.tsx`); เมื่อช่วงปิดรับยาวกว่าเวลาระหว่างงวด และยังคงแสดงรอบที่เพิ่งออกอีก 30 นาที (`20261206201500_lottery_next_key_grace.sql`) อาจไม่มีช่วงซื้อในหน้าปัจจุบัน ต้องตรวจสอบชุดค่า setting และออกแบบการเลือกรอบที่ซื้อได้แยกจากรอบแสดงผล
8. **อัตรารางวัลเปลี่ยนหลังซื้อได้**: `tcg_lottery_wins` อ่านค่ารางวัลปัจจุบันเมื่อ settle ไม่ใช่ ณ เวลาซื้อ (`20261205220000_lottery_config.sql` ส่วน prize table) หากผู้ดูแลแก้ค่าระหว่างขายกับออกผล ผู้ซื้อจะได้รับตามค่าใหม่ ควรยืนยันนโยบายและ snapshot กติกาต่อรอบหรือสลาก
9. **ประวัติสลากถูกจำกัดเพียง 40 ใบและไม่แจ้งข้อผิดพลาด**: `loadTickets` ใช้ `.limit(40)` และไม่ตรวจ error (`src/components/lottery-view.tsx` บรรทัด 127–137) ใบเก่าและยอดสรุปที่พึ่งรายการที่โหลดอาจไม่ครบ หรือดูเหมือนไม่มีสลากหากโหลดล้มเหลว ควรมี pagination และข้อความแจ้ง
10. **ไม่มีกำหนดสร้างงวดอัตโนมัติทุกงวด**: cron เลือกเฉพาะแถวที่มีอยู่ (`20261207010000_lottery_auto_settle.sql` ส่วน 2); หากไม่มีใครสร้างงวดก่อนถึงเวลา งวดนั้นจะไม่ออกโดย cron เอง ควรยืนยันว่าเป็นพฤติกรรมที่ต้องการหรือจัดตารางสร้างงวดล่วงหน้า

## สิ่งที่ทดสอบแล้ว
- รัน Node กับ `src/lib/lottery.ts`: เลข 6 หลักถูกต้อง/มีอักขระผิด, เวลา Bangkok ของ d1 ที่ 2 งวด/วัน และขอบเขตปิดรับ 30 นาที **ผ่าน**; ทดสอบเวลา label และลำดับ key แล้วพบข้อ 5–6
- `npm run build`: ครั้งแรกล้มเหลวเพราะไม่มี `NEXT_PUBLIC_SUPABASE_URL`; เมื่อใส่ URL/key ตัวอย่างเพื่อทดสอบการ build ผ่าน compile, TypeScript และสร้าง 66 หน้า **ผ่าน** ทั้งนี้ไม่ได้เชื่อมต่อบริการจริง
- `npm run lint`: **ไม่ผ่าน** 1 error ที่ `src/app/account/vault/vaultview.tsx:109` ซึ่งไม่ใช่ส่วนหวย และ 22 warnings ทั่วโครงการ
- ไม่พบชุดทดสอบเฉพาะหวยใน `tests/` หรือ script `test:lottery` ใน `package.json`

## แผนทดสอบที่ยังต้องทำบน staging แยกจาก production
1. ติดตั้ง migrations ให้ครบ ตรวจ pg_cron และ job `lottery-run-due` พร้อมตรวจ RLS/RPC grants
2. สร้างบัญชีทดสอบและพอยต์จำลอง ทดลองซื้อเลขเอง/สุ่ม เลขผิด เลขซ้ำ พอยต์ไม่พอ ระบบปิด ช่วงปิดรับ และ retry idempotency โดยตรวจสลาก ยอดกระเป๋าและ ledger
3. กำหนดผลในฐานข้อมูลทดสอบ ตรวจทุก tier เลขไม่ถูกรางวัล และกติกากรณีตรงหลาย tier รวมถึงแก้ค่ารางวัลระหว่างซื้อและจ่าย
4. ทดสอบ cron และ manual claim ซ้ำ/พร้อมกัน ตรวจไม่จ่ายซ้ำ; ทดสอบ trigger พร้อมกันหลายคำขอและตรวจว่าเลขผลกับทุก payout ตรงกัน
5. ทดสอบเปลี่ยนจำนวนงวดขณะมีสลากค้าง, ย้อนเวลา/ใกล้เที่ยงคืน Bangkok, 1–24 งวด, ปิดรับใกล้รอยต่อ และตรวจประวัติ/รายชื่อผู้ชนะ
6. ทดสอบ UI เดสก์ท็อป/มือถือ, network error, เวลาเครื่องผู้ใช้ผิด, การ refresh และจำนวนสลากเกิน 40 พร้อม monitor log/cron

ยังไม่ได้แก้ไขระบบหรือเปลี่ยนข้อมูล production ในการตรวจครั้งนี้

## ความคืบหน้าหลังได้รับอนุญาตให้แก้ไขและทดสอบ

- ติดตั้งฟังก์ชันป้องกันผลถูกเขียนทับพร้อมกัน, คงเวลาเดิมของงวดที่สร้างแล้ว, จำกัดการสร้างงวดใหม่โดยผู้ใช้ทั่วไป และแยกข้อผิดพลาดใน cron ที่ฐานข้อมูลโครงการ WebsiteBuffet_db แล้ว โดยไม่ลบรายการเดิม (ขณะตรวจมีสลาก 22 ใบ)
- แก้โค้ดหน้าหวยใน branch ให้เรียงประวัติตามเวลาออกจริงและแสดงเวลาจากข้อมูลที่บันทึกไว้เมื่อมี พร้อมแก้ fallback เมื่อเปลี่ยนรอบ; หน้าเว็บต้องนำ branch ไป deploy ก่อนจึงมีผลบนเว็บจริง
- เอาคำสั่งลบข้อมูลออกจากไฟล์ migration เก่าใน repository สำหรับการติดตั้งใหม่ ไม่ได้ลบข้อมูลในฐานข้อมูลที่เชื่อมต่อ
- ทดสอบใน transaction ย่อยที่ rollback ทั้งหมด: ซื้อเลข 123456 สำเร็จ, เรียกซ้ำหักพอยต์ครั้งเดียว, ออกผลซ้ำได้เลขเดิม, สลากเปลี่ยนเป็น settled; จำลองผลตรงและจ่ายรางวัลที่ 1 ครั้งเดียวแม้ settle ซ้ำ; ตรวจรางวัล 2–7 และเลขไม่ถูกรางวัลผ่าน SQL ทั้งนี้ไม่ได้ทดสอบการเรียกพร้อมกันจริงหรือทดสอบผ่านเบราว์เซอร์
- `node --experimental-strip-types --test tests/lottery.test.mjs` ผ่าน 3 tests; lint เฉพาะไฟล์ที่แก้และ build ด้วยค่า Supabase ตัวอย่างผ่าน
- **ยังไม่เสร็จ**: การจัดการเปลี่ยนจำนวนงวดโดยไม่ชน key เก่า, snapshot อัตรารางวัล ณ เวลาซื้อ, ป้องกันการตั้งเวลาปิดรับจนไม่มีช่วงขาย, แสดงสลากเกิน 40 ใบและ error, สร้างงวดล่วงหน้าอัตโนมัติ และทดสอบ concurrency/หน้าจอ/สถานการณ์ผิดพลาดอย่างครบถ้วน ยังต้องออกแบบและตรวจเพิ่ม ห้ามถือว่าระบบพร้อมใช้งานจริงแล้ว

## การพัฒนาต่อใน branch

- เพิ่ม `20261207130000_lottery_prize_snapshot.sql`: บันทึกตารางรางวัลไว้บนงวดเมื่อสร้าง และใช้ตารางนั้นในการจ่ายอัตโนมัติและรับรางวัลเอง งวดที่เปิดอยู่ก่อน migration จะบันทึก **ค่าปัจจุบัน ณ ติดตั้ง** เพราะไม่สามารถกู้ค่าที่เคยแสดงในอดีตได้; สลากที่จ่ายไปแล้วไม่เปลี่ยน
- ซื้อและออกผลใช้การล็อกแถวงวดร่วมกัน ป้องกันซื้อ/ออกผลชนกัน และ replay การซื้อเดิมได้แม้ปิดรับแล้ว ใช้เวลาจริงหลังรอ lock เพื่อตรวจเวลาปิดรับ
- ป้องกันการเปลี่ยนจำนวนรอบหากมีงวดของวันนี้หรืออนาคต เพราะ key ปัจจุบันไม่สามารถแยกสองตารางในวันเดียวกันได้ ข้อจำกัดนี้ตั้งใจให้ปลอดภัย แต่การเปลี่ยนตารางตามเวลาที่กำหนดยังต้องพัฒนารุ่น key/config แยกต่อไป
- ป้องกันตั้งเวลาปิดรับที่ยาวเท่าหรือมากกว่าช่วงระหว่างรอบทั้งในหน้าแอดมินและ SQL; ไม่ค้างหน้ารอบที่เพิ่งออกเพิ่ม 30 นาที และยังดูผลล่าสุดจากประวัติได้
- ประวัติสลากดึงเป็นชุดต่อเนื่องแทนจำกัด 40 ใบ แจ้งเมื่อโหลดล้มเหลว และใช้เวลาออกที่บันทึกในฐานข้อมูล หน้าแสดงสถานะรอจ่ายแทนสรุปแพ้เมื่อยัง settle ไม่เสร็จ
- ทดสอบ `npm run test:lottery`: unit tests 3 รายการและการจำลองฐานข้อมูลด้วย PGlite ผ่าน ได้แก่ snapshot หลังเปลี่ยนรางวัล, ซื้อซ้ำ, หักครั้งเดียว, ออกซ้ำ, จ่ายครั้งเดียว, retry หลังปิดรับ และข้อห้ามตั้งตาราง; ESLint เฉพาะไฟล์ที่แก้และ build ผ่าน (ใช้ค่าเชื่อมต่อ placeholder)
- **ยังไม่ได้ติดตั้ง migration ใหม่หรือ deploy UI จากรอบนี้** ต้องติดตั้ง migration ก่อน deploy UI ที่เลือกคอลัมน์ `prize_tiers` ตรวจ backup และทดสอบ Supabase staging/permissions/realtime/concurrent transactions ก่อนนำไปใช้จริง PGlite ใช้ mock auth/wallet และไม่ทดสอบ RLS, Cron, browser หรือ concurrency จริง ไม่สามารถแทนการทดสอบบน Supabase ได้
- ยังไม่มีการสร้างงวดอัตโนมัติล่วงหน้าทุกงวด และยังต้องทดสอบจำนวนสลากมาก, การทำงานระหว่างเครื่องกับเวลาเซิร์ฟเวอร์, การแสดงประวัติและข้อผิดพลาดใน browser รวมทั้งทดสอบการเปลี่ยนตารางแบบ versioned ก่อนพัฒนาเพิ่มเติม

## Follow-up: lottery usability and error handling

- Fix the reserved React `key` prop being used as slip reference; both preview and owned slips now pass `reference` explicitly.
- Add an optional local six-digit result checker for the recent published draws, using the same positional match and first-applicable tier order as the server. It is not evidence of a purchase or payment. Draw selection is limited to the existing recent history query, not all historical draws.
- Add unbiased random digit selection and clear button in manual mode. Clarify that this is a site-generated lottery and only one tier is paid; warn when the current round has no prize snapshot and displayed rates may change.
- Block purchase when public configuration cannot be fetched, rather than silently relying on defaults; expose history loading failures.
- Tests: `npm run test:lottery`, targeted ESLint, TypeScript and placeholder production build passed. Mocked Chromium tests at 320, 390 and 1280 pixels cover checker, picker and overflow; an authenticated mock checks that missing configuration disables buying. These are not live end-to-end purchase tests.
- Live inspection confirmed the prize snapshot migration is not installed; no lottery database changes or production deployment were made in this follow-up. Existing tickets must not be silently assigned historical prize promises. Purchase retry after an ambiguous network error remains a concern: the live RPC checks round closure before replay and binds idempotency per draw, while the UI permits a changed request after a failed response. A durable retry/reconciliation protocol and server-side replay/conflict semantics need a separately tested migration before considering this resolved. Ticket history still fetches all pages and needs server-side pagination for scale. No claim of full production readiness.
