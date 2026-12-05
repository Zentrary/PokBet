"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Route-level error boundary. Catches render errors in any page so the site never flashes the
 * raw Next.js white error screen — the failure is described, the user can retry or go home.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-7xl flex-col justify-center px-4 py-16 sm:px-6 lg:pl-16">
      <div className="max-w-xl">
        <div className="eyebrow">ERROR · TRY AGAIN</div>
        <div
          className="mt-4 font-display text-[3.4rem] font-extrabold leading-none text-transparent sm:text-[5rem]"
          style={{ WebkitTextStroke: "2px rgba(224, 168, 46, 0.45)" }}
        >
          ผิดพลาด
        </div>
        <h1 className="mt-6 font-display text-2xl font-bold leading-snug text-[#f4ecda] sm:text-3xl">
          เกิดข้อผิดพลาดชั่วคราว
        </h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[#a79b84]">
          ระบบมีปัญหาชั่วคราว — ลองใหม่อีกครั้ง
          {error?.digest ? ` (รหัสอ้างอิง: ${error.digest})` : ""}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-11 items-center justify-center rounded-[10px] bg-[#e0a82e] px-6 text-sm font-bold text-[#1a1408] shadow-[3px_3px_0_rgba(0,0,0,0.45)] transition hover:bg-[#edbb4a]"
          >
            ลองอีกครั้ง
          </button>
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-[10px] border border-[rgba(234,217,176,0.28)] px-6 text-sm font-semibold text-[#f4ecda] transition hover:bg-white/[0.06]"
          >
            กลับหน้าแรก
          </Link>
        </div>
      </div>
    </div>
  );
}
