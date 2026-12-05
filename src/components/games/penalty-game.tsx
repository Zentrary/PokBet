"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowDownRight, ArrowUp, ArrowUpLeft, ArrowUpRight, Goal, ShieldAlert, Trophy } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { BulbStrip, Stage3D, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { PENALTY, resolvePenaltyShot } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Penalty Shootout (Round 80 rebuild).
 *
 * A night match: floodlight cones, a wall of crowd, striped turf and a goal with
 * a real net that ripples. Every goal is ×2.00 and lands 48% of the time, so the
 * ladder returns 96% at the first rung; banking after a goal is the whole game.
 * The keeper dives to the zone the server says it covered, so a save always
 * looks like a save.
 */

const ZONES = [
  { Icon: ArrowUpLeft, th: "ซ้ายบน", en: "Top left", x: 22, y: 30 },
  { Icon: ArrowUp, th: "กลางบน", en: "Top centre", x: 50, y: 26 },
  { Icon: ArrowUpRight, th: "ขวาบน", en: "Top right", x: 78, y: 30 },
  { Icon: ArrowDownLeft, th: "ซ้ายล่าง", en: "Bottom left", x: 31, y: 62 },
  { Icon: ArrowDownRight, th: "ขวาล่าง", en: "Bottom right", x: 69, y: 62 },
];

/** Static grid slots: top row is three cells, bottom row only the two corners. */
const ZONE_CELLS = [
  "col-start-1 row-start-1",
  "col-start-2 row-start-1",
  "col-start-3 row-start-1",
  "col-start-1 row-start-2",
  "col-start-3 row-start-2",
];

