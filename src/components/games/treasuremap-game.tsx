"use client";

import { useEffect, useRef, useState } from "react";
import { Compass, MapPin, Skull, Sparkles, Package } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { Stage3D, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, outcomeFor, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { TREASURE_MAP, treasureStep } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Treasure Map (Round 80 rebuild).
 *
 * A hand-inked parchment chart: the ship hops from island to island along a
 * dotted route, every stop raises the multiplier by ×0.45, and a third of the
 * stops are booby-trapped (kraken water, rocks, a skull reef).
 *
 * 34% trap per step, +0.45× per step → 96% RTP.
 */

const W = 400;
const H = 300;
const STOPS = [
  { x: 236, y: 244 },
  { x: 180, y: 216 },
  { x: 198, y: 172 },
  { x: 148, y: 146 },
  { x: 110, y: 116 },
  { x: 128, y: 78 },
  { x: 80, y: 56 },
  { x: 52, y: 28 },
] as const;
const START = { x: 306, y: 258 };

/** Catmull-Rom-ish smoothed path through the route points. */
function routePath(points: readonly { x: number; y: number }[]) {
  if (points.length < 2) return "";
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p = points[i];
    const n = points[i + 1];
    const mx = (p.x + n.x) / 2;
    const my = (p.y + n.y) / 2;
    d += ` Q ${p.x} ${p.y} ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  d += ` T ${last.x} ${last.y}`;
  return d;
}

const ROUTE = routePath([START, ...STOPS]);

export function TreasureMapGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("treasuremap", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [steps, setSteps] = useState(0);
  const [mult, setMult] = useState(1);
  const [banner, setBanner] = useState<Outcome>(null);
  const [trapAt, setTrapAt] = useState<number | null>(null);
  const [trapFlash, setTrapFlash] = useState(0);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);

  const fx = useStageFx("#f59e0b");
  const shake = useShake();
  const timers = useRef<number[]>([]);

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;
  const active = roundId !== null;
  const maxed = steps >= TREASURE_MAP.steps;
  const position = steps === 0 ? START : STOPS[Math.min(steps, STOPS.length) - 1];

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.detail?.steps !== undefined ? `${r.detail.steps} ${th ? "ก้าว" : "steps"}` : "—",
        createdAt: r.created_at,
      }));

  useEffect(
    () => () => {
      for (const id of timers.current) window.clearTimeout(id);
    },
    [],
  );

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const id = window.setTimeout(resolve, ms);
      timers.current.push(id);
    });

  async function begin() {
    if (busy || stake < config.min_points || stake > balance) return;
    setBusy(true);
    setBanner(null);
    setSteps(0);
    setMult(1);
    setTrapAt(null);
    setTrapFlash(0);
    sfx.bet();
    sfx.chest();

    if (wallet.demo) {
      setRoundId(`demo-${Date.now()}`);
    } else {
      const key = newIdem();
      const { data, error } = await supabase.rpc("tcg_treasuremap_start", {
        p_points: stake,
        p_idem: key,
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setBusy(false);
        return;
      }
      const res = data as { balance: number };
      wallet.setWallet(res.balance);
      setRoundId(key);
      void reloadHistory();
    }
    setBusy(false);
  }

  async function step() {
    if (!roundId || busy || maxed) return;
    setBusy(true);
    setTrapAt(null);

    let trapped: boolean;
    let nextSteps = steps;
    let nextMult = mult;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      const res = treasureStep(steps, () => Math.random());
      trapped = res.trap;
      nextSteps = res.steps;
      nextMult = res.multiplier;
    } else {
      const { data, error } = await supabase.rpc("tcg_treasuremap_step", {
        p_round_idem: roundId,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setBusy(false);
        return;
      }
      const res = data as { trap: boolean; steps: number; multiplier: number; balance: number };
      trapped = res.trap;
      nextSteps = res.steps;
      nextMult = Number(res.multiplier);
      serverBalance = res.balance;
    }

    if (trapped) {
      setTrapAt(steps);
      setTrapFlash(Date.now());
      shake.fire(1.1);
      sfx.boom();
      sfx.lose();
      await wait(220);
      setRoundId(null);
      setBanner({
        won: false,
        text: th ? "โดนกับดักกลางแผนที่!" : "Booby trap!",
        sub: `${th ? "เสีย" : "Lost"} ${fmt(stake)} ${th ? "พอยต์" : "pts"} · ${steps} ${th ? "ก้าว" : "steps"}`,
      });
      shake.fire(0.6);
    } else {
      setSteps(nextSteps);
      setMult(nextMult);
      sfx.pop(nextSteps);
      fx.sparks(0.2, 0.2, "#fbbf24", 8);
      if (nextSteps === TREASURE_MAP.steps) {
        sfx.win(true);
        fx.confetti(80);
        setBanner({
          won: true,
          text: th ? "ถึงหีบสมบัติแล้ว!" : "Treasure reached!",
          sub: th ? "ถอนเงินเพื่อรับรางวัล" : "Cash out to collect",
        });
      } else {
        setBanner({ won: true, text: th ? `ก้าวที่ ${nextSteps} ปลอดภัย` : `Step ${nextSteps} safe`, sub: `×${nextMult.toFixed(2)}` });
      }
    }

    if (!wallet.demo && serverBalance !== null) {
      wallet.setWallet(serverBalance);
      void reloadHistory();
    }
    setBusy(false);
  }

  async function cashOut() {
    if (!roundId || busy || steps < 1) return;
    setBusy(true);
    const payout = Math.floor(stake * mult);

    if (wallet.demo) {
      wallet.applyDemoDelta(payout - stake);
      setDemoHistory((h) =>
        [{ id: String(Date.now()), stake, payout, net: payout - stake, label: `${steps}`, createdAt: new Date().toISOString() }, ...h].slice(0, 12),
      );
    } else {
      const { data, error } = await supabase.rpc("tcg_treasuremap_cashout", {
        p_round_idem: roundId,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setBusy(false);
        return;
      }
      const res = data as { payout_points: number; balance: number };
      wallet.setWallet(res.balance);
      void reloadHistory();
    }

    setRoundId(null);
    setBanner(outcomeFor({ th, stake, payout, label: `×${mult.toFixed(2)}` }));
    sfx.cashout();
    fx.confetti(70);
    fx.coins(0.5, 0.5, 16);
    shake.fire(0.5);
    setBusy(false);
  }

  return (
    <ArcadeLayout
      title={th ? "แผนที่สมบัติ" : "Treasure Map"}
      sub={
        th
          ? "เดินทีละก้าวบนแผนที่โจรสลัด · ×0.45 ต่อก้าว · กับดัก 34% · คืนทุน 96%"
          : "Walk the pirate chart · +×0.45 per step · 34% trap per step · 96% return"
      }
      stage={
        <FortuneStage
          accent="#f59e0b"
          banner={banner}
          fx={fx}
          minH="min-h-[28rem] sm:min-h-[32rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-amber-300/40 bg-amber-400/10 text-amber-200">
                  <Compass className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "ตัวคูณ" : "Multiplier"}</HudLabel>
                  <div className="font-display text-base font-black leading-tight text-amber-200">×{mult.toFixed(2)}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "ก้าว" : "Steps"} value={`${steps}/${TREASURE_MAP.steps}`} accent="#fde68a" />
                <StageStat label={th ? "ถอนได้" : "Cash value"} value={fmt(Math.floor(stake * mult))} accent="#fbbf24" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full max-w-[34rem] flex-col items-center gap-2", shake.className)} style={shake.style}>
            <Stage3D intensity={0.35} glow="#f59e0b" floor={false} className="w-full">
              <div className="relative mx-auto w-full overflow-hidden rounded-[20px] border-[6px] border-[#3b2410] bg-[#e8d4a8] shadow-[0_30px_70px_-34px_rgba(245,158,11,0.6)]">
                {/* parchment */}
                <div className="relative aspect-[4/3] w-full">
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,#f6e7c5,#e2caa0_55%,#cdae7c)]" />
                  <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:repeating-linear-gradient(0deg,rgba(120,72,20,0.14)_0_1px,transparent_1px_4px),repeating-linear-gradient(90deg,rgba(120,72,20,0.09)_0_1px,transparent_1px_5px)]" />
                  <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_38px_rgba(86,48,12,0.45)]" />
                  {/* burnt edges */}
                  <div className="pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_center,transparent_62%,black_100%)] bg-[radial-gradient(circle_at_0%_0%,#8a5a25,transparent_30%),radial-gradient(circle_at_100%_0%,#8a5a25,transparent_30%),radial-gradient(circle_at_0%_100%,#8a5a25,transparent_30%),radial-gradient(circle_at_100%_100%,#8a5a25,transparent_30%)]" />

                  <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
                    <defs>
                      <radialGradient id="island" cx="40%" cy="35%">
                        <stop offset="0%" stopColor="#f3e3bb" />
                        <stop offset="100%" stopColor="#cdb07c" />
                      </radialGradient>
                      <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#7fa9a0" />
                        <stop offset="100%" stopColor="#5f8f88" />
                      </linearGradient>
                    </defs>

                    {/* ocean wash */}
                    <path
                      d="M0 168 C 42 150, 74 178, 110 166 C 150 152, 170 176, 214 164 C 258 152, 288 176, 330 168 C 362 162, 382 174, 400 168 L400 300 L0 300 Z"
                      fill="url(#sea)"
                      opacity="0.35"
                    />
                    {[0, 1, 2, 3, 4].map((row) => (
                      <path
                        key={row}
                        d={`M${12 + row * 6} ${196 + row * 18} q 10 -5 20 0 t 20 0 t 20 0 t 20 0`}
                        fill="none"
                        stroke="#3f6a63"
                        strokeWidth="1.1"
                        opacity="0.28"
                      />
                    ))}

                    {/* coastline blobs */}
                    <path
                      d="M12 118 C 40 104, 58 122, 74 108 C 92 92, 74 70, 96 56 C 118 42, 138 60, 154 46 C 172 30, 200 44, 218 32 C 238 18, 262 34, 284 24 C 306 14, 330 30, 344 22 L344 0 L0 0 Z"
                      fill="url(#island)"
                      opacity="0.9"
                    />
                    <path
                      d="M12 118 C 40 104, 58 122, 74 108 C 92 92, 74 70, 96 56 C 118 42, 138 60, 154 46 C 172 30, 200 44, 218 32 C 238 18, 262 34, 284 24 C 306 14, 330 30, 344 22"
                      fill="none"
                      stroke="#7a4d1c"
                      strokeWidth="1.6"
                      opacity="0.55"
                    />

                    {/* route */}
                    <path d={ROUTE} fill="none" stroke="#7a4d1c" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1 7" opacity="0.8" />
                    <path
                      d={ROUTE}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeDasharray="1 7"
                      opacity="0.9"
                      style={{ strokeDashoffset: -steps * 24, transition: "stroke-dashoffset 500ms ease" }}
                    />

                    {/* start jetty */}
                    <g opacity="0.9">
                      <path d={`M${START.x - 18} ${START.y + 8} q 18 -6 36 0`} stroke="#5b3a16" strokeWidth="3" fill="none" />
                      <text x={START.x} y={START.y + 26} textAnchor="middle" fontSize="9" fill="#5b3a16" fontFamily="serif" fontWeight="bold">
                        {th ? "ท่าเรือ" : "HARBOUR"}
                      </text>
                    </g>

                    {/* islands + numbers */}
                    {STOPS.map((s, i) => {
                      const reached = steps > i;
                      const isTrap = trapAt === i;
                      return (
                        <g key={`${s.x}-${s.y}`}>
                          <ellipse cx={s.x} cy={s.y + 3} rx="13" ry="6" fill="#8a6a3a" opacity="0.25" />
                          <circle
                            cx={s.x}
                            cy={s.y}
                            r={i === STOPS.length - 1 ? 12 : 8.5}
                            fill={isTrap ? "#b91c1c" : reached ? "#15803d" : "#f6edda"}
                            stroke={isTrap ? "#7f1d1d" : "#5b3a16"}
                            strokeWidth="1.8"
                          />
                          {isTrap ? (
                            <text x={s.x} y={s.y + 3.6} textAnchor="middle" fontSize="11" fill="#fff" fontWeight="bold">✕</text>
                          ) : i === STOPS.length - 1 ? (
                            <text x={s.x} y={s.y + 4} textAnchor="middle" fontSize="12" fill={reached ? "#fff" : "#5b3a16"}>★</text>
                          ) : (
                            <text x={s.x} y={s.y + 3.2} textAnchor="middle" fontSize="8.5" fontWeight="bold" fill={reached ? "#fff" : "#5b3a16"}>
                              {i + 1}
                            </text>
                          )}
                        </g>
                      );
                    })}

                    {/* palm + rocks decoration */}
                    <g stroke="#4d3412" fill="none" strokeWidth="1.6" opacity="0.8">
                      <path d="M150 96 q 4 -14 12 -18" />
                      <path d="M150 96 q -10 -12 -14 -6" />
                      <path d="M150 96 q 14 -6 18 0" />
                      <path d="M338 132 l 12 -8 l 8 10 l -10 7 z" fill="#6b5330" opacity="0.5" />
                      <path d="M70 140 l 9 -6 l 6 8 l -8 6 z" fill="#6b5330" opacity="0.45" />
                    </g>

                    {/* compass rose */}
                    <g transform="translate(352, 56)" opacity="0.75">
                      <circle r="19" fill="none" stroke="#5b3a16" strokeWidth="1.4" />
                      <circle r="13" fill="none" stroke="#5b3a16" strokeWidth="0.8" strokeDasharray="2 2" />
                      <path d="M0 -18 L5 0 L0 18 L-5 0 Z" fill="#5b3a16" opacity="0.8" />
                      <text y="-22" textAnchor="middle" fontSize="8" fill="#5b3a16" fontWeight="bold">N</text>
                    </g>

                    {/* sea monster */}
                    <g opacity="0.35" fill="none" stroke="#3f6a63" strokeWidth="1.6">
                      <path d="M300 208 q 12 -16 24 0 q 12 16 24 0" />
                      <path d="M314 198 q -4 -12 6 -14" />
                      <circle cx="306" cy="206" r="1.4" fill="#3f6a63" />
                    </g>

                    {/* chest */}
                    <g transform={`translate(${52}, 28)`}>
                      <rect x="-10" y="-4" width="20" height="12" rx="2" fill="#8a5a25" stroke="#4d3412" strokeWidth="1.4" />
                      <path d="M-10 -4 q 10 -8 20 0" fill="#a06b2a" stroke="#4d3412" strokeWidth="1.4" />
                      <rect x="-2.5" y="0" width="5" height="6" fill="#fbbf24" stroke="#4d3412" strokeWidth="0.8" />
                    </g>
                  </svg>

                  {/* ship marker */}
                  <div
                    className="pointer-events-none absolute z-10 transition-[left,top] duration-500 ease-out"
                    style={{ left: `${(position.x / W) * 100}%`, top: `${(position.y / H) * 100}%`, transform: "translate(-50%, -80%)" }}
                  >
                    <div className={cn("relative", active && "arcade-float")}>
                      <svg viewBox="0 0 40 40" className="h-9 w-9 drop-shadow-[0_6px_6px_rgba(60,32,8,0.45)]">
                        <path d="M6 28 L34 28 L28 34 L12 34 Z" fill="#6b3f16" stroke="#3b2410" strokeWidth="1.4" />
                        <path d="M20 3 L20 27" stroke="#3b2410" strokeWidth="2" />
                        <path d="M21 5 L33 10 L21 15 Z" fill="#f8fafc" stroke="#3b2410" strokeWidth="1" />
                        <path d="M19 5 L7 10 L19 15 Z" fill="#fde68a" stroke="#3b2410" strokeWidth="1" />
                        <circle cx="20" cy="3" r="2" fill="#fbbf24" stroke="#3b2410" strokeWidth="1" />
                      </svg>
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 text-[8px] font-black uppercase tracking-[0.18em] text-[#5b3a16]">
                        {th ? "คุณ" : "You"}
                      </span>
                    </div>
                  </div>

                  {/* caption */}
                  <div className="pointer-events-none absolute bottom-2 left-3 text-[9px] font-black uppercase tracking-[0.2em] text-[#6b451c]/70">
                    {th ? "แผนที่โจรสลัด · 8 เกาะ" : "Pirate chart · 8 isles"}
                  </div>
                  {/* trap flash */}
                  {trapAt !== null && (
                    <div key={trapFlash} className="arcade-pop absolute inset-0 z-20 flex items-center justify-center bg-red-900/25">
                      <Skull className="h-16 w-16 text-red-200 drop-shadow" />
                    </div>
                  )}
                </div>
              </div>
            </Stage3D>

            <div className="grid w-full grid-cols-4 gap-1.5">
              {STOPS.map((_, i) => (
                <div
                  key={i}
                  className={cn(
                    "rounded-lg border px-1 py-1 text-center",
                    steps > i ? "border-amber-300/60 bg-amber-400/15" : "border-white/[0.07] bg-black/30",
                    trapAt === i && "border-red-400/70 bg-red-500/20",
                  )}
                >
                  <div className="text-[9px] font-bold text-white/50">{th ? `ก้าว ${i + 1}` : `Step ${i + 1}`}</div>
                  <div className="font-mono text-[10px] font-bold text-amber-200/90">×{(1 + (i + 1) * 0.45).toFixed(2)}</div>
                </div>
              ))}
            </div>
          </div>
        </FortuneStage>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={wallet.effectiveBalance} demo={wallet.demo} th={th} />
            <ResultSummary result={banner} className="lg:hidden" />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={busy || active} accent="#f59e0b" />
            {!active ? (
              <button
                type="button"
                disabled={busy || stake < config.min_points || stake > balance}
                onClick={begin}
                className="h-12 w-full rounded-xl bg-gradient-to-r from-amber-300 to-orange-500 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(245,158,11,0.9)] transition hover:brightness-110 disabled:opacity-40"
              >
                <MapPin className="mr-1.5 inline h-4 w-4" /> {th ? "ออกเดินทาง" : "Set sail"}
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy || maxed}
                  onClick={step}
                  className="h-12 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 font-display text-sm font-extrabold text-black transition hover:brightness-110 disabled:opacity-40"
                >
                  {th ? "ก้าวต่อไป" : "Next step"}
                </button>
                <button
                  type="button"
                  disabled={busy || steps < 1}
                  onClick={cashOut}
                  className="h-12 rounded-xl border border-emerald-300/50 bg-emerald-400/15 font-display text-sm font-extrabold text-emerald-200 transition hover:bg-emerald-400/25 disabled:opacity-40"
                >
                  {th ? "ถอน" : "Cash out"} {fmt(Math.floor(stake * mult))}
                </button>
              </div>
            )}
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ทุกก้าวมีโอกาส 34% เจอกับดัก — ยิ่งเดินไกล ยิ่งได้มาก" : "Each step has a 34% trap chance; the further you sail, the more it pays."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <HudLabel>{th ? "รางวัลตามก้าว" : "Reward ladder"}</HudLabel>
            <div className="mt-2 space-y-1.5">
              {STOPS.map((_, i) => {
                const n = i + 1;
                const value = 1 + n * 0.45;
                return (
                  <div
                    key={n}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-2 py-1.5",
                      steps >= n ? "border-amber-300/50 bg-amber-400/10" : "border-white/[0.06] bg-black/25",
                    )}
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full border border-amber-300/30 bg-amber-400/10 text-[9px] font-black text-amber-200">
                      {n}
                    </span>
                    <span className="flex-1 text-[11px] text-white/55">{th ? `ก้าวที่ ${n}` : `Step ${n}`}</span>
                    <span className="font-mono text-[10px] text-white/30">34% {th ? "กับดัก" : "trap"}</span>
                    <span className="w-12 text-right font-mono text-xs font-bold text-amber-300">×{value.toFixed(2)}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-4 text-white/30">
              <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-amber-300" />
              {th ? "ถอนได้ทุกเมื่อหลังก้าวแรก — ก้าวที่ 8 คือหีบสมบัติ" : "Cash out any time after the first step. Step 8 is the chest."}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-[10px] text-white/25">
              <Package className="h-3 w-3" /> {th ? "คืนทุน 96% ทุกก้าว" : "96% return on every step"}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={active ? (th ? "ตัวคูณ" : "Multiplier") : th ? "เดิมพัน" : "Stake"}
          value={active ? `×${mult.toFixed(2)} · ${fmt(Math.floor(stake * mult))}` : fmt(stake)}
          actionLabel={
            active
              ? maxed ? (th ? "ถอนสมบัติ" : "Claim the chest") : th ? "ก้าวต่อไป" : "Next step"
              : th ? "ออกเดินทาง" : "Set sail"
          }
          onAction={active ? (maxed ? cashOut : step) : begin}
          disabled={busy || (!active && (stake < config.min_points || stake > balance))}
          loading={busy}
          secondary={
            active && steps > 0 && !maxed ? (
              <button
                type="button"
                disabled={busy}
                onClick={cashOut}
                className="h-11 shrink-0 rounded-xl border border-emerald-300/50 bg-emerald-400/15 px-3 text-xs font-extrabold text-emerald-200 transition hover:bg-emerald-400/25 disabled:opacity-40"
              >
                {th ? "ถอน" : "Bank"}
              </button>
            ) : undefined
          }
        />
      }
    />
  );
}
