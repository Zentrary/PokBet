"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useI18n } from "@/lib/i18n";
import { useBodyScrollLock } from "@/components/ui";
import type { SlotConfig } from "@/lib/use-slot-wallet";
import { useSlotRealPlayGate } from "@/lib/use-slot-real-play";
type GateWallet = {
  selected: boolean;
  restored: boolean;
  loading: boolean;
  eligible: boolean;
  profile: unknown;
  config: SlotConfig | null;
  balance: number;
  chooseMode: (paid: boolean) => void;
  reload: () => Promise<void>;
};
/** An entry choice, not an in-game account switch. Account eligibility is still checked by the server. */
export function SlotEntryGate({
  wallet,
  title,
}: {
  wallet: GateWallet;
  title: string;
}) {
  const { lang } = useI18n();
  const th = lang === "th";
  // The operator can close points-staked play for every slot at once while the games are still
  // being stabilised. Demo stays open; the real account is refused with an explicit notice.
  const realPlay = useSlotRealPlayGate();
  const realBlocked = !realPlay.loading && !realPlay.allowed;
  const dialog = useRef<HTMLDialogElement>(null);
  const open = !wallet.selected;
  useBodyScrollLock(open);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => e.preventDefault()}
      aria-labelledby="slot-mode-title"
      className="fixed m-auto max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-amber-300/30 bg-[#132a32] p-5 text-white shadow-2xl backdrop:bg-black/80"
    >
      <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-amber-200">
        {title}
      </p>
      <h2 id="slot-mode-title" className="text-xl font-bold">
        {th ? "เลือกบัญชีก่อนเข้าเกม" : "Choose an account before entering"}
      </h2>
      <p className="mt-2 text-sm text-white/65">
        {th
          ? "เลือกโหมดครั้งเดียวก่อนเข้าเกม หากต้องการเปลี่ยนให้กลับไปหน้าเกมแล้วเข้าใหม่"
          : "Choose once for this visit. To change modes, return to the lobby and enter again."}
      </p>
      <div className="mt-5 grid gap-3">
        <button
          type="button"
          disabled={!wallet.restored || wallet.loading}
          onClick={() => wallet.chooseMode(false)}
          className="min-h-16 rounded-xl border border-white/25 p-3 text-left font-bold hover:bg-white/10 disabled:opacity-40"
        >
          {th ? "บัญชีทดลอง" : "Demo account"}
          <small className="mt-1 block font-normal text-white/65">
            {th
              ? "เครดิตฟรี · ไม่ใช้ยอดจริง"
              : "Free demo credits · no real balance spent"}
          </small>
        </button>
        <button
          type="button"
          disabled={
            !wallet.restored ||
            wallet.loading ||
            !wallet.eligible ||
            !wallet.config?.enabled ||
            realBlocked
          }
          onClick={() => wallet.chooseMode(true)}
          className="min-h-16 rounded-xl border border-amber-300/50 bg-amber-300/15 p-3 text-left font-bold text-amber-100 hover:bg-amber-300/25 disabled:opacity-40"
        >
          {th ? "บัญชีจริง" : "Site-wallet account"}
          <small className="mt-1 block font-normal">
            {th
              ? `ใช้ยอดกระเป๋าเว็บ ${wallet.balance.toLocaleString()} พอยต์`
              : `Uses your site wallet · ${wallet.balance.toLocaleString()} points`}
          </small>
        </button>
      </div>
      <p role="status" className="mt-3 text-xs leading-relaxed text-white/65">
        {realBlocked
          ? th
            ? "เกมสล็อตยังไม่พร้อมให้เล่นด้วยบัญชีจริงในขณะนี้ — กรุณาใช้บัญชีทดลองไปก่อน"
            : "Slot play with a real account is not ready yet. Please use the demo account for now."
          : wallet.loading || !wallet.restored
          ? th
            ? "กำลังตรวจบัญชี…"
            : "Checking account…"
          : !wallet.profile
            ? th
              ? "เข้าสู่ระบบเพื่อเล่นบัญชีจริง"
              : "Sign in for site-wallet play"
            : !wallet.eligible
              ? th
                ? "บัญชีจริงต้องมีสถานะใช้งานและยืนยันอายุ 18 ปีขึ้นไป"
                : "Site wallet requires an active account and age 18+"
              : !wallet.config
                ? th
                  ? "โหลดการตั้งค่าบัญชีจริงไม่สำเร็จ บัญชีทดลองยังเล่นได้"
                  : "Wallet configuration unavailable. Demo is still available."
                : !wallet.config.enabled
                  ? th
                    ? "ยังไม่เปิดบัญชีจริงสำหรับเกมนี้ บัญชีทดลองยังเล่นได้"
                    : "Site-wallet play is disabled for this game. Demo is still available."
                  : th
                    ? `ตารางจ่าย ${wallet.config.payout_percent}% ของตารางฐาน (ไม่ใช่ RTP) · เดิมพันสูงสุด ${wallet.config.max_stake} · กติกา v${wallet.config.revision}`
                    : `Paytable ${wallet.config.payout_percent}% of base (NOT RTP) · Max ${wallet.config.max_stake} · Rules v${wallet.config.revision}`}
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/games" className="underline">
          {th ? "กลับหน้าเกม" : "Back to games"}
        </Link>
        {!wallet.profile && (
          <Link href="/login" className="underline">
            {th ? "เข้าสู่ระบบ" : "Sign in"}
          </Link>
        )}
        <button
          type="button"
          onClick={() => void wallet.reload()}
          className="rounded-lg border border-white/20 px-3 py-2"
        >
          {th ? "โหลดใหม่" : "Retry loading"}
        </button>
      </div>
    </dialog>
  );
}
