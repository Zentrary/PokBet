"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useAuth, useToast } from "@/components/providers";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useArcadeWallet, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, ArcadeHistory } from "@/components/arcade-ui";
import { fmtMult, originalsError, useIdem, useOriginalsConfig, type Settle } from "@/components/games/originals-kit";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";
import { usePublicRtp } from "@/lib/use-public-rtp";

/**
 * Carousel. A fairground wheel of multiplier wedges spins past a fixed needle.
 * The wedges above your target are lit gold; everything below is slate. So
 * "will it stop in the gold?" is the whole game, readable in one look.
 *
 * Maths is unchanged: P(stop ≥ t) = (1 − edge)/t, and a win pays ×target.
 */

/** Angle of one wedge on the wheel, in degrees. */
const WEDGE = 4;
const WEDGES = 360 / WEDGE;

/**
 * The wheel is drawn to *probability*, not to log-scale: the arc from a
 * multiplier to the top of the dial is exactly its win chance. That is what
 * makes the gold zone honest — at ×2 it covers 49% of the rim because you win
 * 49% of the time. Both directions therefore use P(stop ≥ m) = 0.98/m.
 */
const SWEEP = 352; // degrees of live dial, leaving a small seam at the top
const EDGE = 0.98;

/** The five target presets the panel offers — every other value is reachable by slider. */
const PRESETS = [1.5, 2, 3, 5, 10];

/** Where on the rim the "≥ m" boundary sits, in degrees from the needle. */
function multToAngle(mult: number) {
  const p = Math.min(0.9999, Math.max(0, EDGE / Math.max(1.01, mult)));
  return SWEEP * (1 - p);
}

/** The multiplier under a point on the rim. */
function angleToMult(angle: number) {
  const p = 1 - Math.max(0, Math.min(SWEEP, angle)) / SWEEP;
  return Math.min(1e9, EDGE / Math.max(1e-6, p));
}

