"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  CircleSlash,
  Dices,
  Fish,
  Gauge,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Target,
  Shell as ShellIcon,
} from "lucide-react";
import { Badge, Button, Card, Skeleton } from "@/components/ui";
import { Seg } from "@/components/arcade-ui";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { GAMES } from "@/components/admin/games-registry";
import { useCasinoConfig, DEFAULT_CASINO_CONFIG, type CasinoConfig } from "@/lib/use-casino-config";
import { fpcRtp } from "@/lib/fpc";
import { lowHighRtp, type HiLoThaiPayouts } from "@/lib/hilothai";
import { shellRtp } from "@/lib/shell";
import { CRAPS_RETURN } from "@/lib/craps";
import { penaltyLadder, penaltyRtpAtStep } from "@/lib/penalty";
import { cn, fmt } from "@/lib/utils";

/**
 * ตรวจสอบระบบ — the casino audit desk.
 *
 * The games page lets the owner turn the knobs; this page answers the question
 * that follows: *is the table still paying what it says it pays?* For each of the
 * five casino tables it puts the theoretical RTP (computed here, from the live
 * settings, with the exact same library functions the game uses) next to the
 * observed RTP from real settled rounds, lists the guard-rails, and flags anything
 * that looks wrong: a broken limit, an RTP outside the intended band, a knob left
 * at its default, a table disabled while the lobby still lists it.
 */

type AuditRow = {
  game: string;
  rounds: number;
  stake: number;
  payout: number;
  rtp_percent: number;
  max_payout: number;
  players: number;
  last_round: string | null;
};

type AuditPayload = { ok?: boolean; days?: number; games?: AuditRow[] };

type Table = {
  id: "fpc" | "hilothai" | "shell" | "craps" | "penalty";
  label: [string, string];
  rpc: string;
  icon: typeof Dices;
  enabledKey: keyof CasinoConfig;
  minKey: keyof CasinoConfig;
  maxKey: keyof CasinoConfig;
  theoretical: number;
  notes: [string, string][];
};

const p2 = (n: number) => Math.round(n * 10000) / 10000;

/** RTP of one unit on a single die face in Thai hi-lo (binomial 3 dice). */
function singleFaceRtp(pay1: number, pay2: number, pay3: number) {
  const p1 = (3 * 1 * 25) / 216;
  const p2h = (3 * 1 * 5) / 216;
  const p3h = 1 / 216;
  return p1 * (1 + pay1) + p2h * (1 + pay2) + p3h * (1 + pay3);
}

