"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

export type StatusCheck = { name: [string, string]; ok: boolean; detail: [string, string] };
export type StatusRow = { label: [string, string]; value: string };
export type StatusBuild = {
  sha: string;
  message: string;
  env: string;
  deployedAt: string;
  deployedAtEn: string;
};

/**
 * The system-status screen. It used to be Thai-only with English headings mixed in, which is
 * exactly what it looked like. Everything now comes from one dictionary pick, so switching the
 * site language switches this page with it.
 */
export function StatusView({
  checks,
  rows,
  build,
  healthy,
}: {
  checks: StatusCheck[];
  rows: StatusRow[];
  build: StatusBuild;
  healthy: boolean;
}) {
  const { lang } = useI18n();
  const th = lang === "th";
  const pick = (v: [string, string]) => (th ? v[0] : v[1]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="flex items-center gap-3">
        <span className={`flex h-3 w-3 rounded-[4px] ${healthy ? "bg-emerald-400" : "bg-red-500"}`} />
        <h1 className="font-display text-2xl font-extrabold">{th ? "สถานะระบบ" : "System status"}</h1>
        <Link
          href={th ? "/admin" : "/admin"}
          className="ml-auto rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/55 hover:text-white"
        >
          {th ? "หลังบ้าน" : "Backoffice"}
        </Link>
      </div>

      <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="space-y-2">
          {checks.map((c) => (
            <div key={c.name[1]} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-white/60">{pick(c.name)}</span>
              <span className={c.ok ? "text-emerald-400" : "text-red-400"}>
                {c.ok ? (th ? "ปกติ" : "OK") : th ? "ผิดปกติ" : "Failing"} · {pick(c.detail)}
              </span>
            </div>
          ))}
        </div>

        {rows.length > 0 && (
          <dl className="mt-4 divide-y divide-white/5 border-t border-white/5 pt-2">
            {rows.map((r) => (
              <div key={r.label[1]} className="flex items-center justify-between py-2 text-sm">
                <dt className="text-white/45">{pick(r.label)}</dt>
                <dd className="font-medium text-white/85">{r.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-sm">
        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/35">
          {th ? "เวอร์ชันที่เปิดให้ใช้ตอนนี้" : "Serving right now"}
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-mono text-base font-bold text-[#33ff88]">{build.sha}</span>
          <span className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-semibold text-white/60">
            {build.env}
          </span>
        </div>
        <p className="mt-1 text-[13px] leading-6 text-white/55">{build.message}</p>
        <p className="mt-1 text-[11px] text-white/30">
          {th ? "ตรวจเมื่อ" : "Checked"} {th ? build.deployedAt : build.deployedAtEn}
        </p>
      </div>

      <p className="mt-4 text-[12px] leading-relaxed text-white/30">
        {th
          ? "ฐานข้อมูลขึ้นสีแดง = เซิร์ฟเวอร์คุยกับ Supabase ไม่ได้ (ตรวจ env vars บน Vercel หรือสถานะโปรเจกต์) · สไตล์ชีตขึ้นสีแดง = ไฟล์ CSS ไม่ได้ถูกคอมไพล์ตอน build"
          : "A red database line means the server cannot reach Supabase (check the Vercel env vars and the project status). A red stylesheet line means the CSS was not compiled during the build."}
      </p>
    </div>
  );
}
