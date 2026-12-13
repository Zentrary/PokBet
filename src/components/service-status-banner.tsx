"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

/**
 * Says out loud that the outage is ours, not the player's.
 *
 * While the database was down, every page failed in its own dialect: the lootbox looked empty,
 * sign-in blamed the password, games warned about defaults. Nobody could tell whether their account
 * was broken. One strip at the top of the shell answers that in a sentence — and it disappears by
 * itself the moment the probe succeeds again.
 */
const RECHECK_MS = 60_000;
const PROBE_TIMEOUT_MS = 6_000;

export function ServiceStatusBanner() {
  const { lang } = useI18n();
  const th = lang === "th";
  const [down, setDown] = useState(false);

  useEffect(() => {
    let alive = true;
    let controller: AbortController | undefined;

    const check = () => {
      controller?.abort();
      controller = new AbortController();
      const cutoff = setTimeout(() => controller?.abort(), PROBE_TIMEOUT_MS);
      void fetch("/api/health", { cache: "no-store", signal: controller.signal })
        .then((res) => res.json() as Promise<{ ok?: boolean }>)
        // A probe that cannot answer is not proof of an outage; keep the previous verdict.
        .then((data) => {
          if (alive && typeof data?.ok === "boolean") setDown(!data.ok);
        })
        .catch(() => {})
        .finally(() => clearTimeout(cutoff));
    };

    check();
    const timer = setInterval(check, RECHECK_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      controller?.abort();
    };
  }, []);

  if (!down) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 bg-[#c0273a] px-4 py-2 text-center text-[12px] font-semibold text-white"
    >
      <span>
        {th
          ? "ระบบฐานข้อมูลไม่ตอบสนองชั่วคราว ทีมงานกำลังกู้คืน"
          : "The database is not answering. We are bringing it back."}
      </span>
      <Link href="/status" className="underline underline-offset-2">
        {th ? "ดูสถานะระบบ" : "System status"}
      </Link>
    </div>
  );
}
