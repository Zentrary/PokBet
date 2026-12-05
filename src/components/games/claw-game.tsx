"use client";

import { useEffect, useRef, useState } from "react";
import { Anchor, ChevronLeft, ChevronRight, Gift, MoveHorizontal, Sparkles } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { BulbStrip, Stage3D, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, outcomeFor, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { CLAW_TIERS, resolveClaw, type ClawTier } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Gacha Claw (Round 80 rebuild).
 *
 * A glass cabinet with a gantry, a cable and a three-finger claw that actually
 * moves: it descends, closes on a capsule, lifts it, carries it to the chute on
 * the left and drops it. The capsule the claw closes on is coloured by the
 * multiplier the round resolved to, so the animation never lies.
 *
 * Prize table (96%): 25× at 0.8%, 8× at 2%, 3× at 6%, 1.5× at 28%, else 0×.
 */

type Phase = "idle" | "down" | "grab" | "up" | "carry" | "release";

const CHUTE_X = 12;
const FLOOR_CAPSULES = [
  CLAW_TIERS[0],
  CLAW_TIERS[3],
  CLAW_TIERS[1],
  CLAW_TIERS[4],
  CLAW_TIERS[2],
  CLAW_TIERS[3],
  CLAW_TIERS[4],
  CLAW_TIERS[2],
  CLAW_TIERS[3],
  CLAW_TIERS[4],
];

export function ClawGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("claw", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [pos, setPos] = useState(50);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [caught, setCaught] = useState<ClawTier | null>(null);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [round, setRound] = useState(0);

  const fx = useStageFx("#e879f9");
  const shake = useShake();
  const timers = useRef<number[]>([]);

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.detail?.multiplier !== undefined ? `${r.detail.multiplier}×` : "—",
        createdAt: r.created_at,
      }));

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;
  const clawX = phase === "carry" || phase === "release" ? CHUTE_X : pos;
  const dropping = phase === "down" || phase === "grab";
  const holding = phase === "up" || phase === "carry" || (phase === "release" && !!caught);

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

  /** The five-beat cabinet sequence. Total ≈ 2.8s, same as a real claw. */
  async function runClaw(tier: ClawTier, payout: number) {
    setCaught(tier);
    setPhase("down");
    sfx.clawMotor();
    await wait(720);
    setPhase("grab");
    sfx.clawGrab();
    await wait(380);
    setPhase("up");
    await wait(680);
    setPhase("carry");
    await wait(720);
    setPhase("release");
    await wait(420);
    if (tier.mult > 0) sfx.tray();
    fx.sparks(CHUTE_X / 100, 0.78, tier.color, 12);
    setBanner(outcomeFor({ th, stake, payout, label: tier.label, partialLabel: `${th ? "ได้" : "Caught"} ${tier.label}` }));
    if (tier.mult >= 8) {
      sfx.win(true);
      fx.confetti(80);
      fx.coins(CHUTE_X / 100, 0.8, 26);
      shake.fire(1);
    } else if (tier.mult > 1) {
      sfx.win();
      fx.coins(CHUTE_X / 100, 0.8, 12);
    } else if (tier.mult > 0) {
      sfx.push();
    } else {
      sfx.lose();
      shake.fire(0.4);
    }
    setPhase("idle");
  }

  async function drop() {
    if (busy || stake < config.min_points || stake > balance) return;
    setBusy(true);
    setBanner(null);
    setCaught(null);
    setRound((n) => n + 1);
    sfx.bet();

    let tier: ClawTier;
    let payout = 0;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      tier = resolveClaw(() => Math.random());
    } else {
      const { data, error } = await supabase.rpc("tcg_claw_play", {
        p_points: stake,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setBusy(false);
        return;
      }
      const res = data as { multiplier: number; payout_points: number; balance: number };
      tier = CLAW_TIERS.find((c) => c.mult === Number(res.multiplier)) ?? CLAW_TIERS[CLAW_TIERS.length - 1];
      payout = res.payout_points;
      serverBalance = res.balance;
    }

    if (wallet.demo) payout = Math.floor(stake * tier.mult);
    await runClaw(tier, payout);

    if (wallet.demo) {
      wallet.applyDemoDelta(payout - stake);
      setDemoHistory((h) =>
        [{ id: String(Date.now()), stake, payout, net: payout - stake, label: tier.label, createdAt: new Date().toISOString() }, ...h].slice(0, 12),
      );
    } else {
      wallet.setWallet(serverBalance);
      void reloadHistory();
    }
    setBusy(false);
  }

  return (
    <ArcadeLayout
      title={th ? "ตู้คีบกาชา" : "Gacha Claw"}
      sub={
        th
          ? "เลื่อนก้ามปู ปล่อยลงคีบแคปซูล · ทอง 25× (0.8%) · เงินคืน 96%"
          : "Slide the claw, drop it, lift a capsule · gold 25× at 0.8% · 96% return"
      }
      stage={
        <FortuneStage
          accent="#e879f9"
          banner={banner}
          fx={fx}
          minH="min-h-[27rem] sm:min-h-[31rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-fuchsia-300/40 bg-fuchsia-400/10 text-fuchsia-200">
                  <Anchor className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "ก้ามปู" : "Claw"}</HudLabel>
                  <div className="font-display text-base font-black leading-tight text-white">
                    {phase === "idle" ? (th ? "พร้อมหย่อน" : "Ready") : th ? PHASE_TH[phase] : PHASE_EN[phase]}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "ตำแหน่ง" : "Position"} value={`${Math.round(clawX)}%`} accent="#f0abfc" />
                <StageStat label={th ? "รางวัล" : "Prize"} value={caught?.label ?? "—"} accent={caught?.color ?? "#e879f9"} />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-3", shake.className)} style={shake.style}>
            <Stage3D intensity={0.6} glow="#e879f9" floor={false} className="w-full">
              <div className="relative mx-auto w-full max-w-[30rem]">
                {/* cabinet */}
                <div className="relative overflow-hidden rounded-[26px] border-[5px] border-[#241733] bg-gradient-to-b from-[#2a0f38] to-[#0a0512] shadow-[0_30px_70px_-30px_rgba(232,121,249,0.55),inset_0_0_40px_rgba(0,0,0,0.8)]">
                  {/* marquee */}
                  <div className="relative flex items-center justify-between gap-2 border-b border-fuchsia-300/20 bg-gradient-to-r from-fuchsia-600/30 via-purple-500/25 to-fuchsia-600/30 px-3 py-1.5">
                    <BulbStrip count={8} color="#f0abfc" className="flex-1" />
                    <span className="whitespace-nowrap font-display text-[11px] font-black uppercase tracking-[0.24em] text-fuchsia-100 drop-shadow-[0_0_8px_rgba(240,171,252,0.9)]">
                      Gacha Claw
                    </span>
                    <BulbStrip count={8} color="#f0abfc" className="flex-1" />
                  </div>

                  {/* glass playfield */}
                  <div
                    className="relative h-[15rem] cursor-pointer select-none sm:h-[17rem]"
                    onPointerDown={(event) => {
                      if (busy) return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      const next = Math.min(88, Math.max(12, ((event.clientX - rect.left) / rect.width) * 100));
                      setPos(Math.round(next));
                      sfx.tick();
                    }}
                  >
                    {/* back wall */}
                    <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_120%,rgba(232,121,249,0.18),transparent_60%),repeating-linear-gradient(90deg,rgba(255,255,255,0.04)_0_1px,transparent_1px_34px)]" />
                    <div className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-black/70 to-transparent" />
                    {/* prize chute on the left */}
                    <div className="absolute bottom-0 left-0 h-16 w-[16%] rounded-tr-xl border-r border-t border-white/15 bg-black/70 shadow-[inset_0_0_18px_rgba(0,0,0,0.9)]">
                      <div className="absolute inset-x-1 bottom-1 h-2 rounded bg-fuchsia-400/25" />
                      <span className="absolute inset-x-0 top-1 text-center text-[8px] font-bold uppercase tracking-widest text-white/30">
                        {th ? "ช่องรับ" : "Chute"}
                      </span>
                    </div>

                    {/* rail + carriage */}
                    <div className="absolute left-2 right-2 top-3 h-1.5 rounded-full bg-gradient-to-b from-white/25 to-white/5 shadow-inner" />
                    <div
                      className="absolute top-0 z-20 -translate-x-1/2"
                      style={{
                        left: `${clawX}%`,
                        transition: "left 620ms cubic-bezier(0.3, 0.8, 0.3, 1)",
                      }}
                    >
                      <div className="mx-auto h-3 w-8 rounded-md border border-white/20 bg-gradient-to-b from-slate-300/70 to-slate-600/70 shadow" />
                      <div
                        className="mx-auto w-0.5 bg-gradient-to-b from-slate-200/60 to-slate-400/30"
                        style={{
                          height: dropping ? "8.4rem" : "1.6rem",
                          transition: "height 620ms cubic-bezier(0.3, 0.8, 0.3, 1)",
                        }}
                      />
                      <div className="relative -mt-1">
                        <Claw open={phase !== "grab" && !holding} />
                        {holding && caught && (
                          <div
                            className="absolute left-1/2 top-[3.2rem] h-5 w-5 -translate-x-1/2 rounded-full border border-white/40 shadow-[0_0_12px_rgba(255,255,255,0.35)]"
                            style={{ background: `radial-gradient(circle at 35% 30%, #ffffff, ${caught.color} 55%, #00000055)` }}
                          />
                        )}
                      </div>
                    </div>

                    {/* capsule floor */}
                    <div className="absolute inset-x-[18%] bottom-2 flex flex-wrap items-end justify-center gap-1">
                      {FLOOR_CAPSULES.map((capsule, i) => {
                        const isPrize = caught !== null && i === 6;
                        return (
                          <span
                            key={`${round}-${i}`}
                            className={cn(
                              "relative h-7 w-7 rounded-full border border-white/25 shadow-[inset_-3px_-4px_8px_rgba(0,0,0,0.45),inset_2px_3px_6px_rgba(255,255,255,0.35)] transition",
                              isPrize && "scale-110 ring-2 ring-white/50",
                            )}
                            style={{
                              background: `radial-gradient(circle at 35% 28%, #ffffff, ${capsule.color} 60%, #00000088)`,
                              transform: `translateY(${(i % 3) * -3}px)`,
                            }}
                          >
                            <span className="absolute left-1/2 top-1/2 h-1.5 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/35" />
                          </span>
                        );
                      })}
                    </div>

                    {/* glass reflection */}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.05] to-white/[0.12]" />
                    <div className="pointer-events-none absolute -left-1/3 top-0 h-full w-1/2 -skew-x-12 bg-white/[0.045]" />
                    <div className="pointer-events-none absolute inset-0 rounded-sm ring-1 ring-inset ring-white/10" />
                  </div>

                  {/* control deck */}
                  <div className="border-t border-white/10 bg-black/50 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={th ? "เลื่อนซ้าย" : "Move left"}
                        disabled={busy}
                        onClick={() => {
                          sfx.tick();
                          setPos((p) => Math.max(12, p - 6));
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-white/[0.06] text-white/70 hover:bg-white/12 disabled:opacity-40"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <div className="relative flex-1">
                        <input
                          type="range"
                          min={12}
                          max={88}
                          value={pos}
                          disabled={busy}
                          onChange={(e) => setPos(Number(e.target.value))}
                          aria-label={th ? "ตำแหน่งก้ามปู" : "Claw position"}
                          className="w-full accent-fuchsia-400"
                        />
                        <div className="pointer-events-none absolute inset-x-0 -top-1 flex justify-between text-[9px] text-white/25">
                          <span>12</span>
                          <span>50</span>
                          <span>88</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={th ? "เลื่อนขวา" : "Move right"}
                        disabled={busy}
                        onClick={() => {
                          sfx.tick();
                          setPos((p) => Math.min(88, p + 6));
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-white/[0.06] text-white/70 hover:bg-white/12 disabled:opacity-40"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* caught banner */}
                {caught && phase === "release" && (
                  <div className="arcade-pop absolute inset-x-0 bottom-16 flex items-center justify-center gap-2">
                    <Gift className="h-6 w-6" style={{ color: caught.color }} />
                    <span className="font-display text-2xl font-black" style={{ color: caught.color }}>
                      {caught.label}
                    </span>
                  </div>
                )}
              </div>
            </Stage3D>
          </div>
        </FortuneStage>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={wallet.effectiveBalance} demo={wallet.demo} th={th} />
            <ResultSummary result={banner} className="lg:hidden" />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={busy} accent="#e879f9" />
            <button
              type="button"
              disabled={busy || stake < config.min_points || stake > balance}
              onClick={drop}
              className="h-12 w-full rounded-xl bg-gradient-to-r from-fuchsia-500 to-purple-500 font-display text-base font-extrabold text-white shadow-[0_10px_28px_-14px_rgba(232,121,249,0.9)] transition hover:brightness-110 disabled:opacity-40"
            >
              <Anchor className="mr-1.5 inline h-4 w-4" /> {busy ? (th ? "กำลังคีบ..." : "Grabbing...") : th ? "ปล่อยก้ามปู" : "Drop the claw"}
            </button>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ตำแหน่งก้ามปูเป็นภาพประกอบ — ผลลัพธ์ถูกกำหนดจากตารางรางวัล" : "Aiming is for fun; the paytable decides the prize."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <HudLabel>{th ? "ตารางรางวัล" : "Prize table"}</HudLabel>
              <span className="flex items-center gap-1 text-[10px] text-white/30">
                <MoveHorizontal className="h-3 w-3" /> 96%
              </span>
            </div>
            <div className="mt-2 space-y-1.5">
              {CLAW_TIERS.map((tier) => (
                <div key={tier.label} className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                  <span className="h-3 w-3 rounded-full" style={{ background: tier.color }} />
                  <span className="flex-1 text-[11px] text-white/60">{th ? TH_NAME[tier.mult] : tier.name}</span>
                  <span className="font-mono text-xs font-bold text-white">{tier.label}</span>
                  <span className="w-10 text-right font-mono text-[10px] text-white/35">{((tier.weight / 10000) * 100).toFixed(1)}%</span>
                </div>
              ))}
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[10px] text-white/30">
              <Sparkles className="h-3 w-3 text-fuchsia-300" /> {th ? "แคปซูลทองคือรางวัลสูงสุด" : "The gold capsule is the top prize."}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน" : "Stake"}
          value={fmt(stake)}
          actionLabel={busy ? (th ? "กำลังคีบ…" : "Grabbing…") : th ? "หยอดคีบ" : "Drop the claw"}
          onAction={drop}
          disabled={busy || stake < config.min_points || stake > balance}
          loading={busy}
        />
      }
    />
  );
}

/** Three-finger claw, closed or open. */
function Claw({ open }: { open: boolean }) {
  return (
    <div className="relative h-10 w-10">
      <div className="absolute left-1/2 top-0 h-3 w-6 -translate-x-1/2 rounded-b-md border border-white/30 bg-gradient-to-b from-slate-200 to-slate-500 shadow" />
      <div className="absolute left-1/2 top-2.5 h-2 w-2 -translate-x-1/2 rounded-full bg-fuchsia-400 shadow-[0_0_8px_#e879f9]" />
      {[-1, 0, 1].map((dir) => (
        <span
          key={dir}
          className="absolute left-1/2 top-4 h-6 w-1 origin-top rounded-full bg-gradient-to-b from-slate-200 to-slate-500"
          style={{
            transform: `translateX(-50%) rotate(${dir * (open ? 32 : 8)}deg) translateY(${open ? -1 : 2}px)`,
            transition: "transform 300ms ease-out",
            marginLeft: `${dir * 5}px`,
          }}
        />
      ))}
    </div>
  );
}

const PHASE_TH: Record<Phase, string> = {
  idle: "พร้อมหย่อน",
  down: "กำลังหย่อน",
  grab: "กำแคปซูล",
  up: "กำลังยกขึ้น",
  carry: "กำลังเลื่อน",
  release: "ปล่อยรางวัล",
};

const PHASE_EN: Record<Phase, string> = {
  idle: "Ready",
  down: "Descending",
  grab: "Closing",
  up: "Lifting",
  carry: "Carrying",
  release: "Dropping",
};

const TH_NAME: Record<number, string> = {
  25: "แคปซูลทอง",
  8: "แคปซูลชมพู",
  3: "แคปซูลเขียว",
  1.5: "แคปซูลฟ้า",
  0: "แคปซูลเปล่า",
};
