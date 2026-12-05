"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleDot, Crosshair, Sparkles } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { Stage3D, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, outcomeFor, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { PACHINKO_POCKETS, resolvePachinko } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Pachinko (Round 80 rebuild).
 *
 * A real pachinko field: eight staggered rows of brass pegs, nine buckets at the
 * bottom and a steel ball that drops through them with a live trail, peg sparks
 * and a bucket flash. The bucket the ball falls into is the one the server drew,
 * and the pocket weights mirror how a real ball behaves — the middle is common,
 * the 10× edges are one in eighty.
 *
 * Paytable: 10× 1.25%, 2× 3.75%, 1× 10%, 0.8× 21.25%, 0.1× 27.5% (mirrored).
 */

const ROWS = 8;
const BUCKETS = PACHINKO_POCKETS.length;
const ROUND_MS = 1750;

type Point = { x: number; y: number };

export function PachinkoGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("pachinko", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const [lit, setLit] = useState<number | null>(null);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [round, setRound] = useState(0);

  const fx = useStageFx("#22d3ee");
  const shake = useShake();
  const pending = useRef({ payout: 0, balance: null as number | null });

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.detail?.multiplier !== undefined ? `×${r.detail.multiplier}` : "—",
        createdAt: r.created_at,
      }));

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;
  const landedTier = lit === null ? null : PACHINKO_POCKETS[lit];

  const settle = useCallback(
    (index: number, payoutIn: number, serverBalance: number | null) => {
      const tier = PACHINKO_POCKETS[index];
      let payout = payoutIn;
      if (wallet.demo) {
        payout = Math.floor(stake * tier.mult);
        wallet.applyDemoDelta(payout - stake);
        setDemoHistory((h) =>
          [
            { id: String(Date.now()), stake, payout, net: payout - stake, label: `×${tier.mult}`, createdAt: new Date().toISOString() },
            ...h,
          ].slice(0, 12),
        );
      } else {
        wallet.setWallet(serverBalance);
        void reloadHistory();
      }

      setBanner(outcomeFor({ th, stake, payout, label: `×${tier.mult}`, partialLabel: `${th ? "ลงช่อง" : "Pocket"} ×${tier.mult}` }));
      if (tier.mult >= 10) {
        sfx.win(true);
        fx.confetti(100);
        fx.coins(0.5, 0.7, 24);
        shake.fire(1.2);
      } else if (payout > stake) {
        sfx.win();
        fx.coins(0.5, 0.7, 12);
      } else if (payout > 0) {
        sfx.pocket(false);
      } else {
        sfx.lose();
      }
      setBusy(false);
    },
    [wallet, stake, th, fx, shake, reloadHistory],
  );

  // The board must call a stable handler or the drop animation restarts on every
  // parent render (each setLit would re-create the callback).
  const settleRef = useRef(settle);
  useEffect(() => {
    settleRef.current = settle;
  }, [settle]);
  const handleLand = useCallback((index: number) => {
    setLit(index);
    const { payout, balance } = pending.current;
    settleRef.current(index, payout, balance);
  }, []);

  async function launch() {
    if (busy || stake < config.min_points || stake > balance) return;
    setBusy(true);
    setBanner(null);
    setLit(null);
    setTarget(null);
    setRound((n) => n + 1);
    sfx.bet();
    sfx.spinStart();

    let index: number;
    pending.current = { payout: 0, balance: null };

    if (wallet.demo) {
      index = resolvePachinko(() => Math.random()).index;
    } else {
      const { data, error } = await supabase.rpc("tcg_pachinko_play", {
        p_points: stake,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setBusy(false);
        return;
      }
      const res = data as { pocket: number; multiplier: number; payout_points: number; balance: number };
      index = Math.max(0, Math.min(BUCKETS - 1, res.pocket - 1));
      pending.current = { payout: res.payout_points, balance: res.balance };
    }

    setTarget(index);
  }

  return (
    <ArcadeLayout
      title={th ? "แพชิงโกะ" : "Pachinko"}
      sub={
        th
          ? "หยอดลูกเหล็กผ่านหมุด 8 แถว · ขอบ 10× (1.25%) · กลาง 0.1× · คืนทุน 96.75%"
          : "Drop a steel ball through eight peg rows · 10× edges (1.25%) · 0.1× centre · 96.75%"
      }
      stage={
        <FortuneStage
          accent="#22d3ee"
          banner={banner}
          fx={fx}
          minH="min-h-[28rem] sm:min-h-[32rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-400/10 text-cyan-200">
                  <CircleDot className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "ช่องที่ลง" : "Landed pocket"}</HudLabel>
                  <div className="font-display text-base font-black leading-tight text-white">
                    {landedTier ? `×${landedTier.mult}` : "—"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "ลูกที่หยอด" : "Balls"} value={round} accent="#a5f3fc" />
                <StageStat label={th ? "แจ็คพอต" : "Jackpot"} value="10×" accent="#fcd34d" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-2", shake.className)} style={shake.style}>
            <Stage3D intensity={0.5} glow="#22d3ee" floor={false} className="w-full">
              <div className="relative mx-auto w-full max-w-[26rem]">
                <div className="relative overflow-hidden rounded-[24px] border-[5px] border-[#1a2230] bg-[#070c14] shadow-[0_30px_70px_-32px_rgba(34,211,238,0.55),inset_0_0_50px_rgba(0,0,0,0.85)]">
                  <div className="relative aspect-[5/6] w-full">
                    <PachinkoBoard target={target} roundKey={round} onLand={handleLand} lit={lit} />
                    {/* bucket labels */}
                    <div className="pointer-events-none absolute inset-x-1 bottom-1 grid grid-cols-9 gap-0.5">
                      {PACHINKO_POCKETS.map((pocket, i) => (
                        <div
                          key={i}
                          className={cn(
                            "rounded-sm py-0.5 text-center font-mono text-[8px] font-black transition sm:text-[9px]",
                            lit === i ? "bg-white/20 text-white" : "text-white/55",
                          )}
                          style={{ textShadow: "0 1px 2px rgba(0,0,0,0.9)" }}
                        >
                          {pocket.mult < 1 ? pocket.mult.toFixed(1) : pocket.mult}
                        </div>
                      ))}
                    </div>
                    {/* glass shine */}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.03] to-white/[0.08]" />
                    <div className="pointer-events-none absolute -left-1/4 top-0 h-full w-1/3 -skew-x-12 bg-white/[0.04]" />
                  </div>
                </div>
              </div>
            </Stage3D>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {[10, 2, 1, 0.8, 0.1].map((mult) => {
                const weight = PACHINKO_POCKETS.filter((p) => p.mult === mult).reduce((s, p) => s + p.weight, 0);
                return (
                  <span
                    key={mult}
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold",
                      landedTier?.mult === mult ? "border-cyan-300/70 bg-cyan-400/15 text-cyan-100" : "border-white/10 bg-black/40 text-white/45",
                    )}
                  >
                    ×{mult} · {((weight / 80) * 100).toFixed(1)}%
                  </span>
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
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={busy} accent="#22d3ee" />
            <button
              type="button"
              disabled={busy || stake < config.min_points || stake > balance}
              onClick={launch}
              className="h-12 w-full rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(34,211,238,0.9)] transition hover:brightness-110 disabled:opacity-40"
            >
              <Crosshair className="mr-1.5 inline h-4 w-4" /> {busy ? (th ? "ลูกกำลังตก..." : "Ball falling...") : th ? "หยอดลูกเหล็ก" : "Drop a ball"}
            </button>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ลูกจะตกตามผลที่เซิร์ฟเวอร์สุ่มไว้แล้ว — ไม่มีการดัดเส้นทาง" : "The ball follows the pocket the server already drew."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              <HudLabel>{th ? "โอกาสต่อช่อง" : "Pocket odds"}</HudLabel>
            </div>
            <div className="mt-2 grid grid-cols-5 gap-1.5">
              {[
                { mult: 10, tone: "#f5c24b" },
                { mult: 2, tone: "#e879f9" },
                { mult: 1, tone: "#38bdf8" },
                { mult: 0.8, tone: "#34d399" },
                { mult: 0.1, tone: "#64748b" },
              ].map(({ mult, tone }) => {
                const weight = PACHINKO_POCKETS.filter((p) => p.mult === mult).reduce((s, p) => s + p.weight, 0);
                return (
                  <div key={mult} className="rounded-lg border border-white/[0.06] bg-black/25 py-1.5 text-center">
                    <div className="h-1 w-full rounded-full" style={{ background: tone }} />
                    <div className="mt-1 font-mono text-[11px] font-bold text-white">×{mult}</div>
                    <div className="text-[9px] text-white/35">{((weight / 80) * 100).toFixed(1)}%</div>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[10px] leading-4 text-white/30">
              {th ? "ช่องกลางแคบที่สุดและจ่าย 0.1× — ช่องขอบคือรางวัลใหญ่" : "The middle buckets are the tightest and pay 0.1×; the edges are the prize."}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน" : "Stake"}
          value={fmt(stake)}
          actionLabel={busy ? (th ? "ลูกกำลังตก…" : "Ball falling…") : th ? "หยอดลูกเหล็ก" : "Drop a ball"}
          onAction={launch}
          disabled={busy || stake < config.min_points || stake > balance}
          loading={busy}
        />
      }
    />
  );
}

/**
 * Canvas board: pegs, buckets, trail and the falling ball.
 *
 * The path is generated from the resolved pocket (so it always lands there) but
 * with per-row jitter, which keeps the fall looking physical instead of scripted.
 */
function PachinkoBoard({
  target,
  roundKey,
  lit,
  onLand,
}: {
  target: number | null;
  roundKey: number;
  lit: number | null;
  onLand: (index: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef(0);
  const trail = useRef<Point[]>([]);
  const doneRef = useRef(true);
  const sizeRef = useRef({ w: 0, h: 0 });
  const litRef = useRef<number | null>(null);

  const draw = useCallback((ball: Point | null, landing: number | null, progress: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { w, h } = sizeRef.current;
    if (!w || !h) return;

    ctx.clearRect(0, 0, w, h);
    // back panel
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0b1524");
    bg.addColorStop(0.6, "#071019");
    bg.addColorStop(1, "#040a10");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // pegs
    const pegTop = h * 0.1;
    const pegBottom = h * 0.77;
    for (let row = 0; row < ROWS; row += 1) {
      const ty = pegTop + ((pegBottom - pegTop) * row) / (ROWS - 1);
      const stagger = row % 2 === 0 ? 0 : 1;
      const count = row % 2 === 0 ? 9 : 8;
      for (let i = 0; i < count; i += 1) {
        const tx = ((i + 0.5 + stagger * 0.5) / (count + stagger * 0.5)) * w;
        const r = w * 0.011;
        const glow = ctx.createRadialGradient(tx - r, ty - r, 0, tx, ty, r * 2.2);
        glow.addColorStop(0, "rgba(226,232,240,0.95)");
        glow.addColorStop(0.5, "rgba(148,163,184,0.65)");
        glow.addColorStop(1, "rgba(15,23,42,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(tx, ty, r * 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#dbeafe";
        ctx.beginPath();
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.beginPath();
        ctx.arc(tx - r * 0.3, ty - r * 0.35, r * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // buckets
    const bucketTop = h * 0.82;
    const bucketH = h * 0.12;
    const gap = w * 0.008;
    const bw = (w - gap * (BUCKETS + 1)) / BUCKETS;
    for (let i = 0; i < BUCKETS; i += 1) {
      const pocket = PACHINKO_POCKETS[i];
      const x = gap + i * (bw + gap);
      const isLit = litRef.current === i || landing === i;
      ctx.fillStyle = isLit ? pocket.tone : "rgba(255,255,255,0.07)";
      ctx.globalAlpha = isLit ? 0.95 : 0.55;
      roundRect(ctx, x, bucketTop, bw, bucketH, Math.min(6, bw * 0.2));
      ctx.fill();
      ctx.globalAlpha = 1;
      // divider posts
      ctx.fillStyle = "rgba(203,213,225,0.5)";
      ctx.fillRect(x - gap * 0.5, bucketTop - 4, Math.max(1, gap * 0.5), bucketH + 4);
      if (isLit) {
        const glow = ctx.createRadialGradient(x + bw / 2, bucketTop, 0, x + bw / 2, bucketTop, bw);
        glow.addColorStop(0, `${pocket.tone}aa`);
        glow.addColorStop(1, "transparent");
        ctx.fillStyle = glow;
        ctx.fillRect(x - bw * 0.5, bucketTop - bucketH, bw * 2, bucketH * 3);
      }
    }

    // trail
    if (trail.current.length > 1) {
      for (let i = 1; i < trail.current.length; i += 1) {
        const a = trail.current[i - 1];
        const b = trail.current[i];
        ctx.strokeStyle = `rgba(103,232,249,${(i / trail.current.length) * 0.45})`;
        ctx.lineWidth = (i / trail.current.length) * w * 0.012;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // ball
    if (ball) {
      const r = w * 0.022;
      const glow = ctx.createRadialGradient(ball.x, ball.y, 0, ball.x, ball.y, r * 3);
      glow.addColorStop(0, "rgba(125,211,252,0.55)");
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, r * 3, 0, Math.PI * 2);
      ctx.fill();
      const steel = ctx.createRadialGradient(ball.x - r * 0.35, ball.y - r * 0.4, r * 0.1, ball.x, ball.y, r);
      steel.addColorStop(0, "#ffffff");
      steel.addColorStop(0.45, "#bae6fd");
      steel.addColorStop(1, "#0369a1");
      ctx.fillStyle = steel;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // impact flash at the top
    if (progress < 0.12 && ball) {
      ctx.strokeStyle = "rgba(103,232,249,0.5)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.03, 8 + progress * 80, 0, Math.PI * 2);
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      sizeRef.current = { w: rect.width, h: rect.height };
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(null, litRef.current, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [draw]);

  // Keep the last landed pocket for the "idle" repaint, without writing the ref
  // during render.
  useEffect(() => {
    litRef.current = lit;
    if (doneRef.current) draw(null, lit, 0);
  }, [lit, draw]);

  useEffect(() => {
    if (target === null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w } = sizeRef.current;
    if (!w) return;

    const bucketTop = sizeRef.current.h * 0.82;
    const targetX = ((target + 0.5) / BUCKETS) * sizeRef.current.w;
    const points: Point[] = [{ x: sizeRef.current.w * 0.5, y: sizeRef.current.h * 0.04 }];
    for (let row = 1; row <= ROWS; row += 1) {
      const t = row / ROWS;
      const jitter = (Math.random() - 0.5) * sizeRef.current.w * 0.14 * (1 - t * 0.7);
      const x = sizeRef.current.w * 0.5 + (targetX - sizeRef.current.w * 0.5) * t * t + jitter;
      points.push({ x: Math.min(sizeRef.current.w * 0.96, Math.max(sizeRef.current.w * 0.04, x)), y: sizeRef.current.h * (0.08 + t * 0.68) });
    }
    points.push({ x: targetX, y: bucketTop });

    doneRef.current = false;
    trail.current = [];
    const started = performance.now();
    let lastSound = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / ROUND_MS);
      // Gravity-ish fall: slow start, quick finish.
      const eased = t ** 0.72;
      const seg = Math.min(points.length - 2, Math.floor(eased * (points.length - 1)));
      const local = eased * (points.length - 1) - seg;
      const a = points[seg];
      const b = points[seg + 1];
      const ball = {
        x: a.x + (b.x - a.x) * local,
        y: a.y + (b.y - a.y) * local + Math.sin(local * Math.PI) * 3,
      };
      trail.current.push({ ...ball });
      if (trail.current.length > 26) trail.current.shift();

      if (now - lastSound > 150 && t < 0.9) {
        lastSound = now;
        sfx.peg(Math.floor(t * 10));
      }
      draw(ball, null, t);
      if (t < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        doneRef.current = true;
        onLand(target);
        sfx.pocket(PACHINKO_POCKETS[target].mult > 1);
        draw(null, target, 1);
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [target, roundKey, draw, onLand]);

  return <canvas ref={canvasRef} className="h-full w-full" aria-label="Pachinko board" />;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