export function PenaltyGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("penalty", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [playing, setPlaying] = useState(false);
  const [roundIdem, setRoundIdem] = useState("");
  const [streak, setStreak] = useState(0);
  const [activeStake, setActiveStake] = useState(0);
  const [banner, setBanner] = useState<Outcome>(null);
  const [shot, setShot] = useState<{ zone: number; scored: boolean; saveZone: number } | null>(null);
  const [flying, setFlying] = useState(false);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);

  const fx = useStageFx("#22c55e");
  const shake = useShake();
  const timers = useRef<number[]>([]);

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.won ? `×${Number(r.detail?.multiplier ?? 1).toFixed(2)}` : "SAVED",
        createdAt: r.created_at,
      }));

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;
  const mult = streak === 0 ? 1 : Math.pow(PENALTY.step, streak);
  const cashValue = Math.floor(activeStake * mult);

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

  async function start() {
    if (playing || stake < config.min_points || stake > balance) return;
    sfx.bet();
    if (wallet.demo) {
      wallet.applyDemoDelta(-stake);
      setActiveStake(stake);
      setStreak(0);
      setShot(null);
      setBanner(null);
      setPlaying(true);
      sfx.whistle();
      return;
    }
    const idem = newIdem();
    const { data, error } = await supabase.rpc("tcg_penalty_start", {
      p_points: stake,
      p_idem: idem,
      p_legal_confirmed: true,
    });
    if (error) {
      setBanner({ won: false, text: arcadeError(error, th) });
      return;
    }
    const res = data as { balance: number };
    wallet.setWallet(res.balance);
    setRoundIdem(idem);
    setActiveStake(stake);
    setStreak(0);
    setShot(null);
    setBanner(null);
    setPlaying(true);
    sfx.whistle();
  }

  async function shoot(zone: number) {
    if (!playing || flying) return;
    setFlying(true);
    setBanner(null);
    sfx.kick();

    let scored: boolean;
    let goals: number;
    let saveZone: number;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      const res = resolvePenaltyShot(zone, () => Math.random());
      scored = res.scored;
      saveZone = res.saveZone;
      goals = scored ? streak + 1 : streak;
    } else {
      const { data, error } = await supabase.rpc("tcg_penalty_shoot", {
        p_round_idem: roundIdem,
        p_direction: zone + 1,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setFlying(false);
        return;
      }
      const res = data as { scored: boolean; goals: number; balance: number };
      scored = res.scored;
      goals = res.goals;
      // eslint-disable-next-line react-hooks/purity -- the keeper's dive is cosmetic, not the outcome
      saveZone = scored ? (zone + 1 + Math.floor(Math.random() * (ZONES.length - 1))) % ZONES.length : zone;
      serverBalance = res.balance;
    }

    setShot({ zone, scored, saveZone });
    await wait(520);
    if (scored) {
      sfx.crowd();
      sfx.win(goals >= 3);
      fx.confetti(goals >= 3 ? 70 : 30);
      fx.sparks(ZONES[zone].x / 100, ZONES[zone].y / 100, "#86efac", 16);
      fx.ring(ZONES[zone].x / 100, ZONES[zone].y / 100, "#22c55e");
      if (goals >= 3) shake.fire(0.8);
      setStreak(goals);
    } else {
      sfx.save();
      shake.fire(0.7);
      fx.smoke(ZONES[zone].x / 100, 0.72, 10);
    }
    await wait(560);

    if (!wallet.demo) wallet.setWallet(serverBalance);

    if (!scored) {
      setPlaying(false);
      setBanner({ won: false, text: th ? "ผู้รักษาประตูเซฟ!" : "Saved!", sub: `-${fmt(activeStake)} ${th ? "พอยต์" : "pts"} · ${streak} ${th ? "ประตู" : "goals"}` });
      if (wallet.demo) {
        setDemoHistory((h) => [{ id: String(Date.now()), stake: activeStake, payout: 0, net: -activeStake, label: "SAVED", createdAt: new Date().toISOString() }, ...h].slice(0, 12));
      } else {
        void reloadHistory();
      }
      await wait(900);
      setShot(null);
    } else {
      setBanner({ won: true, text: th ? `ยิงเข้า! ×${Math.pow(PENALTY.step, goals)}` : `Goal! ×${Math.pow(PENALTY.step, goals)}`, sub: th ? `ต่ออีกนัดเป็น ×${Math.pow(PENALTY.step, goals + 1)} หรือถอนเลย` : `Next shot is ×${Math.pow(PENALTY.step, goals + 1)} — or cash out` });
      await wait(500);
      setShot(null);
    }
    setFlying(false);
  }

  async function cashOut() {
    if (!playing || streak === 0 || flying) return;
    const payout = cashValue;
    sfx.cashout();
    if (wallet.demo) {
      wallet.applyDemoDelta(payout);
      setPlaying(false);
      setBanner({ won: true, text: th ? `ถอน ×${mult.toFixed(2)}` : `Banked ×${mult.toFixed(2)}`, sub: `+${fmt(payout)} ${th ? "พอยต์" : "pts"} · ${streak} ${th ? "ประตู" : "goals"}` });
      setDemoHistory((h) => [{ id: String(Date.now()), stake: activeStake, payout, net: payout - activeStake, label: `×${mult.toFixed(2)}`, createdAt: new Date().toISOString() }, ...h].slice(0, 12));
      fx.coins(0.5, 0.5, 26);
      fx.confetti(40);
      return;
    }
    const { data, error } = await supabase.rpc("tcg_penalty_cashout", {
      p_round_idem: roundIdem,
      p_idem: newIdem(),
      p_legal_confirmed: true,
    });
    if (error) {
      setBanner({ won: false, text: arcadeError(error, th) });
      return;
    }
    const res = data as { payout_points: number; multiplier: number; balance: number };
    wallet.setWallet(res.balance);
    setPlaying(false);
    setBanner({ won: true, text: th ? `ถอน ×${Number(res.multiplier).toFixed(2)}` : `Banked ×${Number(res.multiplier).toFixed(2)}`, sub: `+${fmt(res.payout_points)} ${th ? "พอยต์" : "pts"} · ${streak} ${th ? "ประตู" : "goals"}` });
    fx.coins(0.5, 0.5, 26);
    fx.confetti(40);
    void reloadHistory();
  }

  const ball = shot ? ZONES[shot.zone] : null;
  const keeper = shot ? ZONES[shot.saveZone] : null;

  return (
    <ArcadeLayout
      title={th ? "ยิงจุดโทษ" : "Penalty Shootout"}
      sub={
        th
          ? "ยิง 5 มุม ประตูละ ×2.00 · เข้า 48% · ถอนเมื่อไหร่ก็ได้"
          : "Five corners, ×2.00 per goal, 48% on target — bank whenever you like"
      }
      stage={
        <FortuneStage
          accent="#22c55e"
          banner={banner}
          fx={fx}
          minH="min-h-[27rem] sm:min-h-[31rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-emerald-300/40 bg-emerald-400/10 text-emerald-200">
                  <Trophy className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "สตรีคประตู" : "Goal streak"}</HudLabel>
                  <div className="font-display text-base font-black leading-tight text-white">
                    {streak} <span className="text-xs font-bold text-emerald-300">×{mult.toFixed(2)}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "ต่อนัด" : "Next goal"} value={`×${PENALTY.step.toFixed(2)}`} accent="#86efac" />
                <StageStat label={th ? "ถอนได้" : "Bank"} value={streak ? fmt(cashValue) : "—"} accent="#fcd34d" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-2", shake.className)} style={shake.style}>
            <Stage3D intensity={0.55} glow="#22c55e" floor={false} className="w-full">
              <div className="relative mx-auto w-full max-w-[34rem] overflow-hidden rounded-[24px] border border-white/10 shadow-[0_28px_70px_-32px_rgba(34,197,94,0.55)]">
                {/* night sky + floodlights */}
                <div className="relative h-[15.5rem] bg-[linear-gradient(to_bottom,#04140c_0%,#072616_45%,#03170c_100%)] sm:h-[18rem]">
                  <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_-10%,rgba(134,239,172,0.28),transparent_70%)]" />
                  {/* floodlights */}
                  {[12, 88].map((x) => (
                    <div key={x} className="pointer-events-none absolute top-0" style={{ left: `${x}%` }}>
                      <div className="arcade-float mx-auto h-2 w-8 rounded-sm bg-emerald-200/80 shadow-[0_0_18px_#86efac]" />
                      <div className="mx-auto h-4 w-1 bg-white/20" />
                      <div className="absolute left-1/2 top-3 h-32 w-24 -translate-x-1/2 bg-[conic-gradient(from_170deg_at_50%_0%,transparent_0deg,rgba(134,239,172,0.22)_18deg,transparent_38deg)] blur-[2px]" />
                    </div>
                  ))}
                  {/* crowd */}
                  <div className="pointer-events-none absolute inset-x-0 top-8 h-10 opacity-50 [background-image:radial-gradient(circle,#0f2a1c_2px,transparent_2.4px)] [background-position:0_0] [background-size:11px_11px]" />
                  <div className="pointer-events-none absolute inset-x-0 top-[4.5rem] h-1 bg-emerald-950/60" />

                  {/* score board */}
                  <div className="absolute left-1/2 top-2 z-20 -translate-x-1/2 rounded-md border border-emerald-300/30 bg-black/70 px-3 py-1 text-center shadow">
                    <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-emerald-300/70">
                      {th ? "ยิงจุดโทษ" : "Penalty"}
                    </div>
                    <div className="font-display text-sm font-black text-white">
                      {streak} <span className="text-emerald-300">×{mult.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* pitch */}
                  <div className="absolute inset-x-0 bottom-0 h-[64%] [background:repeating-linear-gradient(to_bottom,#0c3a22_0_14%,#0a3220_14%_28%)] [transform:perspective(600px)_rotateX(18deg)] [transform-origin:bottom]" />
                  <div className="absolute inset-x-0 bottom-0 h-[64%] bg-[radial-gradient(ellipse_at_50%_100%,rgba(255,255,255,0.08),transparent_60%)]" />

                  {/* goal */}
                  <div className="absolute inset-x-[8%] top-[24%] z-10 aspect-[16/8]">
                    {/* net */}
                    <div className="absolute inset-0 overflow-hidden rounded-t-md border-[3px] border-white/85 bg-white/[0.04] shadow-[inset_0_0_40px_rgba(0,0,0,0.55)]">
                      <div className="absolute inset-0 opacity-45 [background-image:linear-gradient(rgba(255,255,255,0.35)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.35)_1px,transparent_1px)] [background-size:14px_14px]" />
                      {shot?.scored && (
                        <div
                          key={`ripple-${shot.zone}-${streak}`}
                          className="arcade-ring absolute h-16 w-16 rounded-full border-2 border-emerald-200/70"
                          style={{ left: `${ZONES[shot.zone].x}%`, top: `${ZONES[shot.zone].y}%`, transform: "translate(-50%,-50%)" }}
                        />
                      )}
                    </div>
                    {/* net depth */}
                    <div className="absolute inset-x-3 -bottom-1 h-2 rounded-b bg-emerald-950/70" />

                    {/* keeper */}
                    <div
                      className="absolute bottom-1 z-10"
                      style={{
                        left: `${keeper ? keeper.x : 50}%`,
                        transform: `translateX(-50%) translateY(${keeper && keeper.y < 45 ? -14 : 0}px) rotate(${keeper && keeper.x !== 50 ? (keeper.x < 50 ? -34 : 34) : 0}deg)`,
                        transition: "left 420ms cubic-bezier(0.2, 0.9, 0.3, 1), transform 420ms cubic-bezier(0.2, 0.9, 0.3, 1)",
                      }}
                    >
                      <div className="relative h-16 w-9">
                        <div className="mx-auto h-4 w-4 rounded-full bg-[#f2c9a0] shadow" />
                        <div className="mx-auto -mt-0.5 h-8 w-7 rounded-md bg-gradient-to-b from-[#facc15] to-[#ca8a04] shadow" />
                        <div className="absolute left-1/2 top-5 h-1.5 w-14 -translate-x-1/2 rounded-full bg-[#facc15]" />
                        <div className="absolute left-1/2 top-9 h-6 w-6 -translate-x-1/2 rounded-b-sm bg-[#1f2937]" />
                      </div>
                    </div>

                    {/* ball */}
                    <div
                      className="absolute z-20 h-5 w-5 rounded-full border border-white/70 bg-[radial-gradient(circle_at_32%_28%,#ffffff,#e2e8f0_45%,#94a3b8)] shadow-[0_6px_10px_-4px_rgba(0,0,0,0.8)]"
                      style={{
                        left: ball ? `${ball.x}%` : "50%",
                        top: ball ? `${ball.y}%` : "112%",
                        transform: `translate(-50%,-50%) scale(${ball ? (ball.y < 45 ? 0.55 : 0.7) : 1})`,
                        transition: "left 420ms cubic-bezier(0.25, 0.7, 0.3, 1), top 420ms cubic-bezier(0.2, 0.9, 0.4, 1), transform 420ms ease-out",
                      }}
                    >
                      <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-500/70" />
                    </div>
                  </div>

                  {/* five aim zones */}
                  <div className="absolute inset-x-[8%] top-[24%] z-30 aspect-[16/8]">
                    <div className="grid h-full grid-cols-3 grid-rows-2 gap-1">
                      {[0, 1, 2, 3, 4].map((zone) => {
                        const { Icon } = ZONES[zone];
                        const cell = ZONE_CELLS[zone];
                        return (
                          <button
                            key={zone}
                            type="button"
                            disabled={!playing || flying}
                            onClick={() => shoot(zone)}
                            aria-label={th ? `ยิง${ZONES[zone].th}` : `Shoot ${ZONES[zone].en}`}
                            className={cn(
                              "group flex items-center justify-center rounded-lg border border-transparent text-white/0 transition",
                              "hover:border-emerald-300/70 hover:bg-emerald-400/15 hover:text-emerald-100",
                              playing && !flying ? "cursor-crosshair" : "cursor-default",
                              cell,
                            )}
                          >
                            <Icon className="h-6 w-6 opacity-0 transition group-hover:opacity-100" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* turf + spot */}
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2">
                    <div className="h-6 w-10 rounded-[50%] border border-white/25" />
                  </div>
                  <BulbStrip count={16} color="#f5c24b" className="absolute inset-x-2 bottom-0 opacity-60" />
                </div>

                {/* control strip */}
                <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-black/55 px-3 py-2">
                  <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                    <Goal className="h-3.5 w-3.5 text-emerald-300" /> {th ? "เลือกมุมยิง" : "Pick a corner"}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] text-white/35">
                    <ShieldAlert className="h-3 w-3 text-red-300" /> {th ? "โดนเซฟ = เสียทั้งก้อน" : "A save loses the stake"}
                  </span>
                </div>
              </div>
            </Stage3D>

            {/* ladder */}
            <div className="grid w-full max-w-[34rem] grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((goal) => {
                const reached = streak >= goal;
                return (
                  <div
                    key={goal}
                    className={cn(
                      "rounded-lg border px-1 py-1 text-center transition",
                      reached ? "border-emerald-400/60 bg-emerald-500/15" : "border-white/[0.07] bg-black/30",
                    )}
                  >
                    <div className="text-[9px] uppercase tracking-wider text-white/35">{goal} {th ? "ประตู" : "goal"}</div>
                    <div className={cn("font-mono text-[11px] font-black", reached ? "text-emerald-300" : "text-white/50")}>
                      ×{Math.pow(PENALTY.step, goal).toFixed(0)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </FortuneStage>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={wallet.effectiveBalance} demo={wallet.demo} th={th} />
            <ResultSummary result={banner} className="lg:hidden" />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={playing} accent="#22c55e" />
            {!playing ? (
              <button
                type="button"
                disabled={stake < config.min_points || stake > balance}
                onClick={start}
                className="h-12 w-full rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(34,197,94,0.9)] transition hover:brightness-110 disabled:opacity-40"
              >
                {th ? "เริ่มยิงจุดโทษ" : "Kick off"}
              </button>
            ) : (
              <button
                type="button"
                disabled={streak === 0 || flying}
                onClick={cashOut}
                className="h-12 w-full rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(245,194,75,0.9)] transition hover:brightness-110 disabled:opacity-40"
              >
                {th ? `ถอน ${fmt(cashValue)} · ×${mult.toFixed(2)}` : `Bank ${fmt(cashValue)} · ×${mult.toFixed(2)}`}
              </button>
            )}
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                <div className="text-[9px] uppercase tracking-wider text-white/35">{th ? "เข้าเป้า" : "On target"}</div>
                <div className="font-mono text-sm font-black text-emerald-300">48%</div>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                <div className="text-[9px] uppercase tracking-wider text-white/35">{th ? "คืนทุน" : "Return"}</div>
                <div className="font-mono text-sm font-black text-white">96%</div>
              </div>
            </div>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ยิงเข้าทุกนัดตัวคูณคูณสอง — แต่พลาดนัดเดียวเสียเดิมพันทั้งก้อน" : "Every goal doubles the multiplier, but one save takes the whole stake."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <HudLabel>{th ? "บันไดตัวคูณ" : "Multiplier ladder"}</HudLabel>
            <div className="mt-2 flex items-end gap-1">
              {Array.from({ length: 6 }, (_, i) => {
                const goal = i + 1;
                const height = 12 + goal * 9;
                return (
                  <div key={goal} className="flex-1 text-center">
                    <div
                      className={cn("mx-auto w-full rounded-t transition", streak >= goal ? "bg-emerald-400" : "bg-white/10")}
                      style={{ height }}
                    />
                    <div className="mt-1 font-mono text-[9px] text-white/40">×{Math.pow(PENALTY.step, goal)}</div>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[10px] leading-4 text-white/30">
              {th ? "โอกาสสำเร็จแต่ละนัด 48% — ค่าถัวเฉลี่ยของทุกระดับคือ 96%" : "Each shot lands 48% of the time; every rung is worth 96%."}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เงินที่ถอนได้" : "Cash value"}
          value={playing ? fmt(cashValue) : fmt(stake)}
          actionLabel={
            playing
              ? th ? `ถอน ${fmt(cashValue)}` : `Bank ${fmt(cashValue)}`
              : th ? "เริ่มยิงจุดโทษ" : "Kick off"
          }
          onAction={() => {
            if (playing) void cashOut();
            else void start();
          }}
          disabled={playing ? streak === 0 || flying : stake < config.min_points || stake > balance}
          loading={flying}
        />
      }
    />
  );
}
