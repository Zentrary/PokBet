"use client";
import { useI18n } from "@/lib/i18n";
import { Card } from "@/components/ui";

const sections = [
  {
    h: ["1. ลักษณะของบริการ", "1. Nature of the service"],
    th: "TCGBet เป็นเว็บเปิดซองการ์ด Pokémon TCG ด้วยระบบพอยต์ การ์ดมาจากแค็ตตาล็อกจริง ผู้ใช้เลือกเก็บ ขายคืนเป็นพอยต์ หรือขอรับการ์ดจริงได้ตามเงื่อนไข",
    en: "TCGBet is an online Pokémon TCG pack-opening site run on points. Cards come from the public catalog; you may keep them, sell them back for points, or request shipping.",
  },
  {
    h: ["2. บัญชีและอายุผู้ใช้", "2. Accounts and eligibility"],
    th: "ผู้ใช้ต้องอายุ 20 ปีขึ้นไป ให้ข้อมูลถูกต้อง และดูแลรหัสผ่านเอง บัญชีเดียวต่อคน ถ้าสร้างซ้ำเพื่อเลี่ยงข้อจำกัดถือว่าผิดเงื่อนไข",
    en: "Users must be 20 or older, provide accurate details and keep their password safe. One account per person; duplicates to bypass limits break these terms.",
  },
  {
    h: ["3. พอยต์และการเติมเงิน", "3. Points and top-ups"],
    th: "พอยต์ไม่หมดอายุ โอนไม่ได้ และแลกเป็นเงินสดไม่ได้ เติมผ่าน PromptPay ตรวจสลิปโดยแอดมิน สลิปซ้ำ ยอดไม่ตรง หรือสลิปปลอมจะถูกปฏิเสธและอาจถูกระงับบัญชี",
    en: "Points never expire, can't be transferred or cashed out. Top-ups go through PromptPay and are checked from slips by staff. Duplicate, mismatched or forged slips are rejected; fraud may get the account suspended.",
  },
  {
    h: ["4. การเปิดซองและความโปร่งใส", "4. Pack openings and fairness"],
    th: "ผลเปิดซองตัดสินบนเซิร์ฟเวอร์ด้วย seed ที่บันทึกไว้ทุกครั้ง อัตราดรอปแสดงบนหน้ารายละเอียดซอง เราไม่แก้ผลย้อนหลัง แต่อาจปรับอัตราดรอปในอนาคต โดยมีผลกับการเปิดครั้งถัดไปเท่านั้น",
    en: "Opens are decided server-side with a stored seed. Drop rates are shown on the pack page. Past results are never changed; future rates may be adjusted and only affect later opens.",
  },
  {
    h: ["5. การขายคืนและการจัดส่ง", "5. Buyback and shipping"],
    th: "ราคาขายคืนแสดงบนการ์ดแต่ละใบ ต่างกันตามความหายาก การขอรับการ์ดจริงมีค่าส่งเป็นพอยต์ และต้องมีที่อยู่ในไทย ระยะเวลาขึ้นอยู่กับขนส่ง",
    en: "Buyback is shown per card and varies by rarity. Shipping needs a valid Thai address and a points fee; delivery time depends on the carrier.",
  },
  {
    h: ["6. การเล่นอย่างมีความรับผิดชอบ", "6. Responsible play"],
    th: "เป็นสินค้าสะสมเพื่อความบันเทิง ไม่ใช่การลงทุนหรือการพนัน ตั้งงบประมาณและหยุดเมื่อเกินพอดี ติดต่อทีมงานได้ตลอด",
    en: "This is an entertainment collectible, not an investment or gambling. Set a budget and stop when it stops being fun. Support is always available.",
  },
  {
    h: ["7. การเปลี่ยนแปลงข้อกำหนด", "7. Changes to these terms"],
    th: "เราอาจปรับปรุงข้อกำหนดและจะแจ้งผ่านหน้าเว็บ การใช้ต่อหลังเปลี่ยนแปลงถือว่ายอมรับ",
    en: "We may update these terms and will post changes on the site. Continued use means you accept them.",
  },
];

export function LegalView() {
  const { lang } = useI18n();
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-extrabold">{lang === "th" ? "ข้อกำหนดและนโยบาย" : "Terms & policies"}</h1>
      <p className="mt-1 text-xs text-white/40">
        {lang === "th" ? "อัปเดตล่าสุด: 28 พฤศจิกายน 2026" : "Last updated: 28 November 2026"}
      </p>

      <div className="mt-6 space-y-3">
        {sections.map((s, i) => (
          <Card key={i} className="p-5">
            <h2 className="text-sm font-semibold text-white/85">{lang === "th" ? s.h[0] : s.h[1]}</h2>
            <p className="mt-2 text-xs leading-relaxed text-white/50">{lang === "th" ? s.th : s.en}</p>
          </Card>
        ))}
      </div>

      <Card className="mt-6 p-5">
        <h2 className="text-sm font-semibold">{lang === "th" ? "ติดต่อเรา" : "Contact"}</h2>
        <p className="mt-1 text-xs text-white/50">
          {lang === "th"
            ? "อีเมล support@tcg.bet · ทีมงานตอบทุกวันทำการ 10:00–19:00 (เวลาไทย) ข้อพิพาทจะได้รับการตรวจสอบจาก audit log ภายใน 7 วันทำการ"
            : "support@tcg.bet · Support replies 10:00–19:00 ICT on business days. Disputes are investigated using the audit log within 7 business days."}
        </p>
      </Card>
    </div>
  );
}