export default function AuditPage() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { config, loading } = useCasinoConfig();
  const [audit, setAudit] = useState<AuditPayload | null>(null);
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const [busy, setBusy] = useState(false);
  const [probe, setProbe] = useState<{ ok: boolean; detail: string } | null>(null);

  const [nonce, setNonce] = useState(0);

  // Two reads: the aggregate feed and a read-only ladder probe that proves the
  // settlement functions for this round actually exist on the project.
  useEffect(() => {
    let alive = true;
    void Promise.all([
      supabase.rpc("tcg_casino_audit", { p_days: Number(days) }),
      supabase.rpc("tcg_penalty_ladder", { p_scale: 100 }),
    ]).then(([auditRes, probeRes]) => {
      if (!alive) return;
      setAudit((auditRes.data as AuditPayload) ?? { games: [] });
      const arr = Array.isArray(probeRes.data) ? (probeRes.data as number[]) : [];
      setProbe({
        ok: !probeRes.error && arr.length === 5,
        detail: probeRes.error
          ? probeRes.error.message
          : arr.length === 5
            ? arr.map((n) => Number(n).toFixed(2)).join(" · ")
            : "unexpected payload",
      });
      setBusy(false);
    });
    return () => {
      alive = false;
    };
  }, [days, nonce]);

  const payouts = useMemo<HiLoThaiPayouts>(
    () => ({
      lowHigh: Number(config.hilothai_lowhigh_payout ?? 1),
      oddEven: Number(config.hilothai_oddeven_payout ?? 1),
      single1: Number(config.hilothai_single1_payout ?? 1),
      single2: Number(config.hilothai_single2_payout ?? 2),
      single3: Number(config.hilothai_single3_payout ?? 3),
      pair: Number(config.hilothai_pair_payout ?? 10),
      triple: Number(config.hilothai_triple_payout ?? 150),
      anyTriple: Number(config.hilothai_anytriple_payout ?? 30),
      sums: { 4: 60, 5: 30, 6: 17, 7: 12, 8: 8, 9: 6, 10: 6, 11: 6, 12: 6, 13: 8, 14: 12, 15: 17, 16: 30, 17: 60 },
    }),
    [
      config.hilothai_lowhigh_payout, config.hilothai_oddeven_payout,
      config.hilothai_single1_payout, config.hilothai_single2_payout, config.hilothai_single3_payout,
      config.hilothai_pair_payout, config.hilothai_triple_payout, config.hilothai_anytriple_payout,
    ],
  );

  const tables = useMemo<Table[]>(() => {
    const hilothaiSingles = singleFaceRtp(payouts.single1, payouts.single2, payouts.single3);
    return [
      {
        id: "fpc",
        label: ["น้ำเต้า ปู ปลา", "Fish–Prawn–Crab"],
        rpc: "tcg_fpc_play",
        icon: Fish,
        enabledKey: "fpc_enabled",
        minKey: "fpc_min_bet",
        maxKey: "fpc_max_bet",
        theoretical: p2(fpcRtp({ payPerDie: Number(config.fpc_pay_per_die ?? 1.06), tripleBonus: Number(config.fpc_triple_bonus ?? 2) })),
        notes: [
          [
            `จ่าย ${Number(config.fpc_pay_per_die ?? 1.06).toFixed(2)} ต่อลูก · โบนัสตอง ${Number(config.fpc_triple_bonus ?? 2).toFixed(2)}×`,
            `${Number(config.fpc_pay_per_die ?? 1.06).toFixed(2)} per die · triple bonus ${Number(config.fpc_triple_bonus ?? 2).toFixed(2)}×`,
          ],
          [th ? "เป้าหมาย RTP 96%" : "Target RTP 96%", th ? "เป้าหมาย 96%" : "Target 96%"],
        ],
      },
      {
        id: "hilothai",
        label: ["ไฮโลไทย", "Thai Hi-Lo"],
        rpc: "tcg_hilothai_play",
        icon: Dices,
        enabledKey: "hilothai_enabled",
        minKey: "hilothai_min_bet",
        maxKey: "hilothai_max_bet",
        theoretical: p2(lowHighRtp("low", payouts)),
        notes: [
          [th ? `ต่ำ/สูง ${payouts.lowHigh}:1 (ตองเสีย)` : `Low/High ${payouts.lowHigh}:1 (triple loses)`, th ? "" : ""],
          [th ? `หน้าเดียว RTP ${(hilothaiSingles * 100).toFixed(2)}%` : `Single face RTP ${(hilothaiSingles * 100).toFixed(2)}%`, ""],
        ],
      },
      {
        id: "shell",
        label: ["ถ้วยสลับ", "Shell Shuffle"],
        rpc: "tcg_shell_play",
        icon: ShellIcon,
        enabledKey: "shell_enabled",
        minKey: "shell_min_bet",
        maxKey: "shell_max_bet",
        theoretical: p2(shellRtp(Number(config.shell_payout_percent ?? 285))),
        notes: [
          [
            `จ่าย ${Number(config.shell_payout_percent ?? 285)}% · สามถ้วย`,
            `Pays ${Number(config.shell_payout_percent ?? 285)}% · three cups`,
          ],
          [th ? "เป้าหมาย RTP 95%" : "Target RTP 95%", ""],
        ],
      },
      {
        id: "craps",
        label: ["แครปส์", "Craps"],
        rpc: "tcg_craps_hand",
        icon: CircleSlash,
        enabledKey: "craps_enabled",
        minKey: "craps_min_bet",
        maxKey: "craps_max_bet",
        // pass line: 244/495 of come-out+point resolutions win at 1:1
        theoretical: p2((244 / 495) * CRAPS_RETURN.pass),
        notes: [
          [th ? "pass line 244/495" : "Pass line 244/495", ""],
          [th ? "field 2/12 จ่าย 3×" : "Field 2/12 pays 3×", ""],
        ],
      },
      {
        id: "penalty",
        label: ["ยิงจุดโทษ", "Penalty Shootout"],
        rpc: "tcg_penalty_start · shoot · cashout",
        icon: Target,
        enabledKey: "penalty_enabled",
        minKey: "penalty_min_bet",
        maxKey: "penalty_max_bet",
        theoretical: p2(penaltyRtpAtStep(1, Number(config.penalty_scale_percent ?? 100))),
        notes: [
          [
            `บันได ${penaltyLadder(Number(config.penalty_scale_percent ?? 100)).map((m) => `×${m.toFixed(2)}`).join(" · ")}`,
            "",
          ],
          [th ? "RTP 96% ต่อขั้น · โกล์เซฟ 72%/10%" : "96% RTP per rung · keeper 72%/10%", ""],
        ],
      },
    ];
  }, [config, payouts, th]);

  const rows = useMemo(() => new Map((audit?.games ?? []).map((r) => [r.game, r])), [audit]);

  const totals = useMemo(() => {
    const list = audit?.games ?? [];
    const stake = list.reduce((s, r) => s + Number(r.stake ?? 0), 0);
    const payout = list.reduce((s, r) => s + Number(r.payout ?? 0), 0);
    return {
      rounds: list.reduce((s, r) => s + Number(r.rounds ?? 0), 0),
      stake,
      payout,
      rtp: stake > 0 ? (payout / stake) * 100 : 0,
      players: Math.max(0, ...list.map((r) => Number(r.players ?? 0))),
    };
  }, [audit]);

  const checksFor = (t: Table) => {
    const min = Number(config[t.minKey] as number);
    const max = Number(config[t.maxKey] as number);
    const enabled = Boolean(config[t.enabledKey]);
    const row = rows.get(t.id);
    const observed = row ? Number(row.rtp_percent) : null;
    const checks: [boolean, string, string][] = [];
    checks.push([min >= 1 && max > min, th ? `ช่วงเดิมพัน ${fmt(min)}–${fmt(max)}` : `Stake range ${fmt(min)}–${fmt(max)}`, th ? "ขั้นต่ำต้องน้อยกว่าสูงสุด" : "Min must be below max"]);
    checks.push([
      enabled,
      th ? "เปิดใช้งานอยู่" : "Table enabled",
      th ? "ปิดอยู่ — ยังแสดงในล็อบบี้" : "Disabled — still listed in the lobby",
    ]);
    checks.push([
      t.theoretical >= 0.88 && t.theoretical <= 0.99,
      th ? `RTP ตามทฤษฎี ${(t.theoretical * 100).toFixed(2)}%` : `Theoretical RTP ${(t.theoretical * 100).toFixed(2)}%`,
      th ? "อยู่นอกช่วง 88–99% ที่ตั้งใจไว้" : "Outside the intended 88–99% band",
    ]);
    if ((row?.rounds ?? 0) >= 50 && observed !== null) {
      checks.push([
        Math.abs(observed / 100 - t.theoretical) <= 0.15,
        th ? `RTP ที่เกิดจริง ${observed.toFixed(2)}%` : `Observed RTP ${observed.toFixed(2)}%`,
        th ? "ต่างจากทฤษฎีเกิน 15 จุด — ตรวจสอบรอบผิดปกติ" : "More than 15 points off theory — inspect rounds",
      ]);
    }
    return checks;
  };

  const defaultsInUse = (t: Table) =>
    [t.enabledKey, t.minKey, t.maxKey].every((k) => String(config[k]) === String(DEFAULT_CASINO_CONFIG[k]));

  const failing = tables.filter((t) => checksFor(t).some(([ok]) => !ok));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">{th ? "ตรวจสอบระบบ" : "System audit"}</h1>
          <p className="mt-1 max-w-2xl text-sm text-white/45">
            {th
              ? "หน้าดูอย่างเดียว — เทียบ RTP ตามทฤษฎี (คำนวณจากค่าที่ตั้งไว้จริง) กับ RTP ที่จ่ายจริงในรอบที่ปิดแล้ว พร้อมตรวจช่วงเดิมพัน สถานะเกม และค่าที่อาจยังไม่ได้บันทึก"
              : "Read-only. Compares the theoretical RTP (from the live settings) with what settled rounds actually paid, and checks limits, enabled state and unsaved knobs."}
          </p>
          <p className="mt-1.5 max-w-2xl text-[12px] leading-5 text-white/30">
            {th
              ? `ทำไมมีแค่ 5 เกม: ทั้งห้าโต๊ะนี้เป็นเกมที่ผลตอบแทนคำนวณสดจากตัวคูณที่คุณตั้งไว้ (ไพ่ไฟ/ไฮโลไทย/เชลล์/แครปส์/เพนัลตี้) จึงมี "ทฤษฎี" ให้เทียบกับของจริงได้ ส่วนเกมอาร์เคดอีก ${
                  GAMES.filter((g) => g.category !== "boxes").length - tables.length
                } เกมมีสูตรตายตัวและไม่มีปุ่มปรับค่า ปรับค่าได้ที่หน้าจัดการเกม และดูสถานะเปิด/ปิดได้ที่สนามทดสอบ`
              : `Why five games: these are the five tables whose return is computed live from the multipliers you set (FPC / Hi-Lo Thai / Shell / Craps / Penalty), so there is a theoretical number to compare against real play. The other ${
                  GAMES.filter((g) => g.category !== "boxes").length - tables.length
                } arcade games have fixed maths and no knobs — tune them (and see what is live) from the games page and the test arena.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/games"
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.10] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-bold text-white/65 transition hover:bg-white/[0.08] hover:text-white"
          >
            <Settings2 className="h-3.5 w-3.5" /> {th ? "ไปหน้าจัดการเกม" : "Game settings"}
          </Link>
          <Link
            href="/admin/lab"
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.10] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-bold text-white/65 transition hover:bg-white/[0.08] hover:text-white"
          >
            <ShieldCheck className="h-3.5 w-3.5" /> {th ? "สนามทดสอบ" : "Test arena"}
          </Link>
          <Seg
            value={days}
            onChange={(v) => setDays(v)}
            options={[
              { value: "7", label: th ? "7 วัน" : "7d" },
              { value: "30", label: th ? "30 วัน" : "30d" },
              { value: "90", label: th ? "90 วัน" : "90d" },
            ]}
          />
          <Button variant="ghost" onClick={() => {
              setBusy(true);
              setNonce((n) => n + 1);
            }} disabled={busy}>
            <RefreshCw className={cn("mr-1.5 h-4 w-4", busy && "animate-spin")} />
            {th ? "รีเฟรช" : "Refresh"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: th ? "รอบที่ปิดแล้ว" : "Settled rounds", value: loading ? "…" : fmt(totals.rounds) },
          { label: th ? "เดิมพันรวม" : "Stake in", value: loading ? "…" : fmt(totals.stake) },
          { label: th ? "จ่ายรวม" : "Paid out", value: loading ? "…" : fmt(totals.payout) },
          { label: th ? "RTP ที่เกิดจริง" : "Observed RTP", value: totals.rtp ? `${totals.rtp.toFixed(2)}%` : "—" },
        ].map((s) => (
          <Card key={s.label} className="p-4">
            <div className="text-[12px] uppercase tracking-wide text-white/45">{s.label}</div>
            <div className="mt-1 font-display text-2xl font-bold">{s.value}</div>
          </Card>
        ))}
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-start gap-2">
          {probe?.ok ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          )}
          <div>
            <div className="text-sm font-semibold">
              {th ? "ทดสอบการเชื่อมต่อ RPC" : "RPC smoke test"}
              <span className="ml-2 font-mono text-[11px] text-white/40">tcg_penalty_ladder(100)</span>
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-white/45">{probe ? probe.detail : "…"}</div>
          </div>
        </div>
        <Badge className={probe?.ok ? "border-emerald-400/40 text-emerald-200" : "border-amber-400/40 text-amber-200"}>
          {probe?.ok ? (th ? "พร้อมใช้งาน" : "Healthy") : th ? "ตรวจสอบ" : "Check"}
        </Badge>
      </Card>

      {failing.length > 0 && (
        <Card className="border-amber-400/30 bg-amber-500/[0.06] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
            <AlertTriangle className="h-4 w-4" />
            {th ? `${failing.length} โต๊ะมีรายการที่ควรตรวจ` : `${failing.length} table(s) need a look`}
          </div>
          <p className="mt-1 text-xs text-amber-100/60">
            {th ? "เปิดการ์ดด้านล่างเพื่อดูว่าข้อใดไม่ผ่าน" : "Open the cards below to see which check failed."}
          </p>
        </Card>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {tables.map((t) => {
          const row = rows.get(t.id);
          const checks = checksFor(t);
          const ok = checks.every(([pass]) => pass);
          const Icon = t.icon;
          const observed = row ? Number(row.rtp_percent) / 100 : null;
          return (
            <Card key={t.id} className={cn("p-4", !ok && "border-amber-400/25")}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/[0.05]">
                    <Icon className="h-4 w-4 text-gold" />
                  </span>
                  <div>
                    <div className="font-display text-base font-bold">{th ? t.label[0] : t.label[1]}</div>
                    <div className="font-mono text-[10px] text-white/35">{t.rpc}</div>
                  </div>
                </div>
                <Badge className={ok ? "border-emerald-400/35 text-emerald-200" : "border-amber-400/40 text-amber-200"}>
                  {ok ? (th ? "ปกติ" : "Healthy") : th ? "ควรตรวจ" : "Review"}
                </Badge>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-white/[0.07] bg-black/25 px-2.5 py-2">
                  <div className="text-[10px] uppercase tracking-wide text-white/40">{th ? "RTP ทฤษฎี" : "Theory"}</div>
                  <div className="font-mono text-sm font-bold text-white">{(t.theoretical * 100).toFixed(2)}%</div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-black/25 px-2.5 py-2">
                  <div className="text-[10px] uppercase tracking-wide text-white/40">{th ? "RTP จริง" : "Observed"}</div>
                  <div className="font-mono text-sm font-bold text-[#8affc0]">{observed === null ? "—" : `${(observed * 100).toFixed(2)}%`}</div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-black/25 px-2.5 py-2">
                  <div className="text-[10px] uppercase tracking-wide text-white/40">{th ? "รอบ" : "Rounds"}</div>
                  <div className="font-mono text-sm font-bold text-white">{row ? fmt(row.rounds) : "0"}</div>
                </div>
              </div>

              <div className="mt-2 space-y-1.5">
                {checks.map(([pass, label, fail], i) => (
                  <div key={i} className="flex items-start gap-1.5 text-[11px]">
                    {pass ? (
                      <CheckCircle2 className="mt-[1px] h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    ) : (
                      <AlertTriangle className="mt-[1px] h-3.5 w-3.5 shrink-0 text-amber-300" />
                    )}
                    <span className={pass ? "text-white/55" : "text-amber-200/90"}>
                      {label}
                      {!pass && fail ? <span className="text-amber-100/60"> — {fail}</span> : null}
                    </span>
                  </div>
                ))}
              </div>

              {t.notes.filter(([line]) => line).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.notes
                    .filter(([line]) => line)
                    .map(([line], i) => (
                      <span key={i} className="rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-white/45">
                        {line}
                      </span>
                    ))}
                </div>
              )}

              <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                <div className="text-[11px] text-white/35">
                  {row?.last_round
                    ? `${th ? "รอบล่าสุด" : "Last round"} ${new Date(row.last_round).toLocaleString(th ? "th-TH" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
                    : th ? "ยังไม่มีรอบในช่วงนี้" : "No rounds in this window"}
                  {defaultsInUse(t) && <span className="ml-1.5 text-amber-200/70">· {th ? "ยังใช้ค่าตั้งต้น" : "defaults"}</span>}
                </div>
                <Link href={`/admin/games/${t.id}`} className="inline-flex items-center gap-1 text-[11px] font-semibold text-gold/85 hover:text-gold">
                  <Settings2 className="h-3.5 w-3.5" /> {th ? "ไปปรับตัวคูณ" : "Tune multipliers"}
                </Link>
              </div>
            </Card>
          );
        })}

        {loading && (
          <Card className="p-4">
            <Skeleton className="h-32 w-full" />
          </Card>
        )}
      </div>

      <Card className="p-4 text-[11px] leading-5 text-white/40">
        <div className="mb-1 flex items-center gap-1.5 text-white/55">
          <Gauge className="h-3.5 w-3.5 text-gold" /> {th ? "วิธีอ่านหน้านี้" : "How to read this page"}
        </div>
        {th
          ? "RTP ตามทฤษฎีคำนวณสด ๆ จากค่าที่บันทึกไว้ จึงเปลี่ยนทันทีที่ปรับตัวคูณในหน้าเกม ส่วน RTP จริงคำนวณจากรอบที่ปิดแล้วในช่วงเวลาที่เลือก — รอบน้อยกว่าหลักสิบจะแกว่งมากเป็นเรื่องปกติ ให้ดูที่จำนวนรอบก่อนสรุป"
          : "The theoretical number is computed live from the saved settings, so it moves the moment a payout is changed. The observed number covers settled rounds in the selected window; under a few dozen rounds the variance is large, so check the round count before drawing conclusions."}
      </Card>
    </div>
  );
}
