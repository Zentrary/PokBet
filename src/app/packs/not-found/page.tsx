import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = { title: "ไม่พบซองนี้", robots: { index: false } };
export const dynamic = "force-static";

/** Rendered (with a real 404 status) by the proxy when a pack slug does not exist. */
export default function PackNotFound() {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center px-4 text-center">
      <div className="font-display text-[80px] font-extrabold leading-none text-white/10">404</div>
      <h1 className="mt-2 font-display text-xl font-bold text-white/80">ไม่พบซองนี้</h1>
      <p className="mt-1 text-sm text-white/40">This pack could not be found.</p>
      <Link
        href="/packs"
        className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-[#33ff88] px-5 py-2.5 text-sm font-semibold text-[#0a1a12] shadow-[3px_3px_0_rgba(0,0,0,0.45)] hover:bg-[#34f089]"
      >
        <ArrowLeft className="h-4 w-4" /> ดูซองทั้งหมด / All packs
      </Link>
    </div>
  );
}
