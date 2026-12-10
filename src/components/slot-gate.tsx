"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useSlotsVisible } from "@/lib/slot-visibility";

/**
 * Public gate for every slot route.
 *
 * The whole shelf can be switched off from Admin → Games. Nothing is deleted: the cabinet, its
 * math, art and route stay in the build, and this component simply refuses to mount the game while
 * the switch is off. The games that are not slots (cards, points, loot boxes) are untouched.
 */
export function SlotGate({ children }: { children: React.ReactNode }) {
  const { visible, loading } = useSlotsVisible();
  const { lang } = useI18n();
  const th = lang === "th";

  if (loading) {
    return (
      <main className="mx-auto flex min-h-[60vh] w-full max-w-3xl items-center justify-center px-4 py-16">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-[#33ff88]" />
          <p className="text-sm text-white/40">{th ? "กำลังตรวจสอบสถานะเกม…" : "Checking game status…"}</p>
        </div>
      </main>
    );
  }

  if (!visible) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-16 sm:py-24">
        <div className="rounded-3xl border border-white/10 bg-[#171b22] p-6 text-center sm:p-8">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/5 text-[#f59e0b]">
            <Lock className="h-6 w-6" />
          </span>
          <h1 className="mt-4 font-display text-xl font-extrabold text-white sm:text-2xl">
            {th ? "สล็อตปิดปรับปรุงชั่วคราว" : "Slots are temporarily closed"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-white/50">
            {th
              ? "ทีมงานกำลังปรับปรุงเกมสล็อตทั้งหมด เกมการ์ด เกมพอยต์ และกล่องสุ่มยังเล่นได้ตามปกติ"
              : "We are polishing the slot cabinet. Card games, points games and loot boxes are still open."}
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link
              href="/games"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#33ff88] px-5 text-sm font-bold text-[#0a1a12] hover:bg-[#34f089]"
            >
              {th ? "ดูกระดานเกมอื่น" : "Browse other games"}
            </Link>
            <Link
              href="/help"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 px-5 text-sm font-semibold text-white/70 hover:bg-white/5"
            >
              {th ? "ติดต่อทีมงาน" : "Contact support"}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
