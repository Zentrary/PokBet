"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Rocket, ShieldCheck, Skull, Sparkles } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { Stage3D, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, outcomeFor, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Space Dodge (Round 80 rebuild).
 *
 * A hand-drawn canvas hyperspace run: the ship slides between three lanes while
 * an asteroid screams in from the right. Successive dodges pay ×1.25 each, and
 * the ship is only ever hit on a lane the rock actually crosses — the explosion
 * is the outcome, not a separate screen.
 *
 * 23% hit per dodge, ×1.25 per dodge → 96.25% RTP.
 */

const LANES = 3;
const SHIP_X = 0.3;
const RACE_IN = 760;

type Snapshot = {
  shipLane: number;
  shipY: number;
  rock: { lane: number; x: number; spin: number } | null;
  boom: { x: number; y: number; t: number } | null;
  flash: number;
};

const START: Snapshot = { shipLane: 1, shipY: 0.5, rock: null, boom: null, flash: 0 };

function laneY(lane: number) {
  return 0.24 + lane * 0.26;
}

export function SpaceDodgeGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("spacedodge", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [dodges, setDodges] = useState(0);
  const [mult, setMult] = useState(1);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [dead, setDead] = useState(false);
  const [radar, setRadar] = useState(0);
  const [lane, setLane] = useState(1);

  const fx = useStageFx("#22d3ee");
  const shake = useShake();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<Snapshot>({ ...START });
  const targetRef = useRef(1);
  const timers = useRef<number[]>([]);

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;
  const active = roundId !== null;

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.detail?.dodges !== undefined ? `${r.detail.dodges}×` : "—",
        createdAt: r.created_at,
      }));

  useEffect(
    () => () => {
      for (const id of timers.current) window.clearTimeout(id);
    },
    [],
  );

  /* ---------------------------- canvas renderer --------------------------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 0;
    let h = 0;
    const stars = Array.from({ length: 70 }, (_, i) => ({
      x: (Math.sin(i * 12.9898) * 43758.5453) % 1,
      y: (Math.sin(i * 78.233) * 12345.6789) % 1,
      z: 0.3 + ((i * 37) % 10) / 10,
    })).map((s) => ({ x: Math.abs(s.x), y: Math.abs(s.y), z: s.z }));

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;

      // drift the stars
      for (const star of stars) {
        star.x -= dt * (0.02 + star.z * 0.16);
        if (star.x < 0) {
          star.x = 1;
          star.y |= 0;
          star.y = (star.y * 1000 + 137) % 1;
        }
      }

      // ship + rock motion
      s.shipLane += (targetRef.current - s.shipLane) * Math.min(1, dt * 12);
      s.shipY = laneY(s.shipLane);
      if (s.rock) {
        s.rock.x -= dt * 1.22;
        s.rock.spin += dt * 5;
        if (s.rock.x < -0.2) s.rock = null;
      }
      if (s.boom) {
        s.boom.t += dt;
        if (s.boom.t > 1.4) s.boom = null;
      }
      s.flash = Math.max(0, s.flash - dt * 2.4);

      // sky
      const sky = ctx.createLinearGradient(0, 0, w, h);
      sky.addColorStop(0, "#050b1c");
      sky.addColorStop(0.55, "#0a1030");
      sky.addColorStop(1, "#03060f");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // nebula
      const neb = ctx.createRadialGradient(w * 0.78, h * 0.2, 0, w * 0.78, h * 0.2, w * 0.6);
      neb.addColorStop(0, "rgba(56,189,248,0.16)");
      neb.addColorStop(0.5, "rgba(168,85,247,0.08)");
      neb.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, w, h);

      // stars
      for (const star of stars) {
        ctx.globalAlpha = 0.25 + star.z * 0.65;
        ctx.fillStyle = star.z > 0.85 ? "#a5f3fc" : "#e2e8ff";
        const r = star.z * 1.35;
        ctx.fillRect(star.x * w, star.y * h, r * 2.4, r * 1.2);
      }
      ctx.globalAlpha = 1;

      // corridor guide rails
      for (let lane = 0; lane < LANES; lane += 1) {
        const y = laneY(lane) * h;
        ctx.strokeStyle = "rgba(56,189,248,0.10)";
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 14]);
        ctx.beginPath();
        ctx.moveTo(0, y + h * 0.11);
        ctx.lineTo(w, y + h * 0.11);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const sy = s.shipY * h;
      const sx = SHIP_X * w;

      // engine plume
      const plume = ctx.createLinearGradient(sx - 12, sy, sx - 58, sy);
      plume.addColorStop(0, "rgba(165,243,252,0.95)");
      plume.addColorStop(0.4, "rgba(34,211,238,0.55)");
      plume.addColorStop(1, "rgba(34,211,238,0)");
      ctx.fillStyle = plume;
      ctx.beginPath();
      ctx.moveTo(sx - 10, sy - 4);
      ctx.quadraticCurveTo(sx - 40 - Math.sin(now / 60) * 8, sy, sx - 10, sy + 4);
      ctx.closePath();
      ctx.fill();

      // hull
      const hull = ctx.createLinearGradient(sx - 14, sy - 12, sx + 20, sy + 12);
      hull.addColorStop(0, "#dff9ff");
      hull.addColorStop(0.45, "#67e8f9");
      hull.addColorStop(1, "#0e7490");
      ctx.fillStyle = hull;
      ctx.beginPath();
      ctx.moveTo(sx + 22, sy);
      ctx.lineTo(sx - 12, sy - 12);
      ctx.lineTo(sx - 5, sy);
      ctx.lineTo(sx - 12, sy + 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(224,255,255,0.75)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // cockpit
      ctx.fillStyle = "#0b1f3a";
      ctx.beginPath();
      ctx.ellipse(sx + 3, sy - 1.5, 4.6, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(186,255,255,0.9)";
      ctx.beginPath();
      ctx.ellipse(sx + 4, sy - 2.2, 1.8, 1, 0, 0, Math.PI * 2);
      ctx.fill();

      // asteroid
      if (s.rock) {
        const rx = s.rock.x * w;
        const ry = laneY(s.rock.lane) * h;
        const rad = Math.min(w, h) * 0.055;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(s.rock.spin);
        const rock = ctx.createRadialGradient(-rad * 0.35, -rad * 0.4, rad * 0.15, 0, 0, rad);
        rock.addColorStop(0, "#a8a29e");
        rock.addColorStop(0.55, "#57534e");
        rock.addColorStop(1, "#1c1917");
        ctx.fillStyle = rock;
        ctx.beginPath();
        for (let a = 0; a < 9; a += 1) {
          const ang = (a / 9) * Math.PI * 2;
          const rr = rad * (0.82 + ((a * 7) % 5) * 0.05);
          const px = Math.cos(ang) * rr;
          const py = Math.sin(ang) * rr;
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.stroke();
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        for (let c = 0; c < 3; c += 1) {
          ctx.beginPath();
          ctx.arc(Math.cos(c * 2.1) * rad * 0.4, Math.sin(c * 2.1) * rad * 0.4, rad * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // threat trail
        const trail = ctx.createLinearGradient(rx + rad, ry, rx + rad * 6, ry);
        trail.addColorStop(0, "rgba(251,146,60,0.35)");
        trail.addColorStop(1, "rgba(251,146,60,0)");
        ctx.fillStyle = trail;
        ctx.fillRect(rx + rad, ry - rad * 0.28, rad * 6, rad * 0.56);
      }

      // explosion
      if (s.boom) {
        const bx = s.boom.x * w;
        const by = s.boom.y * h;
        const t = Math.min(1, s.boom.t / 0.85);
        ctx.globalAlpha = 1 - t;
        const burst = ctx.createRadialGradient(bx, by, 0, bx, by, 18 + t * 92);
        burst.addColorStop(0, "rgba(255,255,255,0.95)");
        burst.addColorStop(0.35, "rgba(251,191,36,0.85)");
        burst.addColorStop(0.7, "rgba(239,68,68,0.5)");
        burst.addColorStop(1, "rgba(239,68,68,0)");
        ctx.fillStyle = burst;
        ctx.beginPath();
        ctx.arc(bx, by, 18 + t * 92, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - t)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, 12 + t * 120, 0, Math.PI * 2);
        ctx.stroke();
        for (let p = 0; p < 14; p += 1) {
          const ang = (p / 14) * Math.PI * 2 + 0.3;
          const dist = t * (60 + (p % 3) * 26);
          ctx.fillStyle = p % 2 ? "#fbbf24" : "#fca5a5";
          ctx.beginPath();
          ctx.arc(bx + Math.cos(ang) * dist, by + Math.sin(ang) * dist, 2.4 * (1 - t), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // damage flash
      if (s.flash > 0) {
        ctx.fillStyle = `rgba(248,113,113,${0.35 * s.flash})`;
        ctx.fillRect(0, 0, w, h);
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  /* ------------------------------- gameplay ------------------------------ */
  function aim(next: number) {
    targetRef.current = next;
    setLane(next);
  }

  const launchAsteroid = useCallback(async (hit: boolean, lane: number) => {
    const rockLane = hit ? lane : (lane + 1 + Math.floor(Math.random() * (LANES - 1))) % LANES;
    stateRef.current.rock = { lane: rockLane, x: 1.2, spin: 0 };
    setRadar((n) => n + 1);
    sfx.thrust();
    await new Promise((r) => setTimeout(r, 260));
    sfx.whoosh();
    await new Promise((r) => setTimeout(r, RACE_IN - 260));
    if (hit) {
      stateRef.current.rock = null;
      stateRef.current.boom = { x: SHIP_X, y: laneY(lane), t: 0 };
      stateRef.current.flash = 1;
      sfx.boom();
      shake.fire(1.2);
      setDead(true);
    } else {
      stateRef.current.rock = null;
      sfx.dodge();
      shake.fire(0.3);
    }
  }, [shake]);

  async function begin() {
    if (busy || stake < config.min_points || stake > balance) return;
    setBusy(true);
    setBanner(null);
    setDead(false);
    setDodges(0);
    setMult(1);
    stateRef.current = { ...START, shipLane: 1, shipY: 0.5 };
    targetRef.current = 1;
    sfx.bet();
    sfx.thrust();

    if (wallet.demo) {
      setRoundId(`demo-${Date.now()}`);
    } else {
      const key = newIdem();
      const { data, error } = await supabase.rpc("tcg_spacedodge_start", {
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

  async function dodge() {
    if (!roundId || busy) return;
    setBusy(true);
    const lane = targetRef.current;
    // eslint-disable-next-line react-hooks/purity
    const nextLane = (lane + (Math.random() < 0.5 ? 1 : 2)) % LANES;

    let hit: boolean;
    let nextMult = mult;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      // eslint-disable-next-line react-hooks/purity
      const r = Math.random();
      hit = r < 0.23;
      if (!hit) nextMult = Number((mult * 1.25).toFixed(2));
    } else {
      const { data, error } = await supabase.rpc("tcg_spacedodge_step", {
        p_round_idem: roundId,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setBusy(false);
        return;
      }
      const res = data as { hit: boolean; dodges: number; multiplier: number; balance: number };
      hit = res.hit;
      nextMult = Number(res.multiplier);
      serverBalance = res.balance;
    }

    // Ship jinks first, then the rock arrives on the lane it was thrown at.
    aim(nextLane);
    sfx.thrust();
    await launchAsteroid(hit, nextLane);

    if (hit) {
      setDead(true);
      setRoundId(null);
      setMult(0);
      setBanner({
        won: false,
        text: th ? "ยานถูกอุกกาบาต!" : "Ship destroyed!",
        sub: `${th ? "เสีย" : "Lost"} ${fmt(stake)} ${th ? "พอยต์" : "pts"} · ${dodges} ${th ? "ครั้งที่หลบ" : "dodges"}`,
      });
      sfx.lose();
      if (!wallet.demo && serverBalance !== null) wallet.setWallet(serverBalance);
      void reloadHistory();
    } else {
      const d = dodges + 1;
      setDodges(d);
      setMult(nextMult);
      setBanner({
        won: true,
        text: th ? `หลบได้! ×${nextMult.toFixed(2)}` : `Dodged! ×${nextMult.toFixed(2)}`,
        sub: th ? "กดถอนเงินเพื่อรับ หรือหลบต่อเพื่อเพิ่มตัวคูณ" : "Cash out now, or dodge again to grow the multiplier",
      });
      if (!wallet.demo && serverBalance !== null) wallet.setWallet(serverBalance);
    }
    setBusy(false);
  }

  async function cashOut() {
    if (!roundId || busy || dodges < 1) return;
    setBusy(true);
    const payout = Math.floor(stake * mult);

    if (wallet.demo) {
      wallet.applyDemoDelta(payout - stake);
      setDemoHistory((h) =>
        [{ id: String(Date.now()), stake, payout, net: payout - stake, label: `${dodges}×`, createdAt: new Date().toISOString() }, ...h].slice(0, 12),
      );
    } else {
      const { data, error } = await supabase.rpc("tcg_spacedodge_cashout", {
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
    fx.confetti(60);
    fx.coins(0.5, 0.5, 14);
    shake.fire(0.6);
    setBusy(false);
  }

  return (
    <ArcadeLayout
      title={th ? "หลบอุกกาบาต" : "Space Dodge"}
      sub={
        th
          ? "หลบอุกกาบาตให้ได้มากที่สุด · ×1.25 ต่อครั้ง · คืนทุน 96%"
          : "Dodge the asteroid belt · ×1.25 per dodge · 96% return"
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
                  <Rocket className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "ตัวคูณ" : "Multiplier"}</HudLabel>
                  <div className="font-display text-base font-black leading-tight text-cyan-200">×{mult.toFixed(2)}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "หลบได้" : "Dodges"} value={dodges} accent="#a5f3fc" />
                <StageStat label={th ? "เงินรางวัล" : "Cash value"} value={fmt(Math.floor(stake * mult))} accent="#fbbf24" />
              </div>
            </>
          }
        >
          <div className={cn("relative flex w-full max-w-[34rem] flex-col items-center", shake.className)} style={shake.style}>
            <Stage3D intensity={0.3} glow="#22d3ee" floor={false} className="w-full">
              <div className="relative overflow-hidden rounded-[22px] border border-cyan-300/25 shadow-[0_30px_80px_-36px_rgba(34,211,238,0.65)]">
                <canvas ref={canvasRef} className="block h-[19rem] w-full sm:h-[22rem]" />
                {/* cockpit HUD */}
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute inset-3 rounded-xl border border-cyan-300/15" />
                  <div className="absolute inset-x-3 top-3 flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.24em] text-cyan-200/60">
                    <span className="flex items-center gap-1"><ShieldCheck className="h-3 w-3" /> {th ? "โล่เปิด" : "Shields up"}</span>
                    <span className="flex items-center gap-1"><Skull className="h-3 w-3 text-rose-300" /> {th ? "อุกกาบาต" : "Asteroids"} {radar}</span>
                  </div>
                  {dead && (
                    <div className="absolute inset-0 flex items-center justify-center bg-rose-950/25">
                      <span className="rounded-lg border border-rose-300/40 bg-black/70 px-4 py-2 text-sm font-black uppercase tracking-[0.2em] text-rose-200">
                        {th ? "ยานพัง" : "Hull lost"}
                      </span>
                    </div>
                  )}
                  {!active && !dead && (
                    <div className="absolute inset-x-0 bottom-3 text-center text-[10px] uppercase tracking-[0.24em] text-white/40">
                      {th ? "กดเริ่มเพื่อออกเดินทาง" : "Launch to start the run"}
                    </div>
                  )}
                </div>
              </div>
            </Stage3D>

            {/* lane selector (touch friendly) */}
            <div className="mt-2 grid w-full grid-cols-3 gap-1.5">
              {Array.from({ length: LANES }, (_, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => {
                    if (!active || busy) return;
                    sfx.select();
                    aim(index);
                  }}
                  disabled={!active || busy}
                  className={cn(
                    "rounded-lg border px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition disabled:opacity-40",
                    lane === index
                      ? "border-cyan-300/70 bg-cyan-400/15 text-cyan-100"
                      : "border-white/10 bg-black/30 text-white/40",
                  )}
                >
                  {th ? `เลน ${index + 1}` : `Lane ${index + 1}`}
                </button>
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
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={busy || active} accent="#22d3ee" />
            {!active ? (
              <button
                type="button"
                disabled={busy || stake < config.min_points || stake > balance}
                onClick={begin}
                className="h-12 w-full rounded-xl bg-gradient-to-r from-cyan-300 to-blue-500 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(34,211,238,0.9)] transition hover:brightness-110 disabled:opacity-40"
              >
                <Rocket className="mr-1.5 inline h-4 w-4" /> {th ? "เริ่มเดินทาง" : "Launch run"}
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={dodge}
                  className="h-12 rounded-xl bg-gradient-to-r from-cyan-300 to-teal-400 font-display text-sm font-extrabold text-black transition hover:brightness-110 disabled:opacity-40"
                >
                  <ShieldCheck className="mr-1 inline h-4 w-4" /> {th ? "หลบ" : "Dodge"}
                </button>
                <button
                  type="button"
                  disabled={busy || dodges < 1}
                  onClick={cashOut}
                  className="h-12 rounded-xl border border-amber-300/50 bg-amber-400/15 font-display text-sm font-extrabold text-amber-200 transition hover:bg-amber-400/25 disabled:opacity-40"
                >
                  {th ? "ถอน" : "Cash out"} {fmt(Math.floor(stake * mult))}
                </button>
              </div>
            )}
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "โอกาสโดน 23% ต่อการหลบ — ยิ่งหลบได้มาก ตัวคูณยิ่งโต" : "23% chance of a hit per dodge; every dodge adds ×1.25."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <HudLabel>{th ? "บันไดตัวคูณ" : "Multiplier ladder"}</HudLabel>
            <div className="mt-2 grid grid-cols-5 gap-1.5">
              {Array.from({ length: 10 }, (_, i) => {
                const d = i + 1;
                const value = 1.25 ** d;
                return (
                  <div
                    key={d}
                    className={cn(
                      "rounded-md border px-1 py-1 text-center",
                      dodges >= d ? "border-cyan-300/60 bg-cyan-400/15" : "border-white/[0.06] bg-black/25",
                    )}
                  >
                    <div className="text-[8px] text-white/30">{d}×</div>
                    <div className="font-mono text-[9px] font-bold text-cyan-200/90">{value.toFixed(2)}</div>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-4 text-white/30">
              <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-cyan-300" />
              {th ? "การหลบเพิ่มตัวคูณแบบทบต้น — ถอนเมื่อไหร่ก็ได้ตามใจ" : "Dodges compound. Cash out whenever you like."}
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
              ? busy ? (th ? "กำลังหลบ…" : "Dodging…") : th ? "หลบ" : "Dodge"
              : th ? "เริ่มเดินทาง" : "Launch run"
          }
          onAction={active ? dodge : begin}
          disabled={busy || (!active && (stake < config.min_points || stake > balance))}
          loading={busy}
          secondary={
            active && dodges > 0 ? (
              <button
                type="button"
                disabled={busy}
                onClick={cashOut}
                className="h-11 shrink-0 rounded-xl border border-amber-300/50 bg-amber-400/15 px-3 text-xs font-extrabold text-amber-200 transition hover:bg-amber-400/25 disabled:opacity-40"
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
