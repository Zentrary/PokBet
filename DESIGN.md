# PokBet / TCGBet — Design System (ล็อกไว้ก่อนสร้าง component)

> อัปเดตล่าสุด: 2025-12-05 · แหล่งความจริงของสี/ฟอนต์/พื้นผิวทั้งเว็บ
> ค่าในไฟล์นี้ถูก mirror เป็น CSS custom properties ใน `src/app/globals.css` (`@theme`)
> ห้าม hardcode ค่านอก token ใน component ใหม่ — ถ้าต้องการค่าใหม่ ให้เพิ่มที่นี่ก่อน

## ตัวตนผลิตภัณฑ์

**TCGBet คือ "ร้านเปิดซองการ์ดโปเกมอนตอนเที่ยงคืน"** สำหรับนักสะสมไทยวัย 20–35
flow หลักเพียงหนึ่งเดียว: **เลือกซอง → ฉีกซองแบบ 3D → เก็บเข้าคลัง / ขายคืนเป็นพอยต์ / ส่งการ์ดจริงกลับบ้าน**

### คำคุณศัพท์ (Adjective Lock)

`tactile · archival · nocturnal · editorial · precise`

ทุกการตัดสินใจออกแบบต้องสาวกลับมาที่ 5 คำนี้ได้ ฟีลที่ต้องการคืออัลบั้มสะสมการ์ด
วางบนโต๊ะไม้ตอนกลางคืน — ไม่ใช่แดชบอร์ด SaaS พื้นขาวตัวอักษรม่วง

## ฟอนต์ (ชื่อจริง)

| บทบาท | ฟอนต์ | ใช้กับ |
|---|---|---|
| Display (ละติน/ตัวเลข) | **Bricolage Grotesque** 400–800 | พาดหัว EN, ตัวเลขใหญ่, โลโก้ |
| Display (ไทย) | **Kanit** 500/700/800 (+800 italic สำหรับป้ายราคา) | พาดหัวไทยทุกตัว — Bricolage ไม่มีอักษรไทย เบราว์เซอร์จะ fallback ตาม glyph อัตโนมัติ |
| Body | **IBM Plex Sans Thai** 400/500/600/700 | เนื้อความ ตาราง อ่านยาว |
| Mono | **JetBrains Mono** 500/700 | ราคาพอยต์ ตัวเลขใน ledger เวลาประทับ |

สแต็กใน CSS: `--font-display: "Bricolage Grotesque", "Kanit", "IBM Plex Sans Thai", system-ui, sans-serif`

ห้ามใช้ Inter / Roboto / Open Sans เป็นฟอนต์หลัก และห้ามใช้ฟอนต์เดียวทั้งเว็บ

## ขนาดตัวอักษร (fluid)

เว็บใช้ **fluid type ด้วย `clamp()`** (ไม่กระโดดเป็นขั้นตาม breakpoint) — นิยามไว้ใน `globals.css` และ DESIGN ล็อกไว้ดังนี้:

| Class | ค่า | ใช้กับ |
|---|---|---|
| `.text-fluid-display` | `clamp(1.75rem, 1.1rem + 3.4vw, 3rem)` | h1 หน้าหวย |
| `.text-fluid-h2` | `clamp(1.5rem, 1.2rem + 1.6vw, 2.375rem)` | h2 หน้าแรก/ฮับเกม |
| `.text-fluid-caption` | `clamp(0.75rem, 0.73rem + 0.12vw, 0.8125rem)` | caption เล็กที่สุด |
| ขั้นต่ำตัวอักษรทั่วไป | **12px** (`text-xs`) | ตัวอักษรเล็กสุดที่อนุญาต — ห้ามต่ำกว่านี้ |

กฎ: ทุก `clamp()` ต้องผสม rem เสมอ (vw ล้วน zoom ไม่ได้ — WCAG) และ max ≤ 2.5×min

## สี (hex จริง)

