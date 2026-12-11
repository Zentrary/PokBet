"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Flag, Target, Trophy } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { CoinSplash, TableStatus } from "@/components/games/casino/stage";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import {
  DIRECTIONS,
  DIRECTION_LABEL,
  PENALTY_SHOTS,
  penaltyLadder,
  penaltyPayout,
  resolveShot,
  type Direction,
} from "@/lib/penalty";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useCasinoConfig } from "@/lib/use-casino-config";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * ยิงจุดโทษ (Penalty shootout) — five shots, a live ladder, a keeper who dives.
 *
 * The stage is a stadium at night drawn in one SVG (so the keeper, the ball and
 * the net all share a coordinate space): floodlights, a perspective goal, an
 * honest mesh. Every shot plays out fully — the keeper commits to a side and
 * dives, the ball is struck toward the zone the player picked, and on a goal the
 * mesh bulges around the impact, ripples, and the camera thumps.
 *
 * Money: `tcg_penalty_start` takes the stake, `tcg_penalty_shoot` returns one
 * shot at a time (so the animation can breathe between them), and `cashout`
 * banks the ladder — 1.38 / 2.00 / 2.88 / 4.15 / 5.99 at the default scale.
 */

type Session = {
  id: string;
  stake: number;
  shots: number;
  goals: number;
  status: "active" | "settled" | "lost";
};

type Shot = {
  dir: Direction;
  keeper: Direction;
  saved: boolean;
  multiplier: number;
};

type StartPayload = { session_id: string; shots: number; goals: number; ladder: number[]; max_multiplier: number; balance?: number };
type ShootPayload = {
  status: "active" | "settled" | "lost";
  shot: Shot;
  shots: number;
  goals: number;
  multiplier: number;
  payout_points: number;
  balance?: number;
};

const AIM: Record<Direction, { x: number; y: number }> = {
  left: { x: 208, y: 196 },
  center: { x: 320, y: 168 },
  right: { x: 432, y: 196 },
};

const DIVE: Record<Direction, { x: number; rot: number }> = {
  left: { x: -168, rot: -62 },
  center: { x: 0, rot: 0 },
  right: { x: 168, rot: 62 },
};

const KEEPER_COLOR: Record<Direction, string> = { left: "ซ้าย", center: "กลาง", right: "ขวา" };

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * Impure values the React compiler must not see being produced during a render:
 * the wall clock used as an animation key, and the demo RNG. Both live at module
 * scope so they can only be reached from an event handler.
 */
