"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, Coins, FlaskConical, Gauge, RefreshCw, TrendingDown, Wand2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/providers";
import { useConfirm } from "@/components/confirm";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, Skeleton, Stat } from "@/components/ui";
import { fmt } from "@/lib/utils";

/**
 * Admin → economy health panel (used on /admin/games).
 *
 * Every number here comes from `tcg_economy_report`, which raises pack EV with the real drop
 * weights against the real card prices — the same maths `tcg_open_pack` pays out. That keeps the
 * house edge honest: if a pack ever pays more than the target, the table shows it in red and the
 * operator can re-price every pack in one click.
 */

type HotPack = { name: string; price: number; ev: number; payout_pct: number };

type Report = {
  packs: number;
  avg_payout_pct: number;
  min_payout_pct: number;
  max_payout_pct: number;
  over_target: number;
  over_90: number;
  over_packs: { name: string; payout_pct: number; price: number }[];
  over_90_names: string[];
  median_payout_pct: number;
  target_pct: number;
  cards: number;
  cards_overridden: number;
  cheapest: number;
  priciest: number;
  avg_price: number;
  active_packs: number;
  draft_packs: number;
  pack_target_percent: number | string | null;
  upgrade_difficulty: number | string | null;
  upgrade_max_chance: number | string | null;
  upgrade_min_chance: number | string | null;
  upgrade_enabled: string | null;
  card_avg_buyback: number;
  card_max_buyback: number;
  cards_20k_plus: number;
  buyback_fee_percent: { enabled?: boolean; percent?: number } | null;
  hot_packs: HotPack[];
};

type SimTier = { n: number; wins: number; win_rate: number; chance: number };
type SimResult = {
  runs: number;
  wins: number;
  win_rate_pct: number;
  avg_chance: number;
  rtp_pct: number;
  edge_pct: number;
  theoretical_rtp_pct: number;
  by_multiplier: Record<string, SimTier>;
  chance_histogram: Record<string, number>;
};