| Token | Hex | บทบาท |
|---|---|---|
| `--color-ink` | `#14110D` | พื้นหลังหน้า — ดำอุ่น tint ไปทางน้ำตาล (ห้าม `#000000` / `#ffffff` เพียว) |
| `--color-surface` | `#1E1A16` | การ์ด/แผงหลัก |
| `--color-surface2` | `#2A231B` | แผงเน้น, CTA band |
| `--color-line` | `#3A3226` | เส้นคั่น ledger |
| `--color-hairline` | `rgba(234,217,176,.14)` | ขอบบางอุ่นสำหรับ avatar และรางปุ่มลอย (`border-hairline`) |
| `--color-gold` | `#E0A82E` | สีหลัก — ราคา, ปุ่มหลัก, focus, กรอบแรร์ |
| `--color-flame` | `#FF4A2D` | สีเน้น — LIVE, CTA สำคัญที่สุดเท่านั้น (ใช้เปลืองไม่ได้) |
| `--color-paper` | `#F4ECDA` | ตัวอักษรหลัก — ขาวอุ่นแบบกระดาษอัลบั้ม |
| `--color-muted` | `#A79B84` | ตัวอักษรรอง |

กฎเหล็ก:
- **ห้าม gradient ม่วง–น้ำเงิน / indigo บน hero และห้าม gradient text** (`background-clip: text`) ทุกที่
- Neutral ทุกตัวต้อง tint ไปทางทอง/น้ำตาล ไม่ใช่เทากลางเย็น
- `--color-violet` / `--color-cyan` ใน `@theme` คือ **legacy alias** ระหว่างย้ายระบบ
  (หน้าเก่าที่ยังเรียก `bg-violet` จะได้ทอง `#D99A26` แทนม่วงเดิม) — โค้ดใหม่ห้ามใช้ชื่อนี้
- สีตาม tier การ์ด (จาก DB `tier_color`) ยังใช้ได้ เพราะเป็นข้อมูล ไม่ใช่ palette ของแบรนด์

## รัศมีมุม (ตั้งใจให้ต่างกันตามหน้าที่ ไม่ใช่ 16px ทุกอย่าง)

| องค์ประกอบ | ค่า |
|---|---|
| ปุ่ม / Input / Select | `10px` |
| การ์ดซอง / Card หลัก | `20px` |
| Badge / chip สถานะ | `999px` (pill) |
| Modal | `22px` |

## เงา

- ห้ามเงา soft `0.1 opacity` กระจายทุก element
- Hover การ์ดซอง: hard offset shadow ทอง `6px 6px 0 rgba(224,168,46,.35)` — tactile แบบสติกเกอร์ติดอัลบั้ม
- Modal: เงาลึกเฉพาะ overlay จริงเท่านั้น

## Layout

- Hero: เบ้ซ้าย editorial — text 7/12, ซอง 5/12 เอียงทับจานทอง + ภาพมังกรโผล่หลังซอง สูงเท่าจริง (ห้าม `100vh` จัดกลาง)
- สถิติ: ledger strip แบ่งด้วยเส้นแนวตั้ง ไม่ใช่การ์ด 3 ใบเท่ากัน
- "เปิดซองยังไง": แถวบัญชีเยื้องขั้นบันได (แถว 2/3 เลื่อนขวา) ไม่ใช่ 3 การ์ดเท่ากัน
- กริดซองแนะนำเท่ากันโดยตั้งใจ — เป็น catalog เพื่อเปรียบเทียบราคา/จำนวนใบ การแตกกริดตรงนี้จะทำลายหน้าที่ของมัน
- CTA ท้ายหน้า: เบ้ซ้าย มีภาพซองโผล่ขวา ไม่จัดกลาง

## พื้นผิว & Motion

- Grain กระดาษจาง ๆ (`opacity ~0.035`, SVG noise) เฉพาะ hero/CTA band — หนึ่งชั้นพอ ไม่ซ้อน effect
- Dot grid เฉพาะหลัง hero
- Motion ทำงานเท่านั้น: staggered rise ตอนโหลดหน้า (orchestrated ชุดเดียว), ซอง hero เอียงตาม pointer (สื่อ 3D foil), hover lift + hard shadow (สื่อกดได้)
- ทุก animation ต้องเคารพ `prefers-reduced-motion` (มีกติกาเดิมใน globals.css อยู่แล้ว)

## สิ่งที่ห้าม (AI-slop fingerprint)

Hero จัดกลาง + 3 การ์ดฟีเจอร์เท่ากัน · gradient ม่วง–น้ำเงิน · Inter ฟอนต์เดียว ·
radius เดียวทุกอย่าง · เงา soft ทั่วไป · headline gradient text · พื้น `#000`/`#fff` เพียว ·
ตาราง 3 คอลัมน์กว้างเท่ากันเป๊ะ · animation ตกแต่งที่ไม่สื่อ state
