"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Crown, Info, Sparkles, Star, Zap } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { BulbRing, StageChip, Stage3D, useCountUp, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, outcomeFor, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import {
  MEGA_WHEEL_SLICES,
  MEGA_WHEEL_TIERS,
  megaWheelRotationFor,
  megaWheelSliceAt,
  resolveMegaWheel,
} from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Mega Wheel (Round 80 rebuild).
 *
 * The board is a real 50-slice wheel drawn from `MEGA_WHEEL_SLICES` — the same
 * array the SQL CASE maps slice numbers from — so what the pointer lands on is
 * exactly what the server paid. The rim has running bulbs, the wheel sits in a
 * tilted 3D stage, and the spin is animated on rAF so the notch clicks follow
 * the actual slice boundaries instead of a guessed interval.
 */

const STEP = 360 / MEGA_WHEEL_SLICES.length;

/** 10 → "10", 1.5 → "1.5" (never "1.50"). */
function fmtMult(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(n < 1 ? 2 : 1).replace(/0$/, "");
}
const SPIN_MS = 4600;

/** Slices worth printing on the rim: anything that pays real money. */
const LABELLED = new Set([10, 5, 3, 2, 1.5]);

const wheelGradient = MEGA_WHEEL_SLICES.map((slice, i) => {
  const start = i * STEP;
  const end = (i + 1) * STEP;
  return `${slice.color} ${start}deg ${end - 0.5}deg, #0a0c12 ${end - 0.5}deg ${end}deg`;
}).join(", ");