const num = (value: number | string | null | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export function AdminEconomyPanel() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { push } = useToast();
  const confirm = useConfirm();

  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"" | "tune" | "cards" | "sim">("");

  const [target, setTarget] = useState("70");
  const [cap, setCap] = useState("50");
  const [floor, setFloor] = useState("5");
  const [difficulty, setDifficulty] = useState("82");
  const [simRuns, setSimRuns] = useState("500");
  const [sim, setSim] = useState<SimResult | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("tcg_economy_report", { p_limit: 8 });
    setLoading(false);
    if (error) {
      push(error.message.replace(/_/g, " "), "error");
      return;
    }
    const next = data as Report;
    setReport(next);
    setTarget(String(Math.round(num(next.pack_target_percent, 70))));
    setCap(String(Math.round(num(next.upgrade_max_chance, 50))));
    setFloor(String(Math.round(num(next.upgrade_min_chance, 5))));
    setDifficulty(String(Math.round(num(next.upgrade_difficulty, 82))));
  }, [push]);

  useEffect(() => {
    // Deferred one microtask so the first fetch never cascades a render inside the effect.
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const tune = async () => {
    const packTarget = Number(target);
    const upgradeCap = Number(cap);
    const upgradeFloor = Number(floor);
    const upgradeDifficulty = Number(difficulty);
    if (!Number.isInteger(packTarget) || packTarget < 40 || packTarget > 95) {
      push(th ? "เปอร์เซ็นต์จ่ายคืนของซองต้องอยู่ 40–95" : "Pack payout must be 40–95%", "error");
      return;
    }
    if (!Number.isInteger(upgradeCap) || upgradeCap < 1 || upgradeCap > 70) {
      push(th ? "เพดานโอกาสต้องอยู่ 1–70" : "Odds cap must be 1–70%", "error");
      return;
    }
    if (!Number.isInteger(upgradeFloor) || upgradeFloor < 1 || upgradeFloor > Math.min(20, upgradeCap)) {
      push(th ? "โอกาสขั้นต่ำต้องอยู่ 1–20 และไม่เกินเพดาน" : "Minimum chance must be 1–20 and at or below the cap", "error");
      return;
    }
    if (!Number.isInteger(upgradeDifficulty) || upgradeDifficulty < 25 || upgradeDifficulty > 200) {
      push(th ? "ตัวปรับความยากต้องอยู่ 25–200" : "Difficulty must be 25–200", "error");
      return;
    }

    const ok = await confirm({
      title: th ? "ใช้การตั้งค่าเศรษฐศาสตร์ชุดนี้?" : "Apply this economy setting?",
      body: th
        ? `ซองทุกซองจะถูกคำนวณราคาใหม่ให้จ่ายคืนเฉลี่ย ${packTarget}% และกติกาตีบวกจะเปลี่ยนเป็นเพดาน ${upgradeCap}% / ขั้นต่ำ ${upgradeFloor}% / RTP ${upgradeDifficulty}% (ตัวคูณสูงสุด x${(upgradeDifficulty / upgradeFloor).toFixed(1)}) มีผลกับผู้เล่นทันที`
        : `Every pack is re-priced to pay back ${packTarget}% on average, and upgrades move to a ${upgradeCap}% cap, ${upgradeFloor}% floor and ${upgradeDifficulty}% RTP (max x${(upgradeDifficulty / upgradeFloor).toFixed(1)}). Takes effect immediately.`,
      confirmText: th ? "ยืนยัน" : "Apply",
      tone: "gold",
    });
    if (!ok) return;

    setBusy("tune");
    const { data, error } = await supabase.rpc("tcg_admin_economy_tune", {
      p_pack_target: packTarget,
      p_upgrade_cap: upgradeCap,
      p_upgrade_difficulty: upgradeDifficulty,
      p_upgrade_floor: upgradeFloor,
    });
    setBusy("");
    if (error) {
      push(error.message.replace(/_/g, " "), "error");
      return;
    }
    const repriced = (data as { repriced?: { packs?: number; drafted?: number } } | null)?.repriced;
    push(
      th
        ? `ปรับแล้ว · ${repriced?.packs ?? 0} ซอง${repriced?.drafted ? ` · พักขาย ${repriced.drafted} ซอง` : ""}`
        : `Applied · ${repriced?.packs ?? 0} packs${repriced?.drafted ? ` · ${repriced.drafted} drafted` : ""}`,
      "success",
    );
    await load();
  };

  const simulate = async () => {
    const runs = Number(simRuns);
    if (!Number.isInteger(runs) || runs < 10 || runs > 20000) {
      push(th ? "จำนวนรอบต้องอยู่ 10–20,000" : "Runs must be 10–20,000", "error");
      return;
    }
    setBusy("sim");
    const { data, error } = await supabase.rpc("tcg_admin_simulate_upgrade", {
      p_runs: runs,
      p_multiplier: null,
    });
    setBusy("");
    if (error) {
      push(error.message.replace(/_/g, " "), "error");
      return;
    }
    setSim(data as SimResult);
  };

  const repriceCards = async () => {
    const cards = report?.cards ?? 0;
    const kept = report?.cards_overridden ?? 0;
    const ok = await confirm({
      title: th ? "คำนวณราคาการ์ดใหม่ทั้งชุด?" : "Re-price every card?",
      body: th
        ? `การ์ด ${fmt(cards)} ใบจะถูกตั้งราคาตามเส้นโค้งมาตรฐาน · ใบที่คุณตั้งราคาเอง ${fmt(kept)} ใบจะไม่ถูกแตะ · ราคาซองยังไม่เปลี่ยนจนกว่าจะกด "ใช้การตั้งค่านี้"`
        : `All ${fmt(cards)} cards are re-priced on the standard curve · the ${fmt(kept)} you priced by hand are skipped · pack prices stay put until you apply the economy setting.`,
      confirmText: th ? "คำนวณราคาใหม่" : "Re-price cards",
      tone: "danger",
    });
    if (!ok) return;
    setBusy("cards");
    // The function returns { cards, avg_before, avg_after }; a missing function or a
    // non-admin caller fails here and the real reason is shown instead of "done".
    const { data, error } = await supabase.rpc("tcg_reprice_cards", { p_seed: 20261130 });
    setBusy("");
    if (error) {
      push(
        th
          ? `ตั้งราคาการ์ดไม่สำเร็จ: ${error.message}`
          : `Re-price failed: ${error.message}`,
        "error",
      );
      return;
    }
    const res = data as { cards?: number; avg_before?: number; avg_after?: number } | null;
    const before = res?.avg_before ?? 0;
    const after = res?.avg_after ?? 0;
    // The curve is deterministic: if nothing had drifted, before === after. Say so
    // plainly instead of printing "147.1 → 147.1", which reads like a broken button.
    const changed = Math.abs(after - before) >= 0.05;
    push(
      th
        ? changed
          ? `ตั้งราคาการ์ดใหม่แล้ว ${fmt(res?.cards ?? cards)} ใบ · ราคารับซื้อเฉลี่ย ${fmt(before)} → ${fmt(after)} พอยต์`
          : `การ์ดทั้ง ${fmt(res?.cards ?? cards)} ใบอยู่ในเส้นโค้งล่าสุดแล้ว — ไม่มีอะไรเปลี่ยน (ใบที่ตั้งราคาเอง ${fmt(kept)} ใบยังคงเดิม)`
        : changed
          ? `Re-priced ${fmt(res?.cards ?? cards)} cards · average buyback ${fmt(before)} → ${fmt(after)} pts`
          : `All ${fmt(res?.cards ?? cards)} cards already match the latest curve — nothing changed (your ${fmt(kept)} hand-priced cards stay put)`,
      "success",
    );
    await load();
  };

  if (loading && !report) return <Skeleton className="h-64 w-full" />;
  if (!report) return null;

  const payout = num(report.avg_payout_pct, 0);
  const targetNow = num(report.pack_target_percent, 70);
  const edge = Math.max(0, 100 - payout);
  const healthy = payout <= targetNow + 8;
  const feePercent = num(report.buyback_fee_percent?.percent, 0);
  const upgradeOn = ["1", "true", "on"].includes(String(report.upgrade_enabled ?? "").toLowerCase());
  const over90 = num(report.over_90, 0);
  /* packs above the target band (>target+5) — the same definition over_target uses */
  const aboveTarget = report.over_packs ?? [];
  const worstPct = num(report.max_payout_pct, 0);

  return (
    <Card className="p-4">
      {/* ── header: one sentence the operator can act on ─────────────────── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/25 bg-gold/10 text-gold">
            <Gauge className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-display text-sm font-bold text-white/85">
              {th ? "ภาพรวมกำไรของร้าน" : "House economics"}
              <Badge
                className={
                  healthy
                    ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                    : "border-red-400/30 bg-red-500/10 text-red-300"
                }
              >
                {th ? "จ่ายคืนจริง" : "Pays back"} {payout.toFixed(1)}%
              </Badge>
            </div>
            <p className="mt-0.5 text-[12px] leading-4 text-white/40">
              {th
                ? `เป้าที่ตั้งไว้ ${targetNow}% · กำไรของร้านโดยเฉลี่ย ${edge.toFixed(1)}% ต่อซอง`
                : `Target ${targetNow}% · the house keeps ${edge.toFixed(1)}% per pack on average`}
            </p>
          </div>
        </div>
        <Button variant="ghost" onClick={() => void load()} loading={loading}>
          <RefreshCw className="h-4 w-4" /> {th ? "รีเฟรช" : "Refresh"}
        </Button>
      </div>

      {/* ── four numbers, each with its own reference point ─────────────── */}
      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat
          label={th ? "เรตจ่ายเฉลี่ย (ซอง)" : "Average payout (packs)"}
          value={`${payout.toFixed(1)}%`}
          hint={th ? `เป้า ${targetNow}% · ค่ามัธยฐาน ${num(report.median_payout_pct, payout).toFixed(1)}%` : `Target ${targetNow}% · median ${num(report.median_payout_pct, payout).toFixed(1)}%`}
          accent={healthy ? "text-emerald-400" : "text-red-400"}
        />
        <Stat
          label={th ? "ราคาซอง" : "Pack prices"}
          value={`${fmt(report.cheapest)}–${fmt(report.priciest)}`}
          hint={th ? `เฉลี่ย ${fmt(Math.round(num(report.avg_price, 0)))} พอยต์ · เปิดขาย ${report.active_packs} ซอง` : `Avg ${fmt(Math.round(num(report.avg_price, 0)))} pts · ${report.active_packs} live`}
        />
        <Stat
          label={th ? "การ์ดมูลค่าสูงสุด" : "Top card value"}
          value={fmt(report.card_max_buyback)}
          hint={th ? `${report.cards_20k_plus} ใบ ≥ 20,000 พอยต์` : `${report.cards_20k_plus} cards ≥ 20,000 pts`}
          accent="text-gold"
        />
        <Stat
          label={th ? "ตีบวกการ์ด" : "Card upgrade"}
          value={upgradeOn ? `${num(report.upgrade_max_chance, 0)}%` : th ? "ปิด" : "Off"}
          hint={th ? `เพดานโอกาส · ตัวปรับ ${num(report.upgrade_difficulty, 100)}%` : `Odds cap · difficulty ${num(report.upgrade_difficulty, 100)}%`}
          accent={upgradeOn ? "text-cyan" : "text-white/40"}
        />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {/* ── 1. drop rate / RTP table — hot packs belong *here*, not in a card
               of their own three inches away from the numbers they explain ─── */}
        <div className="rounded-xl border border-white/8 bg-black/25 p-3 lg:col-span-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-white/45">
              <TrendingDown className="h-3.5 w-3.5" />
              {th ? "เรตจ่ายรายซอง" : "Payout per pack"}
            </div>
            <span className="text-[11px] text-white/30">
              {th ? `ทั้งหมด ${report.packs} ซอง · สูงสุด ${worstPct.toFixed(0)}%` : `${report.packs} packs · highest ${worstPct.toFixed(0)}%`}
            </span>
          </div>

          <div className="grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
            {report.hot_packs.slice(0, 8).map((pack) => {
              const over = pack.payout_pct > targetNow + 5;
              const critical = pack.payout_pct > 90;
              return (
                <div key={`${pack.name}-${pack.price}`} className="flex items-center gap-2 text-[12px]">
                  <span className="min-w-0 flex-1 truncate text-white/60">{pack.name}</span>
                  <span className="shrink-0 font-mono text-white/30">{fmt(pack.price)}</span>
                  <span
                    className={`flex w-16 shrink-0 items-center justify-end gap-0.5 font-mono ${
                      critical ? "text-red-400" : over ? "text-amber-300" : "text-emerald-300"
                    }`}
                  >
                    {over ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                    {pack.payout_pct.toFixed(0)}%
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-2 flex flex-wrap gap-3 border-t border-white/5 pt-2 text-[11px] text-white/30">
            <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> {th ? "อยู่ในเป้า" : "on target"}</span>
            <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" /> {th ? `เกินเป้า ${targetNow + 5}%` : `above ${targetNow + 5}%`}</span>
            <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-red-400" /> {th ? "เกิน 90% (ควรแก้)" : "over 90% (fix)"}</span>
          </div>

          {/* the warning used to say "14 packs over 90% — press apply to re-price",
              which pointed at a button that only re-prices *packs*, and the real
              culprits are the card prices those packs draw from. Name them and
              give the one action that fixes the cause. */}
          {over90 > 0 ? (
            <div className="mt-2 rounded-lg border border-amber-400/20 bg-amber-500/[0.06] p-2.5 text-[12px] leading-5 text-amber-100/85">
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <div className="min-w-0">
                  <p className="font-semibold text-amber-200">
                    {th
                      ? `${over90} ซองจ่ายคืนเกิน 90% ของราคา — ควรแก้ก่อนเปิดแคมเปญ`
                      : `${over90} packs pay back more than 90% — fix before the next campaign`}
                  </p>
                  <p className="mt-0.5 text-amber-100/60">
                    {th
                      ? `ราคาซองพวกนี้ยังค้างจากรอบก่อน — กด "ใช้การตั้งค่านี้" ด้านล่าง ระบบจะคำนวณราคาซองใหม่ทั้ง ${report.packs} ซองจากราคาการ์ดปัจจุบัน (ทดสอบแล้วได้เรต ${targetNow}% ทุกซอง) ไม่ต้องตั้งราคาการ์ดใหม่ก่อน ยกเว้นเพิ่งแก้ราคาการ์ดเอง`
                      : `These pack prices are stale. Press "Apply setting" below: every one of the ${report.packs} packs is re-priced off current card values (tested to land on ${targetNow}%). You only need to re-price cards first if you just changed card prices.`}
                  </p>
                  {report.over_90_names?.length > 0 && (
                    <p className="mt-1 truncate font-mono text-[11px] text-amber-200/45">
                      {report.over_90_names.slice(0, 5).join(" · ")}
                      {over90 > 5 ? ` · +${over90 - 5}` : ""}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ) : aboveTarget.length > 0 ? (
            <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-white/8 bg-white/[0.02] p-2 text-[11px] leading-4 text-white/45">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-300/70" />
              {th
                ? `${aboveTarget.length} ซองจ่ายคืนเกินเป้าเล็กน้อย (${targetNow + 5}%) — ยังไม่จำเป็นต้องแก้ แต่ถ้าจะจัดแคมเปญให้กด "ใช้การตั้งค่านี้" อีกรอบ`
                : `${aboveTarget.length} packs sit a little above target (${targetNow + 5}%). Nothing urgent — apply the setting again before a campaign.`}
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-emerald-400/15 bg-emerald-500/[0.05] p-2 text-[11px] text-emerald-200/70">
              <CheckCircle2 className="h-3 w-3" />
              {th ? `ทุกซองอยู่ในเป้า (±${5}% ของ ${targetNow}%)` : `Every pack is inside the target band (±5% of ${targetNow}%)`}
            </div>
          )}
        </div>

        {/* ── 2. one control panel: pack target + upgrade odds + the two actions ── */}
        <div className="rounded-xl border border-white/8 bg-black/25 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-white/45">
            <Wand2 className="h-3.5 w-3.5" /> {th ? "ปรับเศรษฐศาสตร์ทั้งระบบ" : "Tune the economy"}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-white/40">{th ? "เรตจ่ายซอง (%)" : "Pack payout (%)"}</span>
              <input
                type="number"
                min={40}
                max={95}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/10 bg-black/40 px-2 text-right font-mono text-xs text-white"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-white/40">{th ? "เพดานโอกาสตีบวก (%)" : "Upgrade cap (%)"}</span>
              <input
                type="number"
                min={1}
                max={70}
                value={cap}
                onChange={(e) => setCap(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/10 bg-black/40 px-2 text-right font-mono text-xs text-white"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-white/40">{th ? "โอกาสขั้นต่ำ (%)" : "Min chance (%)"}</span>
              <input
                type="number"
                min={1}
                max={20}
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/10 bg-black/40 px-2 text-right font-mono text-xs text-white"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-white/40">{th ? "RTP ของการตีบวก (%)" : "Upgrade RTP (%)"}</span>
              <input
                type="number"
                min={25}
                max={200}
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/10 bg-black/40 px-2 text-right font-mono text-xs text-white"
              />
            </label>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="gold" className="whitespace-nowrap" onClick={() => void tune()} loading={busy === "tune"} disabled={busy !== ""}>
              {th ? "ใช้การตั้งค่านี้" : "Apply setting"}
            </Button>
            <Button variant="ghost" className="whitespace-nowrap" onClick={() => void repriceCards()} loading={busy === "cards"} disabled={busy !== ""}>
              <Coins className="h-4 w-4" /> {th ? "ตั้งราคาการ์ดใหม่" : "Re-price cards"}
            </Button>
          </div>
          <p className="mt-2 text-[11px] leading-4 text-white/30">
            {th
              ? `ตั้งราคาการ์ด = เขียนราคาฐาน/ราคารับซื้อของการ์ดตามเส้นโค้ง และยังไม่แตะราคาซอง · ใช้การตั้งค่านี้ = เอาราคาการ์ดปัจจุบันมาคิดราคาซองใหม่ให้ได้เรต ${targetNow}% และบันทึกกติกาตีบวก`
              : `Re-price cards rewrites card buyback prices from the curve and leaves pack prices alone. Apply setting then prices every pack off those card values to hit ${targetNow}% and saves the upgrade odds.`}
          </p>
          <p className="mt-1 text-[11px] leading-4 text-white/25">
            {th
              ? `ค่าธรรมเนียมขายคืน ${feePercent}% ถูกหักอีกชั้นตอนผู้เล่นขายการ์ดคืน`
              : `The ${feePercent}% resale fee is charged again when a player sells cards back.`}
          </p>
        </div>

        {/* ── 3. upgrade simulation stays, beside the odds it tests ─────── */}
        <div className="rounded-xl border border-white/8 bg-black/25 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-white/45">
              <FlaskConical className="h-3.5 w-3.5" /> {th ? "ทดลองตีบวก" : "Upgrade play test"}
            </div>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={10}
                max={20000}
                value={simRuns}
                onChange={(e) => setSimRuns(e.target.value)}
                className="h-7 w-16 rounded-md border border-white/10 bg-black/40 px-1.5 text-right font-mono text-[12px] text-white"
              />
              <Button variant="ghost" size="sm" onClick={() => void simulate()} loading={busy === "sim"} disabled={busy !== ""}>
                {th ? "จำลอง" : "Run"}
              </Button>
            </div>
          </div>
          {sim ? (
            <>
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-white/30">{th ? "ชนะ" : "Wins"}</div>
                  <div className="font-mono text-[12px] font-bold text-emerald-300">{sim.win_rate_pct}%</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-white/30">{th ? "โอกาสเฉลี่ย" : "Avg odds"}</div>
                  <div className="font-mono text-[12px] font-bold text-white/70">{sim.avg_chance}%</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-white/30">RTP</div>
                  <div className={`font-mono text-[12px] font-bold ${Math.abs(sim.rtp_pct - sim.theoretical_rtp_pct) > 12 ? "text-amber-300" : "text-cyan"}`}>
                    {sim.rtp_pct}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-white/30">{th ? "ร้านได้" : "House"}</div>
                  <div className="font-mono text-[12px] font-bold text-gold">{sim.edge_pct}%</div>
                </div>
              </div>
              <div className="mt-2 space-y-0.5">
                {Object.entries(sim.by_multiplier)
                  .sort((a, b) => Number(a[0]) - Number(b[0]))
                  .map(([mult, row]) => (
                    <div key={mult} className="flex items-center gap-2 text-[11px]">
                      <span className="w-8 font-mono text-white/45">x{Number(mult).toFixed(1)}</span>
                      <span className="w-10 text-right font-mono text-white/40">{row.chance}%</span>
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/8">
                        <div className="h-full rounded-full bg-linear-to-r from-violet-500 to-cyan-500" style={{ width: `${Math.min(100, row.win_rate)}%` }} />
                      </div>
                      <span className="w-9 text-right font-mono text-white/55">{row.win_rate}%</span>
                      <span className="w-8 text-right font-mono text-white/25">{row.n}</span>
                    </div>
                  ))}
              </div>
              <p className="mt-2 text-[11px] leading-4 text-white/30">
                {th
                  ? `ผลจำลอง ${sim.runs} รอบ · ทฤษฎี RTP ${sim.theoretical_rtp_pct}% · เลขซ้าย = โอกาสที่ระบบให้ เลขขวา = อัตราชนะจริง`
                  : `${sim.runs} rounds · theoretical RTP ${sim.theoretical_rtp_pct}% · left = odds granted, right = measured win rate.`}
              </p>
            </>
          ) : (
            <p className="text-[11px] leading-4 text-white/30">
              {th
                ? "จำลองด้วยสูตรเดียวกับที่เกมจ่ายจริง ดูอัตราชนะของแต่ละขั้นตัวคูณก่อนบันทึกค่าใหม่"
                : "Runs the same maths the game pays with: win rate per multiplier tier before you save."}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