export function SlideGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const rtpMap = usePublicRtp();
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("slide", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [targetText, setTargetText] = useState("2");
  const [busy, setBusy] = useState(false);
  const [angle, setAngle] = useState(0);
  const [resting, setResting] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const lock = useRef(false);
  const rafRef = useRef<number | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const target = Math.max(0, Math.floor((Number(targetText) || 0) * 100) / 100);
  const maxStake = Number(config.slide.max_stake || 10000);
  const maxTarget = Number(config.slide.max_target || 1000000);
  const edge = Number(config.slide.edge || 2);
  const balance = demo ? demoWallet.balance : wallet;
  const winChance = target > 1 ? (100 - edge) / target : 100;

  const canPlay =
    config.slide.enabled &&
    !configLoading &&
    !busy &&
    target >= 1.01 &&
    target <= maxTarget &&
    points >= config.min_points &&
    points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);

  const spinTo = (mult: number) => {
    // the needle is fixed at 12 o'clock; the wheel turns the winning wedge under it
    // the wheel turns clockwise, so the needle reads low multipliers first and
    // the gold zone sweeps in last — the tension lands at the end of the spin
    const stopAngle = (360 - multToAngle(mult)) % 360;
    const from = angle % 360;
    const to = from + 1080 + ((stopAngle - from + 360) % 360);
    const start = performance.now();
    const dur = 2100;
    tableSfx.windUp(700);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 4); // quirks-out like a heavy wheel
      setAngle(from + (to - from) * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setAngle(to);
        setResting(mult);
        tableSfx.carouselStop();
        setBusy(false);
        lock.current = false;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  };

  const settle = (won: boolean, payout: number, mult: number, stake: number, balanceAfter?: number) => {
    if (won) {
      sfx.win(mult >= 10);
      tableSfx.payout();
      setBanner({ won: true, text: th ? "หยุดในโซนทอง" : "Landed in the gold", sub: `+${fmt(payout)} ${th ? "พอยต์" : "pts"}` });
    } else {
      sfx.land(false);
      setBanner({ won: false, text: th ? "เลยเป้า" : "Slid past", sub: `×${fmtMult(mult)} < ×${fmtMult(target)}` });
    }
    if (demo) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((r) =>
        [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { stop: mult, target } } as RoundRow, ...r].slice(0, 8),
      );
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
  };

  const play = async () => {
    if (!canPlay || lock.current) return;
    lock.current = true;
    setBusy(true);
    setBanner(null);
    setResting(null);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      const u = Math.random();
      const mult = Math.floor(Math.min(maxTarget, (1 - edge / 100) / Math.max(u, 1e-8)) * 100) / 100;
      const won = mult >= target;
      const payout = won ? Math.floor(points * target) : 0;
      spinTo(mult);
      window.setTimeout(() => settle(won, payout, mult, points), 2200);
      return;
    }

    const key = idem.take();
    const { data, error } = await supabase.rpc("tcg_slide_play", {
      p_points: points,
      p_target: target,
      p_idem: key,
      p_legal_confirmed: true,
    });
    if (error) {
      setBusy(false);
      lock.current = false;
      push(originalsError(error.message, th), "error");
      sfx.error();
      return;
    }
    idem.clear();
    const payload = data as Settle & { stop: number; won: boolean };
    spinTo(Number(payload.stop));
    window.setTimeout(() => settle(payload.won, Number(payload.payout_points), Number(payload.stop), points, payload.balance), 2200);
  };

  /** Wheel geometry, in a 0–100 viewbox: 50 wedges of 4°. */
  const R_OUT = 46;
  const R_IN = 26;
  const sectors = Array.from({ length: 90 }, (_, i) => {
    const a0 = i * WEDGE;
    const a1 = a0 + WEDGE;
    const mid = a0 + WEDGE / 2;
    const m = angleToMult(mid);
    return { a0, a1, mid, m, win: m >= target };
  });

  const polar = (r: number, deg: number): [number, number] => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [50 + r * Math.cos(rad), 50 + r * Math.sin(rad)];
  };
  /** A closed annulus sector, walking the outer arc clockwise then the inner back. */
  const sectorPath = (rOut: number, rIn: number, a0: number, a1: number) => {
    const [ox0, oy0] = polar(rOut, a0);
    const [ox1, oy1] = polar(rOut, a1);
    const [ix1, iy1] = polar(rIn, a1);
    const [ix0, iy0] = polar(rIn, a0);
    const f = (n: number) => n.toFixed(2);
    return (
      `M${f(ox0)} ${f(oy0)} ` +
      `A${rOut} ${rOut} 0 0 1 ${f(ox1)} ${f(oy1)} ` +
      `L${f(ix1)} ${f(iy1)} ` +
      `A${rIn} ${rIn} 0 0 0 ${f(ix0)} ${f(iy0)} Z`
    );
  };

  const needleMult = resting ?? Math.min(maxTarget, angleToMult((360 - (angle % 360)) % 360));

  return (
    <ArcadeLayout
      compactLayout
      title={th ? "รางเลื่อน" : "Carousel"}
      sub={th ? "วงล้อตัวคูณหมุนผ่านเข็ม หยุดในโซนทองคือชนะ" : "The multiplier wheel spins past the needle. Stop in the gold to win."}
      stage={
        <div className="relative flex flex-col items-center justify-center gap-4 px-3 py-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          <div className="relative w-full max-w-[19rem] sm:max-w-[22rem] lg:max-w-[26rem] xl:max-w-[28rem]">
            {/* the wheel */}
            <svg viewBox="0 0 100 100" className="w-full drop-shadow-[0_20px_40px_rgba(0,0,0,0.65)]">
              <defs>
                <radialGradient id="wheel-face" cx="0.5" cy="0.42" r="0.62">
                  <stop offset="0%" stopColor="#1b2230" />
                  <stop offset="100%" stopColor="#0a0e15" />
                </radialGradient>
                <linearGradient id="gold-wedge" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffe28a" />
                  <stop offset="100%" stopColor="#d99a20" />
                </linearGradient>
              </defs>

              <circle cx="50" cy="50" r="49" fill="url(#wheel-face)" stroke="#3a2f1c" strokeWidth="1.4" />
              <circle cx="50" cy="50" r="47.4" fill="none" stroke="#c9a352" strokeWidth="0.7" opacity="0.5" />

              <g transform={`rotate(${angle} 50 50)`}>
                {sectors.map((s, i) => (
                  <path
                    key={i}
                    d={sectorPath(R_OUT, R_IN, s.a0, s.a1)}
                    fill={s.win ? (i % 2 ? "url(#gold-wedge)" : "#ffd75e") : i % 2 ? "#1d2634" : "#161d28"}
                    stroke={s.win ? "#b8860f" : "#0b0f16"}
                    strokeWidth="0.18"
                  />
                ))}
                {/* the target boundary drawn as a bright seam */}
                {(() => {
                  const a = multToAngle(target);
                  const [x0, y0] = polar(R_IN, a);
                  const [x1, y1] = polar(R_OUT, a);
                  return <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#fff8d6" strokeWidth="0.9" />;
                })()}
                {/* CHANGED (item 11): the ×1.5 / ×3 / ×8 / ×20 rim labels are gone.
                    They looked like bet options but were only a scale; the gold seam and the
                    hub reading already say everything the dial needs to say. */}
              </g>

              {/* the hub */}
              <circle cx="50" cy="50" r={R_IN - 1} fill="#0c111a" stroke="#c9a352" strokeWidth="0.8" />
              <circle cx="50" cy="50" r={R_IN - 4} fill="none" stroke="rgba(201,163,82,0.25)" strokeWidth="0.5" />

              {/* the live reading in the hub */}
              <text x="50" y="44" textAnchor="middle" fontSize="4" fontWeight="700" fill="rgba(255,255,255,0.4)" letterSpacing="0.6">
                {th ? "เป้า" : "TARGET"}
              </text>
              <text x="50" y="53" textAnchor="middle" fontSize="9" fontWeight="900" fill="#f5c24b">
                ×{fmtMult(target)}
              </text>
              <text x="50" y="59.5" textAnchor="middle" fontSize="3.6" fontWeight="700" fill="rgba(255,255,255,0.35)">
                {winChance.toFixed(1)}%
              </text>
            </svg>

            {/* the needle, fixed at the top */}
            <div className="pointer-events-none absolute left-1/2 top-0 z-20 -translate-x-1/2 -translate-y-1">
              <svg width="26" height="34" viewBox="0 0 26 34">
                <defs>
                  <linearGradient id="needle" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fff6d0" />
                    <stop offset="100%" stopColor="#c9902a" />
                  </linearGradient>
                </defs>
                <path d="M13 33 L2 8 Q13 -2 24 8 Z" fill="url(#needle)" stroke="#7a5410" strokeWidth="0.8" />
                <circle cx="13" cy="9.5" r="2.4" fill="#7a5410" opacity="0.6" />
              </svg>
            </div>

            {/* the resting reading, floating under the wheel */}
            <div className="mt-2 flex justify-center">
              <div
                className={cn(
                  "flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs transition-colors",
                  resting !== null && resting >= target
                    ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
                    : "border-white/10 bg-black/40 text-white/50",
                )}
              >
                <span className="text-[10px] uppercase tracking-[0.14em] opacity-60">{th ? "เข็มชี้" : "Needle"}</span>
                <span className="text-sm font-black">×{fmtMult(needleMult)}</span>
              </div>
            </div>
          </div>

          <p className="text-center text-[11px] leading-relaxed text-white/35">
            {th
              ? "โซนทองคือตัวคูณที่ถึงเป้า — เข็มต้องหยุดในทองเท่านั้นที่จ่าย"
              : "The gold zone is everything at or above your target — the needle must stop inside it"}
          </p>
        </div>
      }
      below={
        <ArcadeHistory
          compact
          rows={demo ? demoRounds : history}
          th={th}
          detail={(row) => {
            const d = row.detail as { stop?: number } | null;
            return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.stop ? ` · ×${fmtMult(Number(d.stop))}` : ""}`;
          }}
        />
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput
              value={pointsText}
              onChange={setPointsText}
              th={th}
              max={maxStake}
              disabled={busy}
              rtpPercent={rtpMap.slide}
            />
            {/* CHANGED (item 11): one sentence, five presets and a slider. The old ÷2 / ×2
                nudging plus the free-text target made it look like there were several different
                bets on the wheel; there is only one — "stop at or above this multiplier". */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                  {th ? "หยุดที่ตัวคูณ" : "Stop at or above"}
                </span>
                <span className="font-mono text-sm font-black text-gold">×{fmtMult(target)}</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {PRESETS.map((v) => {
                  const active = Math.abs(target - v) < 0.005;
                  const tooHigh = v > maxTarget;
                  return (
                    <button
                      key={v}
                      type="button"
                      disabled={busy || tooHigh}
                      onClick={() => setTargetText(String(v))}
                      aria-pressed={active}
                      className={cn(
                        "rounded-lg border py-2 font-mono text-[13px] font-bold tabular-nums transition",
                        active
                          ? "border-gold/70 bg-gold/15 text-gold"
                          : "border-white/10 bg-black/25 text-white/60 hover:border-white/25 hover:text-white",
                        (busy || tooHigh) && "opacity-40",
                      )}
                    >
                      ×{v < 10 ? v.toFixed(1) : Math.round(v)}
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                min={101}
                max={Math.round(Math.min(maxTarget, 50) * 100)}
                step={1}
                value={Math.round(Math.min(Math.max(target, 1.01), Math.min(maxTarget, 50)) * 100)}
                disabled={busy}
                onChange={(e) => setTargetText((Number(e.target.value) / 100).toFixed(2))}
                aria-label={th ? "ปรับตัวคูณเป้าหมาย" : "Adjust the target multiplier"}
                className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-gold disabled:opacity-40"
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-white/35">
                {th
                  ? `ชนะเมื่อเข็มหยุดที่ ×${fmtMult(target)} ขึ้นไป — โอกาส ${winChance.toFixed(1)}%`
                  : `You win if the needle stops at ×${fmtMult(target)} or higher — ${winChance.toFixed(1)}% chance`}
              </p>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2 text-xs text-white/45">
              <span>{th ? "จ่ายถ้าชนะ" : "Pays on a win"}</span>
              <span className="font-mono font-bold text-emerald-300">{fmt(Math.floor(points * target))}</span>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : (
              <Button onClick={play} disabled={!canPlay} className="w-full">
                {busy ? (th ? "กำลังหมุน…" : "Spinning…") : th ? "หมุนวงล้อ" : "Spin the wheel"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน · โอกาสชนะ" : "Stake · win chance"}
          value={`${fmt(points)} ${th ? "พอยต์" : "pts"} · ${winChance.toFixed(1)}%`}
          actionLabel={busy ? (th ? "กำลังหมุน…" : "Spinning…") : th ? "เริ่มหมุน" : "Spin"}
          onAction={() => void play()}
          disabled={!canPlay}
          loading={busy}
        />
      }
    />
  );
}
