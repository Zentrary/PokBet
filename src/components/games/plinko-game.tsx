"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleDot, Hand, Square, Zap } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, Seg, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { PLINKO_TABLES, type PlinkoRisk } from "@/lib/arcade-tables";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * Plinko (Round 52): drop a ball through 8–16 peg rows; each row deflects it left
 * or right (server-committed path in tcg_plinko_play), and the landing bin pays
 * its table multiplier. Tables live in arcade-tables.ts and in SQL identically —
 * 95.3–97.1% return at all 27 row/risk combinations. Balls can be dropped while
 * others are still falling, like the big sites do it.
 */

const W = 640;
const TOP = 34;
// CHANGED (item 1): rows breathe now — the old 31px pitch packed the pegs so tightly that the
// board looked like a small toy inside the card; 40px gives the field a full-height shape.
const ROW_GAP = 40;
const BIN_H = 40;
const MAX_BALLS = 14;

type BallState = {
  id: string;
  pts: { x: number; y: number }[];
  bin: number;
  payout: number;
  stake: number;
  /** board shape at drop time (the panel can change while a ball is falling) */
  rows: number;
  risk: PlinkoRisk;
  mult: number;
  /** drop order — the balance is only ever applied from the newest landed ball */
  seq: number;
  /** real mode: the server's post-round balance, revealed when the ball lands */
  balanceAfter?: number;
};

function binColor(m: number) {
  if (m >= 50) return "#ec4899";
  if (m >= 10) return "#f5c24b";
  if (m >= 3) return "#a78bfa";
  if (m >= 1) return "#38bdf8";
  if (m >= 0.7) return "#3f4c63";
  return "#252c3f";
}

function fmtM(m: number) {
  return `×${Number.isInteger(m) ? m : m.toFixed(1)}`;
}

