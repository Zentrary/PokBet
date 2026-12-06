# รายงานเปรียบเทียบ PokBet กับ Rainbet และแนวทางต่างประเทศ

วันที่ 6 ธันวาคม 2026 · สถานะ: **ข้อเสนอเพื่อพิจารณา ยังไม่ใช่แผนแก้ไขที่ได้รับอนุมัติ**

## 1. วิธีตรวจและข้อจำกัด

- ตรวจหน้าสาธารณะของ Rainbet ได้แก่ [หน้าแรก](https://rainbet.com/), [Blackjack](https://rainbet.com/casino/originals/blackjack), [ตัวตรวจผล Blackjack](https://rainbet.com/provably-fair/game-verifier/blackjack) และ [Loss Limit](https://rainbet.com/responsible-gambling/loss-limit) และดูแนวทางจำกัดการเล่นของ [Stake](https://help.stake.com/en/articles/8247959-gambling-limits)
- เทียบกับ source ใน branch ปัจจุบัน: หน้ารวมเกม, components เกม, คู่มือ, หวย, กระเป๋าเงิน, ฝาก/ถอน, แอดมิน, migrations และชุดทดสอบ รวมถึงผลตรวจหวยก่อนหน้า
- การดู Rainbet เป็นการอ่านหน้าสาธารณะ ไม่ได้สมัครสมาชิก ฝากเงิน เล่นด้วยเงินจริง หรือทดสอบทุกปุ่ม/ทุกเกม จึงไม่อาจยืนยันระบบหลังบ้าน ความเร็วจริง หรือสรุปลักษณะภาพทุก breakpoint ได้ การตรวจ PokBet ครั้งนี้เป็นการสำรวจโค้ดตามระบบและตัวอย่าง ไม่ใช่ penetration test หรือทดสอบทุกเกมแบบ end-to-end ข้อมูลโปรดักชันอาจต่างจาก branch
- UK Gambling Commission ใช้เป็น **ตัวอย่างมาตรฐานเชิงเทคนิค** ไม่ใช่ข้อสรุปว่าเว็บนี้ได้รับอนุญาตหรือกฎหมายสหราชอาณาจักรใช้บังคับกับธุรกิจนี้ ต้องให้ผู้เชี่ยวชาญตรวจประเทศที่ให้บริการ ผู้ใช้เป้าหมาย ใบอนุญาต การเงิน และกฎหมายท้องถิ่นก่อนเปิดใช้งาน

## 2. สรุปผู้บริหาร

PokBet ไม่ได้เริ่มจากศูนย์: มีเกมใน `src/lib/games.ts` 23 รายการและกล่องสุ่มแยกจากรายการ มีหวย การเปิดซอง/การ์ดจริง กระเป๋าพอยต์ ฝาก/ถอน แอดมิน คู่มือเกม และ component เกม 24 ตัวที่อ้างถึงโหมดทดลอง มีระบบบันทึกรายการและชุดทดสอบบางส่วน จุดต่างทางผลิตภัณฑ์คือการ์ดสะสมและหวย ไม่จำเป็นต้องทำหน้าตาเหมือน Rainbet ทั้งหมด

สิ่งที่ควรยกระดับก่อนความสวยงามคือ **ความถูกต้องของยอดและผล, ความโปร่งใส, ระบบป้องกันผู้เล่น, กฎหมายและการกู้คืนเมื่อผิดพลาด** หลังจากนั้นจึงปรับ lobby/หน้าจอเกมให้ค้นหาและเข้าใจง่าย ปัจจุบันยังไม่มีหลักฐานเพียงพอจะรับรองว่าเว็บได้มาตรฐานหรือทำงานถูกต้องครบทุกระบบ

## 3. เทียบรายระบบ

### A. Lobby / การค้นหาเกม — สำคัญปานกลาง

- **Rainbet:** หน้าสาธารณะมีเมนู Casino, Originals, Live, Sports, Favorites, Recently Played, Search และ Live Support ([หน้าแรก](https://rainbet.com/)).
- **PokBet:** lobby มี featured game และแยกชั้นเกมใช้การ์ด/พอยต์กับ loot box; `src/components/games-hub.tsx`, `src/lib/games.ts` ไม่พบการค้นหา/รายการโปรด/ล่าสุดใน component นี้
- **ข้อเสนอ:** เพิ่มค้นหาและหมวดที่เข้าใจง่าย, รายการโปรด/เล่นล่าสุดแบบสมัครใจ, สถานะปิดปรับปรุงและปุ่มทดลองที่ชัดเจน ใช้องค์ประกอบการ์ด/หวยเป็นเอกลักษณ์แทนการลอกภาพ ทดสอบมือถือ จอเล็ก การนำทางคีย์บอร์ด และพื้นที่ปุ่มกด

### B. หน้าเกมและความชัดเจนของกติกา — สูง

- Rainbet Blackjack แสดงปุ่ม Fair Play, กติกาบางส่วน, ปุ่มการเล่นและ Max RTP บนหน้าเกม ([ตัวอย่าง](https://rainbet.com/casino/originals/blackjack)). คำว่า Max RTP ของเขาไม่ควรถูกตีความว่าเป็น RTP ที่ใช้จริงเสมอ
- PokBet มีคู่มือรวม (`src/lib/game-guide.ts`) และระบบเดิมพัน/ผลของแต่ละเกม แต่ความครบถ้วน/ความตรงกับค่าฐานข้อมูลยังต้องตรวจเป็นรายเกม
- **ข้อเสนอ:** สร้าง game information panel มาตรฐาน: วิธีเล่น, ค่าขั้นต่ำ/สูงสุด, ตารางจ่าย, นิยามเงินเดิมพัน/เงินจ่าย/กำไรสุทธิ, ผลเสมอ, ความน่าจะเป็นหรือ RTP **เฉพาะที่คำนวณและตรวจยืนยันได้จาก config ปัจจุบัน**, ความเสี่ยง และนโยบายกรณีหลุด ห้ามนำตัวเลข Rainbet มาแสดงเป็นของเรา
- ตัวอย่างการตรวจที่ต้องทำ: Roulette เลข 0 และการจ่ายแต่ละช่อง; Sic Bo/UpDown ทอยออกคู่/ผลพิเศษ; Baccarat commission/tie; Blackjack ไพ่และผลแต่ละ action; Video Poker ตารางคะแนน; Bingo จำนวนลูกและบัตร; Fishing ค่าใช้จ่ายต่อนัดและโอกาสแต่ละปลา; Dice/Limbo/Plinko/Wheel/Keno probability กับ config; Hilo/Tower/Chicken/Mines cash-out; Crash ระหว่างเวลา/การ reconnect; Pok Deng กติกาตัวคูณ; Upgrade/Tradeup/Casebreak/Lootbox มูลค่าการ์ด, โอกาสและสต็อก การมีชื่อเกมหรือคู่มือ **ไม่ได้ยืนยันว่ากติกาเหล่านี้ถูกต้องแล้ว**

### C. Demo — มีพื้นฐานแล้ว แต่ต้องยืนยันความสอดคล้อง — สูง

- Components เกม 24 ตัวใน `src/components/games/*-game.tsx` ใช้ `usePlayMode`; มีการทดสอบ browser บางเกม (`tests/game-layout.browser.test.mjs`)
- แยกยอดทดลองจากยอดจริงชัดเจน และทดสอบว่า demo ไม่เขียน ledger/vault จริง ควรตรวจ distribution, paytable และ rules ให้สอดคล้องกับเงินจริงตาม config หรือระบุความแตกต่างอย่างชัดเจน; ค่าทดลองต้องไม่ชักนำให้ผู้เล่นเข้าใจโอกาสชนะสูงกว่าความจริง

### D. ความยุติธรรมและการตรวจผล — สูงมาก

- Rainbet เปิดลิงก์ Fair Play บนหน้า Blackjack และเผยแพร่โค้ดตัวตรวจผล ([verifier](https://rainbet.com/provably-fair/game-verifier/blackjack)); หน้าของเขาอธิบาย seed/nonce และการตรวจย้อนหลัง ([Blackjack](https://rainbet.com/casino/originals/blackjack)). การตรวจ seed ไม่ได้พิสูจน์ว่าเกมไม่มี house edge หรือรับรองระบบทั้งหมด
- PokBet มีการสุ่มฝั่งเซิร์ฟเวอร์และ `tcg_rand_int` ใช้ cryptographic bytes ใน migration `20261130000400_game_system_stake.sql`; การใช้ cryptographic RNG ไม่เท่ากับผู้เล่นตรวจผลได้ด้วยตนเอง จากการค้นหาใน repository ไม่พบระบบ verifier client seed/server seed/nonce แบบครบวงจรสำหรับเกมทั้งหมด
- **ข้อเสนอ:** ออกแบบ commit/reveal ที่ตรวจได้ต่อเกม พร้อม server seed hash ก่อนเดิมพัน, client seed, nonce, algorithm/version, ป้องกันการเปิด secret ก่อนรอบจบและเผย seed เมื่อปลอดภัย, test vectors และ verifier อิสระ; สำหรับเกมหลายขั้น/หลายผู้เล่นต้องออกแบบการ commit ให้เหมาะ ห้ามติดป้าย provably fair จนตรวจสอบได้จริง และให้ผู้เชี่ยวชาญอิสระทบทวน
- แยกงานพิสูจน์ความถูกต้องของ RNG, อัตราจ่าย, การไม่เปลี่ยน config ระหว่างรอบ และการ audit การจ่ายออกจากกัน

### E. หวย — วิกฤต/สูง

- ระบบมีซื้อตัวเลข, งวด, ผล, จ่ายอัตโนมัติ และรายชื่อผู้ชนะ ดู `src/components/lottery-view.tsx` และ migrations หวย
- งานก่อนหน้าได้ติดตั้งล็อกการออกผลในฐานข้อมูลและแก้บางส่วนใน branch แต่ยังต้องทำ **การเปลี่ยนจำนวนงวดโดยไม่ชน key เก่า, snapshot อัตรารางวัลต่อรอบ/สลาก, การจัดการช่วงเวลาซื้อ, ประวัติเกิน 40 ใบ, การสร้างงวดล่วงหน้า และการทดสอบ concurrency/หน้าเว็บ**; ส่วน UI ใน branch ยังไม่ได้ยืนยัน deploy
- เพิ่มรหัสงวด/เวลาปิด/เวลาออก/สถานะจ่าย/กติกาที่ซื้ออย่างตรวจสอบได้, ledger และข้อความข้อผิดพลาดที่ชัดเจน ตรวจจ่ายรางวัลครบ/ไม่จ่ายซ้ำ และกำหนดแผนกรณี cron ล้มเหลว ดูรายละเอียดและผลทดสอบก่อนหน้าใน `reports/lottery-audit-2026-12-06.md`

### F. ฝาก ถอน กระเป๋าและบัญชี — วิกฤต

- มีพอยต์, ledger, PromptPay/สลิป, TrueMoney, หน้าถอนและงานแอดมิน; มี reconciliation สำหรับผล TrueMoney ที่ไม่แน่นอน (`docs/truemoney-topup.md`, `src/app/admin/topups/page.tsx`)
- **พบข้อความขัดแย้ง:** `src/app/legal/legalview.tsx` ระบุว่าพอยต์แลกเป็นเงินสดไม่ได้ แต่ `src/app/account/withdraw/withdrawview.tsx` มีขั้นตอนขอถอนเป็นบาทและอัตราแลก ข้อเท็จจริงว่าฐานข้อมูลเปิดให้ถอนจริงหรือไม่ต้องตรวจ deployment และเงื่อนไขปัจจุบัน ควรระงับการสื่อสารที่คลาดเคลื่อนและให้ฝ่ายกฎหมายกำหนดคำอธิบายที่ตรงผลิตภัณฑ์
- **ข้อเสนอ:** กำหนดสถานะเงิน/พอยต์ available vs pending/held ให้ชัด, idempotency ทุกธุรกรรม, ป้องกัน race, ledger reconciliation รายวัน, ธุรกรรมย้อนได้พร้อมเหตุผล/ผู้อนุมัติ, แยกสิทธิ์ผู้สร้างและผู้อนุมัติรายการเสี่ยง, แสดงอัตรา/ค่าธรรมเนียม/ยอดสุทธิ/เวลาประมาณการ และ SLA ข้อพิพาท ทดสอบ timeout และ webhook ซ้ำพร้อมกัน
- ประวัติบัญชีมี pagination (`src/app/account/history/historyview.tsx`) แต่บางหน้าจำกัดข้อมูลล่าสุด เช่น ถอน 100 รายการและฝาก 20 รายการ ควรทดสอบตัวกรองช่วงเวลาและ completeness แยกจาก ledger ไม่สรุปว่าประวัติทั้งหมดสูญหาย

### G. ผู้ใช้และความปลอดภัย — วิกฤต

- **พบข้อกำหนดไม่ตรงกัน:** เงื่อนไขบอกอายุ 20 ปีขึ้นไป (`src/app/legal/legalview.tsx`) แต่ `tcg_game_guard` ใน migration ใช้ 18 ปี และการตรวจฐานข้อมูลที่เชื่อมต่อก่อนหน้าก็แสดง guard 18 ปี ควรกำหนดอายุโดยผู้เชี่ยวชาญกฎหมายแล้วบังคับที่ server ให้สอดคล้องทุกเส้นทาง รวมถึงตรวจวิธีพิสูจน์อายุ ไม่ใช่เพียงช่องกรอกอายุ
- ตรวจยืนยันระบบ MFA/2FA, reset session, staff RBAC, การยืนยันการเปลี่ยนบัญชีธนาคารและรายการเสี่ยง, rate limiting, RLS/privilege, secure storage, log การเข้าถึงข้อมูลส่วนตัว, การสำรองและทดลองกู้คืน; จากการค้น source ครั้งนี้ยังไม่พบระบบ MFA ที่นำเสนอครบ ไม่ควรสรุปว่าผู้ให้บริการไม่มีการตั้งค่า MFA ภายนอก
- จัดทำ threat model และ independent security audit; UKGC ระบุขอบเขต critical systems รวมยอดเงิน RNG สถานะเกมและจุดเชื่อมต่อ ([RTS security](https://www.gamblingcommission.gov.uk/standards/remote-gambling-and-software-technical-standards/4-remote-gambling-and-software-technical-standards-rts-security-requirements))

### H. Responsible play และการคุ้มครองผู้เล่น — วิกฤต

- Rainbet มีหน้า Loss Limit ที่ระบุการบล็อกเดิมพันตามผลขาดทุนย้อนหลัง ([หน้า Rainbet](https://rainbet.com/responsible-gambling/loss-limit)); Stake อธิบาย loss/wager limits และระยะรอก่อนเพิ่มวงเงิน ([Stake](https://help.stake.com/en/articles/8247959-gambling-limits)). ไม่ควรลอกข้อจำกัดของเว็บเดียวแล้วถือว่าเพียงพอ
- PokBet มีข้อความแนะนำใน legal และ daily cap ของระบบบางส่วน แต่การค้นใน source ไม่พบระบบ self-exclusion หรือ loss limit แบบลูกค้าตั้งเองครบวงจร; ยังต้องตรวจ DB/deployment ก่อนสรุปว่าไม่มีทั้งระบบ
- **ข้อเสนอ:** หน้าควบคุมที่เข้าถึงง่าย: จำกัดฝาก/เดิมพัน/ขาดทุนระดับบัญชีทุกเกมรวมหวย, ช่วงพัก, self-exclusion, เตือนเวลาและดูยอดสุทธิ, ปฏิเสธรายการที่เกินขีดจำกัดฝั่ง server แบบ atomic, ลดวงเงินมีผลทันทีและเพิ่มต้องรอตามข้อกำหนดที่ใช้จริง; ผู้ที่ขอหยุดควรหยุดการตลาดและรับความช่วยเหลือได้โดยไม่ถูกชวนกลับมาเล่น
- UKGC RTS 12 ให้ตัวอย่างข้อกำหนดเกี่ยวกับ financial limits และการเพิ่มหลัง cooling-off ([RTS 12](https://www.gamblingcommission.gov.uk/standards/remote-gambling-and-software-technical-standards/rts-12-financial-limits)); ต้องตรวจเวอร์ชันและขอบเขตที่ใช้กับตลาดเป้าหมาย

### I. ระบบเมื่อเน็ตหลุด/ข้อพิพาท — สูงมาก

- เกม stateful อย่าง Blackjack และ Crash มีโค้ดโหลดรอบค้างและเรียก RPC ต่อ (`src/components/games/blackjack-game.tsx`, `crash-game.tsx`) แต่ยังไม่ได้พิสูจน์ครบทุกจุดล้มเหลว
- **ข้อเสนอ:** อธิบายและทดสอบว่าแต่ละขั้นจะ resume, settle, refund หรือให้เจ้าหน้าที่ตรวจอย่างไร; ทดสอบปิดแท็บ, refresh, timeout ก่อน/หลัง commit, หลายแท็บ, server restart, API retry และการเปลี่ยน config; ต้องสืบค้นจาก round ID ได้เสมอ UKGC ยกตัวอย่างนโยบายการคืนทุนและกู้สถานะเกม ([RTS 10](https://www.gamblingcommission.gov.uk/standards/remote-gambling-and-software-technical-standards/rts-10-interrupted-gambling))

### J. Admin / การดำเนินงาน — สูง

- มีหน้าแอดมินจัดการเกม, หวย, อัตรา, เงินฝาก/ถอน, ผู้ใช้และการ์ด และพบ audit logs สำหรับหลายคำสั่ง แต่มิได้ยืนยันว่าครอบคลุมทุก action
- ควรมี versioned configuration + effective time, แสดง preview ผลกระทบ, approvals ตามความเสี่ยง, change history ก่อน/หลัง, เหตุผลบังคับ, alert การจ่ายผิดปกติ/cron ล้มเหลว/ยอดติดลบ และ dashboard reconcile; ห้ามเปลี่ยนเงื่อนไขของรอบที่มีผู้ซื้อแล้วโดยไม่มีนโยบายและ audit

### K. การ์ด เปิดซองและจัดส่ง — สูง

- เป็นจุดต่างจาก Rainbet: คลังการ์ด, ซื้อคืนและจัดส่ง ควรแสดง probability และจำนวนการ์ด/stock จริงที่มีผลต่อการสุ่ม, ราคา snapshot ณ เวลารายการ, เงื่อนไขการรับการ์ดและเลขติดตาม; ทดสอบสุ่มซอง/สต็อกพร้อมกัน, ขายซ้ำ, การ์ดเข้าเกมและจัดส่งชนกัน, คืนเงินเมื่อ fulfillment ทำไม่ได้
- เงื่อนไขการใช้แบรนด์/ภาพ/ข้อมูลการ์ดและความเกี่ยวข้องทางกฎหมายต้องได้รับการตรวจสอบแยก ไม่อาจยืนยันสิทธิ์จาก source อย่างเดียว

### L. Support / ข้อมูลน่าเชื่อถือ — สูง

- Rainbet แสดงทางเข้า Live Support บนหน้าเว็บ; PokBet มีหน้าช่วยเหลือและข้อมูลติดต่อใน legal แต่ยังไม่ได้ทดสอบช่องทางจริง
- แนะนำระบบ ticket อ้างอิง round ID/transaction ID, แจ้งสถานะและระยะตอบ, แผน escalation, นโยบายข้อร้องเรียน/คืนเงิน/ความเป็นส่วนตัวที่ตรงการทำงานจริง และหน้า status ที่สะท้อนบริการจริง

### M. สิ่งที่ไม่ควรรีบเพิ่มเพียงเพื่อให้เหมือน Rainbet

Sportsbook, live dealer, third-party slots, คริปโต, โบนัสและ leaderboard มีต้นทุนใบอนุญาต/พันธมิตร/ความเสี่ยง/ระบบยุติข้อพิพาทสูง และไม่ใช่เงื่อนไขให้เว็บที่มีอยู่ปลอดภัย ควรพิจารณาหลังระบบหลักผ่านเกณฑ์ พร้อมตรวจผู้ให้บริการและเขตอำนาจ หลีกเลี่ยง UI ที่เร่งเดิมพัน ไล่ขาดทุน หรือกระตุ้นผู้เล่นที่พยายามหยุด

## 4. ลำดับข้อเสนอให้ตัดสินใจ

| ระยะ | งาน | ผลลัพธ์ที่ต้องรับก่อนจบ |
|---|---|---|
| P0 ก่อนเปิดใช้งาน | ตรวจใบอนุญาต/ตลาดและข้อมูล legal ที่ขัดกัน; อายุ; เงิน/ledger; งานหวยค้าง; controls ผู้เล่น; ทดสอบสิทธิ์และ backup | นโยบายชัด, ความเสี่ยงวิกฤตปิด, QA ผ่านพร้อมหลักฐาน |
| P1 | กติกาและข้อมูลต่อเกม, consistency ระหว่าง demo/เงินจริง, interrupted play, idempotency และชุดทดสอบแข่งขันพร้อมกัน | ทุกเกมมีเอกสาร rule/config version และ test matrix ที่รันซ้ำได้ |
| P2 | ออกแบบ fairness + independent verifier พร้อม test vectors และ audit; ระบบตั๋ว support และ operational alerts | ผู้เล่นตรวจผลที่รองรับได้และทีมสืบรายการได้ครบ |
| P3 | ปรับ lobby, mobile, ค้นหา, เกมโปรดและหน้าเกมให้สอดคล้องกัน | ทดสอบ usability/accessibility และประสิทธิภาพบนมือถือ |
| ภายหลัง | ประเมิน third-party/live/sports ตามธุรกิจและกฎหมาย | มีการวิเคราะห์ต้นทุน ความเสี่ยงและอนุมัติแยก |

## 5. แผนตรวจจริงก่อนให้คะแนนว่าผ่าน

1. สร้าง inventory จาก route, RPC และ configuration ที่ใช้งานจริง; วัด game-by-game ว่ามี demo, rule, limits, recovery และ settlement ครบหรือไม่
2. ทำ staging ที่แยกผู้ใช้/พอยต์จริงและข้อมูลส่วนบุคคล, fixture ทำซ้ำได้ และตั้ง test accounts
3. ทดสอบทุกเกม: happy path, รอบแพ้/ชนะ/เสมอ, invalid input, min/max, เงินไม่พอ, ปิดเกม, replay, concurrent calls, network failure และกระทบ ledger/vault ถูกต้อง พร้อม SQL/RLS และ browser tests
4. ทดสอบหวยครบทุก tier และช่วงเปลี่ยนงวด รวม race ระหว่าง buy/trigger/settle/claim และ config change
5. ทดสอบเงิน/สลิป/withdraw/TrueMoney ด้วย provider sandbox หรือ fixtures, reconciliation และ restore backup; ห้ามใช้บัญชีผู้ใช้จริงเป็น fixture โดยไม่ควบคุมการย้อนข้อมูล
6. ตรวจมือถือ 320/375/390/768px, desktop, การอ่านภาษาไทย/อังกฤษ, keyboard/screen reader, zoom และ reduced motion โดยเก็บ screenshots ก่อน/หลัง
7. ให้ผู้เชี่ยวชาญกฎหมายและผู้ตรวจอิสระประเมิน RNG, security, อายุ, AML/KYC และกฎของตลาดเป้าหมาย ผลจาก source review อย่างเดียวไม่ใช่ใบรับรอง

**ยังไม่มีการแก้ไขผลิตภัณฑ์หรือฐานข้อมูลในรอบการจัดทำรายงานนี้**
