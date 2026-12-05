"use client";

import { useEffect, useRef, useState } from "react";
import { Flag, Trophy, Zap } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { BulbStrip, HorseGlyph, Stage3D, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { HORSES, resolveHorseRace } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Horse Racing (Round 80 rebuild).
 *
 * Four runners in a floodlit night meeting. Each lane has a real silks colour, a
 * starting stall, a finish post and a horse that gallops across the dirt with
 * dust under its hooves while the crowd comes up on the straight.
 *
 * The race is scripted to the resolved winner: the winner's curve crosses first
 * and the field finishes within two lengths, so the photo never contradicts the
 * payout. Odds price each horse's real win chance (45/27/18/10) at 96%.
 */

const RACE_MS = 4200;
const LANE_START = 4;
const LANE_END = 92;

const FINISH_AT = HORSES.map((horse, i) => 1 + (i === 0 ? 0.02 : i * 0.028));

export function HorseRacingGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("horseracing", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [pick, setPick] = useState(1);
  const [busy, setBusy] = useState(false);
  const [racing, setRacing] = useState(false);
  const [progress, setProgress] = useState<number[]>(HORSES.map(() => 0));
  const [winner, setWinner] = useState<number | null>(null);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [round, setRound] = useState(0);

  const fx = useStageFx("#34d399");
  const shake = useShake();
  const rafRef = useRef(0);
  const finishFired = useRef(false);

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.detail?.winner ? `#${r.detail.winner}` : "—",
        createdAt: r.created_at,
      }));

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;
  const selected = HORSES.find((h) => h.id === pick) ?? HORSES[0];

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  function resetRace() {
    cancelAnimationFrame(rafRef.current);
    setProgress(HORSES.map(() => 0));
    setWinner(null);
    finishFired.current = false;
  }

  /** Move the field; the resolved winner crosses the line first. */
  const runRace = (winnerId: number, payout: number, serverBalance: number | null) =>
    new Promise<void>((resolve) => {
      const started = performance.now();
      let lastGallop = 0;
      const tick = (now: number) => {
        const t = Math.min(1, (now - started) / RACE_MS);
        const eased = t < 0.9 ? t ** 1.12 : t;
        const positions = HORSES.map((horse, i) => {
          // The winner finishes at t=1; the others trail in by up to ~1.8 lengths.
          const finish = horse.id === winnerId ? 1 : FINISH_AT[i] + 0.05;
          const laneT = Math.min(1, eased / finish);
          const wobble = Math.sin((eased * 9 + i * 1.7) * Math.PI) * 1.1 * (1 - laneT);
          return Math.max(0, Math.min(100, laneT * 100 + wobble));
        });
        setProgress(positions);

        if (now - lastGallop > 260 && t < 0.98) {
          lastGallop = now;
          sfx.gallop(2);
          const front = positions.indexOf(Math.max(...positions));
          fx.smoke(0.2 + positions[front] * 0.006, 0.28 + front * 0.16, 1);
        }

        if (t < 1) {
          rafRef.current = requestAnimationFrame(tick);
          return;
        }

        setProgress(HORSES.map((horse, i) => (horse.id === winnerId ? 100 : 88 + ((i * 2.3) % 6))));
        setWinner(winnerId);
        sfx.crowd();
        sfx.wheelStop();

        if (!finishFired.current) {
          finishFired.current = true;
          const horse = HORSES.find((h) => h.id === winnerId)!;
          const won = winnerId === pick;
          if (won) {
            sfx.win(horse.odds >= 5);
            fx.confetti(horse.odds >= 5 ? 90 : 40);
            fx.coins(0.5, 0.5, 18);
            shake.fire(horse.odds >= 5 ? 1.1 : 0.6);
          } else {
            sfx.lose();
          }
          setBanner(
            won
              ? { won: true, text: th ? `${horse.th} เข้าเส้นก่อน!` : `${horse.name} wins!`, sub: `+${fmt(payout)} ${th ? "พอยต์" : "pts"} · ×${horse.odds}` }
              : {
                  won: false,
                  text: th ? `${horse.th} เข้าเส้นก่อน` : `${horse.name} takes it`,
                  sub: `-${fmt(stake)} ${th ? "พอยต์" : "pts"} · ${th ? "คุณแทง" : "you backed"} #${pick}`,
                },
          );
          if (wallet.demo) {
            wallet.applyDemoDelta(payout - stake);
            setDemoHistory((h) =>
              [
                { id: String(Date.now()), stake, payout, net: payout - stake, label: `#${winnerId}`, createdAt: new Date().toISOString() },
                ...h,
              ].slice(0, 12),
            );
          } else {
            wallet.setWallet(serverBalance);
            void reloadHistory();
          }
          setRacing(false);
          setBusy(false);
          resolve();
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    });

  async function race() {
    if (busy || stake < config.min_points || stake > balance) return;
    setBusy(true);
    setBanner(null);
    setRound((n) => n + 1);
    resetRace();
    sfx.bet();
    sfx.whistle();

    let winnerId: number;
    let payout = 0;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      const res = resolveHorseRace(() => Math.random());
      winnerId = res.winner;
      payout = 0;
      await new Promise((r) => setTimeout(r, 260));
      setRacing(true);
      payout = winnerId === pick ? Math.floor(stake * (HORSES.find((h) => h.id === winnerId)?.odds ?? 1)) : 0;
    } else {
      const { data, error } = await supabase.rpc("tcg_horseracing_play", {
        p_points: stake,
        p_pick: pick,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setBusy(false);
        return;
      }
      const res = data as { winner: number; won: boolean; multiplier: number; payout_points: number; balance: number };
      winnerId = res.winner;
      payout = res.payout_points;
      serverBalance = res.balance;
      setRacing(true);
    }

    await runRace(winnerId, payout, serverBalance);
  }

  return (
    <ArcadeLayout
      title={th ? "แข่งม้า" : "Horse Racing"}
      sub={
        th
          ? "แทงม้า 4 ตัว · อัตราต่อรองตามโอกาสจริง · คืนทุน 96%"
          : "Four runners, odds priced to their real chance — 96% return"
      }
      stage={
        <FortuneStage
          accent="#34d399"
          banner={banner}
          fx={fx}
          minH="min-h-[28rem] sm:min-h-[32rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-emerald-300/40 bg-emerald-400/10 text-emerald-200">
                  <Flag className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "ม้าที่คุณแทง" : "Your runner"}</HudLabel>
                  <div className="font-display text-sm font-black leading-tight text-white">
                    #{selected.number} {th ? selected.th : selected.name} <span className="text-emerald-300">×{selected.odds}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "ผู้ชนะ" : "Winner"} value={winner ? `#${winner}` : "—"} accent="#fbbf24" />
                <StageStat label={th ? "รอบ" : "Race"} value={round} accent="#a7f3d0" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-2", shake.className)} style={shake.style}>
            <Stage3D intensity={0.4} glow="#34d399" floor={false} className="w-full">
              <div className="relative mx-auto w-full max-w-[34rem] overflow-hidden rounded-[24px] border border-emerald-300/15 shadow-[0_30px_70px_-34px_rgba(52,211,153,0.55)]">
                {/* night sky + crowd + lights */}
                <div className="relative bg-[linear-gradient(to_bottom,#04140f,#072a1d_60%,#031710)] px-2 pt-2">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-[radial-gradient(ellipse_60%_100%_at_50%_0%,rgba(134,239,172,0.22),transparent_70%)]" />
                  <div className="pointer-events-none absolute inset-x-0 top-6 h-8 opacity-40 [background-image:radial-gradient(circle,#14532d_2px,transparent_2.2px)] [background-size:9px_9px]" />
                  <div className="relative flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-200/50">
                    <span className="flex items-center gap-1"><Trophy className="h-3 w-3 text-amber-300" /> {th ? "สนามกลางคืน" : "Night meeting"}</span>
                    <span className="flex items-center gap-1"><Zap className="h-3 w-3 text-amber-300" /> {th ? "อัตราต่อรองจริง" : "True odds"}</span>
                  </div>

                  {/* track */}
                  <div className="relative mt-1 overflow-hidden rounded-t-lg">
                    {/* grandstand */}
                    <div className="h-6 bg-[linear-gradient(to_bottom,#0b2a1c,#061a10)] [background-image:repeating-linear-gradient(90deg,rgba(255,255,255,0.05)_0_1px,transparent_1px_12px)]" />
                    <div className="relative">
                      {HORSES.map((horse, i) => (
                        <div
                          key={horse.id}
                          className={cn(
                            "relative flex h-11 items-center border-b border-black/30 transition-colors sm:h-12",
                            pick === horse.id ? "bg-emerald-500/10" : "",
                          )}
                          style={{ background: pick === horse.id ? undefined : i % 2 === 0 ? "#0d3a26" : "#0b3221" }}
                        >
                          {/* rail */}
                          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/10" />
                          {/* lane number + odds */}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              sfx.select();
                              setPick(horse.id);
                            }}
                            className={cn(
                              "relative z-20 ml-1 flex h-8 w-8 shrink-0 flex-col items-center justify-center rounded-md border text-[9px] font-black transition",
                              pick === horse.id
                                ? "border-emerald-300/80 bg-emerald-400/20 text-emerald-100"
                                : "border-white/10 bg-black/40 text-white/50 hover:border-emerald-300/40",
                            )}
                            aria-label={`${th ? "แทง" : "Back"} #${horse.number}`}
                          >
                            #{horse.number}
                            <span className="text-[7px] font-bold opacity-70">×{horse.odds}</span>
                          </button>

                          {/* finish post */}
                          <div className="pointer-events-none absolute inset-y-0 z-10" style={{ left: `${LANE_END}%` }}>
                            <div className="h-full w-2 [background:repeating-linear-gradient(0deg,#ffffff_0_5px,#0b0b0b_5px_10px)] opacity-80" />
                          </div>

                          {/* horse */}
                          <div
                            className="absolute z-10 flex items-end"
                            style={{ left: `${LANE_START + (progress[i] / 100) * (LANE_END - LANE_START)}%` }}
                          >
                            <HorseGlyph
                              silk={horse.silk}
                              mane={horse.mane}
                              className={cn("h-8 w-12 drop-shadow-[0_4px_6px_rgba(0,0,0,0.6)]", racing && "arcade-gallop")}
                            />
                          </div>

                          {/* finish flag */}
                          {winner === horse.id && (
                            <span className="arcade-pop absolute right-1 z-20 rounded bg-amber-400 px-1 text-[8px] font-black text-black">
                              1st
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                    {/* dirt kick */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-[linear-gradient(to_top,rgba(0,0,0,0.6),transparent)]" />
                  </div>

                  {/* photo finish */}
                  <div className="flex items-center justify-between border-t border-white/10 bg-black/50 px-2 py-1.5">
                    <BulbStrip count={10} color="#f5c24b" className="w-24" />
                    <span className="px-2 text-center text-[9px] font-semibold uppercase tracking-[0.22em] text-white/40">
                      {winner ? (th ? `ผู้ชนะ #${winner}` : `Winner #${winner}`) : racing ? (th ? "กำลังแข่ง..." : "Racing...") : th ? "พร้อมออกสตาร์ท" : "Ready to race"}
                    </span>
                    <BulbStrip count={10} color="#f5c24b" className="w-24" />
                  </div>
                </div>
              </div>
            </Stage3D>

            <div className="grid w-full max-w-[34rem] grid-cols-4 gap-1.5">
              {HORSES.map((horse) => (
                <button
                  key={horse.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    sfx.select();
                    setPick(horse.id);
                  }}
                  className={cn(
                    "rounded-xl border px-1.5 py-1.5 text-left transition disabled:opacity-50",
                    pick === horse.id ? "border-emerald-300/70 bg-emerald-400/10" : "border-white/10 bg-black/30 hover:border-white/25",
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: horse.silk }} />
                    <span className="truncate text-[10px] font-bold text-white/70">{th ? horse.th : horse.name}</span>
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-between">
                    <span className="font-mono text-[11px] font-black text-amber-300">×{horse.odds}</span>
                    <span className="text-[8px] text-white/30">{horse.weight}%</span>
                  </div>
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
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={busy} accent="#34d399" />
            <button
              type="button"
              disabled={busy || stake < config.min_points || stake > balance}
              onClick={race}
              className="h-12 w-full rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(52,211,153,0.9)] transition hover:brightness-110 disabled:opacity-40"
            >
              <Flag className="mr-1.5 inline h-4 w-4" /> {racing ? (th ? "กำลังแข่ง..." : "Racing...") : th ? `ออกสตาร์ท · แทง #${pick}` : `Start race · back #${pick}`}
            </button>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ม้าทุกตัววิ่งจริง — ตัวเต็งชนะบ่อยแต่จ่ายน้อย ม้ามืดจ่าย 9.6 เท่า" : "Every runner runs; the favourite wins often and pays 2.13×, the outsider pays 9.6×."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <HudLabel>{th ? "โอกาสชนะ & อัตราต่อรอง" : "Chance & odds"}</HudLabel>
            <div className="mt-2 space-y-1.5">
              {HORSES.map((horse) => (
                <div key={horse.id} className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: horse.silk }} />
                  <span className="flex-1 text-[11px] text-white/60">#{horse.number} {th ? horse.th : horse.name}</span>
                  <span className="font-mono text-[10px] text-white/35">{(horse.weight).toFixed(0)}%</span>
                  <span className="w-12 text-right font-mono text-xs font-bold text-amber-300">×{horse.odds}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-4 text-white/30">
              {th ? "อัตราต่อรอง = 96% ÷ โอกาสชนะ — ทุกม้าให้ค่าคาดหวังเท่ากัน" : "Odds = 96% ÷ win chance, so every runner is worth the same."}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "แทงม้า" : "Backing"}
          value={`#${pick} · ${fmt(stake)}`}
          actionLabel={racing ? (th ? "กำลังแข่ง…" : "Racing…") : th ? "ออกสตาร์ท" : "Start race"}
          onAction={race}
          disabled={busy || stake < config.min_points || stake > balance}
          loading={racing}
        />
      }
    />
  );
}