function Ball({ ball, onDone, onTick }: { ball: BallState; onDone: (b: BallState) => void; onTick: () => void }) {
  const [pos, setPos] = useState(ball.pts[0]);
  const [contact, setContact] = useState(0);
  const stateRef = useRef({ done: false, seg: 0 });
  const cbRef = useRef({ onDone, onTick });
  useEffect(() => {
    cbRef.current = { onDone, onTick };
  });

  useEffect(() => {
    let raf = 0;
    const started = performance.now();
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const perRow = reducedMotion ? 22 : 105;
    const total = perRow * (ball.pts.length - 1);
    const tick = (now: number) => {
      // rAF timestamps are the frame's start time and can predate `started`
      // by a hair — an unclamped negative t indexed pts[-1] and crashed the fall.
      const t = Math.min(1, Math.max(0, (now - started) / total));
      const f = t * (ball.pts.length - 1);
      const seg = Math.min(ball.pts.length - 2, Math.floor(f));
      const local = f - seg;
      const a = ball.pts[seg];
      const b = ball.pts[seg + 1];
      setPos({
        x: a.x + (b.x - a.x) * local,
        y: a.y + (b.y - a.y) * local - Math.sin(local * Math.PI) * 5,
      });
      if (seg !== stateRef.current.seg) {
        stateRef.current.seg = seg;
        setContact(seg);
        if (!reducedMotion) cbRef.current.onTick();
      }
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else if (!stateRef.current.done) {
        stateRef.current.done = true;
        cbRef.current.onDone(ball);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ball.id]);

  return (
    <g className="plinko-falling-ball">
      <circle
        key={`impact-${contact}`}
        className="plinko-impact-ring"
        cx={pos.x}
        cy={pos.y}
        r="9"
        fill="none"
        stroke="#d8fbff"
        strokeWidth="1.4"
      />
      <ellipse cx={pos.x + 2} cy={pos.y + 9} rx="8" ry="3.5" fill="#02060b" opacity="0.52" />
      <circle className="plinko-ball-halo" cx={pos.x} cy={pos.y} r="12" fill="#f5c24b" opacity="0.24" />
      <circle className="plinko-ball-core" cx={pos.x} cy={pos.y} r="7.5" fill="url(#plinko-ball)" stroke="#fff0bd" strokeOpacity="0.78" strokeWidth="0.8" />
      <circle cx={pos.x - 2.2} cy={pos.y - 2.4} r="1.7" fill="#fffdf0" opacity="0.9" />
    </g>
  );
}

export function PlinkoGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useGameConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("plinko", profile?.id ?? null);
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  // Enhancement: Win Celebration
  const { state: winState, celebrate: celebrateWin } = useWinCelebration();

  // Enhancement: Fullscreen Particles
  const { trigger: triggerParticles } = useFullscreenParticles();

  const [pointsText, setPointsText] = useState("100");
  const [rows, setRows] = useState(12);
  const [risk, setRisk] = useState<PlinkoRisk>("med");
  const [balls, setBalls] = useState<BallState[]>([]);
  const [flash, setFlash] = useState<{ bin: number; key: number } | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const lastTick = useRef(0);
  const seqRef = useRef(0);
  const appliedSeq = useRef(0);
  const inFlight = useRef(0);

  // Auto mode: drop N balls on a timer instead of tapping per ball. The runner
  // always calls the freshest drop() through a ref, and stops on its own when a
  // drop is refused (board full, balance short, game disabled) or on unmount.
  const [mode, setMode] = useState<"manual" | "auto">("manual");
  const [autoCountText, setAutoCountText] = useState("10");
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoLeft, setAutoLeft] = useState(0);
  const autoStop = useRef(false);
  const dropRef = useRef<() => Promise<boolean>>(async () => false);
  useEffect(() => () => {
    autoStop.current = true;
  }, []);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.plinko_max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const table = PLINKO_TABLES[risk][rows];
  const riskLabel = th ? risk === "low" ? "ต่ำ" : risk === "med" ? "กลาง" : "สูง" : risk.toUpperCase();
  const height = TOP + rows * ROW_GAP + BIN_H + 40;
  const spacing = W / (rows + 1);
  const canDrop =
    config.plinko_enabled &&
    !configLoading &&
    balls.length < MAX_BALLS &&
    points >= config.min_points &&
    points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const pointsFor = useCallback(
    (path: number[]) => {
      const pts: { x: number; y: number }[] = [{ x: W / 2, y: 14 }];
      let k = 0;
      for (let d = 1; d <= rows; d++) {
        k += path[d - 1];
        pts.push({ x: W / 2 + (k - d / 2) * spacing, y: TOP + d * ROW_GAP });
      }
      pts.push({ x: W / 2 + (k - rows / 2) * spacing, y: TOP + rows * ROW_GAP + BIN_H / 2 + 6 });
      return pts;
    },
    [rows, spacing],
  );

  const onBallDone = useCallback((b: BallState) => {
    setBalls((cur) => cur.filter((x) => x.id !== b.id));
    setFlash({ bin: b.bin, key: Date.now() });
    const won = b.payout > b.stake;
    if (b.payout >= b.stake * 10) sfx.win(true);
    else sfx.land(won);
    const net = b.payout - b.stake;
    setBanner({
      won: net >= 0,
      text: `${th ? "ลูกล่าสุด" : "Last ball"} ${fmtM(b.mult)}`,
      sub: `${th ? "รับ" : "Return"} ${fmt(b.payout)} · ${th ? "สุทธิ" : "net"} ${net >= 0 ? "+" : "−"}${fmt(Math.abs(net))} ${th ? "พอยต์" : "points"}`,
    });
    // The round only becomes visible — payout, balance, history — once the ball
    // has actually landed; dropping must never spoil the result early.
    if (demo) {
      if (b.payout > 0) demoWallet.gain(b.payout);
      setDemoRounds((r) =>
        [
          {
            created_at: new Date().toISOString(),
            won,
            stake_value: b.stake,
            payout_value: b.payout,
            detail: { rows: b.rows, risk: b.risk, bin: b.bin, multiplier: b.mult },
          } as RoundRow,
          ...r,
        ].slice(0, 8),
      );
    } else {
      if (typeof b.balanceAfter === "number" && b.seq > appliedSeq.current) {
        appliedSeq.current = b.seq;
        setWallet(b.balanceAfter);
      }
      inFlight.current = Math.max(0, inFlight.current - 1);
      if (inFlight.current === 0) void reloadHistory();
    }

    // Enhancement: RTP tracking
    rtpEngine.recordRound("plinko", b.stake, b.payout, demo);

    // Enhancement: Win celebration for big wins
    const multiplier = b.stake > 0 ? b.payout / b.stake : 1;
    if (multiplier >= 5) {
      celebrateWin({
        tier: multiplier >= 100 ? "jackpot" : multiplier >= 20 ? "huge" : multiplier >= 10 ? "big" : "medium",
        multiplier,
        payout: b.payout,
        stake: b.stake,
        gameId: "plinko",
        onComplete: () => {},
      });
      triggerParticles("bigWin", window.innerWidth / 2, window.innerHeight / 2);
    }
  }, [demo, demoWallet, reloadHistory, setWallet, th]);

  const onTick = useCallback(() => {
    const now = performance.now();
    if (now - lastTick.current > 65) {
      lastTick.current = now;
      sfx.ball();
    }
  }, []);

  const drop = async (): Promise<boolean> => {
    if (!canDrop) return false;
    const stakeValue = points;
    if (demo) {
      const path: number[] = Array.from({ length: rows }, () => (Math.random() < 0.5 ? 1 : 0));
      const bin = path.reduce((a, b) => a + b, 0);
      const payout = Math.floor(stakeValue * table[bin]);
      demoWallet.spend(stakeValue);
      seqRef.current += 1;
      const ball: BallState = {
        id: uid(),
        pts: pointsFor(path),
        bin,
        payout,
        stake: stakeValue,
        rows,
        risk,
        mult: table[bin],
        seq: seqRef.current,
      };
      setBalls((cur) => [...cur, ball]);
      return true;
    }
    const { data, error } = await supabase.rpc("tcg_plinko_play", {
      p_points: stakeValue,
      p_rows: rows,
      p_risk: risk,
      p_idem: uid(),
      p_legal_confirmed: true,
    });
    if (error) {
      push(arcadeError(error, th), "error");
      sfx.error();
      return false;
    }
    const payload = data as { path: number[]; bin: number; payout_points: number; balance?: number };
    const path = (payload.path ?? []).map(Number);
    seqRef.current += 1;
    const landedBin = Number(payload.bin);
    const ball: BallState = {
      id: uid(),
      pts: pointsFor(path),
      bin: landedBin,
      payout: Number(payload.payout_points),
      stake: stakeValue,
      rows,
      risk,
      mult: table[landedBin] ?? 0,
      seq: seqRef.current,
      balanceAfter: typeof payload.balance === "number" ? payload.balance : undefined,
    };
    inFlight.current += 1;
    setBalls((cur) => [...cur, ball]);
    return true;
  };
  useEffect(() => {
    dropRef.current = drop;
  });

  const autoCount = Math.min(500, Math.max(1, Math.floor(Number(autoCountText) || 0)));

  const runAuto = async () => {
    if (autoRunning || !canDrop) return;
    autoStop.current = false;
    setAutoRunning(true);
    let left = autoCount;
    setAutoLeft(left);
    while (!autoStop.current && left > 0) {
      const ok = await dropRef.current();
      if (!ok) break;
      left -= 1;
      setAutoLeft(left);
      if (left > 0 && !autoStop.current) {
        await new Promise((r) => window.setTimeout(r, 380));
      }
    }
    setAutoRunning(false);
    setAutoLeft(0);
  };

  const stopAuto = () => {
    autoStop.current = true;
    sfx.click();
  };

  return (
    <ArcadeLayout
      title={th ? "พลิงโก้" : "Plinko"}
      sub={th ? "ปล่อยลูกผ่านตะปู · ขอบจ่ายสูงสุด ×1,000" : "Drop through 8–16 peg rows — edge bins pay up to ×1,000"}
      stage={
        // CHANGED (items 1 + 5): the board used to sit inside a cabinet inside the card, with a
        // reserved band above it for the last result — two frames and a strip of dead space that
        // made the game look small. The cabinet is gone; the board now fills the card edge to
        // edge, the last result floats over it, and nothing else competes with the pegs.
        <div className="plinko-stage relative flex h-full flex-col overflow-hidden" data-row-count={rows} data-risk={risk}>
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pt-3 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/35">
            <span className="inline-flex items-center gap-1.5">
              <i className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_9px_#22d3ee]" aria-hidden />
              {th ? "สนามหยอด" : "Drop field"}
            </span>
            <span className="tabular-nums">
              {rows} {th ? "แถว" : "rows"} <span className="text-white/20">·</span> {riskLabel}
            </span>
          </div>

          <div className="flex flex-1 items-center justify-center px-2 pb-4 pt-9 sm:pb-6">
            <svg
              viewBox={`0 0 ${W} ${height}`}
              preserveAspectRatio="xMidYMid meet"
              className="plinko-board-svg max-h-full w-full"
              role="img"
              aria-label={th ? `กระดาน Plinko ${rows} แถว ความเสี่ยง${riskLabel}` : `Plinko board, ${rows} rows, ${riskLabel} risk`}
            >
              <defs>
                <radialGradient id="plinko-ball" cx="32%" cy="27%" r="78%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="24%" stopColor="#fff0bd" />
                  <stop offset="62%" stopColor="#f6bd4d" />
                  <stop offset="100%" stopColor="#9e5a13" />
                </radialGradient>
                <radialGradient id="plinko-peg" cx="34%" cy="28%" r="78%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="34%" stopColor="#cfe6f3" />
                  <stop offset="72%" stopColor="#7d97ab" />
                  <stop offset="100%" stopColor="#31465b" />
                </radialGradient>
                <radialGradient id="plinko-spotlight" cx="50%" cy="8%" r="86%">
                  <stop offset="0%" stopColor="#7defff" stopOpacity="0.20" />
                  <stop offset="55%" stopColor="#5fe6f7" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#5fe6f7" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="plinko-chute" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.1" />
                </linearGradient>
              </defs>

              {/* drop chute at the apex */}
              <path d={`M ${W / 2 - 16} 3 L ${W / 2 - 16} 12 L ${W / 2} 24 L ${W / 2 + 16} 12 L ${W / 2 + 16} 3`} fill="none" stroke="url(#plinko-chute)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={W / 2} cy={4} r="3" fill="#a5f3fc" />
              <circle cx={W / 2} cy={4} r="7" fill="#22d3ee" opacity="0.18" />

              {/* pegs: a bright cap over a soft shadow, so the field reads as metal on glass */}
              {Array.from({ length: rows }, (_, ri) => {
                const d = ri + 1;
                return Array.from({ length: d + 1 }, (_, k) => {
                  const cx = W / 2 + (k - d / 2) * spacing;
                  const cy = TOP + d * ROW_GAP;
                  return (
                    <g key={`${d}-${k}`} className="plinko-peg">
                      <circle cx={cx} cy={cy + 2.2} r="5" fill="#02060b" opacity="0.45" />
                      <circle cx={cx} cy={cy} r="4.6" fill="url(#plinko-peg)" />
                      <circle cx={cx - 1.1} cy={cy - 1.4} r="1.5" fill="#ffffff" opacity="0.9" />
                    </g>
                  );
                });
              })}

              {/* bins: one lit tile per landing slot, sitting directly under the last row */}
              {table.map((m, b) => {
                const x = W / 2 + (b - rows / 2) * spacing - spacing / 2 + 2;
                const y = TOP + rows * ROW_GAP + 16;
                const isFlash = flash?.bin === b;
                const dark = m >= 10 && m < 60;
                return (
                  <g key={`${b}-${isFlash ? flash.key : "idle"}`} className={isFlash ? "plinko-bin-group plinko-bin-group--landed" : "plinko-bin-group"}>
                    <rect x={x} y={y} width={spacing - 4} height={BIN_H - 2} rx="7" fill={binColor(m)} />
                    <rect x={x} y={y} width={spacing - 4} height={5} rx="2.5" fill="#ffffff" opacity={isFlash ? 0.55 : 0.22} />
                    <rect x={x} y={y} width={spacing - 4} height={BIN_H - 2} rx="7" fill="none" stroke={isFlash ? "#ffffff" : "#ffffff30"} strokeWidth={isFlash ? 2 : 0.8} />
                    <text
                      className="plinko-bin-label"
                      x={x + (spacing - 4) / 2}
                      y={y + (BIN_H - 2) / 2 + 1}
                      fill={dark ? "#20180a" : "#ffffff"}
                      fontSize={rows >= 14 ? 10 : rows >= 11 ? 12 : 13}
                      fontWeight="800"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      style={{ fontFamily: "var(--font-mono, monospace)" }}
                    >
                      {fmtM(m)}
                    </text>
                  </g>
                );
              })}

              {balls.map((ball) => (
                <Ball key={ball.id} ball={ball} onDone={onBallDone} onTick={onTick} />
              ))}
            </svg>
          </div>

          {/* the last result is a floating chip on the board, not a band that shrinks the field */}
          {banner && (
            <div
              key={banner.text}
              className={`plinko-result pointer-events-none absolute left-3 top-9 z-10 max-w-[min(21rem,calc(100%-1.5rem))] rounded-xl border px-3 py-1.5 text-[11.5px] font-bold leading-tight backdrop-blur-sm ${
                banner.won
                  ? "border-emerald-300/40 bg-emerald-500/20 text-emerald-100"
                  : "border-rose-300/35 bg-rose-500/15 text-rose-100"
              }`}
            >
              {banner.text}
              {banner.sub ? <span className="ml-1.5 font-mono text-[10.5px] font-medium text-white/55">{banner.sub}</span> : null}
            </div>
          )}

          <style>{`@keyframes plinko-flash { 0% { filter: brightness(2.2); } 100% { filter: none; } }`}</style>
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-black/30 p-1">
              {(
                [
                  { id: "manual" as const, icon: Hand, label: th ? "เดิมพันเอง" : "Manual" },
                  { id: "auto" as const, icon: Zap, label: th ? "อัตโนมัติ" : "Auto" },
                ]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={mode === tab.id}
                  disabled={autoRunning}
                  onClick={() => {
                    sfx.click();
                    setMode(tab.id);
                  }}
                  className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-[12px] font-bold transition disabled:opacity-40 ${
                    mode === tab.id
                      ? "bg-gradient-to-r from-cyan/25 to-violet/20 text-white ring-1 ring-cyan/40"
                      : "text-white/50 hover:text-white/80"
                  }`}
                >
                  <tab.icon className="h-3 w-3" />
                  {tab.label}
                  {tab.id === "auto" && autoRunning && (
                    <span className="rounded bg-emerald-400/20 px-1 font-mono text-[10px] font-bold tabular-nums text-emerald-300">
                      {autoLeft}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={autoRunning} />
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                <span>{th ? "จำนวนแถว" : "Rows"}</span>
                <span className="font-mono text-sm font-bold text-cyan-300">{rows}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {Array.from({ length: 9 }, (_, i) => i + 8).map((r) => (
                  <button
                    key={r}
                    type="button"
                    disabled={autoRunning}
                    onClick={() => setRows(r)}
                    className={cn(
                      "min-w-[2rem] flex-1 rounded-lg border px-1 py-1.5 font-mono text-xs font-bold transition",
                      rows === r
                        ? "border-cyan-300/50 bg-cyan-300/15 text-cyan-200"
                        : "border-white/10 bg-white/[0.04] text-white/50 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                {th ? "ระดับความเสี่ยง" : "Risk"}
              </div>
              <Seg
                value={risk}
                onChange={setRisk}
                disabled={autoRunning}
                options={[
                  { value: "low", label: th ? "ต่ำ" : "Low" },
                  { value: "med", label: th ? "กลาง" : "Medium" },
                  { value: "high", label: th ? "สูง" : "High" },
                ]}
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2 font-mono text-xs tabular-nums text-white/55">
              <span>{th ? "ช่องสูงสุด" : "Top bin"}</span>
              <span className="font-bold text-pink-300">{fmtM(Math.max(...table))}</span>
              <span>{th ? "ช่องกลาง" : "Middle"}</span>
              <span className="font-bold text-white">{fmtM(table[Math.floor(table.length / 2)])}</span>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real points, or switch to demo mode"}
              </p>
            ) : mode === "manual" ? (
              <Button onClick={() => void drop()} disabled={!canDrop} className="w-full">
                {th ? "ปล่อยบอล" : "Drop ball"}
              </Button>
            ) : (
              <div className="flex flex-col gap-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                    <span>{th ? "จำนวนลูก" : "Number of balls"}</span>
                    <span className="font-mono text-sm font-bold text-cyan-300">
                      {autoRunning ? `${autoLeft} / ${autoCount}` : autoCount}
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    {[10, 25, 50, 100].map((n) => (
                      <button
                        key={n}
                        type="button"
                        disabled={autoRunning}
                        onClick={() => {
                          sfx.click();
                          setAutoCountText(String(n));
                        }}
                        className={cn(
                          "flex-1 rounded-lg border py-1.5 font-mono text-xs font-bold transition disabled:opacity-40",
                          autoCount === n && !autoRunning
                            ? "border-cyan-300/50 bg-cyan-300/15 text-cyan-200"
                            : "border-white/10 bg-white/[0.04] text-white/50 hover:bg-white/10 hover:text-white",
                        )}
                      >
                        {n}
                      </button>
                    ))}
                    <input
                      inputMode="numeric"
                      aria-label={th ? "จำนวนลูก" : "Number of balls"}
                      disabled={autoRunning}
                      value={autoCountText}
                      onChange={(e) => setAutoCountText(e.target.value.replace(/[^0-9]/g, ""))}
                      className="h-auto w-16 min-w-0 rounded-lg border border-white/10 bg-black/40 px-2 text-center font-mono text-xs font-bold text-white outline-none transition focus:border-cyan-300/60 disabled:opacity-40"
                    />
                  </div>
                  <p className="mt-1.5 text-[12px] text-white/35">
                    {th
                      ? `ใช้ทั้งหมด ${fmt(autoCount * points)} พอยต์ · หยุดเองเมื่อเงินไม่พอ`
                      : `${fmt(autoCount * points)} points total · stops when the balance runs short`}
                  </p>
                </div>
                {autoRunning ? (
                  <Button onClick={stopAuto} variant="outline" className="w-full">
                    <Square className="mr-1.5 h-3.5 w-3.5" />
                    {th ? `หยุด · เหลือ ${autoLeft} ลูก` : `Stop · ${autoLeft} left`}
                  </Button>
                ) : (
                  <Button onClick={() => void runAuto()} disabled={!canDrop} className="w-full">
                    <Zap className="mr-1.5 h-4 w-4" />
                    {th ? `เริ่มปล่อยอัตโนมัติ ${autoCount} ลูก` : `Auto-drop ${autoCount} balls`}
                  </Button>
                )}
              </div>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => {
              const d = row.detail as { rows?: number; bin?: number; multiplier?: number } | null;
              return d?.multiplier !== undefined
                ? `${d.rows} ${th ? "แถว" : "rows"} · ${th ? "ช่อง" : "bin"} ${d.bin} · ×${d.multiplier}`
                : `${fmt(row.stake_value)} → ${fmt(row.payout_value)}`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={autoRunning ? (th ? "อัตโนมัติเหลือ" : "Auto-drop remaining") : mode === "auto" ? (th ? "เดิมพันรวม" : "Total stake") : th ? "เดิมพันต่อลูก" : "Stake per ball"}
          value={autoRunning ? `${autoLeft}/${autoCount} · ${fmt(points)} ${th ? "พอยต์/ลูก" : "pts/ball"}` : mode === "auto" ? `${fmt(points * autoCount)} ${th ? "พอยต์" : "pts"}` : `${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={autoRunning ? (th ? "หยุดอัตโนมัติ" : "Stop auto-drop") : mode === "auto" ? (th ? `ปล่อย ${autoCount} ลูก` : `Auto-drop ${autoCount}`) : th ? "ปล่อยลูก" : "Drop ball"}
          onAction={autoRunning ? stopAuto : mode === "auto" ? () => void runAuto() : () => void drop()}
          disabled={!autoRunning && !canDrop}
        />
      }
    />
  );
}
