"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { HandCoins } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobileBarButton, MobilePlayBar, scrollToGameStage, ResultBanner, Seg, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { fmtMult } from "@/components/games/originals-kit";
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

  // Centre the live column inside the road instead of guessing at 62px per step: the
  // cell width changes between phone / tablet / desktop, and the player must never have
  // to hunt for the column they are allowed to tap.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const active = el.querySelector<HTMLElement>(".chk-cell.is-play");
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (!active) {
      el.scrollTo({ left: 0, behavior: reduced ? "auto" : "smooth" });
      return;
    }
    const left = active.offsetLeft - el.clientWidth / 2 + active.offsetWidth / 2;
    el.scrollTo({ left: Math.max(0, left), behavior: reduced ? "auto" : "smooth" });
  }, [step, status, lanes]);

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
        sub: `+${fmt(payout)} ${th ? "พอยต์" : "points"} · ×${fmtMult(Number(v.progress.multiplier))}`,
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
          setBanner({ won: true, text: th ? "ข้ามสำเร็จ!" : "Crossed!", sub: `+${fmt(payout)} ${th ? "พอยต์" : "points"} · ×${fmtMult(nm)}` });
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
      setBanner({ won: true, text: `${th ? "ก้าวที่" : "Rung"} ${step}`, sub: `+${fmt(payout)} ${th ? "พอยต์" : "points"} · ×${fmtMult(mult)}` });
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
      compactLayout
      title={th ? "ไก่ข้ามถนน" : "Chicken Road"}
      sub={th ? "ข้ามถนน 20 ก้าว · หยุดเก็บเงินได้ทุกเมื่อ" : "Walk the chick across 20 steps — one hidden danger lane each, collect anytime"}
      stage={
        // DESIGN PASS (2026-12-13): the road is now a real board, not a strip of boxes.
        //  - a numbered lane gutter that never scrolls away, so "which lane am I on?" is answered
        //  - one continuous tarmac with painted lane dashes + a hard grid edge on every tile
        //  - the live column gets a spotlight, 44px+ targets and a readable "?" marker
        //  - the multiplier for every step is a high-contrast chip in the column header
        //  - a HUD row (stake / step / multiplier / cash-out) and a 20-segment progress rail
        //    replace the tiny grey footer that failed contrast at phone size.
        <div className="chicken-stage">
          <div className="chk-hud">
            {[
              { k: "stake", label: th ? "เดิมพัน" : "Stake", value: fmt(status === "alive" || settled ? stake : points) },
              { k: "step", label: th ? "ก้าว" : "Step", value: `${step}/${STEPS}` },
              { k: "mult", label: th ? "ตัวคูณ" : "Multiplier", value: `×${fmtMult(mult)}` },
              { k: "cash", label: th ? "ถอนได้" : "Cash out", value: step >= 1 && status === "alive" ? fmt(potential) : "—" },
            ].map((item) => (
              <div key={item.k} className={cn("chk-hud__cell", `is-${item.k}`)}>
                <span className="chk-hud__label">{item.label}</span>
                <span className="chk-hud__value">{item.value}</span>
              </div>
            ))}
          </div>

          <div className="chicken-scene">
            {/* a low city skyline behind the road, drawn as boxes so it costs nothing */}
            <svg className="chk-skyline" viewBox="0 0 400 36" preserveAspectRatio="none" aria-hidden>
              {[
                [0, 14, 26, 22], [28, 20, 18, 16], [48, 9, 30, 27], [80, 17, 14, 19],
                [96, 6, 24, 30], [122, 19, 20, 17], [144, 12, 34, 24], [180, 21, 16, 15],
                [198, 8, 28, 28], [228, 16, 22, 20], [252, 11, 18, 25], [272, 19, 30, 17],
                [304, 7, 22, 29], [328, 15, 26, 21], [356, 20, 18, 16], [376, 10, 24, 26],
              ].map(([x, y, w, h], i) => (
                <g key={i}>
                  <rect x={x} y={y} width={w} height={h} fill="#0b1a22" />
                  {Array.from({ length: Math.max(1, Math.floor(h / 9)) }, (_, r) => (
                    <rect key={r} x={x + 4} y={y + 5 + r * 8} width={Math.max(2, w - 8)} height="2" fill="#8affc0" opacity={[0.22, 0.34, 0.16, 0.26][(i + r) % 4]} />
                  ))}
                </g>
              ))}
            </svg>

            <div className="chk-board">
              <div className="chk-board__bar">
                <span className="chk-legend">
                  <span className="chk-legend__road" aria-hidden />
                  {th ? `ถนน ${lanes} เลน · มีรถซ่อน 1 เลนทุกก้าว` : `${lanes} lanes · one hidden car per step`}
                </span>
                <span className={cn("chk-board__hint", status === "alive" && "is-live")}>
                  {status === "alive"
                    ? th
                      ? "กดช่อง ? ในคอลัมน์ที่ไฮไลต์"
                      : "Tap a ? in the highlighted column"
                    : settled
                      ? th
                        ? "เริ่มรอบใหม่ได้เลย"
                        : "Start a new run"
                      : th
                        ? "ตั้งเดิมพันแล้วเริ่มข้ามถนน"
                        : "Set a stake, then start crossing"}
                </span>
              </div>

              <div ref={scrollRef} className="chk-scroll">
                <div
                  className={cn("chk-grid", settled && "is-settled")}
                  style={{
                    "--chk-lanes": lanes,
                    gridTemplateColumns: `var(--chk-gutter) var(--chk-nest) repeat(${STEPS}, var(--chk-cell-w)) var(--chk-finish)`,
                    gridTemplateRows: `var(--chk-label-h) repeat(${lanes}, var(--chk-cell-h))`,
                  } as CSSProperties}
                >
                  {/* the tarmac: one surface under every tile, with a painted dashed edge per lane */}
                  <div className="chk-road" style={{ gridColumn: "2 / -1", gridRow: "2 / -1" }} aria-hidden>
                    <div className="chk-road__edge" />
                    {Array.from({ length: Math.max(0, lanes - 1) }, (_, i) => (
                      <div
                        key={i}
                        className="chk-road__line"
                        style={{ top: `calc((var(--chk-cell-h) + var(--chk-gap)) * ${i + 1} - var(--chk-gap) / 2)` }}
                      />
                    ))}
                    <div className="chk-road__sheen" />
                  </div>

                  {/* spotlight on the only column the player may tap */}
                  {status === "alive" && step < STEPS && (
                    <div className="chk-spot" style={{ gridColumn: `${3 + step}`, gridRow: "1 / -1" }} aria-hidden />
                  )}

                  <div className="chk-head chk-head--gutter" style={{ gridColumn: 1, gridRow: 1 }}>
                    {th ? "เลน" : "LANE"}
                  </div>
                  <div className="chk-head chk-head--nest" style={{ gridColumn: 2, gridRow: 1 }}>
                    START
                  </div>
                  {Array.from({ length: STEPS }, (_, c) => {
                    const passed = c < step;
                    const next = status === "alive" && c === step;
                    const hit = progress?.hit_step === c;
                    return (
                      <div
                        key={c}
                        className={cn("chk-head chk-head--step", passed && "is-passed", next && "is-next", hit && "is-hit")}
                        style={{ gridColumn: 3 + c, gridRow: 1 }}
                      >
                        <span className="chk-head__n">{c + 1}</span>
                        <span className="chk-head__m">×{fmtMult(multAt(c + 1, lanes))}</span>
                      </div>
                    );
                  })}
                  <div className="chk-head chk-head--finish" style={{ gridColumn: 3 + STEPS, gridRow: 1 }}>
                    FINISH
                  </div>

                  {Array.from({ length: lanes }, (_, l) => (
                    <div key={l} className="chk-lane-no" style={{ gridColumn: 1, gridRow: 2 + l }}>
                      {l + 1}
                    </div>
                  ))}

                  <div className="chk-nest" style={{ gridColumn: 2, gridRow: `2 / span ${lanes}` }}>
                    {step === 0 && status !== "busted" && status !== "cashed" ? (
                      <span className="relative z-10 flex flex-col items-center">
                        <ChickenSprite pose={busy ? "walk" : "idle"} className="chicken-hop h-[3.4rem] w-[3.4rem] drop-shadow-[0_10px_12px_rgba(0,0,0,0.55)]" />
                        <NestPad className="-mt-4 h-9 w-12 opacity-90" />
                      </span>
                    ) : (
                      <NestPad className="h-9 w-12 opacity-40" />
                    )}
                  </div>

                  {Array.from({ length: STEPS }, (_, c) =>
                    Array.from({ length: lanes }, (_, l) => {
                      const done = c < step;
                      const isNextColumn = status === "alive" && c === step;
                      // Before the first bet the board still shows where the first choice will be,
                      // as a dashed preview (not a button) so the road never looks like decoration.
                      const isPreview = status === "idle" && c === 0;
                      const chosen = done && progress?.path[c] === l;
                      const killerHere = revealedKillers?.[c] === l;
                      const isHit = progress?.hit_step === c && progress?.hit_lane === l;
                      const chickenHere = status === "alive" && step > 0 && c === step - 1 && l === chickenLane;
                      const isTrail = chosen && !chickenHere;
                      const cls = cn(
                        "chk-cell",
                        isNextColumn && "is-play",
                        isPreview && "is-preview",
                        chosen && "is-trail",
                        chickenHere && "is-current",
                        killerHere && settled && "is-killer",
                        isHit && "is-hit",
                        !done && !isNextColumn && !isPreview && "is-future",
                      );
                      const inner = isHit ? (
                        <span className="chicken-dead block">
                          <ChickenSprite pose="dead" className="h-[3rem] w-[3rem]" />
                        </span>
                      ) : chickenHere ? (
                        <ChickenSprite pose={busy ? "walk" : "idle"} className="chicken-hop h-[3rem] w-[3rem] drop-shadow-[0_8px_10px_rgba(0,0,0,0.5)]" />
                      ) : killerHere && settled ? (
                        <RoadCar className="chk-car h-7 w-[3.6rem]" />
                      ) : isTrail ? (
                        <span className="chk-cell__dot" aria-hidden />
                      ) : isNextColumn || isPreview ? (
                        <>
                          <span className="chk-cell__lane">{l + 1}</span>
                          <span className="chk-cell__q">?</span>
                        </>
                      ) : (
                        <span className="chk-cell__empty" aria-hidden />
                      );
                      return isNextColumn ? (
                        <button
                          key={`${c}-${l}`}
                          type="button"
                          disabled={busy}
                          onClick={() => stepInto(l)}
                          aria-label={
                            th
                              ? `ก้าวไปเลน ${l + 1} ตัวคูณ ×${fmtMult(multAt(step + 1, lanes))}`
                              : `Step to lane ${l + 1}, multiplier ×${fmtMult(multAt(step + 1, lanes))}`
                          }
                          className={cls}
                          style={{ gridColumn: 3 + c, gridRow: 2 + l }}
                        >
                          {inner}
                        </button>
                      ) : (
                        <div key={`${c}-${l}`} className={cls} style={{ gridColumn: 3 + c, gridRow: 2 + l }}>
                          {inner}
                        </div>
                      );
                    }),
                  )}

                  <div className="chk-finish" style={{ gridColumn: 3 + STEPS, gridRow: `2 / span ${lanes}` }}>
                    <FinishFlag className="h-full max-h-16 w-8" />
                    <span>{th ? "ครบ 20" : "FINISH"}</span>
                  </div>
                </div>
              </div>

              {/* progress rail: the whole run visible at a glance, even when the road is scrolled */}
              <div className="chk-rail" aria-hidden>
                <span className="chk-rail__cap">0</span>
                <div className="chk-rail__track">
                  {Array.from({ length: STEPS }, (_, c) => (
                    <span
                      key={c}
                      className={cn(
                        "chk-rail__seg",
                        c < step && "is-done",
                        c === step && status === "alive" && "is-now",
                        progress?.hit_step === c && "is-hit",
                      )}
                    />
                  ))}
                </div>
                <span className="chk-rail__cap">20</span>
              </div>
            </div>
          </div>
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
                <p className="text-center text-[12px] text-white/50">
                  {th ? `ตัวคูณสูงสุด ×${fmt(cap)} · ครบ 20 ก้าวจ่ายเต็มทันที` : `Cap ×${fmt(cap)} · step 20 pays at once`}
                </p>
              </>
            ) : (
              <>
                <StakeAmountInput
                  value={pointsText}
                  onChange={setPointsText}
                  th={th}
                  max={maxStake}
                  disabled={busy}
                  rtpPercent={100 - config.chicken_edge_percent}
                />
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
                  <p className="mt-1.5 text-[12px] text-white/50">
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
                ? `${th ? "ถึงก้าว" : "Step"} ${d.steps} · ×${fmtMult(Number(d.multiplier ?? 0))}`
                : `${fmt(row.stake_value)} → ${fmt(row.payout_value)}`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={status === "alive" ? (th ? "ถอนได้ตอนนี้" : "Cash-out value") : th ? "เดิมพัน" : "Stake"}
          value={status === "alive" ? `${fmt(potential)} ${th ? "พอยต์" : "pts"} · ×${fmtMult(mult)}` : `${fmt(points)} ${th ? "พอยต์" : "pts"}`}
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