const nowKey = () => Date.now();
const roll = () => Math.random();
function randomDirection(): Direction {
  return DIRECTIONS[Math.min(DIRECTIONS.length - 1, Math.floor(roll() * DIRECTIONS.length))];
}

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

  // Enhancement: Win Celebration
  const { state: winState, celebrate: celebrateWin } = useWinCelebration();

  // Enhancement: Fullscreen Particles
  const { trigger: triggerParticles } = useFullscreenParticles();

  const minBet = Number(config.penalty_min_bet || 10);
  const maxBet = Number(config.penalty_max_bet || 25_000);
  const scalePercent = Number(config.penalty_scale_percent ?? 100);
  const ladder = useMemo(() => penaltyLadder(scalePercent), [scalePercent]);

  const [pointsText, setPointsText] = useState(String(minBet));
  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<"idle" | "flying" | "result">("idle");
  const [keeper, setKeeper] = useState<{ dir: Direction; saved: boolean; key: number } | null>(null);
  const [ball, setBall] = useState<{ x: number; y: number; scale: number; spin: number; hidden: boolean }>({
    x: 320,
    y: 432,
    scale: 1,
    spin: 0,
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

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  useEffect(() => {
    if (!shake) return;
    const id = window.setTimeout(() => setShake(0), 460);
    return () => window.clearTimeout(id);
  }, [shake]);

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
    phase === "idle" &&
    points >= minBet &&
    points <= maxBet &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));
  const canShoot = active && phase === "idle";

  const resetBall = () => setBall({ x: 320, y: 432, scale: 1, spin: 0, hidden: false });

  const endSession = (won: boolean, payout: number, stakeValue: number, balanceAfter: number | undefined, demoRound: boolean, finalGoals: number, finalShots: number) => {
    setSession(null);
    setKeeper(null);
    setImpact(null);
    resetBall();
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

  /** Play one shot on the pitch; resolves once the ball has come to rest. */
  const animateShot = async (shot: Shot, outcome: { scored: boolean }) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const aim = AIM[shot.dir];
    setPhase("flying");
    setKeeper({ dir: shot.keeper, saved: shot.saved, key: nowKey() });
    await wait(reduced ? 120 : 320);
    // Strike at the same beat as the ball leaves the spot.
    tableSfx.penaltyKick();
    setBall({ x: aim.x, y: aim.y, scale: 0.58, spin: shot.dir === "left" ? -1 : 1, hidden: false });
    await wait(reduced ? 160 : 520);
    if (shot.saved) {
      // the keeper gets a glove to it and the ball is pushed wide
      const away = DIVE[shot.keeper].x * 0.9;
      setBall({ x: 320 + away + (shot.dir === "left" ? -40 : 40), y: 232, scale: 0.5, spin: 2, hidden: false });
      tableSfx.keeperSave();
      setBanner({ won: false, text: th ? "เซฟ!" : "Saved!", sub: th ? `ผู้รักษาประตูไปทาง${KEEPER_COLOR[shot.keeper]}` : `Keeper went ${shot.keeper}` });
      await wait(reduced ? 200 : 900);
      setBall((b) => ({ ...b, hidden: true }));
      setPhase("result");
      return;
    }
    if (outcome.scored) {
      setImpact({ x: aim.x, y: aim.y, key: nowKey() });
      setShake((n) => n + 1);
      tableSfx.goalNet();
      setSplash((n) => n + 1);
      setBanner({
        won: true,
        text: th ? "ประตู!" : "GOAL!",
        sub: `×${shot.multiplier.toFixed(2)}`,
      });
      await wait(reduced ? 220 : 900);
      setPhase("result");
      return;
    }
  };

  const start = async () => {
    if (!canStart) return;
    setBanner(null);
    resetBall();
    setLastShot(null);
    if (demo) {
      demoWallet.spend(points);
      setSession({ id: "demo", stake: points, shots: 0, goals: 0, status: "active" });
      
      sfx.bet();
      return;
    }
    const idem = operationKey.current ?? uid();
    operationKey.current = idem;
    const { data, error } = await supabase.rpc("tcg_penalty_start", { p_points: points, p_idem: idem, p_legal: true });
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

  const shoot = async (dir: Direction) => {
    if (!session || !canShoot || busy.current) return;
    busy.current = true;
    setBanner(null);
    setImpact(null);

    if (demo) {
      const keeperDir = randomDirection();
      const { saved } = resolveShot(dir, keeperDir, roll());
      const nextGoals = session.goals + (saved ? 0 : 1);
      const nextShots = session.shots + 1;
      const mult = saved ? 0 : ladder[Math.min(nextGoals, PENALTY_SHOTS) - 1];
      const shot: Shot = { dir, keeper: keeperDir, saved, multiplier: mult };
      setLastShot(shot);
      setSession({ ...session, shots: nextShots, goals: nextGoals, status: saved ? "lost" : nextGoals >= PENALTY_SHOTS ? "settled" : "active" });
      await animateShot(shot, { scored: !saved });
      if (saved) {
        endSession(false, 0, session.stake, undefined, true, nextGoals, nextShots);
        setBanner({ won: false, text: th ? "เซฟ!" : "Saved!", sub: `−${fmt(session.stake)} ${th ? "พอยต์" : "points"}` });
      } else {
        if (nextGoals >= PENALTY_SHOTS) {
          const payout = penaltyPayout(session.stake, nextGoals, scalePercent);
          setBanner({ won: true, text: th ? "ครบห้าลูก!" : "Perfect five!", sub: `+${fmt(payout - session.stake)} ${th ? "พอยต์" : "points"}` });
          endSession(true, payout, session.stake, undefined, true, nextGoals, nextShots);
        } else {
          setSession((s) => (s ? { ...s, shots: nextShots, goals: nextGoals } : s));
        }
      }
      busy.current = false;
      setPhase("idle");
      return;
    }

    const { data, error } = await supabase.rpc("tcg_penalty_shoot", { p_session: session.id, p_dir: dir });
    if (error) {
      busy.current = false;
      push(arcadeError(error, th), "error");
      sfx.error();
      setPhase("idle");
      return;
    }
    const payload = data as ShootPayload;
    const shot: Shot = {
      dir,
      keeper: (payload.shot?.keeper ?? "center") as Direction,
      saved: Boolean(payload.shot?.saved),
      multiplier: Number(payload.shot?.multiplier ?? 0),
    };
    setLastShot(shot);
    setSession((s) =>
      s
        ? { ...s, shots: Number(payload.shots ?? s.shots + 1), goals: Number(payload.goals ?? s.goals), status: payload.status }
        : s,
    );
    await animateShot(shot, { scored: !shot.saved });
    if (typeof payload.balance === "number") setWallet(payload.balance);
    if (payload.status !== "active") {
      endSession(
        Number(payload.payout_points ?? 0) > session.stake,
        Number(payload.payout_points ?? 0),
        session.stake,
        payload.balance,
        false,
        Number(payload.goals ?? 0),
        Number(payload.shots ?? 0),
      );
      if (payload.status === "lost") {
        setBanner({ won: false, text: th ? "เซฟ!" : "Saved!", sub: `−${fmt(session.stake)} ${th ? "พอยต์" : "points"}` });
      } else {
        const paid = Number(payload.payout_points ?? 0);
        setBanner({ won: true, text: th ? "ครบห้าลูก!" : "Perfect five!", sub: `+${fmt(paid - session.stake)} ${th ? "พอยต์" : "points"}` });
      }
    }
    setPhase("idle");
    busy.current = false;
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
      busy.current = false;
      return;
    }
    const { data, error } = await supabase.rpc("tcg_penalty_cashout", { p_session: session.id });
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
    busy.current = false;
  };

  const keeperDive = keeper ? DIVE[keeper.dir] : null;
  const centreCatch = keeper?.dir === "center";

  return (
    <ArcadeLayout
      title={th ? "ยิงจุดโทษ" : "Penalty Shootout"}
      sub={th ? `ยิงห้าลูก · ตัวคูณไต่ถึง ×${ladder[4].toFixed(2)}` : `Five shots · ladder to ×${ladder[4].toFixed(2)}`}
      stage={
        <div className="casino-fx relative overflow-hidden rounded-[1.1rem]">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          <div className={cn("relative", shake > 0 && "fx-board-shake")} key={`shake-${shake}`}>
            <svg viewBox="0 0 640 480" className="block h-auto w-full" role="img" aria-label={th ? "สนามยิงจุดโทษ" : "Penalty stadium"}>
              <defs>
                <linearGradient id="pSky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#060c14" />
                  <stop offset="55%" stopColor="#0a1620" />
                  <stop offset="100%" stopColor="#0c1a1c" />
                </linearGradient>
                <linearGradient id="pPitch" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1d6b3f" />
                  <stop offset="48%" stopColor="#186036" />
                  <stop offset="100%" stopColor="#0b3620" />
                </linearGradient>
                <radialGradient id="pFlood" cx="50%" cy="0%" r="70%">
                  <stop offset="0%" stopColor="#eaf6ff" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#eaf6ff" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="pPost" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#f7fbff" />
                  <stop offset="45%" stopColor="#dfe8ef" />
                  <stop offset="100%" stopColor="#93a1ac" />
                </linearGradient>
                <linearGradient id="pGoalDepth" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0b1c24" />
                  <stop offset="60%" stopColor="#071116" />
                  <stop offset="100%" stopColor="#04090c" />
                </linearGradient>
                <linearGradient id="pJersey" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#c8ff5a" />
                  <stop offset="100%" stopColor="#7bb512" />
                </linearGradient>
                <radialGradient id="pBall" cx="34%" cy="30%" r="72%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="70%" stopColor="#e8eef2" />
                  <stop offset="100%" stopColor="#a9b8c2" />
                </radialGradient>
                <radialGradient id="pVignette" cx="50%" cy="46%" r="72%">
                  <stop offset="55%" stopColor="#000000" stopOpacity="0" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0.72" />
                </radialGradient>
                <clipPath id="netBulgeClip">
                  <circle cx={impact?.x ?? 320} cy={impact?.y ?? 180} r="56" />
                </clipPath>
                <g id="netMesh">
                  {Array.from({ length: 22 }, (_, i) => {
                    const x = 120 + i * 20;
                    const top = 90 + Math.abs(i - 10.5) * 4.6;
                    return <path key={`v${i}`} d={`M${x} 300 L${x} ${top}`} />;
                  })}
                  {Array.from({ length: 12 }, (_, i) => {
                    const y = 90 + i * 18;
                    const inset = 8 + (i > 9 ? 6 : 0);
                    return <path key={`h${i}`} d={`M${120 + inset} ${y} H${520 - inset}`} />;
                  })}
                </g>
              </defs>

              {/* sky, stands, floodlights */}
              <rect width="640" height="480" fill="url(#pSky)" />
              <rect width="640" height="240" fill="url(#pFlood)" />
              <g style={{ animation: "flood-breathe 7s ease-in-out infinite" }}>
                <path d="M80 0 L200 150 L40 150 Z" fill="#dff2ff" opacity="0.06" />
                <path d="M560 0 L440 150 L600 150 Z" fill="#dff2ff" opacity="0.06" />
              </g>
              <rect y="150" width="640" height="80" fill="#0a1a22" />
              <g fill="#16262e">
                <rect y="150" width="640" height="6" />
                <rect y="168" width="640" height="4" />
                <rect y="186" width="640" height="4" />
              </g>
              {[40, 72, 118, 160, 210, 262, 318, 372, 430, 486, 540, 596].map((cx, i) => (
                <circle
                  key={cx}
                  cx={cx}
                  cy={170 + (i % 4) * 8}
                  r={2.2 + (i % 3) * 0.4}
                  fill={i % 5 === 0 ? "#ffd166" : i % 3 === 0 ? "#a3e0b8" : "#9fc9dc"}
                  opacity={0.35 + (i % 4) * 0.05}
                />
              ))}

              {/* pitch */}
              <path d="M0 230 H640 V480 H0 Z" fill="url(#pPitch)" />
              <g opacity="0.1" fill="#dfffe9">
                <path d="M236 230 H296 L392 480 H188 Z" />
                <path d="M356 230 H416 L640 480 H476 Z" />
                <path d="M116 230 H176 L0 480 H0 Z" />
                <path d="M476 230 H536 L640 340 V480 Z" />
              </g>
              <path d="M60 300 H120 V232 H520 V300 H580" fill="none" stroke="#e8f6ee" strokeOpacity="0.32" strokeWidth="3" />
              <path d="M180 470 Q320 380 460 470" fill="none" stroke="#e8f6ee" strokeOpacity="0.22" strokeWidth="3" />
              <rect x="96" y="298" width="448" height="16" rx="2" fill="#07131a" />
              <rect x="96" y="298" width="448" height="3" fill="#3a6a58" opacity="0.7" />
              <text x="320" y="311" textAnchor="middle" fontFamily="ui-sans-serif, system-ui" fontSize="9" fontWeight="700" letterSpacing="6" fill="#7fd6a6" opacity="0.55">
                TCGBET · CASINO
              </text>

              {/* goal interior */}
              <rect x="112" y="76" width="416" height="226" fill="#050c10" opacity="0.86" />
              <rect x="112" y="76" width="416" height="226" fill="url(#pGoalDepth)" />
              <g stroke="#cfe6f2" strokeOpacity="0.14" strokeWidth="1" fill="none">
                <path d="M112 76 L86 60 L86 300 L112 300 M528 76 L554 60 L554 300 L528 300" />
              </g>

              {/* back net: bulges outward around the impact when a shot goes in */}
              <g stroke="#cfe6f2" strokeWidth="1" strokeOpacity={impact ? 0.48 : 0.34} fill="none">
                <use href="#netMesh" />
              </g>
              {impact && (
                <>
                  <g
                    clipPath="url(#netBulgeClip)"
                    stroke="#ffffff"
                    strokeWidth="1.2"
                    strokeOpacity="0.85"
                    fill="none"
                    style={{ transformOrigin: `${impact.x}px ${impact.y}px`, animation: "net-bulge 760ms cubic-bezier(0.2,1.1,0.3,1) both" }}
                  >
                    <use href="#netMesh" />
                  </g>
                  <g style={{ transformOrigin: `${impact.x}px ${impact.y}px` }}>
                    {[0, 0.16].map((delay) => (
                      <circle
                        key={delay}
                        cx={impact.x}
                        cy={impact.y}
                        r="42"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="2.4"
                        strokeOpacity="0.8"
                        style={{ transformOrigin: `${impact.x}px ${impact.y}px`, animation: `net-ripple 820ms ease-out ${delay}s both` }}
                      />
                    ))}
                  </g>
                  <circle cx={impact.x} cy={impact.y} r="26" fill="#ffffff" opacity="0.16" />
                </>
              )}

              {/* frame */}
              <g>
                <rect x="108" y="72" width="18" height="232" rx="5" fill="#5c6a72" opacity="0.55" />
                <rect x="514" y="72" width="18" height="232" rx="5" fill="#5c6a72" opacity="0.55" />
                <rect x="110" y="76" width="14" height="226" rx="4" fill="url(#pPost)" />
                <rect x="512" y="76" width="14" height="226" rx="4" fill="url(#pPost)" />
                <rect x="110" y="72" width="416" height="16" rx="5" fill="url(#pPost)" />
                <rect x="110" y="84" width="416" height="4" fill="#8b9aa4" opacity="0.5" />
              </g>

              {/* keeper */}
              <g transform="translate(320 292)" opacity={session ? 1 : 0.92}>
                <ellipse cy="6" rx="34" ry="6" fill="#000" opacity="0.35" />
                <g
                  key={keeper?.key ?? "idle"}
                  style={
                    keeperDive
                      ? {
                          ["--kx" as string]: `${keeperDive.x}px`,
                          ["--kr" as string]: `${keeperDive.rot}deg`,
                          animation: centreCatch
                            ? "keeper-catch 620ms cubic-bezier(0.3,1,0.4,1) both"
                            : "keeper-dive 640ms cubic-bezier(0.22,0.9,0.3,1) both",
                          transformOrigin: "0px -20px",
                        }
                      : { animation: "keeper-idle 3.2s ease-in-out infinite", transformOrigin: "0px -20px" }
                  }
                >
                  <g transform={keeperDive ? "rotate(0)" : "rotate(-3)"}>
                    <path d="M-14 -6 L-20 34 L-6 36 L0 -2" fill="#12212b" />
                    <path d="M12 -6 L22 32 L8 34 L2 -2" fill="#12212b" />
                    <path d="M-20 34 L-6 36 L-8 42 L-24 40 Z" fill="#0b1a10" />
                    <path d="M22 32 L8 34 L6 40 L24 38 Z" fill="#0b1a10" />
                    <path d="M-24 0 Q-28 -34 -14 -46 L14 -46 Q28 -34 24 0 Z" fill="url(#pJersey)" />
                    <path d="M-22 -40 L-44 -62" stroke="url(#pJersey)" strokeWidth="10" strokeLinecap="round" />
                    <path d="M22 -40 L44 -62" stroke="url(#pJersey)" strokeWidth="10" strokeLinecap="round" />
                    <circle cx="-48" cy="-66" r="8" fill="#f2f7fa" />
                    <circle cx="48" cy="-66" r="8" fill="#f2f7fa" />
                    <circle cx="0" cy="-58" r="13" fill="#e8b98f" />
                    <path d="M-13 -62 Q0 -76 13 -62 Q13 -70 0 -72 Q-13 -70 -13 -62" fill="#2a1c14" />
                    <path d="M-8 -24 h16" stroke="#0f1a12" strokeOpacity="0.25" strokeWidth="2" />
                  </g>
                </g>
              </g>

              {/* penalty spot */}
              <ellipse cx="320" cy="434" rx="8" ry="3.4" fill="#e8f6ee" opacity="0.7" />

              {/* ball */}
              {!ball.hidden && (
                <g
                  style={{
                    transform: `translate(${ball.x}px, ${ball.y}px) scale(${ball.scale})`,
                    transition: "transform 520ms cubic-bezier(0.25,0.8,0.3,1)",
                  }}
                >
                  <ellipse cy="18" rx="12" ry="3" fill="#000" opacity="0.35" />
                  <g style={{ animation: phase === "flying" ? "ball-spin 620ms linear infinite" : undefined, transformOrigin: "0px 0px" }}>
                    <circle r="14" fill="url(#pBall)" stroke="#a8b6bf" strokeWidth="1" />
                    <path d="M0 -8 L7 -2.6 L4.4 6.2 L-4.4 6.2 L-7 -2.6 Z" fill="#1b2430" />
                    <path d="M-12 -2.6 L-7 -2.6 M12 -2.6 L7 -2.6 M-7.8 10.4 L-4.4 6.2 M7.8 10.4 L4.4 6.2" stroke="#1b2430" strokeWidth="1.8" />
                  </g>
                </g>
              )}

              {/* goal flash */}
              {impact && (
                <rect key={`flash-${impact.key}`} width="640" height="480" fill="#ffffff" style={{ animation: "goal-flash 620ms ease-out both" }} pointerEvents="none" />
              )}
              <rect width="640" height="480" fill="url(#pVignette)" pointerEvents="none" />
            </svg>

            {/* aim zones — the player shoots by tapping a part of the goal */}
            {active && (
              <div className="absolute inset-0">
                {DIRECTIONS.map((dir) => {
                  const point = AIM[dir];
                  return (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => void shoot(dir)}
                      disabled={!canShoot}
                      aria-label={th ? `ยิงไปทาง${DIRECTION_LABEL[dir][0]}` : `Shoot ${dir}`}
                      className={cn(
                        "group absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition",
                        "h-[16%] w-[15%] min-h-11 min-w-11",
                        canShoot
                          ? "border-[#8affc0]/70 bg-[#8affc0]/10 hover:border-[#c8ffdd] hover:bg-[#8affc0]/20 hover:shadow-[0_0_28px_-4px_rgba(138,255,192,0.8)]"
                          : "pointer-events-none opacity-0",
                      )}
                      style={{ left: `${(point.x / 640) * 100}%`, top: `${((point.y + 30) / 480) * 100}%` }}
                    >
                      <span className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[#d6ffe8]">
                        <Crosshair className="h-4 w-4 opacity-80" />
                        <span className="hidden sm:inline">{th ? DIRECTION_LABEL[dir][0] : dir}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* HUD: ladder + shots left */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2.5 sm:p-3">
              <div className="rounded-lg border border-white/10 bg-black/45 px-2.5 py-1.5 backdrop-blur-sm">
                <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">
                  <Trophy className="h-3 w-3 text-gold" /> {th ? "บันไดผลตอบแทน" : "Ladder"}
                </div>
                <div className="mt-1 flex items-center gap-1">
                  {ladder.map((m, i) => (
                    <span
                      key={i}
                      className={cn(
                        "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition",
                        i < goals
                          ? "bg-[#8affc0]/20 text-[#b6ffd6] shadow-[0_0_10px_-2px_rgba(138,255,192,0.8)]"
                          : "bg-white/[0.06] text-white/45",
                      )}
                    >
                      ×{Number(m).toFixed(2)}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/45 px-2.5 py-1.5 text-right backdrop-blur-sm">
                <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">{th ? "ยิงแล้ว" : "Shots"}</div>
                <div className="font-mono text-sm font-black text-white">
                  {shots}/{PENALTY_SHOTS}
                </div>
              </div>
            </div>

            {/* shot receipt */}
            {lastShot && (
              <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center">
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-bold backdrop-blur-sm",
                    lastShot.saved ? "border-rose-400/40 bg-rose-950/60 text-rose-100" : "border-[#8affc0]/40 bg-[#052a1b]/70 text-[#c8ffdd]",
                  )}
                >
                  <Flag className="h-3 w-3" />
                  {th ? "ยิง" : "Shot"} {DIRECTION_LABEL[lastShot.dir][th ? 0 : 1]} · {th ? "โกล์" : "Keeper"} {DIRECTION_LABEL[lastShot.keeper][th ? 0 : 1]}
                  {lastShot.saved ? (th ? " · เซฟ" : " · saved") : ` · ×${lastShot.multiplier.toFixed(2)}`}
                </div>
              </div>
            )}
          </div>

          {banner?.won && <CoinSplash seed={splash} count={16} />}
          <TableStatus
            state={phase === "flying" ? "active" : session ? "ready" : banner ? banner.won ? "won" : "lost" : "ready"}
            label={phase === "flying" ? (th ? "ลูกกำลังพุ่ง" : "Shot in flight") : session ? (th ? "พร้อมยิง" : "Ready to shoot") : banner ? (banner.won ? (th ? "ชนะ" : "Won") : (th ? "จบรอบ" : "Settled")) : (th ? "พร้อมเริ่ม" : "Ready")}
            icon={<Target className="h-3.5 w-3.5 text-gold" />}
            className="mx-auto mt-3 px-3"
          >
            {phase === "flying"
              ? th ? "รอผลลูกยิงนี้…" : "Waiting for this shot to resolve…"
              : session
                ? goals > 0
                  ? th ? `ยิงต่อหรือถอนตอนนี้ · ${fmt(cashValue)} พอยต์` : `Take another shot or cash out · ${fmt(cashValue)} points`
                  : th ? "แตะโซนในประตูเพื่อยิงลูกแรก" : "Tap a goal zone to take your first shot"
                : th ? "ตั้งเดิมพันแล้วเริ่มการดวลจุดโทษ" : "Set your stake, then start the shootout"}
          </TableStatus>
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />

            {!session ? (
              <>
                <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxBet} min={minBet} disabled={phase !== "idle"} />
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
                    <span className="text-[11px] text-white/45">{th ? "ถ้าถอนตอนนี้" : "Cash out now"}</span>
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

                <div className="grid grid-cols-3 gap-1.5">
                  {DIRECTIONS.map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => void shoot(dir)}
                      disabled={!canShoot}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[12px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d14] disabled:opacity-40",
                        "border-white/12 bg-white/[0.04] text-white/75 hover:border-gold/60 hover:bg-white/10",
                      )}
                    >
                      <Target className="h-4 w-4 text-gold" />
                      {th ? DIRECTION_LABEL[dir][0] : DIRECTION_LABEL[dir][1]}
                    </button>
                  ))}
                </div>

                <Button onClick={cashout} disabled={goals < 1 || phase !== "idle"} variant="ghost" className="w-full">
                  {th ? `ถอนเงิน · ${fmt(cashValue)}` : `Cash out · ${fmt(cashValue)}`}
                </Button>
                <p className="text-center text-[11px] leading-4 text-white/35">
                  {th
                    ? `โกล์เซฟ 72% เมื่อยิงตรงจุดที่เขาไป · 10% เมื่อยิงอีกฝั่ง`
                    : `Keeper saves 72% on his side, 10% on the other`}
                </p>
              </>
            )}

            <div className="rounded-lg border border-white/[0.07] bg-black/20 p-2.5 text-[10px] leading-4 text-white/35">
              {th ? (
                <>ยิงเข้าแล้วได้ตัวคูณขั้นถัดไป · ยิงพลาดจบรอบทันที · ครบ 5 ลูกจ่ายตัวคูณสูงสุด {ladder[4].toFixed(2)}×</>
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
      }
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
