"use client";

import { useEffect, useRef, useState } from "react";
import { Footprints, HandCoins } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobileBarButton, MobilePlayBar, scrollToGameStage, ResultBanner, Seg, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useDeferredEffect } from "@/lib/use-deferred-effect";
import { useGameConfig, useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { ChickenSprite, FinishFlag, NestPad, RoadCar } from "@/components/games/casino/chicken-sprite";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * Chicken Road (Round 52): walk the little Torchic-chick across 20 steps; every
 * step one lane is secretly deadly (6/5/4/3/2 lanes across the five difficulties
 * since the 5-lane round) and the multiplier grows (1 − edge) × (lanes/(lanes−1))^step.
 * Stop and collect whenever you like.
 * Server: tcg_chicken_*; killers stay secret until the round ends.
 */

const STEPS = 20;

type Difficulty = "easy" | "normal" | "medium" | "hard" | "extreme";
type Progress = {
  step: number;
  lanes: number;
  difficulty: Difficulty;
  path: number[];
  multiplier: number;
  hit_step?: number;
  hit_lane?: number;
};
type View = {
  round_id: string;
  status: string;
  stake_value: number;
  payout_value: number;
  progress: Progress;
  balance?: number;
  killers?: number[];
  payout_points?: number;
  hit?: boolean;
  refunded?: boolean;
};

const LANES: Record<Difficulty, number> = { easy: 6, normal: 5, medium: 4, hard: 3, extreme: 2 };

function round4(n: number) {
  return Math.round(n * 10000) / 10000;
}

export function ChickenGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useGameConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("chicken", profile?.id ?? null);
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  // Enhancement: Win Celebration
  const { state: winState, celebrate: celebrateWin } = useWinCelebration();

  // Enhancement: Fullscreen Particles
  const { trigger: triggerParticles } = useFullscreenParticles();

  const [pointsText, setPointsText] = useState("100");
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"idle" | "alive" | "busted" | "cashed" | "cancelled">("idle");
  const [stake, setStake] = useState(0);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [revealedKillers, setRevealedKillers] = useState<number[] | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const roundId = useRef<string | null>(null);
  const demoKillers = useRef<number[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.chicken_max_stake || 10000);
  const cap = Number(config.chicken_max_multiplier || 5000);
  const edge = Number(config.chicken_edge_percent || 3);
  const balance = demo ? demoWallet.balance : wallet;
  const lanes = progress?.lanes ?? LANES[difficulty];
  const step = progress?.step ?? 0;
  const mult = progress?.multiplier ?? 1;
  const potential = Math.floor(stake * Math.min(mult, cap));
  const chickenLane = progress && progress.path.length > 0 ? progress.path[progress.path.length - 1] : 0;
  const canStart =
    config.chicken_enabled &&
    !configLoading &&
    !busy &&
    status !== "alive" &&
    points >= config.min_points &&
    points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const multAt = (s: number, l: number) => round4((1 - edge / 100) * Math.pow(l / (l - 1), s));

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ left: Math.max(0, step * 62 - 40), behavior: "smooth" });
  }, [step]);

  const pushDemoRound = (won: boolean, payout: number, stakeValue: number, steps: number, m: number) => {
    setDemoRounds((r) =>
      [
        {
          created_at: new Date().toISOString(),
          won,
          stake_value: stakeValue,
          payout_value: payout,
          detail: { steps, multiplier: m },
        } as RoundRow,
        ...r,
      ].slice(0, 8),
    );
  };

  const adopt = (v: View) => {
    roundId.current = v.round_id;
    setStatus(
      v.status === "alive" ? "alive" : v.status === "cashed" ? "cashed" : v.status === "cancelled" ? "cancelled" : "busted",
    );
    setStake(Number(v.stake_value));
    setProgress(v.progress);
    if (Array.isArray(v.killers)) setRevealedKillers(v.killers.map(Number));
    if (typeof v.balance === "number") setWallet(v.balance);
  };

  const settleBanner = (v: View) => {
    if (v.status === "cashed") {
      const payout = Number(v.payout_points ?? v.payout_value ?? 0);
      sfx.cashout();
      setBanner({
        won: true,
        text: v.progress.step >= STEPS ? (th ? "ข้ามสำเร็จ!" : "Crossed!") : `${th ? "ก้าวที่" : "Rung"} ${v.progress.step}`,
        sub: `+${fmt(payout)} ${th ? "พอยต์" : "points"} · ×${Number(v.progress.multiplier).toFixed(2)}`,
      });
      if (!demo) void reloadHistory();
    } else if (v.status === "busted") {
      sfx.roast();
      setBanner({
        won: false,
        text: th ? "โดนรถชน!" : "Hit!",
        sub: `-${fmt(stake)} ${th ? "พอยต์" : "points"} · ${th ? "ก้าวที่" : "stopped at step"} ${v.progress.step + 1}`,
      });
      if (!demo) void reloadHistory();
    }
  };

  useDeferredEffect(() => {
    if (!profile || demo) return;
    void supabase
      .from("tcg_arcade_rounds")
      .select("id,stake_value,status,payout_value,progress")
      .eq("user_id", profile.id)
      .eq("game", "chicken")
      .eq("status", "alive")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        const d = data as { id: string; stake_value: number; status: string; payout_value: number; progress: Progress };
        adopt({ round_id: d.id, status: d.status, stake_value: d.stake_value, payout_value: d.payout_value, progress: d.progress });
      });
  }, [profile?.id, demo]);

  const start = async () => {
    if (!canStart) return;
    setBanner(null);
    setRevealedKillers(null);
    setBusy(true);
    const l = LANES[difficulty];
    if (demo) {
      demoWallet.spend(points);
      demoKillers.current = Array.from({ length: STEPS }, () => Math.floor(Math.random() * l));
      roundId.current = uid();
      setStatus("alive");
      setStake(points);
      setProgress({ step: 0, lanes: l, difficulty, path: [], multiplier: 1 });
      setBusy(false);
      sfx.bet();
      return;
    }
    const { data, error } = await supabase.rpc("tcg_chicken_start", {
      p_points: points,
      p_difficulty: difficulty,
      p_idem: uid(),
      p_legal_confirmed: true,
    });
    setBusy(false);
    if (error) {
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    sfx.bet();
    adopt(data as View);
  };

  const stepInto = async (lane: number) => {
    if (busy || status !== "alive" || !progress) return;
    setBusy(true);
    if (demo) {
      if (lane === demoKillers.current[step]) {
        const np: Progress = { ...progress, hit_step: step, hit_lane: lane };
        setProgress(np);
        setRevealedKillers([...demoKillers.current]);
        setStatus("busted");
        sfx.roast();
        setBanner({ won: false, text: th ? "โดนรถชน!" : "Hit!", sub: `-${fmt(stake)} ${th ? "พอยต์" : "points"}` });
        pushDemoRound(false, 0, stake, step, mult);
      } else {
        const ns = step + 1;
        const nm = multAt(ns, lanes);
        const np: Progress = { ...progress, step: ns, path: [...progress.path, lane], multiplier: nm };
        if (ns >= STEPS) {
          const payout = Math.floor(stake * Math.min(nm, cap));
          demoWallet.gain(payout);
          setProgress(np);
          setRevealedKillers([...demoKillers.current]);
          setStatus("cashed");
          sfx.cashout();
          setBanner({ won: true, text: th ? "ข้ามสำเร็จ!" : "Crossed!", sub: `+${fmt(payout)} ${th ? "พอยต์" : "points"} · ×${nm.toFixed(2)}` });
          pushDemoRound(true, payout, stake, ns, nm);
        } else {
          setProgress(np);
          sfx.cluck();
        }
      }
      setBusy(false);
      return;
    }
    const { data, error } = await supabase.rpc("tcg_chicken_step", { p_round_id: roundId.current, p_lane: lane });
    setBusy(false);
    if (error) {
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    const v = data as View;
    adopt(v);
    if (v.status === "alive") sfx.cluck();
    else settleBanner(v);
  };

  const cashout = async () => {
    if (busy || status !== "alive" || step < 1) return;
    setBusy(true);
    if (demo) {
      const payout = Math.floor(stake * Math.min(mult, cap));
      demoWallet.gain(payout);
      setRevealedKillers([...demoKillers.current]);
      setStatus("cashed");
      setBusy(false);
      sfx.cashout();
      setBanner({ won: true, text: `${th ? "ก้าวที่" : "Rung"} ${step}`, sub: `+${fmt(payout)} ${th ? "พอยต์" : "points"} · ×${mult.toFixed(2)}` });
      pushDemoRound(payout > stake, payout, stake, step, mult);
      return;
    }
    const { data, error } = await supabase.rpc("tcg_chicken_cashout", { p_round_id: roundId.current });
    setBusy(false);
    if (error) {
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    const v = data as View;
    adopt(v);
    settleBanner(v);
  };

  const settled = status === "busted" || status === "cashed";

  return (
    <ArcadeLayout
      title={th ? "ไก่ข้ามถนน" : "Chicken Road"}
      sub={th ? "ข้ามถนน 20 ก้าว · หยุดเก็บเงินได้ทุกเมื่อ" : "Walk the chick across 20 steps — one hidden danger lane each, collect anytime"}
      stage={
        <div className="relative flex min-h-[24rem] flex-col overflow-hidden px-4 py-6 sm:px-6">
          <ResultBanner className="landscape-phone-order-last" won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-white/40">
              {th ? "ถนน 20 ก้าว" : "20-step road"}
            </div>
            <div className="font-mono text-xs tabular-nums text-white/50">
              {th ? "ก้าวที่" : "Step"} <span className="font-bold text-white">{step}/{STEPS}</span>
              <span className="text-white/25"> · </span>×{mult.toFixed(2)}
            </div>
          </div>

          <div className="chicken-scene relative overflow-hidden rounded-2xl border border-white/[0.07]">
            {/* grass verges + the lane dashes painted on the tarmac */}
            {/* a low city skyline behind the road, drawn as boxes so it costs nothing */}
            <svg className="pointer-events-none absolute inset-x-0 top-0 h-9 w-full opacity-[0.55]" viewBox="0 0 400 36" preserveAspectRatio="none" aria-hidden>
              {[
                [0, 14, 26, 22], [28, 20, 18, 16], [48, 9, 30, 27], [80, 17, 14, 19],
                [96, 6, 24, 30], [122, 19, 20, 17], [144, 12, 34, 24], [180, 21, 16, 15],
                [198, 8, 28, 28], [228, 16, 22, 20], [252, 11, 18, 25], [272, 19, 30, 17],
                [304, 7, 22, 29], [328, 15, 26, 21], [356, 20, 18, 16], [376, 10, 24, 26],
              ].map(([x, y, w, h], i) => (
                <g key={i}>
                  <rect x={x} y={y} width={w} height={h} fill="#0d1c26" />
                  {Array.from({ length: Math.max(1, Math.floor(h / 9)) }, (_, r) => (
                    <rect key={r} x={x + 4} y={y + 5 + r * 8} width={Math.max(2, w - 8)} height="2" fill="#8affc0" opacity={[0.16, 0.26, 0.12, 0.2][(i + r) % 4]} />
                  ))}
                </g>
              ))}
            </svg>
            <div className="chicken-verge pointer-events-none absolute inset-x-0 top-0 h-8" />
            <div className="chicken-verge pointer-events-none absolute inset-x-0 bottom-0 h-7 rotate-180" />
            <div ref={scrollRef} className="relative overflow-x-auto px-3 pb-3 pt-1 [scrollbar-width:thin]">
              <div className="chicken-lanes relative flex min-w-max gap-1.5">
                {/* the road itself — asphalt, painted lane lines and lamp pools, all under
                    the columns so the cells read as one surface instead of a grid of boxes */}
                <div className="pointer-events-none absolute inset-0" aria-hidden>
                  <div className="absolute inset-x-0" style={{ top: 38, height: lanes * 50 - 6 }}>
                    <div className="chicken-road" />
                    {Array.from({ length: Math.max(0, lanes - 1) }, (_, i) => (
                      <div key={i} className="chicken-lane-line" style={{ top: (i + 1) * 50 - 3 }} />
                    ))}
                  </div>
                </div>
                {/* street lamps down the verge, spaced along the whole road */}
                {[6, 30, 54, 78].map((left) => (
                  <svg key={left} className="pointer-events-none absolute -top-1 h-14 w-10" style={{ left: `${left}%` }} viewBox="0 0 32 56" aria-hidden>
                    <rect x="14" y="10" width="2.2" height="38" rx="1" fill="#2a3a44" />
                    <path d="M14 10 Q16 4 22 5" stroke="#2a3a44" strokeWidth="2.2" fill="none" strokeLinecap="round" />
                    <ellipse cx="23" cy="7" rx="5" ry="2.8" fill="#d9f7e6" opacity="0.85" />
                    <path d="M18 8 L28 8 L34 34 L12 34 Z" fill="url(#chkLamp)" opacity="0.5" />
                    <defs>
                      <linearGradient id="chkLamp" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#eafff2" stopOpacity="0.45" />
                        <stop offset="100%" stopColor="#eafff2" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                  </svg>
                ))}
                {/* start nest */}
                <div className="flex w-16 shrink-0 flex-col gap-1.5">
                  <div className="h-8 text-center font-mono text-[10px] leading-8 tracking-[0.16em] text-white/30">START</div>
                  <div
                    className={cn(
                      "relative flex flex-1 items-center justify-center rounded-xl border",
                      status === "alive" && step === 0
                        ? "border-gold/50 bg-gold/10"
                        : "border-white/[0.07] bg-white/[0.03]",
                    )}
                    style={{ minHeight: `${lanes * 44 + (lanes - 1) * 6}px` }}
                  >
                    {step === 0 && status !== "busted" && status !== "cashed" ? (
                      <span className="relative z-10 flex flex-col items-center">
                        <ChickenSprite pose={busy ? "walk" : "idle"} className="chicken-hop h-[3.6rem] w-[3.6rem]" />
                        <NestPad className="-mt-5 h-10 w-14 opacity-80" />
                      </span>
                    ) : (
                      <span className="relative z-10 flex flex-col items-center gap-1">
                        <Footprints className="h-5 w-5 text-white/25" />
                        <NestPad className="h-8 w-11 opacity-40" />
                      </span>
                    )}
                  </div>
                </div>

                {Array.from({ length: STEPS }, (_, c) => {
                  const done = c < step;
                  const isNext = status === "alive" && c === step;
                  const isHitCol = progress?.hit_step === c;
                  return (
                    <div key={c} className="flex w-[3.4rem] shrink-0 flex-col gap-1.5">
                      <div
                        className={cn(
                          "rounded-md px-1 py-1 text-center font-mono text-[11px] tabular-nums leading-tight",
                          isNext ? "bg-cyan-300/15 font-bold text-cyan-200" : "text-white/35",
                        )}
                      >
                        <div>{c + 1}</div>
                        <div>×{multAt(c + 1, lanes).toFixed(2)}</div>
                      </div>
                      {Array.from({ length: lanes }, (_, l) => {
                        const chosen = done && progress?.path[c] === l;
                        const killerHere = revealedKillers?.[c] === l;
                        const isHit = isHitCol && progress?.hit_lane === l;
                        const chickenHere = status === "alive" && step > 0 && c === step - 1 && l === chickenLane;
                        const contents = isHit ? (
                          <span className="chicken-dead block">
                            <ChickenSprite pose="dead" className="h-12 w-12" />
                          </span>
                        ) : chickenHere ? (
                          <ChickenSprite pose={busy ? "walk" : "idle"} className="chicken-hop h-12 w-12" />
                        ) : killerHere && settled ? (
                          <RoadCar className="chk-car h-9 w-[4.2rem]" />
                        ) : chosen ? (
                          <Footprints className="h-4 w-4" />
                        ) : isNext ? (
                          <span className="text-white/45">?</span>
                        ) : (
                          <span className="text-white/15">·</span>
                        );
                        const cls = isHit
                          ? "border-red-400/70 bg-red-500/25 text-red-100"
                          : chickenHere
                            ? "border-gold/60 bg-gold/[0.10] text-gold"
                            : killerHere && settled
                              ? "border-red-300/25 bg-red-500/[0.10] text-red-300/80"
                              : chosen
                                ? "border-emerald-300/30 bg-emerald-400/[0.09] text-emerald-300"
                                : isNext
                                  ? "border-cyan-300/40 bg-cyan-300/[0.10] text-white/70 hover:border-cyan-300/70 hover:bg-cyan-300/20 hover:text-white cursor-pointer"
                                  : "border-transparent bg-transparent text-white/20 hover:border-white/10 hover:bg-white/[0.04]";
                        return isNext ? (
                          <button
                            key={l}
                            type="button"
                            disabled={busy}
                            onClick={() => stepInto(l)}
                            className={cn("flex h-11 items-center justify-center rounded-xl border font-mono text-sm transition", cls)}
                          >
                            {contents}
                          </button>
                        ) : (
                          <div key={l} className={cn("flex h-11 items-center justify-center rounded-xl border font-mono text-sm", cls)}>
                            {contents}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}

                {/* finish line */}
                <div className="flex w-12 shrink-0 flex-col gap-1.5">
                  <div className="h-8" />
                  <div
                    className={cn(
                      "flex flex-1 items-center justify-center rounded-xl border border-emerald-300/25 bg-emerald-400/[0.07]",
                      step >= STEPS && "border-emerald-300/70 bg-emerald-400/20",
                    )}
                    style={{ minHeight: `${lanes * 44 + (lanes - 1) * 6}px` }}
                  >
                    <FinishFlag className="h-full max-h-16 w-8" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              { label: th ? "ตัวคูณตอนนี้" : "Multiplier", value: `×${mult.toFixed(2)}` },
              { label: th ? "ถอนตอนนี้ได้" : "Cash out", value: step >= 1 ? fmt(potential) : "—" },
              { label: th ? "ก้าวถัดไป" : "Next step", value: step < STEPS ? `×${multAt(step + 1, lanes).toFixed(2)}` : "—" },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-white/[0.07] bg-black/25 px-2 py-2.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-white/35">{s.label}</div>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">{s.value}</div>
              </div>
            ))}
          </div>
          {status === "alive" && (
            <p className="mt-3 text-center text-xs text-white/40">
              {th ? "เลือกช่องเพื่อก้าวต่อไป" : "Click a lane in the highlighted column to step"}
            </p>
          )}
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            {status === "alive" ? (
              <>
                <div className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-sm text-white/60">
                  {th ? "เดิมพันรอบนี้" : "This round"}: <span className="font-mono font-bold text-white">{fmt(stake)}</span>
                  <span className="text-white/30"> · </span>
                  {th ? "ก้าว" : "step"} <span className="font-mono font-bold text-gold">{step}/{STEPS}</span>
                </div>
                <Button onClick={cashout} disabled={busy || step < 1} className="w-full">
                  <HandCoins className="mr-1.5 h-4 w-4" />
                  {step < 1 ? (th ? "ก้าวแรกก่อนถึงถอนได้" : "One step to cash out") : `${th ? "ถอน" : "Cash out"} ${fmt(potential)}`}
                </Button>
                <p className="text-center text-[12px] text-white/35">
                  {th ? `ตัวคูณสูงสุด ×${fmt(cap)} · ครบ 20 ก้าวจ่ายเต็มทันที` : `Cap ×${fmt(cap)} · step 20 pays at once`}
                </p>
              </>
            ) : (
              <>
                <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy} />
                <div>
                  <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                    {th ? "ความยาก" : "Difficulty"}
                  </div>
                  <Seg
                    value={difficulty}
                    onChange={setDifficulty}
                    disabled={busy}
                    options={[
                      { value: "easy", label: th ? "ง่าย" : "Easy" },
                      { value: "normal", label: th ? "ปกติ" : "Normal" },
                      { value: "medium", label: th ? "กลาง" : "Medium" },
                      { value: "hard", label: th ? "ยาก" : "Hard" },
                      { value: "extreme", label: th ? "โหด" : "Extreme" },
                    ]}
                  />
                  <p className="mt-1.5 text-[12px] text-white/35">
                    {th
                      ? `แต่ละก้าวโต ×${multAt(1, LANES[difficulty]).toFixed(2)} · เลนอันตราย 1 จาก ${LANES[difficulty]}`
                      : `×${multAt(1, LANES[difficulty]).toFixed(2)} per step · 1 danger in ${LANES[difficulty]} lanes`}
                  </p>
                </div>
                {!demo && !profile ? (
                  <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                    {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real points, or switch to demo mode"}
                  </p>
                ) : (
                  <Button onClick={start} disabled={!canStart} className="w-full">
                    {busy ? (th ? "กำลังเตรียมถนน…" : "Setting the road…") : th ? "เริ่มข้ามถนน" : "Start crossing"}
                  </Button>
                )}
              </>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => {
              const d = row.detail as { steps?: number; multiplier?: number } | null;
              return d?.steps !== undefined
                ? `${th ? "ถึงก้าว" : "Step"} ${d.steps} · ×${Number(d.multiplier ?? 0).toFixed(2)}`
                : `${fmt(row.stake_value)} → ${fmt(row.payout_value)}`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={status === "alive" ? (th ? "ถอนได้ตอนนี้" : "Cash-out value") : th ? "เดิมพัน" : "Stake"}
          value={status === "alive" ? `${fmt(potential)} ${th ? "พอยต์" : "pts"} · ×${mult.toFixed(2)}` : `${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={status === "alive" ? step < 1 ? (th ? "เลือกเลนแรก" : "Choose first lane") : th ? "ถอน" : "Cash out" : th ? "เริ่มข้ามถนน" : "Start crossing"}
          onAction={() => {
            if (status !== "alive") void start();
            else if (step < 1) scrollToGameStage();
            else void cashout();
          }}
          disabled={busy || (status !== "alive" && !canStart)}
          loading={busy}
          secondary={status === "alive" ? (
            <MobileBarButton label={th ? "ไปยังถนนเพื่อเลือกเลน" : "Go to the road to choose a lane"} onClick={scrollToGameStage}>
              {th ? "เลือกเลน" : "Choose lane"}
            </MobileBarButton>
          ) : null}
        />
      }
    />
  );
}
