"use client";
import { useEffect, useState } from "react";
import { ChevronDown, CreditCard, HelpCircle, Mail, Package, ShieldCheck, Send, MessageCircle } from "lucide-react";
import { FacebookIcon, InstagramIcon, TikTokIcon } from "@/components/social-icons";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/providers";
import { Card, Button, Input, Select } from "@/components/ui";

const faq = [
  {
    q: ["TCGBet คืออะไร", "What is TCGBet?"],
    a: [
      "เว็บเปิดซองการ์ด Pokémon TCG ใช้การ์ดจริงตั้งแต่ชุดปี 1999 ถึงชุดล่าสุด การ์ดที่เปิดได้เข้าคลังทันที เก็บไว้ ขายคืนเป็นพอยต์ หรือขอรับการ์ดจริงก็ได้",
      "An online Pokémon TCG pack-opening site. Cards come from the real catalog (1999 → today) and land in your vault instantly — keep them, sell them back for points, or request shipping.",
    ],
  },
  {
    q: ["พอยต์ใช้อะไรได้บ้าง", "What are points used for?"],
    a: [
      "เปิดซองได้ทุกซอง ไม่มีวันหมดอายุ เติมผ่าน PromptPay หรือ TrueMoney Angpao",
      "Points open any pack and never expire. Top up via PromptPay or TrueMoney Angpao.",
    ],
  },
  {
    q: ["เติมเงินยังไง ใช้เวลานานไหม", "How do top-ups work?"],
    a: [
      "ไปที่ กระเป๋าพอยต์ → เติมพอยต์ เลือก PromptPay เพื่อสแกน QR แนบสลิป หรือ TrueMoney Angpao เพื่อวางลิงก์ซอง ถ้าขึ้น “รอตรวจสอบ” อย่าส่งซ้ำ",
      "Wallet → Top up. PromptPay: scan the QR and upload a slip. TrueMoney Angpao: paste a voucher link. If it says “Needs review”, don't resubmit.",
    ],
  },
  {
    q: ["ขายคืนการ์ดได้เท่าไหร่", "What is the buyback value?"],
    a: [
      "ราคาขายคืนคิดตามระดับความหายาก แสดงบนการ์ดทุกใบก่อนขาย พอยต์เข้าทันที",
      "Buyback depends on rarity and is shown on every card before you sell. Points credit instantly.",
    ],
  },
  {
    q: ["ขอรับการ์ดจริงต้องทำยังไง", "How do I get physical cards?"],
    a: [
      "คลังการ์ด → เลือกการ์ด → ขอรับการ์ดจริง กรอกที่อยู่ จ่ายค่าส่งเป็นพอยต์ แล้วติดตามพัสดุในหน้าคำขอจัดส่ง",
      "My Vault → select cards → Request shipping. Fill in your address, pay the fee in points, then track it under Shipping.",
    ],
  },
  {
    q: ["ผลการเปิดซองตรวจสอบย้อนหลังได้ไหม", "Are pulls auditable?"],
    a: [
      "ได้ ทุกซองสุ่มบนเซิร์ฟเวอร์และบันทึกseed พร้อม audit log ที่แก้ไม่ได้",
      "Yes. Every open is rolled server-side with a stored seed and an immutable audit log.",
    ],
  },
];

