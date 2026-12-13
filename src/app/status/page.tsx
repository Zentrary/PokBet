import { fmtDateTime } from "@/lib/utils";
import { SERVER_READ_TIMEOUT_MS, timeoutSignal } from "@/lib/fetch-timeout";
import type { Metadata } from "next";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "สถานะระบบ" };

type Stats = {
  packs: number;
  cards: number;
  sets: number;
  series: number;
  members: number;
  pulls_today: number;
  last_open_at: string | null;
};

async function getStats(): Promise<{ stats: Stats | null; error: string | null; ms: number }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { stats: null, error: "missing env", ms: 0 };
  const started = Date.now();
  try {
    const res = await fetch(`${url}/rest/v1/rpc/tcg_public_stats`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
      // This page is the one you open *because* something is wrong, so it must answer even when
      // the thing it is polling never does.
      signal: timeoutSignal(SERVER_READ_TIMEOUT_MS),
    });
    if (!res.ok) return { stats: null, error: `HTTP ${res.status}`, ms: Date.now() - started };
    return { stats: (await res.json()) as Stats, error: null, ms: Date.now() - started };
  } catch (e) {
    return { stats: null, error: (e as Error).message, ms: Date.now() - started };
  }
}

async function checkCss(origin: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const html = await fetch(`${origin}/`, {
      cache: "no-store",
      signal: timeoutSignal(SERVER_READ_TIMEOUT_MS),
    }).then((r) => r.text());
    const href = html.match(/\/_next\/static\/[^"']+\.css/)?.[0];
    if (!href) return { ok: false, detail: "ไม่พบไฟล์ CSS ในหน้าแรก" };
    const res = await fetch(`${origin}${href}`, {
      cache: "no-store",
      signal: timeoutSignal(SERVER_READ_TIMEOUT_MS),
    });
    const css = await res.text();
    const bytes = Buffer.byteLength(css, "utf8");
    const hasUtilities = css.includes(".mx-auto{") && css.includes(".grid{");
    return {
      ok: res.ok && hasUtilities && bytes > 20000,
      detail: `${Math.round(bytes / 1024)} KB · utilities ${hasUtilities ? "ครบ" : "ไม่ครบ"}`,
    };
  } catch (e) {
    return { ok: false, detail: (e as Error).message };
  }
}

/**
 * Which build is actually serving traffic.
 *
 * Vercel exposes these as system environment variables, so the page can answer the question the
 * owner asks after every change — "เว็บอัปเดตแล้วหรือยัง" — without opening the dashboard.
 */
function buildInfo(): { sha: string; message: string; env: string; deployedAt: string } {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? "";
  const message = (process.env.VERCEL_GIT_COMMIT_MESSAGE ?? "").split("\n")[0];
  return {
    sha: sha ? sha.slice(0, 7) : "ไม่ทราบ (รันในเครื่อง)",
    message: message || "—",
    env: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    deployedAt: fmtDateTime(new Date().toISOString(), "th-TH"),
  };
}

export default async function StatusPage() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "tcg-bet.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? "https";
  const [{ stats, error, ms }, css] = await Promise.all([getStats(), checkCss(`${proto}://${host}`)]);
  const dbOk = Boolean(stats && stats.cards > 0);
  const rows: [string, string][] = stats
    ? [
        ["ซองที่เปิดขาย", String(stats.packs)],
        ["การ์ดทั้งหมด", stats.cards.toLocaleString("en-US")],
        ["ชุดการ์ด", String(stats.sets)],
        ["ซีรีส์", String(stats.series)],
        ["สมาชิก", String(stats.members)],
        ["การ์ดที่ถูกเปิดวันนี้", String(stats.pulls_today)],
        ["เปิดซองล่าสุด", stats.last_open_at ? fmtDateTime(stats.last_open_at, "th-TH") : "—"],
      ]
    : [];

  const build = buildInfo();
  const checks = [
    { name: "ฐานข้อมูล (Supabase REST)", ok: dbOk, detail: dbOk ? `ตอบสนองใน ${ms} ms` : `เชื่อมต่อไม่ได้ · ${error ?? "unknown"}` },
    { name: "สไตล์ชีต (Tailwind CSS)", ok: css.ok, detail: css.detail },
  ];

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="flex items-center gap-3">
        <span className={`flex h-3 w-3 rounded-[4px] ${dbOk && css.ok ? "bg-emerald-400" : "bg-red-500"}`} />
        <h1 className="font-display text-2xl font-extrabold">สถานะระบบ / System status</h1>
      </div>

      <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="space-y-2">
          {checks.map((c) => (
            <div key={c.name} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-white/60">{c.name}</span>
              <span className={c.ok ? "text-emerald-400" : "text-red-400"}>
                {c.ok ? "ปกติ" : "ผิดปกติ"} · {c.detail}
              </span>
            </div>
          ))}
        </div>

        {rows.length > 0 && (
          <dl className="mt-4 divide-y divide-white/5 border-t border-white/5 pt-2">
            {rows.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between py-2 text-sm">
                <dt className="text-white/45">{k}</dt>
                <dd className="font-medium text-white/85">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-sm">
        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/35">
          เวอร์ชันที่เปิดให้ใช้ตอนนี้
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-mono text-base font-bold text-[#33ff88]">{build.sha}</span>
          <span className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-semibold text-white/60">
            {build.env}
          </span>
        </div>
        <p className="mt-1 text-[13px] leading-6 text-white/55">{build.message}</p>
        <p className="mt-1 text-[11px] text-white/30">ตรวจเมื่อ {build.deployedAt}</p>
      </div>

      <p className="mt-4 text-[12px] leading-relaxed text-white/30">
        ถ้าฐานข้อมูลขึ้นสีแดง = เซิร์ฟเวอร์คุยกับ Supabase ไม่ได้ (ตรวจ env vars บน Vercel หรือสถานะโปรเจกต์ Supabase)
        ถ้า CSS ขึ้นสีแดง = ไฟล์สไตล์ไม่ได้ถูกคอมไพล์ตอน build (ตรวจ next.config.ts / @tailwindcss loader)
      </p>
    </div>
  );
}
