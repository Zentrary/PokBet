"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Target } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { CoinSplash } from "@/components/games/casino/stage";
import { PENALTY_SPOT, PenaltyPitch, SPOT, keeperGlovePoint } from "@/components/games/casino/penalty-pitch";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import {
  PENALTY_SHOTS,
  PENALTY_ZONES,
  ZONE_LABEL,
  keeperFromRoll,
  penaltyLadder,
  penaltyPayout,
  resolveShot,
  type PenaltyZone,
} from "@/lib/penalty";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useCasinoConfig } from "@/lib/use-casino-config";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";

/**
 * ยิงจุดโทษ (Penalty Shootout) — six spots, five shots, cash out whenever you like.
 *
 * Everything you see is one SVG drawn in a single coordinate space (720×520): a stand of
 * floodlit terrace, a mown pitch running away from the camera, a goal with real depth,
 * a keeper with joints and a ball with a shadow. The six spots are the ones every
 * bookmaker uses — top/bottom × left/centre/right — and they are the same six values the
 * settlement uses, so the spot the keeper dives to and the word on the result card are
 * always the same number (`keeper`), never two different random draws.
 *
 * Money: `tcg_penalty_start` takes the stake, `tcg_penalty_shoot` returns one shot at a
 * time so the animation can breathe, and `tcg_penalty_cashout` banks the ladder —
 * 1.15 / 1.38 / 1.66 / 1.99 / 2.39 at the default scale (96% RTP per rung).
 */

type Session = {
  id: string;
  stake: number;
  shots: number;
  goals: number;
  status: "active" | "settled" | "lost";
};

type Shot = {
  zone: PenaltyZone;
  keeper: PenaltyZone;
  saved: boolean;
  multiplier: number;
};

type StartPayload = { session_id: string; shots: number; goals: number; ladder: number[]; max_multiplier: number; balance?: number };
type ShootPayload = {
  status: "active" | "settled" | "lost";
  shot: { zone?: PenaltyZone; dir?: PenaltyZone; keeper: PenaltyZone; saved: boolean; multiplier: number };
  shots: number;
  goals: number;
  multiplier: number;
  payout_points: number;
  balance?: number;
};

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Impure helpers kept outside the component so the React compiler never sees them in render. */
const nowKey = () => Date.now();
const roll = () => Math.random();

