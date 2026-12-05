"use client";

import { useEffect, useRef, useState } from "react";
import { Flame, Gauge, Wind, Zap } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { Stage3D, useCountUp, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { BALLOON, BALLOON_LADDER, balloonMultiplier, balloonPump } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Balloon Pop (Round 80 rebuild).
 *
 * A lit carnival stall: a real rubber balloon on a string, a hand pump, and a
 * twelve-rung risk ladder. Pump n bursts with p(n) = 12%…50%, and every survived
 * pump divides by (1 − p), so survival × multiplier is a flat 96% on every rung.
 * The old cabinet multiplied ×1.22 while bursting 8–10% of the time — pumping
 * was worth more than infinity.
 */

export function BalloonGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("balloon", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [playing, setPlaying] = useState(false);
  const [roundIdem, setRoundIdem] = useState("");
  const [mult, setMult] = useState<number>(BALLOON.edge);
  const [popped, setPopped] = useState(false);
  const [activeStake, setActiveStake] = useState(0);
  const [pumps, setPumps] = useState(0);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [flying, setFlying] = useState(false);

  const fx = useStageFx("#f43f5e");
  const shake = useShake();
  const timers = useRef<number[]>([]);

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.won ? `×${Number(r.detail?.multiplier ?? 1).toFixed(2)}` : "POP",
        createdAt: r.created_at,
      }));

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;
  const shownMult = useCountUp(mult, 260);
  const nextPump = pumps + 1;
  const risk = BALLOON.popChance(nextPump);
  const atCap = pumps >= BALLOON.maxPumps;
  const cashValue = Math.floor(activeStake * mult);

  useEffect(
    () => () => {
      for (const id of timers.current) window.clearTimeout(id);
    },
    [],
  );

  function resetRound() {
    setMult(BALLOON.edge);
    setPopped(false);
    setPumps(0);
    setFlying(false);
    setBanner(null);
  }

  async function start() {
    if (playing || stake < config.min_points || stake > balance) return;
    sfx.bet();
    resetRound();
    if (wallet.demo) {
      wallet.applyDemoDelta(-stake);
      setActiveStake(stake);
      setPlaying(true);
      return;
    }
    const idem = newIdem();
    const { data, error } = await supabase.rpc("tcg_balloon_start", {
      p_points: stake,
      p_idem: idem,
      p_legal_confirmed: true,
    });
    if (error) {
      setBanner({ won: false, text: arcadeError(error, th) });
      return;
    }
    const res = data as { balance: number };
    wallet.setWallet(res.balance);
    setRoundIdem(idem);
    setActiveStake(stake);
    setPlaying(true);
  }

  async function pump() {
    if (!playing || atCap) return;
    sfx.pump(nextPump);

    if (wallet.demo) {
      const res = balloonPump(pumps, () => Math.random());
      if (res.popped) {
        burst();
        return;
      }
      setPumps(res.pumps);
      setMult(res.multiplier);
      if (res.pumps >= 6) fx.sparks(0.5, 0.42, "#fb7185", 8);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_balloon_pump", {
      p_round_idem: roundIdem,
      p_idem: newIdem(),
      p_legal_confirmed: true,
    });
    if (error) {
      setBanner({ won: false, text: arcadeError(error, th) });
      return;
    }
    const res = data as { popped: boolean; pumps: number; multiplier: number; balance: number };
    wallet.setWallet(res.balance);
    if (res.popped) {
      burst();
      return;
    }
    setPumps(res.pumps);
    setMult(Number(Number(res.multiplier).toFixed(4)));
    if (res.pumps >= 6) fx.sparks(0.5, 0.42, "#fb7185", 8);
  }

  function burst() {
    setPopped(true);
    setPlaying(false);
    sfx.burst();
    shake.fire(1.2);
    fx.sparks(0.5, 0.42, "#fb7185", 34);
    fx.smoke(0.5, 0.42, 10);
    fx.label(th ? "แตก!" : "POP!", 0.5, 0.34, "#fda4af");
    setBanner({
      won: false,
      text: th ? "ลูกโป่งแตก!" : "The balloon popped!",
      sub: `-${fmt(activeStake)} ${th ? "พอยต์" : "pts"} · ${pumps + 1} ${th ? "ครั้ง" : "pumps"}`,
    });
    if (wallet.demo) {
      setDemoHistory((h) =>
        [{ id: String(Date.now()), stake: activeStake, payout: 0, net: -activeStake, label: "POP", createdAt: new Date().toISOString() }, ...h].slice(0, 12),
      );
    } else {
      void reloadHistory();
    }
  }

  async function cashOut() {
    if (!playing || pumps === 0) return;
    sfx.cashout();
    fx.coins(0.5, 0.4, 24);
    setFlying(true);

    if (wallet.demo) {
      const payout = Math.floor(activeStake * mult);
      const net = payout - activeStake;
      wallet.applyDemoDelta(payout);
      setPlaying(false);
      setBanner({ won: true, text: th ? `ถอน ×${mult.toFixed(2)}` : `Banked ×${mult.toFixed(2)}`, sub: `+${fmt(payout)} ${th ? "พอยต์" : "pts"} · ${pumps} ${th ? "ครั้ง" : "pumps"}` });
      setDemoHistory((h) => [{ id: String(Date.now()), stake: activeStake, payout, net, label: `×${mult.toFixed(2)}`, createdAt: new Date().toISOString() }, ...h].slice(0, 12));
      return;
    }

    const { data, error } = await supabase.rpc("tcg_balloon_cashout", {
      p_round_idem: roundIdem,
      p_idem: newIdem(),
      p_legal_confirmed: true,
    });
    if (error) {
      setBanner({ won: false, text: arcadeError(error, th) });
      setFlying(false);
      return;
    }
    const res = data as { payout_points: number; multiplier: number; balance: number };
    wallet.setWallet(res.balance);
    setPlaying(false);
    setBanner({ won: true, text: th ? `ถอน ×${Number(res.multiplier).toFixed(2)}` : `Banked ×${Number(res.multiplier).toFixed(2)}`, sub: `+${fmt(res.payout_points)} ${th ? "พอยต์" : "pts"} · ${pumps} ${th ? "ครั้ง" : "pumps"}` });
    void reloadHistory();
  }

  const scale = 0.82 + pumps * 0.055;
  const tension = Math.min(100, ((mult - BALLOON.edge) / (balloonMultiplier(12) - BALLOON.edge)) * 100);

  return (
    <ArcadeLayout
      title={th ? "เป่าลูกโป่ง" : "Balloon Pop"}
      sub={
        th
          ? "สูบลมเพิ่มตัวคูณ 12 ระดับ · เสี่ยงแตกมากขึ้นทุกครั้ง · ถอนเมื่อไหร่ก็ได้ 96%"
          : "Twelve rungs, rising burst risk, cash out whenever you like — 96%"
      }
      stage={
        <FortuneStage
          accent="#f43f5e"
          banner={banner}
          fx={fx}
          minH="min-h-[27rem] sm:min-h-[31rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-rose-300/40 bg-rose-400/10 text-rose-200">
                  <Wind className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "ตัวคูณตอนนี้" : "Multiplier"}</HudLabel>
                  <div className="font-display text-lg font-black leading-tight text-white">×{shownMult.toFixed(2)}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "สูบแล้ว" : "Pumps"} value={`${pumps}/${BALLOON.maxPumps}`} accent="#fda4af" />
                <StageStat label={th ? "เสี่ยงแตก" : "Burst risk"} value={playing && !popped ? `${(risk * 100).toFixed(0)}%` : "—"} accent="#fb7185" />
                <StageStat label={th ? "ถอนได้" : "Bank"} value={pumps ? fmt(cashValue) : "—"} accent="#fcd34d" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-2", shake.className)} style={shake.style}>
            <Stage3D intensity={0.6} glow="#f43f5e" floor={false} className="w-full">
              <div className="relative mx-auto flex w-full max-w-[30rem] items-end justify-center">
                {/* carnival stall back wall */}
                <div className="pointer-events-none absolute inset-0 rounded-[26px] bg-[radial-gradient(ellipse_at_50%_20%,rgba(244,63,94,0.22),transparent_65%)]" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 rounded-b-[26px] border-t border-white/10 bg-[linear-gradient(to_top,rgba(0,0,0,0.55),transparent)]" />
                {/* bunting */}
                <div className="pointer-events-none absolute inset-x-4 top-2 flex justify-between">
                  {Array.from({ length: 9 }, (_, i) => (
                    <span
                      key={i}
                      className="arcade-sway h-2.5 w-2.5 rotate-45 rounded-[2px]"
                      style={{ background: ["#fb7185", "#fcd34d", "#7c5cff", "#22d3ee"][i % 4], animationDelay: `${i * 0.2}s` }}
                    />
                  ))}
                </div>

                <div className="relative flex h-[19rem] w-full items-end justify-center pb-6 sm:h-[21rem]">
                  {/* balloon */}
                  <div
                    className="relative transition-all duration-500 ease-out"
                    style={{
                      transform: `scale(${popped ? 0.6 : scale}) translateY(${flying ? -230 : pumpedOffset(pumps)}px)`,
                      opacity: flying ? 0 : 1,
                      transitionProperty: "transform, opacity",
                      transitionDuration: flying ? "900ms" : "420ms",
                    }}
                  >
                    {!popped ? (
                      <div className="relative">
                        <div
                          className="relative h-36 w-32 rounded-[50%_50%_48%_48%/55%_55%_45%_45%] shadow-[inset_-14px_-18px_30px_rgba(0,0,0,0.28),0_24px_40px_-20px_rgba(244,63,94,0.8)]"
                          style={{
                            background: "radial-gradient(circle at 34% 28%, #ffe4e6 0%, #fb7185 32%, #e11d48 72%, #881337 100%)",
                          }}
                        >
                          <span className="absolute left-6 top-5 h-8 w-5 -rotate-12 rounded-full bg-white/55 blur-[2px]" />
                          <span className="absolute right-7 top-10 h-3 w-2 rounded-full bg-white/35 blur-[1px]" />
                          <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center font-display text-xl font-black text-white/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)]">
                            ×{mult.toFixed(2)}
                          </span>
                        </div>
                        <div className="mx-auto -mt-1 h-3 w-4 rounded-b-md bg-rose-900/80" />
                        <svg viewBox="0 0 40 90" className="arcade-sway mx-auto h-20 w-10" aria-hidden>
                          <path d="M20 0c8 18-8 26 0 44s-6 26 0 46" fill="none" stroke="#ffffff55" strokeWidth="1.4" strokeLinecap="round" />
                        </svg>
                      </div>
                    ) : (
                      <div className="relative h-36 w-32">
                        {Array.from({ length: 14 }, (_, i) => (
                          <span
                            key={i}
                            className="absolute left-1/2 top-1/2 h-3 w-2 rounded-sm"
                            style={{
                              background: "#e11d48",
                              transform: `rotate(${i * 26}deg) translateY(-${28 + (i % 3) * 10}px)`,
                              opacity: 1 - i * 0.04,
                            }}
                          />
                        ))}
                        <span className="absolute inset-0 flex items-center justify-center font-display text-3xl font-black text-rose-300 drop-shadow-[0_0_18px_rgba(244,63,94,0.9)]">
                          POP!
                        </span>
                        <svg viewBox="0 0 40 70" className="mx-auto mt-1 h-14 w-10" aria-hidden>
                          <path d="M20 0c6 14-6 20 0 34s-4 20 0 34" fill="none" stroke="#ffffff33" strokeWidth="1.4" strokeLinecap="round" />
                        </svg>
                      </div>
                    )}
                  </div>

                  {/* pump */}
                  <div className="absolute bottom-4 right-2 flex flex-col items-center sm:right-6">
                    <div className="relative h-24 w-12">
                      <div className="absolute inset-x-3 bottom-0 top-6 rounded-md border border-white/20 bg-gradient-to-r from-slate-700 via-slate-500 to-slate-700" />
                      <div
                        className="absolute inset-x-1 top-0 rounded-md border border-white/25 bg-gradient-to-b from-slate-200 to-slate-500 transition-transform duration-200"
                        style={{ height: 22, transform: `translateY(${playing ? 8 + (pumps % 2) * 3 : 0}px)` }}
                      />
                      <div className="absolute left-1/2 top-5 h-16 w-1 -translate-x-1/2 rounded-full bg-white/15" />
                    </div>
                    <span className="mt-1 text-[9px] uppercase tracking-[0.18em] text-white/30">{th ? "ปั๊มมือ" : "Pump"}</span>
                  </div>

                  {/* pressure gauge */}
                  <div className="absolute bottom-6 left-2 w-24 sm:left-6">
                    <div className="flex items-center justify-between text-[9px] uppercase tracking-[0.14em] text-white/35">
                      <span className="flex items-center gap-1"><Gauge className="h-3 w-3" /> {th ? "แรงดัน" : "Pressure"}</span>
                      <span className="font-mono text-rose-300">{tension.toFixed(0)}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/60">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-300 to-rose-500 transition-all duration-500"
                        style={{ width: `${Math.max(2, tension)}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center gap-1 text-[9px] text-white/30">
                      <Flame className="h-3 w-3 text-rose-400" /> {th ? "เสี่ยง" : "Risk"} {(risk * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>
              </div>
            </Stage3D>

            {/* ladder */}
            <div className="w-full max-w-[34rem]">
              <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-[0.16em] text-white/35">
                <span>{th ? "บันไดตัวคูณ" : "Multiplier ladder"}</span>
                <span className="flex items-center gap-1"><Zap className="h-3 w-3 text-amber-300" /> {th ? "สูงสุด" : "Top"} ×{balloonMultiplier(12).toFixed(1)}</span>
              </div>
              <div className="flex items-end gap-1">
                {BALLOON_LADDER.map((rung) => {
                  const reached = pumps >= rung.pump;
                  const current = pumps === rung.pump;
                  return (
                    <div key={rung.pump} className="flex-1 text-center">
                      <div
                        className={cn(
                          "mx-auto w-full rounded-t transition-all",
                          current ? "bg-rose-400 shadow-[0_0_14px_rgba(251,113,133,0.8)]" : reached ? "bg-rose-500/60" : "bg-white/10",
                        )}
                        style={{ height: 8 + rung.pump * 2.6 }}
                      />
                      <div className={cn("mt-1 font-mono text-[8px]", current ? "text-rose-200" : reached ? "text-white/50" : "text-white/25")}>
                        {rung.mult >= 10 ? Math.round(rung.mult) : rung.mult.toFixed(1)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </FortuneStage>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={wallet.effectiveBalance} demo={wallet.demo} th={th} />
            <ResultSummary result={banner} className="lg:hidden" />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={playing} accent="#f43f5e" />
            {!playing ? (
              <button
                type="button"
                disabled={stake < config.min_points || stake > balance}
                onClick={start}
                className="h-12 w-full rounded-xl bg-gradient-to-r from-rose-500 to-red-600 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(244,63,94,0.9)] transition hover:brightness-110 disabled:opacity-40"
              >
                {th ? "เริ่มเป่าลูกโป่ง" : "Start inflating"}
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={atCap}
                  onClick={pump}
                  className="h-12 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 font-display text-sm font-extrabold text-black transition hover:brightness-110 disabled:opacity-40"
                >
                  {th ? `สูบต่อ (${(risk * 100).toFixed(0)}%)` : `Pump (${(risk * 100).toFixed(0)}%)`}
                </button>
                <button
                  type="button"
                  disabled={pumps === 0}
                  onClick={cashOut}
                  className="h-12 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 font-display text-sm font-extrabold text-black transition hover:brightness-110 disabled:opacity-40"
                >
                  {th ? `ถอน ${fmt(cashValue)}` : `Bank ${fmt(cashValue)}`}
                </button>
              </div>
            )}
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ทุกครั้งที่สูบมีโอกาสแตกเพิ่มขึ้น — แต่ตัวคูณโตขึ้นตามความเสี่ยง" : "Every pump raises the burst risk and the multiplier in step."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <HudLabel>{th ? "ทำไมตัวคูณถึงโตแบบนี้" : "How the ladder is priced"}</HudLabel>
            <div className="mt-2 space-y-1">
              {BALLOON_LADDER.filter((r) => [1, 3, 6, 9, 12].includes(r.pump)).map((rung) => (
                <div key={rung.pump} className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-black/25 px-2 py-1">
                  <span className="text-[10px] text-white/45">
                    {th ? `สูบ ${rung.pump} ครั้ง` : `Pump ${rung.pump}`} · {th ? "เสี่ยง" : "risk"} {(rung.popChance * 100).toFixed(0)}%
                  </span>
                  <span className="font-mono text-[11px] font-bold text-rose-200">×{rung.mult.toFixed(2)}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-4 text-white/30">
              {th ? "โอกาสถอนได้คูณด้วยตัวคูณเท่ากับ 96% ทุกขั้น — ไม่มีจุดที่คุ้มกว่าหรือแย่กว่า" : "Survival × payout is 96% on every rung, so no rung is a trap."}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={playing ? (th ? "ตัวคูณ" : "Multiplier") : th ? "เดิมพัน" : "Stake"}
          value={playing ? `×${mult.toFixed(2)} · ${fmt(Math.floor(activeStake * mult))}` : fmt(stake)}
          actionLabel={playing ? (th ? "สูบลม" : "Pump") : th ? "เริ่มเป่าลูกโป่ง" : "Blow up the balloon"}
          onAction={playing ? pump : start}
          disabled={playing ? flying : stake < config.min_points || stake > balance}
          loading={flying}
          secondary={
            playing && pumps > 0 ? (
              <button
                type="button"
                disabled={flying}
                onClick={cashOut}
                className="h-11 shrink-0 rounded-xl border border-emerald-300/50 bg-emerald-400/15 px-3 text-xs font-extrabold text-emerald-200 transition hover:bg-emerald-400/25 disabled:opacity-40"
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

/** Small lift as the balloon fills so it never sits on the floor. */
function pumpedOffset(pumps: number): number {
  return -Math.min(18, pumps * 1.6);
}