export function MegaWheelGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("megawheel", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [lastIndex, setLastIndex] = useState<number | null>(null);
  const [landed, setLanded] = useState(0);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);

  const fx = useStageFx("#a855f7");
  const shake = useShake();
  const rotationRef = useRef(0);
  const rafRef = useRef(0);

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
  const lastSlice = lastIndex === null ? null : MEGA_WHEEL_SLICES[lastIndex];
  const shownMult = useCountUp(lastSlice?.mult ?? 0, 480);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  /** Animate to the slice the round resolved to, clicking every notch on the way. */
  const spinTo = useCallback((index: number) => {
    const from = rotationRef.current;
    const base = megaWheelRotationFor(index, 6);
    // Always travel forwards by at least five full turns from wherever we are.
    const to = base + 360 * Math.ceil((from + 5 * 360 - base) / 360);
    const started = performance.now();
    let lastTick = 0;
    let lastSlice = megaWheelSliceAt(from);

    return new Promise<void>((resolve) => {
      const tick = (now: number) => {
        const t = Math.min(1, (now - started) / SPIN_MS);
        // easeOutQuint: fast launch, long dramatic crawl over the last quarter
        const eased = 1 - (1 - t) ** 5;
        const angle = from + (to - from) * eased;
        rotationRef.current = angle;
        setRotation(angle);

        const slice = megaWheelSliceAt(angle);
        if (slice !== lastSlice) {
          lastSlice = slice;
          if (now - lastTick > 42 && t < 0.94) {
            lastTick = now;
            sfx.spinTick();
          }
        }
        if (t < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rotationRef.current = to % 360;
          setRotation(to % 360);
          sfx.wheelStop();
          resolve();
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    });
  }, []);

  async function spin() {
    if (spinning || stake < config.min_points || stake > balance) return;
    setSpinning(true);
    setBanner(null);
    sfx.bet();
    sfx.spinStart();

    let index: number;
    let payout = 0;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      index = resolveMegaWheel(() => Math.random()).index;
    } else {
      const { data, error } = await supabase.rpc("tcg_megawheel_play", {
        p_points: stake,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setSpinning(false);
        return;
      }
      const res = data as { segment: number; multiplier: number; payout_points: number; balance: number };
      index = Math.max(0, Math.min(MEGA_WHEEL_SLICES.length - 1, res.segment - 1));
      payout = res.payout_points;
      serverBalance = res.balance;
    }

    await spinTo(index);
    const slice = MEGA_WHEEL_SLICES[index];
    setLastIndex(index);
    setLanded((n) => n + 1);

    if (wallet.demo) {
      payout = Math.floor(stake * slice.mult);
      wallet.applyDemoDelta(payout - stake);
      setDemoHistory((h) =>
        [{ id: String(Date.now()), stake, payout, net: payout - stake, label: slice.label, createdAt: new Date().toISOString() }, ...h].slice(0, 12),
      );
    } else {
      wallet.setWallet(serverBalance);
      void reloadHistory();
    }

    const cents = stake > 0 ? payout / stake : 0;
    const result = outcomeFor({ th, stake, payout, label: slice.label });
    setBanner(result);

    if (slice.mult >= 5) {
      sfx.win(true);
      fx.confetti(90);
      fx.coins(0.5, 0.5, 26);
      fx.ring(0.5, 0.5, slice.color);
      shake.fire(1.1);
    } else if (payout > stake) {
      sfx.win();
      fx.coins(0.5, 0.5, 14);
      fx.ring(0.5, 0.5, slice.color);
    } else if (payout > 0) {
      sfx.push();
      fx.sparks(0.5, 0.5, "#94a3b8", 10);
    } else if (cents === 0) {
      sfx.lose();
      shake.fire(0.5);
    }
    setSpinning(false);
  }

  const tierRows = MEGA_WHEEL_TIERS.map((tier) => ({
    ...tier,
    chance: (tier.count / MEGA_WHEEL_SLICES.length) * 100,
  }));

  return (
    <ArcadeLayout
      title={th ? "วงล้อเมกะ" : "Mega Wheel"}
      sub={
        th
          ? "วงล้อ 50 ช่องจริง · แจ็คพอต 10× (1%) · 0.5× คืนครึ่ง · RTP 96%"
          : "A real 50-slice wheel · 10× jackpot at 1% · 0.5× gives half back · 96% RTP"
      }
      stage={
        <FortuneStage accent="#a855f7" banner={banner} hud={<WheelHud th={th} lastLabel={lastSlice?.label ?? null} shownMult={shownMult} spinning={spinning} />} fx={fx}>
          <div className={cn("flex w-full flex-col items-center justify-center gap-3", shake.className)} style={shake.style}>
            <Stage3D intensity={0.8} glow="#a855f7" className="relative flex items-center justify-center" floor={false}>
              {/* pointer */}
              <div
                key={landed}
                className={cn(
                  "absolute -top-1 left-1/2 z-30 -translate-x-1/2 drop-shadow-[0_4px_10px_rgba(0,0,0,0.7)]",
                  landed > 0 && "arcade-pop",
                )}
              >
                <div className="h-0 w-0 border-x-[11px] border-t-[18px] border-x-transparent border-t-amber-300" />
                <div className="mx-auto -mt-1 h-2 w-2 rounded-full bg-amber-200 shadow-[0_0_12px_#fcd34d]" />
              </div>

              <div className="relative aspect-square w-[17.5rem] sm:w-[21rem]">
                <div className="absolute -inset-4 rounded-full bg-violet-500/25 blur-2xl" />
                <BulbRing count={30} radius={48.5} color="#f5c24b" speed={2.2} className="z-20" />
                {/* static outer rim */}
                <div className="absolute inset-0 rounded-full border-[10px] border-[#151321] shadow-[inset_0_0_0_2px_#ffffff22,0_24px_60px_-20px_rgba(168,85,247,0.85)]" />
                <div
                  className="absolute inset-0 rounded-full"
                  style={{ background: "repeating-conic-gradient(#ffffff26 0 0.55deg, transparent 0.55deg 7.2deg)" }}
                />
                {/* the wheel */}
                <div
                  className="absolute inset-[10px] rounded-full"
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    background: `conic-gradient(from 0deg, ${wheelGradient})`,
                    boxShadow: "inset 0 0 40px rgba(0,0,0,0.65)",
                  }}
                >
                  <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
                    {MEGA_WHEEL_SLICES.map((slice, i) =>
                      LABELLED.has(slice.mult) ? (
                        <text
                          key={i}
                          x="50"
                          y="13.5"
                          transform={`rotate(${i * STEP + STEP / 2} 50 50)`}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill={slice.ink}
                          fontSize={slice.mult === 10 ? 4.6 : 3.9}
                          fontWeight={900}
                          style={{ fontFamily: "var(--font-display, system-ui)", letterSpacing: "-0.02em" }}
                        >
                          {slice.label}
                        </text>
                      ) : null,
                    )}
                  </svg>
                </div>
                {/* hub */}
                <div className="absolute left-1/2 top-1/2 z-20 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 border-amber-200/70 bg-gradient-to-b from-[#241a3a] to-[#0b0814] shadow-[0_0_26px_rgba(245,194,75,0.45),inset_0_2px_6px_rgba(255,255,255,0.25)]">
                  <Crown className="h-5 w-5 text-amber-300" />
                  <span className="mt-0.5 text-[8px] font-black uppercase tracking-[0.18em] text-amber-200/80">Mega</span>
                </div>
                {/* landing flash */}
                {landed > 0 && <div key={`flash-${landed}`} className="arcade-ring absolute inset-0 rounded-full border-2 border-amber-200/70" />}
              </div>
            </Stage3D>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {tierRows
                .filter((t) => t.mult > 0)
                .map((tier) => (
                  <span
                    key={tier.label}
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold",
                      lastSlice?.label === tier.label ? "border-amber-300/70 bg-amber-300/15 text-amber-200" : "border-white/10 bg-black/40 text-white/55",
                    )}
                  >
                    {tier.label} · {tier.chance.toFixed(0)}%
                  </span>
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
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={spinning} accent="#a855f7" />
            <button
              type="button"
              disabled={spinning || stake < config.min_points || stake > balance}
              onClick={spin}
              className="relative h-12 w-full overflow-hidden rounded-xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-400 font-display text-base font-extrabold text-black shadow-[0_10px_30px_-12px_rgba(168,85,247,0.9)] transition hover:brightness-110 disabled:opacity-40"
            >
              <span className="arcade-glint pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 bg-white/40" />
              <Zap className="mr-1.5 inline h-4 w-4" /> {spinning ? (th ? "กำลังหมุน..." : "Spinning...") : th ? "หมุนวงล้อ" : "Spin the wheel"}
            </button>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ทุกช่องมีโอกาสตามจำนวนช่องจริงบนวงล้อ — ไม่มีการล็อกผล" : "Every slice is weighted by how many times it appears on the rim."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <div className="flex items-center gap-2">
              <Info className="h-3.5 w-3.5 text-white/40" />
              <HudLabel>{th ? "ตารางจ่าย · 50 ช่อง" : "Paytable · 50 slices"}</HudLabel>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
              {tierRows.map((tier) => (
                <div key={tier.label} className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-black/25 px-2.5 py-1.5">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: tier.color }} />
                    <span className="text-white/70">{tier.label}</span>
                  </span>
                  <span className="font-mono text-[11px] font-bold text-white/85">{tier.chance.toFixed(0)}%</span>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[10px] text-white/30">
              <Star className="h-3 w-3 text-amber-300" />
              {th ? "10× ออก 1 ใน 50 · จ่ายคืนเฉลี่ย 96%" : "10× lands once in 50 spins · 96% return"}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน" : "Stake"}
          value={fmt(stake)}
          actionLabel={spinning ? (th ? "กำลังหมุน…" : "Spinning…") : th ? "หมุนวงล้อ" : "Spin the wheel"}
          onAction={spin}
          disabled={spinning || stake < config.min_points || stake > balance}
          loading={spinning}
        />
      }
    />
  );
}

function WheelHud({ th, lastLabel, shownMult, spinning }: { th: boolean; lastLabel: string | null; shownMult: number; spinning: boolean }) {
  return (
    <>
      <div className="flex items-center gap-2">
        <span className={cn("flex h-6 w-6 items-center justify-center rounded-full border", spinning ? "border-amber-300/60 bg-amber-300/15 text-amber-200" : "border-white/10 bg-white/5 text-white/40")}>
          <Sparkles className="h-3.5 w-3.5" />
        </span>
        <div>
          <HudLabel>{th ? "ช่องที่เพิ่งออก" : "Last slice"}</HudLabel>
          <div className="font-display text-base font-black leading-tight text-white">{lastLabel ?? "—"}</div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <StageChip label={th ? "ตัวคูณ" : "Multiplier"} value={`×${fmtMult(shownMult)}`} accent="#f5c24b" />
        <StageChip label={th ? "ช่อง" : "Slices"} value="50" accent="#c4b5fd" />
      </div>
    </>
  );
}
