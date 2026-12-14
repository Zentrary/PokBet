"use client";
import { useDeferredEffect } from "@/lib/use-deferred-effect";
import { useCallback, useState } from "react";
import { CheckCircle2, Database, DownloadCloud, Layers, Loader2, RefreshCw, ShieldCheck, TriangleAlert, Wallet, Wand2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/providers";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, Skeleton, Stat } from "@/components/ui";
import { fmt } from "@/lib/utils";

type Job = { id: number; purpose: string; ref: string | null; status: string; err: string | null; created_at: string; processed_at: string | null };
type Counts = { series: number; sets: number; cards: number; imaged: number; packs: number; pool: number; setsPartial: number; setsUnavailable: number };

const QUEUE_LIMIT = 25;

type EconomyCheck = { key: string; label_th: string; label_en: string; value: number; ok: boolean };
type EconomyReport = { checked_at: string; checks: EconomyCheck[]; all_ok: boolean };
type PayClaim = { id: string; status: string | null; amount: number | null; created_at: string | null; completed_at: string | null; error_code: string | null };
type PayStatus = {
  ok: boolean;
  ready: boolean;
  config: {
    endpoint: string;
    baseUrlSet: boolean;
    endpointValid: boolean;
    apiKeySet: boolean;
    fingerprintSecretSet: boolean;
    receiverPhone: string;
    settingsReady: boolean;
  };
  claims: { tableReady: boolean; total: number; recent: PayClaim[] };
  checkedAt: string;
};

function statusTone(status: string) {
  if (status === "done") return "border-emerald-400/30 bg-emerald-500/10 text-emerald-300";
  if (status === "error") return "border-red-400/30 bg-red-500/10 text-red-300";
  if (status === "pending") return "border-amber-300/30 bg-amber-400/10 text-amber-200";
  return "text-white/70";
}

export default function AdminSync() {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<EconomyReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [pay, setPay] = useState<PayStatus | null>(null);
  const [payBusy, setPayBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ count: series }, { count: sets }, { count: cards }, { count: imaged }, { count: packs }, { count: pool }, { data: setStatus }, { data: queue }] =
      await Promise.all([
        supabase.from("tcg_series").select("*", { count: "exact", head: true }),
        supabase.from("tcg_sets").select("*", { count: "exact", head: true }),
        supabase.from("tcg_cards").select("*", { count: "exact", head: true }),
        supabase.from("tcg_cards").select("*", { count: "exact", head: true }).not("image_small", "is", null),
        supabase.from("tcg_packs").select("*", { count: "exact", head: true }),
        supabase.from("tcg_pack_pool").select("*", { count: "exact", head: true }),
        supabase.from("tcg_sets").select("catalogue_status").not("catalogue_status", "is", null),
        supabase.from("tcg_net_queue").select("id,purpose,ref,status,err,created_at,processed_at").order("id", { ascending: false }).limit(QUEUE_LIMIT),
      ]);
    const rows = (setStatus ?? []) as { catalogue_status: string | null }[];
    const statusCount = (value: string) => rows.filter((row) => row.catalogue_status === value).length;
    setCounts({
      series: series ?? 0, sets: sets ?? 0, cards: cards ?? 0, imaged: imaged ?? 0, packs: packs ?? 0, pool: pool ?? 0,
      setsPartial: statusCount("partial"), setsUnavailable: statusCount("unavailable"),
    });
    setJobs((queue as Job[]) ?? []);
    setLoading(false);
  }, []);

  const loadPay = useCallback(async () => {
    setPayBusy(true);
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token ?? "";
    try {
      const res = await fetch("/api/admin/angpao-status", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      });
      const body = (await res.json()) as PayStatus;
      setPay(body);
    } catch {
      setPay(null);
    } finally {
      setPayBusy(false);
    }
  }, []);

  useDeferredEffect(() => load(), [load]);
  useDeferredEffect(() => void loadPay(), [loadPay]);

  /** every pipeline step goes through one staff-guarded RPC (the individual sync
   *  functions are no longer callable by a player account at all) */
  const run = async (label: string, fn: string) => {
    setBusy(fn);
    const { data, error } = await supabase.rpc("tcg_admin_sync", { p_step: fn });
    setBusy(null);
    if (error) {
      push(error.message.replace(/_/g, " "), "error");
      return;
    }
    const result = (data as { result?: unknown } | null)?.result;
    push(`${label}: ${lang === "th" ? "เสร็จแล้ว" : "done"} ${JSON.stringify(result ?? {}).slice(0, 120)}`, "success");
    void load();
  };

  const steps = [
    { key: "pull", label: lang === "th" ? "ดึงผลลัพธ์จากคิว" : "Pull responses", icon: DownloadCloud },
    { key: "series_and_sets", label: lang === "th" ? "ดึงรายชื่อซีรีส์/ชุด" : "Fetch series & sets", icon: Layers },
    { key: "ingest_sets", label: lang === "th" ? "บันทึกชุด + โลโก้" : "Ingest sets & logos", icon: Database },
    { key: "ingest_details", label: lang === "th" ? "บันทึกการ์ด + รูป" : "Ingest cards & art", icon: Database },
    { key: "ingest_rarity", label: lang === "th" ? "อัปเดต rarity" : "Enrich rarity", icon: Wand2 },
    { key: "finalize_cards", label: lang === "th" ? "จัด tier + ราคาขายคืน" : "Finalize tiers & buyback", icon: Wand2 },
    { key: "build_packs", label: lang === "th" ? "สร้างซองจากชุดใหม่" : "Build packs", icon: Layers },
    // Economy pipeline — the same chain the nightly cron runs, step by step for a human.
    { key: "price_queue", label: lang === "th" ? "คิวราคาการ์ด 400 ใบ" : "Queue 400 card prices", icon: DownloadCloud },
    { key: "price_apply", label: lang === "th" ? "รับราคากลับเข้าฐาน" : "Apply price responses", icon: Database },
    { key: "snapshot_prices", label: lang === "th" ? "บันทึกราคาประจำวัน" : "Snapshot prices today", icon: Database },
    { key: "align_tiers", label: lang === "th" ? "จัด tier ตามราคาจริง" : "Align tiers to price", icon: Wand2 },
    { key: "ensure_tiers", label: lang === "th" ? "เติม tier ที่ขาดในซอง" : "Fill missing pack tiers", icon: Wand2 },
    { key: "refresh_chase", label: lang === "th" ? "จัด chase 3 ใบ/ชุด" : "Refresh chase cards", icon: Wand2 },
    { key: "fit_packs", label: lang === "th" ? "รีไพรซ์ + ตั้งสถานะซอง" : "Reprice & set pack status", icon: Layers },
    // Round 55: the price-integrity chain. Quarantine runs first everywhere — a card without a
    // trustworthy market price must be out of every pool before a pack is priced on it.
    { key: "quarantine", label: lang === "th" ? "กักการ์ดราคาไม่น่าเชื่อถือ" : "Quarantine bad prices", icon: Wand2 },
    { key: "fx_refresh", label: lang === "th" ? "ดึงอัตราแลกเปลี่ยนวันนี้" : "Fetch today's FX", icon: DownloadCloud },
    { key: "fx_apply", label: lang === "th" ? "บันทึกอัตราแลกเปลี่ยน" : "Apply FX rates", icon: Database },
    { key: "catalogue_sets", label: lang === "th" ? "รับรายชื่อชุด (รวมญี่ปุ่น)" : "Ingest set list", icon: Layers },
    { key: "catalogue_cards", label: lang === "th" ? "รับการ์ดที่ยังขาด" : "Ingest missing cards", icon: Database },
    { key: "catalogue_packs", label: lang === "th" ? "สร้างซองให้ชุดใหม่" : "Create packs for new sets", icon: Layers },
  ];

  /** One click health check: the standing economy rules, as eight pass/fail numbers. */
  const checkEconomy = async () => {
    setChecking(true);
    const { data, error } = await supabase.rpc("tcg_economy_check");
    setChecking(false);
    if (error) {
      push(error.message.replace(/_/g, " "), "error");
      return;
    }
    setReport(data as EconomyReport);
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="font-display text-2xl font-extrabold">{t("admin.sync")}</h1>
        <Button size="sm" variant="ghost" onClick={() => void load()}><RefreshCw className="h-4 w-4" /> {lang === "th" ? "รีเฟรช" : "Refresh"}</Button>
      </div>

      {!counts ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <Stat label={lang === "th" ? "ซีรีส์" : "Series"} value={fmt(counts.series)} />
          <Stat label={lang === "th" ? "ชุด" : "Sets"} value={fmt(counts.sets)} />
          <Stat label={lang === "th" ? "การ์ด" : "Cards"} value={fmt(counts.cards)} />
          <Stat label={lang === "th" ? "มีรูป" : "With art"} value={`${Math.round((counts.imaged / Math.max(1, counts.cards)) * 100)}%`} hint={fmt(counts.imaged)} accent="text-emerald-400" />
          <Stat label={lang === "th" ? "ซอง" : "Packs"} value={fmt(counts.packs)} />
          <Stat label={lang === "th" ? "พูล" : "Pool rows"} value={fmt(counts.pool)} />
          <Stat
            label={lang === "th" ? "ชุดที่ขาดการ์ด" : "Incomplete sets"}
            value={`${fmt(counts.setsPartial)} / ${fmt(counts.setsUnavailable)}`}
            hint={lang === "th" ? "ขาดบางส่วน / ไม่มีข้อมูล" : "partial / no data"}
            accent={counts.setsUnavailable > 0 ? "text-amber-400" : "text-emerald-400"}
          />
        </div>
      )}

      {/* Equal-height columns: the pipeline card scrolls internally when it has more steps than
          the queue list, so neither panel can push the other one taller. */}
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <Card className="flex h-[420px] min-h-0 flex-col p-5 lg:h-[600px]">
          <div className="flex shrink-0 items-center justify-between gap-3">
            <div className="font-display text-sm font-semibold">{lang === "th" ? "ขั้นตอนซิงก์" : "Sync pipeline"}</div>
            <Badge>{steps.length}</Badge>
          </div>
          <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
            {steps.map((s, idx) => (
              <div key={s.key} className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-black/20 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2 text-xs">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] bg-white/10 text-[11px] text-white/50">{idx + 1}</span>
                  <s.icon className="h-3.5 w-3.5 shrink-0 text-white/40" />
                  <span className="truncate">{s.label}</span>
                </div>
                <Button size="sm" variant="ghost" className="h-8 shrink-0 px-3 text-[12px]" onClick={() => void run(s.label, s.key)} loading={busy === s.key}>
                  Run
                </Button>
              </div>
            ))}
          </div>
          <p className="mt-3 shrink-0 border-t border-white/6 pt-2 text-[12px] leading-relaxed text-white/30">
            {lang === "th"
              ? "ระบบใช้ pg_net ยิง request แบบ async — กดขั้นถัดไปหลังผ่านไป ~5 วินาที ถ้าคิวค้างให้กด “ดึงผลลัพธ์จากคิว” ซ้ำ"
              : "pg_net is async — wait ~5s between steps. If a job stalls, press “Pull responses” again."}
          </p>
        </Card>

        <Card className="flex h-[420px] min-h-0 flex-col p-5 lg:h-[600px]">
          <div className="flex shrink-0 items-center justify-between gap-3">
            <div className="font-display text-sm font-semibold">{lang === "th" ? "คิวคำขอ (ล่าสุด)" : "Request queue"}</div>
            <Badge>{jobs.length}</Badge>
          </div>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5">
            {loading ? (
              <div className="space-y-1.5">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-11" />)}</div>
            ) : jobs.length === 0 ? (
              <div className="flex h-full min-h-32 items-center justify-center text-xs text-white/35">
                {lang === "th" ? "ยังไม่มีงาน" : "No jobs yet"}
              </div>
            ) : (
              <ul className="space-y-1">
                {jobs.map((j) => (
                  <li key={j.id} className="flex items-center gap-2 rounded-lg border border-white/6 bg-black/20 px-2.5 py-2">
                    {j.status === "done" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
                    ) : j.status === "error" ? (
                      <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-red-400/80" />
                    ) : (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-300/70" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-[12px] text-white/65">{j.purpose}</div>
                      <div className="truncate text-[11px] text-white/30">
                        {j.ref ?? "-"} · {new Date(j.created_at).toLocaleTimeString(lang === "th" ? "th-TH" : "en-GB")}
                      </div>
                      {j.err && <div className="truncate text-[11px] text-red-300/70">{j.err}</div>}
                    </div>
                    <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-medium ${statusTone(j.status)}`}>{j.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <Card className="mt-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 font-display text-sm font-semibold">
              <Wallet className="h-4 w-4 text-amber-300/80" /> {lang === "th" ? "ระบบเติมเงิน TrueMoney อั่งเปา" : "TrueMoney Ang Pao top-up"}
            </div>
            <div className="mt-0.5 text-[11px] text-white/35">
              {lang === "th"
                ? "เช็คว่าเซิร์ฟเวอร์ซอง กระเป๋ารับเงิน และตารางเคลมพร้อมจริง ก่อนผู้เล่นจะส่งซองเข้ามา"
                : "Checks the voucher service, the merchant wallet and the claim table before a player sends a voucher."}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {pay && (
              <Badge className={pay.ready ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300" : "border-amber-400/30 bg-amber-500/10 text-amber-200"}>
                {pay.ready ? (lang === "th" ? "พร้อมรับซอง" : "Ready") : lang === "th" ? "ยังไม่พร้อม" : "Not ready"}
              </Badge>
            )}
            <Button size="sm" variant="ghost" onClick={() => void loadPay()} loading={payBusy}>
              <RefreshCw className="h-4 w-4" /> {lang === "th" ? "ตรวจใหม่" : "Re-check"}
            </Button>
          </div>
        </div>

        {!pay ? (
          <p className="mt-3 text-[12px] text-white/30">
            {lang === "th" ? "ยังโหลดสถานะไม่ได้ — กด \"ตรวจใหม่\" อีกครั้ง" : "Status not loaded yet — press re-check."}
          </p>
        ) : !pay.ok ? (
          <p className="mt-3 text-[12px] text-amber-200/80">
            {lang === "th"
              ? "อ่านสถานะไม่ได้ (ต้องเป็นแอดมินหรือสตาฟ และเซิร์ฟเวอร์ต้องมี Supabase key)"
              : "Could not read the status (admin/staff only, and the server needs the Supabase key)."}
          </p>
        ) : (
          <>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {[
                { ok: pay.config.baseUrlSet && pay.config.endpointValid, th: "ที่อยู่เซิร์ฟเวอร์ซอง", en: "Voucher service URL", v: pay.config.endpoint || (lang === "th" ? "ยังไม่ตั้ง" : "not set") },
                { ok: pay.config.apiKeySet, th: "API key ของเซิร์ฟเวอร์ซอง", en: "Service API key", v: pay.config.apiKeySet ? (lang === "th" ? "ตั้งแล้ว" : "set") : lang === "th" ? "ยังไม่ตั้ง" : "not set" },
                { ok: pay.config.settingsReady, th: "เบอร์กระเป๋ารับเงิน", en: "Merchant wallet", v: pay.config.receiverPhone || (lang === "th" ? "ยังไม่ตั้ง" : "not set") },
                { ok: pay.claims.tableReady, th: "ตารางเคลมซอง", en: "Claim table", v: `${fmt(pay.claims.total)} ${lang === "th" ? "รายการ" : "claims"}` },
                { ok: pay.config.fingerprintSecretSet, th: "กุญแจเข้ารหัสซอง (กันเดารหัส)", en: "Voucher fingerprint secret", v: pay.config.fingerprintSecretSet ? (lang === "th" ? "ตั้งแล้ว" : "set") : lang === "th" ? "ยังไม่ตั้ง — ใช้ค่าเริ่มต้น" : "not set — falls back" },
              ].map((row) => (
                <div key={row.en} className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${row.ok ? "border-white/6 bg-black/20" : "border-amber-400/30 bg-amber-500/10"}`}>
                  {row.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400/80" /> : <TriangleAlert className="h-4 w-4 shrink-0 text-amber-300/80" />}
                  <span className="min-w-0 flex-1 truncate text-[12px] text-white/65">{lang === "th" ? row.th : row.en}</span>
                  <span className="shrink-0 truncate font-mono text-[11px] text-white/45">{row.v}</span>
                </div>
              ))}
            </div>

            <div className="mt-3 rounded-lg border border-white/6 bg-black/20 p-3">
              <div className="text-[11px] font-semibold text-white/55">
                {lang === "th" ? "ซองล่าสุด" : "Latest vouchers"}
              </div>
              {pay.claims.recent.length === 0 ? (
                <p className="mt-1 text-[11px] text-white/30">
                  {lang === "th" ? "ยังไม่เคยมีคนส่งซองเข้ามา — ถ้าลูกค้าส่งแล้วยังไม่เห็น แปลว่าปลายทางไม่ถึงเซิร์ฟเวอร์" : "No voucher has been submitted yet — if a player says they sent one, it never reached the server."}
                </p>
              ) : (
                <div className="mt-1.5 space-y-1">
                  {pay.claims.recent.slice(0, 5).map((claim) => (
                    <div key={claim.id} className="flex items-center gap-2 text-[11px]">
                      <span className="w-20 shrink-0 font-mono text-white/35">
                        {claim.created_at ? new Date(claim.created_at).toLocaleString(lang === "th" ? "th-TH" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}
                      </span>
                      <span className={`shrink-0 rounded px-1.5 py-0.5 font-bold ${claim.status === "credited" ? "bg-emerald-500/15 text-emerald-300" : claim.status === "failed" ? "bg-red-500/15 text-red-300" : "bg-amber-500/15 text-amber-200"}`}>
                        {claim.status ?? "unknown"}
                      </span>
                      <span className="font-mono text-white/55">{claim.amount === null ? "—" : `฿${fmt(claim.amount)}`}</span>
                      {claim.error_code && <span className="truncate text-white/30">{claim.error_code}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <p className="mt-2 text-[10px] leading-4 text-white/25">
              {lang === "th"
                ? "ตัวเลขนี้มาจากตัวแปรสภาพแวดล้อมของเซิร์ฟเวอร์โดยตรง จึงเป็นตัวชี้วัดจริงว่าซองที่ผู้เล่นส่งเข้ามาจะถูกเคลมได้หรือไม่"
                : "These come straight from the server environment, so they are the real answer to whether a submitted voucher can be redeemed."}
              {" "}
              {new Date(pay.checkedAt).toLocaleTimeString(lang === "th" ? "th-TH" : "en-GB")}
            </p>
          </>
        )}
      </Card>

      <Card className="mt-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 font-display text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-300/80" /> {lang === "th" ? "ตรวจสุขภาพเศรษฐกิจ" : "Economy health check"}
            </div>
            <div className="mt-0.5 text-[11px] text-white/35">
              {lang === "th" ? "ตรวจกฎที่ต้องเป็นจริงเสมอ 8 ข้อ ใช้เวลาประมาณไม่กี่วินาที" : "Eight invariants that must always hold — takes a few seconds."}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {report && (
              <Badge className={report.all_ok ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300" : "border-red-400/30 bg-red-500/10 text-red-300"}>
                {report.all_ok ? (lang === "th" ? "ผ่านทั้งหมด" : "All checks pass") : `${report.checks.filter((c) => !c.ok).length} ${lang === "th" ? "รายการต้องแก้" : "failing"}`}
              </Badge>
            )}
            <Button size="sm" variant="ghost" onClick={() => void checkEconomy()} loading={checking}>
              <ShieldCheck className="h-4 w-4" /> {lang === "th" ? "ตรวจเลย" : "Run check"}
            </Button>
          </div>
        </div>

        {report ? (
          <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {report.checks.map((c) => (
              <div key={c.key} className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${c.ok ? "border-white/6 bg-black/20" : "border-red-400/30 bg-red-500/10"}`}>
                {c.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400/80" />
                ) : (
                  <TriangleAlert className="h-4 w-4 shrink-0 text-red-400/80" />
                )}
                <span className="min-w-0 flex-1 truncate text-[12px] text-white/65">{lang === "th" ? c.label_th : c.label_en}</span>
                <span className={`shrink-0 font-mono text-[12px] tabular-nums ${c.ok ? "text-white/45" : "text-red-300"}`}>{fmt(c.value)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-[12px] text-white/30">
            {lang === "th" ? "ยังไม่ได้ตรวจ — กดปุ่ม \"ตรวจเลย\" เพื่อดูผล" : "Not run yet — press the run-check button."}
          </p>
        )}
      </Card>
    </div>
  );
}
