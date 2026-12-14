import { fmtDateTime } from "@/lib/utils";
import { StatusView, type StatusCheck, type StatusRow } from "./status-view";
import { SERVER_READ_TIMEOUT_MS, timeoutSignal } from "@/lib/fetch-timeout";
import type { Metadata } from "next";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "สถานะระบบ · System status" };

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

async function checkCss(origin: string): Promise<{ ok: boolean; detail: string; detailEn: string }> {
  try {
    const html = await fetch(`${origin}/`, {
      cache: "no-store",
      signal: timeoutSignal(SERVER_READ_TIMEOUT_MS),
    }).then((r) => r.text());
    const href = html.match(/\/_next\/static\/[^"']+\.css/)?.[0];
    if (!href) return { ok: false, detail: "ไม่พบไฟล์ CSS ในหน้าแรก", detailEn: "No CSS file found on the homepage" };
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
      detailEn: `${Math.round(bytes / 1024)} KB · utilities ${hasUtilities ? "complete" : "missing"}`,
    };
  } catch (e) {
    return { ok: false, detail: (e as Error).message, detailEn: (e as Error).message };
  }
}

/**
 * Which build is actually serving traffic.
 *
 * Vercel exposes these as system environment variables, so the page can answer the question the
 * owner asks after every change — "เว็บอัปเดตแล้วหรือยัง" — without opening the dashboard.
 */
function buildInfo(): { sha: string; message: string; env: string; deployedAt: string; deployedAtEn: string } {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? "";
  const message = (process.env.VERCEL_GIT_COMMIT_MESSAGE ?? "").split("\n")[0];
  return {
    sha: sha ? sha.slice(0, 7) : "ไม่ทราบ (รันในเครื่อง)",
    message: message || "—",
    env: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    deployedAt: fmtDateTime(new Date().toISOString(), "th-TH"),
    deployedAtEn: fmtDateTime(new Date().toISOString(), "en-GB"),
  };
}

export default async function StatusPage() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "tcg-bet.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? "https";
  const [{ stats, error, ms }, css] = await Promise.all([getStats(), checkCss(`${proto}://${host}`)]);
  const dbOk = Boolean(stats && stats.cards > 0);
  const rows: StatusRow[] = stats
    ? [
        { label: ["ซองที่เปิดขาย", "Packs on sale"], value: String(stats.packs) },
        { label: ["การ์ดทั้งหมด", "Cards"], value: stats.cards.toLocaleString("en-US") },
        { label: ["ชุดการ์ด", "Sets"], value: String(stats.sets) },
        { label: ["ซีรีส์", "Series"], value: String(stats.series) },
        { label: ["สมาชิก", "Members"], value: String(stats.members) },
        { label: ["การ์ดที่ถูกเปิดวันนี้", "Cards pulled today"], value: String(stats.pulls_today) },
        {
          label: ["เปิดซองล่าสุด", "Last pack opened"],
          value: stats.last_open_at ? fmtDateTime(stats.last_open_at, "th-TH") : "—",
        },
      ]
    : [];

  const build = buildInfo();
  const checks: StatusCheck[] = [
    {
      name: ["ฐานข้อมูล (Supabase REST)", "Database (Supabase REST)"],
      ok: dbOk,
      detail: dbOk
        ? [`ตอบสนองใน ${ms} ms`, `Answered in ${ms} ms`]
        : [`เชื่อมต่อไม่ได้ · ${error ?? "unknown"}`, `Unreachable · ${error ?? "unknown"}`],
    },
    {
      name: ["สไตล์ชีต (Tailwind CSS)", "Stylesheet (Tailwind CSS)"],
      ok: css.ok,
      detail: [css.detail, css.detailEn],
    },
  ];

  return <StatusView checks={checks} rows={rows} build={build} healthy={dbOk && css.ok} />;
}