export function HelpView() {
  const { lang } = useI18n();
  const [open, setOpen] = useState(0);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="eyebrow">HELP</div>
          <h1 className="mt-3 font-display text-3xl font-extrabold leading-tight">{lang === "th" ? "ศูนย์ช่วยเหลือ" : "Help center"}</h1>
        </div>
        <HelpCircle className="h-8 w-8 text-gold/70" aria-hidden />
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-[1.5fr_1fr_1fr]">
        {[
          { icon: CreditCard, t: ["เติมเงิน", "Top-up"], d: ["PromptPay / TrueMoney", "PromptPay / TrueMoney"] },
          { icon: Package, t: ["เปิดซอง", "Open packs"], d: ["1 / 5 / 10 ซอง", "1 / 5 / 10 packs"] },
          { icon: ShieldCheck, t: ["ความปลอดภัย", "Fairness"], d: ["เซิร์ฟเวอร์เป็นผู้สุ่ม", "Server-authoritative"] },
        ].map((c, i) => (
          <Card key={i} className="p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-gold">
                <c.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold">{lang === "th" ? c.t[0] : c.t[1]}</div>
                <div className="mt-0.5 text-[12px] text-white/40">{lang === "th" ? c.d[0] : c.d[1]}</div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-8 space-y-2">
        {faq.map((f, i) => (
          <Card key={i} className="overflow-hidden">
            <button onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left">
              <span className="text-sm font-medium">{lang === "th" ? f.q[0] : f.q[1]}</span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-white/40 transition ${open === i ? "rotate-180" : ""}`} />
            </button>
            {open === i && (
              <div className="border-t border-white/8 px-4 py-3 text-xs leading-relaxed text-white/55">
                {lang === "th" ? f.a[0] : f.a[1]}
              </div>
            )}
          </Card>
        ))}
      </div>

      <ContactCard lang={lang} />
      <SupportForm lang={lang} />
    </div>
  );
}

function SupportForm({ lang }: { lang: "th" | "en" }) {
  const { push } = useToast();
  const th = lang === "th";
  const [category, setCategory] = useState("other");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [loading, setLoading] = useState(false);
  const [lastSentAt, setLastSentAt] = useState<number>(0);

  const submit = async () => {
    if (loading) return;
    // client-side cooldown (extra layer, server also enforces 3/15min)
    if (Date.now() - lastSentAt < 15000) {
      push(th ? "ส่งเร็วเกินไป กรุณารอ 15 วินาที" : "Too fast, wait 15 seconds", "error");
      return;
    }
    if (honeypot) {
      push(th ? "ส่งข้อความสำเร็จ" : "Message sent", "success");
      setSubject(""); setMessage("");
      return;
    }
    if (subject.trim().length < 5 || subject.trim().length > 100) {
      push(th ? "หัวข้อต้อง 5–100 ตัวอักษร" : "Subject must be 5–100 characters", "error");
      return;
    }
    if (message.trim().length < 10 || message.trim().length > 2000) {
      push(th ? "เนื้อหาต้อง 10–2000 ตัวอักษร" : "Message must be 10–2000 characters", "error");
      return;
    }
    setLoading(true);
    const { error } = await supabase.rpc("tcg_create_support_ticket", {
      p_category: category,
      p_subject: subject.trim(),
      p_message: message.trim(),
      p_honeypot: honeypot,
    });
    setLoading(false);
    if (error) {
      const msg = error.message || "";
      if (msg.includes("RATE_LIMITED") || msg.includes("42900")) {
        push(th ? "ส่งบ่อยเกินไป — ลองใหม่ใน 15 นาที" : "Rate limited — try again in 15 minutes", "error");
      } else if (msg.includes("INVALID_SUBJECT")) {
        push(th ? "หัวข้อไม่ถูกต้อง" : "Invalid subject", "error");
      } else if (msg.includes("INVALID_MESSAGE")) {
        push(th ? "เนื้อหาไม่ถูกต้อง" : "Invalid message", "error");
      } else if (msg.includes("INVALID_CATEGORY")) {
        push(th ? "หมวดหมู่ไม่ถูกต้อง" : "Invalid category", "error");
      } else {
        push(msg, "error");
      }
      return;
    }
    push(th ? "ส่งข้อความแล้ว ทีมงานจะติดต่อกลับทางอีเมลหรือ Discord" : "Message sent — we'll reply via email or Discord", "success");
    setSubject(""); setMessage(""); setHoneypot("");
    setLastSentAt(Date.now());
  };

  return (
    <Card className="mt-6 p-5">
      <div className="flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#33ff88]/15 text-[#33ff88]"><MessageCircle className="h-5 w-5" /></div>
        <div>
          <div className="text-sm font-bold">{th ? "ส่งข้อความถึงแอดมิน" : "Contact admin"}</div>
          <div className="text-xs text-white/40">{th ? "แจ้งปัญหา / ข้อเสนอแนะ — ตอบกลับทางอีเมล และเด้งเข้า Discord แอดมิน" : "Report a problem — replies via email, also pushed to admin Discord"}</div>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-white/60">{th ? "หมวดหมู่" : "Category"}</label>
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="bug">{th ? "พบบั๊ก / ปัญหาเว็บ" : "Bug / site issue"}</option>
            <option value="payment">{th ? "เติมเงิน / ถอนเงิน" : "Payment"}</option>
            <option value="shipping">{th ? "จัดส่งการ์ด" : "Shipping"}</option>
            <option value="account">{th ? "บัญชี / ล็อกอิน" : "Account"}</option>
            <option value="other">{th ? "อื่นๆ" : "Other"}</option>
          </Select>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-white/60">{th ? "หัวข้อ" : "Subject"}</label>
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={th ? "สรุปสั้นๆ 5–100 อักษร" : "Short summary 5–100 chars"} maxLength={100} />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-white/60">{th ? "รายละเอียด" : "Message"}</label>
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder={th ? "อธิบายปัญหา 10–2000 อักษร รวมถึงหน้าหรือเวลาที่เจอ" : "Describe the issue 10–2000 chars, include page or time"} maxLength={2000} rows={4} className="w-full rounded-xl border border-white/10 bg-[#1e2026] px-3 py-2.5 text-sm text-white placeholder:text-white/35 outline-none focus:border-[#33ff88]/50 focus:ring-2 focus:ring-[#33ff88]/20" />
          <div className="mt-1 text-right text-[11px] text-white/25">{message.length}/2000</div>
        </div>
        {/* honeypot — hidden from real users */}
        <input type="text" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 opacity-0" placeholder="leave empty" />
        <Button onClick={submit} loading={loading} className="w-full">
          <Send className="h-4 w-4" /> {th ? "ส่งข้อความ" : "Send message"}
        </Button>
        <p className="text-center text-[11px] leading-relaxed text-white/25">{th ? "ป้องกันสแปม: ส่งได้ 3 ครั้งต่อ 15 นาที · ข้อความจะเข้า Discord แอดมินอัตโนมัติเมื่อตั้งค่า webhook ประเภท \"ข้อความซัพพอร์ตใหม่\" ไว้" : "Anti-spam: 3 per 15 min · Delivered to Discord when \"New support message\" webhook is enabled"}</p>
      </div>
    </Card>
  );
}

function ContactCard({ lang }: { lang: "th" | "en" }) {
  const [contacts, setContacts] = useState<{ key: string; label: string; url: string }[]>([]);
  useEffect(() => {
    void supabase
      .from("tcg_settings")
      .select("key,value")
      .in("key", ["contact_facebook", "contact_tiktok", "contact_instagram", "contact_email", "support_contact"])
      .then(({ data }) => {
        const map = new Map((data ?? []).map((r) => [r.key, String(r.value).replace(/^"|"$/g, "").trim()]));
        const list = [
          { key: "facebook", label: "Facebook", url: map.get("contact_facebook") ?? "" },
          { key: "tiktok", label: "TikTok", url: map.get("contact_tiktok") ?? "" },
          { key: "instagram", label: "Instagram", url: map.get("contact_instagram") ?? "" },
          { key: "email", label: "Email", url: map.get("contact_email") ?? "" },
        ].filter((c) => c.url);
        setContacts(list);
      });
  }, []);

  const Icon = (key: string) =>
    key === "facebook" ? FacebookIcon : key === "instagram" ? InstagramIcon : key === "tiktok" ? TikTokIcon : Mail;

  return (
    <Card className="mt-6 p-5 text-center">
      <div className="text-sm font-semibold">{lang === "th" ? "ยังมีคำถามอยู่?" : "Still stuck?"}</div>
      <p className="mt-1 text-xs text-white/45">
        {lang === "th" ? "ทักสอบถามทีมงานได้ผ่านช่องทางด้านล่าง (ตอบในเวลาทำการ)" : "Reach us on any channel below — we reply in business hours."}
      </p>
      {contacts.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {contacts.map((c) => {
            const I = Icon(c.key);
            const href = c.key === "email" ? `mailto:${c.url}` : c.url.startsWith("http") ? c.url : c.url.startsWith("@") ? `https://www.tiktok.com/${c.key === "tiktok" ? c.url : ""}` : `https://${c.url}`;
            return (
              <a
                key={c.key}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/70 transition hover:border-white/25 hover:text-white"
              >
                <I className="h-3.5 w-3.5" /> {c.label}
              </a>
            );
          })}
        </div>
      ) : (
        <p className="mt-1 text-xs text-white/45">
          {lang === "th" ? "Email support@tcg.bet" : "Email support@tcg.bet"}
        </p>
      )}
    </Card>
  );
}
