import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = { title: "ไม่พบซองนี้", robots: { index: false } };
export const dynamic = "force-static";

/** Rendered (with a real 404 status) by the proxy when a pack slug does not exist. */
export default function PackNotFound() {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-7xl flex-col justify-center px-4 py-16 sm:px-6 lg:pl-16">
      <div className="max-w-xl">
        <div className="eyebrow">ERROR · 404</div>
        <div className="mt-4 font-display text-[5.5rem] font-extrabold leading-none text-transparent sm:text-[7rem]" style={{ WebkitTextStroke: "2px rgba(255,255,255,0.16)" }}>
          404
        </div>
        <h1 className="mt-6 font-display text-2xl font-bold leading-snug text-white sm:text-3xl">
          ไม่พบซองนี้
        </h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-white/45">
          ซองนี้อาจถูกย้ายไปขายไม่อยู่แล้ว ลองเลือกซองอื่นจากคลังด้านบน
        </p>
        <Link
          href="/packs"
          className="mt-7 inline-flex h-11 items-center gap-2 rounded-[10px] bg-gold px-6 text-sm font-bold text-[#17150f] transition hover:bg-[#e5c674]"
        >
          <ArrowLeft className="h-4 w-4" /> ดูซองทั้งหมด
        </Link>
      </div>
    </div>
  );
}