export function PenaltyGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading } = useCasinoConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: realHistory, reload: reloadHistory } = useRoundHistory("penalty", profile?.id ?? null);
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const minBet = Number(config.penalty_min_bet || 10);
  const maxBet = Number(config.penalty_max_bet || 25_000);
  const scalePercent = Number(config.penalty_scale_percent ?? 100);
  const ladder = useMemo(() => penaltyLadder(scalePercent), [scalePercent]);

  const [pointsText, setPointsText] = useState(String(minBet));
  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<"idle" | "flying" | "result">("idle");
  const [keeper, setKeeper] = useState<{ zone: PenaltyZone; saved: boolean } | null>(null);
  const [ball, setBall] = useState<{ x: number; y: number; scale: number; hidden: boolean }>({
    x: PENALTY_SPOT.x,
    y: PENALTY_SPOT.y,
    scale: 1,
    hidden: false,
  });
  const [impact, setImpact] = useState<{ x: number; y: number; key: number } | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [splash, setSplash] = useState(0);
  const [shake, setShake] = useState(0);
  const [lastShot, setLastShot] = useState<Shot | null>(null);
  const timers = useRef<number[]>([]);
  const busy = useRef(false);
  const operationKey = useRef<string | null>(null);
  const runId = useRef(0);

  useEffect(() => () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    runId.current += 1;
  }, []);
  useEffect(() => {
    if (!shake) return;
    const id = window.setTimeout(() => setShake(0), 460);
    return () => window.clearTimeout(id);
  }, [shake]);

  const sleep = (ms: number) => wait(ms);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const balance = demo ? demoWallet.balance : wallet;
  const active = session?.status === "active";
  const goals = session?.goals ?? 0;
  const shots = session?.shots ?? 0;
  const cashValue = session ? penaltyPayout(session.stake, goals, scalePercent) : 0;
  const canStart =
    config.penalty_enabled &&
    !configLoading &&
    !session &&
    // a finished round leaves its result card on the board, so "not flying" is the bar —
    // the old `phase === "idle"` check locked the start button after every cash-out.
    phase !== "flying" &&
    points >= minBet &&
    points <= maxBet &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));
  const canShoot = active && phase === "idle";

  const resetBall = () => setBall({ x: PENALTY_SPOT.x, y: PENALTY_SPOT.y, scale: 1, hidden: false });

  const endSession = (won: boolean, payout: number, stakeValue: number, balanceAfter: number | undefined, demoRound: boolean, finalGoals: number, finalShots: number) => {
    setSession(null);
    // Keep the keeper and ball where the last kick left them — a finished round used to snap
    // the keeper back to centre and the ball back to the spot, so a save looked like a miss
    // that the receipt refused to confirm. The next kick clears the board instead.
    if (demoRound) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((rows) =>
        [
          {
            created_at: new Date().toISOString(),
            won,
            stake_value: stakeValue,
            payout_value: payout,
            detail: { goals: finalGoals, shots: finalShots },
          } as RoundRow,
          ...rows,
        ].slice(0, 8),
      );
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
  };

  /**
   * One shot, start to finish. The keeper commits to `shot.keeper` and the ball is sent to
   * `shot.zone`; when those are the same number the ball is stopped on the line, so the
   * picture can never contradict the receipt.
   */
  const animateShot = async (shot: Shot) => {
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = ++runId.current;
    const target = SPOT[shot.zone];
    setPhase("flying");
    setKeeper({ zone: shot.keeper, saved: shot.saved });

    // The keeper reads the shot a beat before contact, the way a real dive works.
    await sleep(reduced ? 80 : 210);
    if (id !== runId.current) return;
    tableSfx.penaltyKick();
    setBall({ x: target.x, y: target.y, scale: 0.56, hidden: false });
    await sleep(reduced ? 140 : shot.saved ? 380 : 420);
    if (id !== runId.current) return;

    if (shot.saved) {
      tableSfx.keeperSave();
      setBanner({ won: false, text: th ? "เซฟ!" : "Saved!", sub: `${th ? "ผู้รักษาประตูอยู่ที่" : "Keeper in"} ${ZONE_LABEL[shot.keeper][th ? 0 : 1]}` });
      // The ball stops in the gloves instead of vanishing: a save with no ball on screen
      // looked like the round had simply reset itself.
      const glove = keeperGlovePoint(shot.keeper);
      setBall({ x: glove.x, y: glove.y, scale: 0.5, hidden: false });
      await sleep(reduced ? 120 : 380);
      if (id !== runId.current) return;
      setPhase("result");
      return;
    }

    setImpact({ x: target.x, y: target.y, key: nowKey() });
    setShake((n) => n + 1);
    tableSfx.goalNet();
    setSplash((n) => n + 1);
    setBanner({ won: true, text: th ? "ประตู!" : "GOAL!", sub: `×${shot.multiplier.toFixed(2)}` });
    await sleep(reduced ? 160 : 360);
    if (id !== runId.current) return;
    // the ball stays where it hit the net until the next kick
    setPhase("result");
  };

  const start = async () => {
    if (!canStart) return;
    setPhase("idle");
    setBanner(null);
    setKeeper(null);
    setImpact(null);
    setLastShot(null);
    resetBall();
    if (demo) {
      demoWallet.spend(points);
      setSession({ id: "demo", stake: points, shots: 0, goals: 0, status: "active" });
      sfx.bet();
      return;
    }
    const idem = operationKey.current ?? uid();
    operationKey.current = idem;
    const { data, error } = await supabase.rpc("tcg_penalty_start", { p_points: points, p_idem: idem, p_legal_confirmed: true });
    if (error) {
      operationKey.current = null;
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    operationKey.current = null;
    const payload = data as StartPayload;
    setSession({ id: String(payload.session_id), stake: points, shots: 0, goals: 0, status: "active" });
    if (typeof payload.balance === "number") setWallet(payload.balance);
    sfx.bet();
  };

  const shoot = async (zone: PenaltyZone) => {
    if (!session || !canShoot || busy.current) return;
    busy.current = true;
    setBanner(null);
    setImpact(null);
    setLastShot(null);
    resetBall();

    if (demo) {
      const keeperZone = keeperFromRoll(roll());
      const { saved } = resolveShot(zone, keeperZone);
      const nextGoals = session.goals + (saved ? 0 : 1);
      const nextShots = session.shots + 1;
      const mult = saved ? 0 : ladder[Math.min(nextGoals, PENALTY_SHOTS) - 1];
      const shot: Shot = { zone, keeper: keeperZone, saved, multiplier: mult };
      setLastShot(shot);
      const finished = saved || nextGoals >= PENALTY_SHOTS;
      setSession({ ...session, shots: nextShots, goals: nextGoals, status: saved ? "lost" : nextGoals >= PENALTY_SHOTS ? "settled" : "active" });
      await animateShot(shot);
      if (saved) {
        finalise(false, 0, nextGoals, nextShots, `−${fmt(session.stake)} ${th ? "พอยต์" : "points"}`, th ? "เซฟ!" : "Saved!");
      } else if (nextGoals >= PENALTY_SHOTS) {
        const payout = penaltyPayout(session.stake, nextGoals, scalePercent);
        finalise(true, payout, nextGoals, nextShots, `+${fmt(payout - session.stake)} ${th ? "พอยต์" : "points"}`, th ? "ครบห้าลูก!" : "Perfect five!");
      }
      busy.current = false;
      if (!finished) setPhase("idle");
      return;
    }

    const { data, error } = await supabase.rpc("tcg_penalty_shoot", {
      p_round_idem: session.id,
      p_zone: zone,
      p_idem: uid(),
      p_legal_confirmed: true,
    });
    if (error) {
      busy.current = false;
      push(arcadeError(error, th), "error");
      sfx.error();
      setPhase("idle");
      return;
    }
    const payload = data as ShootPayload;
    const shot: Shot = {
      zone: (payload.shot?.zone ?? payload.shot?.dir ?? zone) as PenaltyZone,
      keeper: (payload.shot?.keeper ?? "bc") as PenaltyZone,
      saved: Boolean(payload.shot?.saved),
      multiplier: Number(payload.shot?.multiplier ?? 0),
    };
    setLastShot(shot);
    setSession((s) =>
      s ? { ...s, shots: Number(payload.shots ?? s.shots + 1), goals: Number(payload.goals ?? s.goals), status: payload.status } : s,
    );
    await animateShot(shot);
    if (typeof payload.balance === "number") setWallet(payload.balance);
    if (payload.status !== "active") {
      const paid = Number(payload.payout_points ?? 0);
      finalise(
        paid > session.stake,
        paid,
        Number(payload.goals ?? 0),
        Number(payload.shots ?? 0),
        payload.status === "lost" ? `−${fmt(session.stake)} ${th ? "พอยต์" : "points"}` : `+${fmt(paid - session.stake)} ${th ? "พอยต์" : "points"}`,
        payload.status === "lost" ? (th ? "เซฟ!" : "Saved!") : th ? "ครบห้าลูก!" : "Perfect five!",
        payload.balance,
      );
    }
    setPhase("idle");
    busy.current = false;
  };

  /** Settle the round and put the final word on the result card. */
  const finalise = (
    won: boolean,
    payout: number,
    finalGoals: number,
    finalShots: number,
    sub: string,
    text: string,
    balanceAfter?: number,
  ) => {
    setBanner({ won, text, sub });
    endSession(won, payout, session?.stake ?? 0, balanceAfter, demo, finalGoals, finalShots);
    setPhase("result");
  };

  const cashout = async () => {
    if (!session || session.goals < 1 || busy.current) return;
    busy.current = true;
    const stakeValue = session.stake;
    const payout = penaltyPayout(stakeValue, session.goals, scalePercent);
    if (demo) {
      setBanner({ won: true, text: th ? "ถอนเงิน" : "Cashed out", sub: `+${fmt(payout - stakeValue)} ${th ? "พอยต์" : "points"}` });
      sfx.cashout();
      setSplash((n) => n + 1);
      endSession(true, payout, stakeValue, undefined, true, session.goals, session.shots);
      setPhase("result");
      busy.current = false;
      return;
    }
    const { data, error } = await supabase.rpc("tcg_penalty_cashout", {
      p_round_idem: session.id,
      p_idem: uid(),
      p_legal_confirmed: true,
    });
    if (error) {
      busy.current = false;
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    const payload = data as { payout_points?: number; balance?: number };
    const paid = Number(payload.payout_points ?? payout);
    setBanner({ won: true, text: th ? "ถอนเงิน" : "Cashed out", sub: `+${fmt(paid - stakeValue)} ${th ? "พอยต์" : "points"}` });
    sfx.cashout();
    setSplash((n) => n + 1);
    endSession(true, paid, stakeValue, payload.balance, false, session.goals, session.shots);
    setPhase("result");
    busy.current = false;
  };

  /* ------------------------------------------------------------- the stage */

  const stage = (
    <div className="casino-fx relative w-full overflow-hidden">
      {/* Result card: floats over the pitch, so "GOAL!" can never push the board down. */}
      {banner && (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-3">
          <div
            key={`${banner.text}-${banner.sub ?? ""}-${splash}`}
            className={cn(
              "pk-result flex flex-col items-center rounded-2xl border px-3.5 py-1.5 text-center shadow-[0_18px_44px_-24px_#000] backdrop-blur-sm sm:px-5 sm:py-2.5",
              banner.won
                ? "border-[#8affc0]/45 bg-[#062d1d]/85 text-[#d6ffe8] shadow-[0_0_38px_-16px_rgba(138,255,192,0.85)]"
                : "border-rose-400/40 bg-[#2a0b12]/85 text-rose-100",
            )}
          >
            <span className="font-display text-base font-black leading-tight tracking-tight sm:text-xl">{banner.text}</span>
            {banner.sub && <span className="mt-0.5 font-mono text-[11px] font-bold opacity-80">{banner.sub}</span>}
          </div>
        </div>
      )}

      <PenaltyPitch
        th={th}
        phase={phase}
        keeper={keeper?.zone ?? null}
        ball={ball}
        impact={impact}
        lastShot={lastShot}
        active={active}
        canShoot={canShoot}
        ladder={ladder}
        goals={goals}
        shots={shots}
        shake={shake}
        onShoot={(zone) => void shoot(zone)}
      />

      {banner?.won && <CoinSplash seed={splash} count={16} />}
    </div>
  );

  const panel = (
    <>
      <Card className="flex flex-col gap-3 p-4">
        <BalanceLine balance={balance} demo={demo} th={th} />

        {!session ? (
          <>
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxBet} min={minBet} disabled={phase === "flying"} />
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real points, or switch to demo"}
              </p>
            ) : (
              <Button onClick={start} disabled={!canStart} className="w-full">
                {th ? "เริ่มยิงจุดโทษ" : "Start the shootout"}
              </Button>
            )}
          </>
        ) : (
          <>
            <div className="rounded-xl border border-white/10 bg-black/25 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">
                <span>{th ? "เงินเดิมพัน" : "Stake"}</span>
                <span className="font-mono text-sm tracking-normal text-white">{fmt(session.stake)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[11px] text-white/45">{th ? "ถอนตอนนี้" : "Cash out now"}</span>
                <span className="font-mono text-base font-black text-[#8affc0]">{fmt(cashValue)}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#8affc0,#ffd166)] transition-all duration-500"
                  style={{ width: `${(goals / PENALTY_SHOTS) * 100}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between font-mono text-[10px] text-white/40">
                <span>{th ? "ประตู" : "Goals"} {goals}</span>
                <span>{th ? "ยิง" : "Shots"} {shots}/{PENALTY_SHOTS}</span>
              </div>
            </div>

            {/* the six spots — same grid as the goal, top row then bottom row */}
            <div className="grid grid-cols-3 gap-1.5">
              {PENALTY_ZONES.map((zone) => (
                <button
                  key={zone}
                  type="button"
                  onClick={() => void shoot(zone)}
                  disabled={!canShoot}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d14] disabled:opacity-40",
                    "border-white/12 bg-white/[0.04] text-white/75 hover:border-gold/60 hover:bg-white/10",
                    lastShot?.zone === zone && lastShot.saved && "border-rose-400/50",
                  )}
                >
                  <Target className="h-3.5 w-3.5 text-gold" />
                  {th ? ZONE_LABEL[zone][0] : ZONE_LABEL[zone][1]}
                </button>
              ))}
            </div>

            <Button onClick={cashout} disabled={goals < 1 || phase !== "idle"} variant="ghost" className="w-full">
              {th ? `ถอนเงิน · ${fmt(cashValue)}` : `Cash out · ${fmt(cashValue)}`}
            </Button>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ผู้รักษาประตูเลือกได้จุดเดียว · ยิงเข้าจุดอื่นคือประตู" : "The keeper covers one spot — any other spot is a goal"}
            </p>
          </>
        )}

        <div className="rounded-lg border border-white/[0.07] bg-black/20 p-2.5 text-[10px] leading-4 text-white/35">
          {th ? (
            <>ยิงเข้าแล้วขึ้นบันไดหนึ่งขั้น · โดนเซฟจบรอบทันที · ครบ 5 ลูกจ่าย {ladder[4].toFixed(2)}×</>
          ) : (
            <>Each goal climbs one rung · a save ends the round · five goals pay {ladder[4].toFixed(2)}×</>
          )}
        </div>
      </Card>
      <ArcadeHistory
        rows={demo ? demoRounds : realHistory}
        th={th}
        detail={(row) => {
          const d = row.detail as { goals?: number; status?: string } | null;
          return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.goals !== undefined ? ` · ${d.goals}/5` : ""}`;
        }}
      />
    </>
  );

  return (
    <ArcadeLayout
      title={th ? "ยิงจุดโทษ" : "Penalty Shootout"}
      stage={stage}
      panel={panel}
      mobileBar={
        <MobilePlayBar
          label={th ? "เดิมพัน" : "Stake"}
          value={session ? `${fmt(session.stake)} · ${goals}/5` : fmt(points)}
          actionLabel={session ? (th ? "ถอน" : "Cash out") : th ? "เริ่ม" : "Start"}
          onAction={() => void (session ? cashout() : start())}
          disabled={session ? goals < 1 || phase !== "idle" : !canStart}
          loading={phase === "flying"}
          result={banner ? { won: banner.won, text: banner.text, sub: banner.sub } : null}
        />
      }
      fillStage
    />
  );
}
