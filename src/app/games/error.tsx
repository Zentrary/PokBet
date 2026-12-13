"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Error boundary for every game route.
 *
 * A board that throws (a chunk that 404s after a redeploy, a provider that is down, a bad read)
 * used to take the whole page with it, which a player reads as "this game does not load". Catching
 * it here keeps the shell and offers the two things that actually help: retry in place, or reload
 * the document when the failure was a stale chunk.
 */
export default function GamesError({
  error,
  reset,
}: {
  error: Error & { digest?: string; name?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const staleChunk = /chunk|loading chunk|dynamically imported|importing a module/i.test(
    `${error?.name ?? ""} ${error?.message ?? ""}`,
  );

  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-xl flex-col justify-center px-4 py-14">
      <div className="text-[12px] font-semibold uppercase tracking-[0.2em] text-[#ff7a8a]">
        เกมนี้โหลดไม่สำเร็จ
      </div>
      <h1 className="mt-3 font-display text-2xl font-extrabold leading-snug text-white sm:text-3xl">
        เปิดเกมไม่ขึ้น
      </h1>
      <p className="mt-2 text-sm leading-6 text-white/55">
        {staleChunk
          ? "หน้านี้ค้างอยู่ในเวอร์ชันเก่าหลังอัปเดตระบบ โหลดหน้าใหม่แล้วลองอีกครั้ง"
          : "ระบบมีปัญหาชั่วคราว ลองอีกครั้งได้เลย พอยต์ของคุณไม่หาย"}
        {error?.digest ? ` (รหัสอ้างอิง: ${error.digest})` : ""}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex h-11 items-center justify-center rounded-[10px] bg-[#33ff88] px-6 text-sm font-bold text-[#0a1a12] shadow-[3px_3px_0_rgba(0,0,0,0.45)] transition hover:bg-[#34f089]"
        >
          ลองอีกครั้ง
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex h-11 items-center justify-center rounded-[10px] border border-[rgba(255,255,255,0.28)] px-6 text-sm font-semibold text-white transition hover:bg-white/[0.06]"
        >
          โหลดหน้าใหม่
        </button>
        <Link
          href="/games"
          className="inline-flex h-11 items-center justify-center rounded-[10px] border border-[rgba(255,255,255,0.14)] px-6 text-sm font-semibold text-white/70 transition hover:bg-white/[0.06]"
        >
          กลับไปหน้ารวมเกม
        </Link>
        <Link
          href="/status"
          className="inline-flex h-11 items-center justify-center text-sm font-semibold text-[#8ff3bd] underline underline-offset-4 transition hover:text-[#33ff88]"
        >
          ดูสถานะระบบ
        </Link>
      </div>
    </div>
  );
}
