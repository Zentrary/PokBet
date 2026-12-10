"use client";

import Link from "next/link";
import { ArrowLeft, BadgeCheck, Dices, Layers, ShieldCheck } from "lucide-react";
import { SiteBrand } from "@/components/site-brand";
import { useI18n } from "@/lib/i18n";

/**
 * Shared frame for /login and /register.
 *
 * Same split-screen rhythm as the big international operators: an ambient, branded panel on the
 * left and one focused card on the right. On phones the left panel disappears and the form becomes
 * the whole page, so nothing important is pushed below the fold.
 */
export function AuthShell({
  title,
  subtitle,
  footnote,
  children,
}: {
  title: string;
  subtitle?: string;
  footnote?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { lang } = useI18n();
  const th = lang === "th";

  return (
    <div className="bc-auth-bg">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 py-8 sm:py-12 lg:min-h-[calc(100dvh-56px)] lg:grid-cols-[minmax(0,1fr)_430px] lg:gap-14 lg:px-6 lg:py-14">
        {/* brand / benefits panel */}
        <div className="hidden lg:block">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-white/35 transition hover:text-white/70">
            <ArrowLeft className="h-3.5 w-3.5" /> {th ? "กลับหน้าหลัก" : "Back to home"}
          </Link>
          <div className="mt-6">
            <SiteBrand className="justify-start" />
          </div>
          <h2 className="mt-6 max-w-[420px] font-display text-[38px] font-black leading-[1.06] tracking-tight text-white">
            {th ? (
              <>
                ฉีกซองทุกวัน
                <br />
                <span className="text-[#33ff88]">เก็บการ์ด</span>ที่ใช่
              </>
            ) : (
              <>
                Rip a pack a day.
                <br />
                <span className="text-[#33ff88]">Keep</span> what you love.
              </>
            )}
          </h2>
          <p className="mt-3 max-w-[380px] text-sm leading-relaxed text-white/50">
            {th
              ? "ซองการ์ดออนไลน์ที่ตรวจสอบได้ทุกล็อต ระบบกระเป๋า พอยต์ และคลังสะสมครบในที่เดียว"
              : "Provably logged packs, one wallet, and a vault for every card you pull."}
          </p>

          <div className="mt-7 grid max-w-[420px] gap-2.5">
            <div className="bc-auth-benefit">
              <ShieldCheck className="h-4 w-4 text-[#33ff88]" />
              <div>
                <div className="text-[13px] font-semibold text-white">{th ? "สุ่มบนเซิร์ฟเวอร์" : "Server-rolled odds"}</div>
                <div className="text-[11.5px] leading-4 text-white/40">
                  {th ? "ผลทุกซองบันทึกไว้ ตรวจสอบย้อนหลังได้" : "Every pull is logged and auditable"}
                </div>
              </div>
            </div>
            <div className="bc-auth-benefit">
              <Layers className="h-4 w-4 text-[#33ff88]" />
              <div>
                <div className="text-[13px] font-semibold text-white">{th ? "คลังสะสมอัตโนมัติ" : "Automatic vault"}</div>
                <div className="text-[11.5px] leading-4 text-white/40">
                  {th ? "การ์ดทุกใบเข้าคลังทันที พร้อมมูลค่าขายคืน" : "Cards land in your collection with live buyback values"}
                </div>
              </div>
            </div>
            <div className="bc-auth-benefit">
              <Dices className="h-4 w-4 text-[#33ff88]" />
              <div>
                <div className="text-[13px] font-semibold text-white">{th ? "เกมพอยต์ครบ" : "Points games included"}</div>
                <div className="text-[11.5px] leading-4 text-white/40">
                  {th ? "ไพ่ ล็อตเตอรี่ และมินิเกมในบัญชีเดียว" : "Cards, lottery and minigames on the same balance"}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex items-center gap-2 text-[11.5px] text-white/30">
            <BadgeCheck className="h-3.5 w-3.5" />
            {th ? "สมัครฟรี · ไม่ต้องผูกบัตร · 18+" : "Free to join · no card · 18+"}
          </div>
        </div>

        {/* form card */}
        <div className="mx-auto w-full max-w-[440px]">
          <div className="mb-6 flex flex-col items-center text-center lg:hidden">
            <SiteBrand />
            <h1 className="mt-3 font-display text-2xl font-extrabold text-white">{title}</h1>
            {subtitle && <p className="mt-1 text-xs text-white/40">{subtitle}</p>}
          </div>

          <div className="bc-auth-card p-5 sm:p-7">
            <div className="mb-5 hidden lg:block">
              <h1 className="font-display text-[22px] font-extrabold text-white">{title}</h1>
              {subtitle && <p className="mt-1 text-xs text-white/40">{subtitle}</p>}
            </div>
            {children}
          </div>

          {footnote && <div className="mt-4 text-center text-[12px] leading-relaxed text-white/30">{footnote}</div>}
        </div>
      </div>
    </div>
  );
}
