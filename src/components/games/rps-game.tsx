"use client";

import { useEffect, useRef, useState } from "react";
import { Hand, Swords, Trophy } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { Stage3D, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { RPS, RPS_CHOICES, resolveRps, type RpsChoice } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Rock Paper Scissors (Round 80 rebuild).
 *
 * Two felt cards face each other on a 3D table: the player's hand and the
 * dealer's. Choosing a hand starts the classic three-beat countdown, the cards
 * rattle through all three shapes and then slam down on the resolved pair.
 *
 * Math: a win pays 1.88×, a draw refunds the whole stake — 96% exactly. The old
 * server paid 1.85 and only 0.95 back on a draw while the panel said "refunded".
 */

const GLYPH: Record<RpsChoice, string> = { rock: "✊", paper: "✋", scissors: "✌️" };
const NAME_TH: Record<RpsChoice, string> = { rock: "ค้อน", paper: "กระดาษ", scissors: "กรรไกร" };
const NAME_EN: Record<RpsChoice, string> = { rock: "Rock", paper: "Paper", scissors: "Scissors" };

type Phase = "idle" | "countdown" | "reveal";

export function RpsGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("rps", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [lastPick, setLastPick] = useState<RpsChoice | null>(null);
  const [dealer, setDealer] = useState<RpsChoice | null>(null);
  const [flicker, setFlicker] = useState(0);
  const [tally, setTally] = useState({ win: 0, draw: 0, lose: 0 });
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [round, setRound] = useState(0);

  const fx = useStageFx("#22d3ee");
  const shake = useShake();
  const timers = useRef<number[]>([]);

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.won ? "WIN" : r.detail?.draw ? "DRAW" : "LOSE",
        createdAt: r.created_at,
      }));

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;

  useEffect(
    () => () => {
      for (const id of timers.current) window.clearTimeout(id);
    },
    [],
  );

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const id = window.setTimeout(resolve, ms);
      timers.current.push(id);
    });

  async function play(pick: RpsChoice) {
    if (busy || stake < config.min_points || stake > balance) return;
    setBusy(true);
    setBanner(null);
    setLastPick(pick);
    setDealer(null);
    setPhase("countdown");
    setRound((n) => n + 1);
    sfx.select();
    sfx.bet();

    // The three-beat rattle: shapes flip while the round is resolved.
    const rattle = window.setInterval(() => setFlicker((n) => n + 1), 110);
    timers.current.push(rattle);

    let resolved: { dealer: RpsChoice; draw: boolean; won: boolean; multiplier: number };
    let payout = 0;
    let serverBalance: number | null = null;

    await wait(780);

    if (wallet.demo) {
      resolved = resolveRps(pick, () => Math.random());
    } else {
      const { data, error } = await supabase.rpc("tcg_rps_play", {
        p_points: stake,
        p_pick: pick,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        window.clearInterval(rattle);
        setPhase("idle");
        setBanner({ won: false, text: arcadeError(error, th) });
        setBusy(false);
        return;
      }
      const res = data as { dealer: RpsChoice; won: boolean; draw: boolean; payout_points: number; balance: number };
      const dealerChoice = RPS_CHOICES.find((c) => c.id === res.dealer)?.id ?? "rock";
      resolved = {
        dealer: dealerChoice,
        draw: res.draw,
        won: res.won,
        multiplier: res.payout_points / Math.max(1, stake),
      };
      payout = res.payout_points;
      serverBalance = res.balance;
    }

    window.clearInterval(rattle);
    sfx.card();
    setDealer(resolved.dealer);
    setPhase("reveal");

    if (wallet.demo) {
      payout = resolved.won ? Math.floor(stake * RPS.win) : resolved.draw ? stake : 0;
      wallet.applyDemoDelta(payout - stake);
      setDemoHistory((h) =>
        [
          {
            id: String(Date.now()),
            stake,
            payout,
            net: payout - stake,
            label: resolved.won ? "WIN" : resolved.draw ? "DRAW" : "LOSE",
            createdAt: new Date().toISOString(),
          },
          ...h,
        ].slice(0, 12),
      );
    } else {
      wallet.setWallet(serverBalance);
      void reloadHistory();
    }

    if (resolved.won) {
      setTally((t) => ({ ...t, win: t.win + 1 }));
      sfx.win();
      fx.confetti(40);
      fx.sparks(0.5, 0.52, "#67e8f9", 20);
      fx.ring(0.5, 0.52, "#22d3ee");
      shake.fire(0.6);
      setBanner({ won: true, text: th ? `${NAME_TH[pick]} ชนะ ${NAME_TH[resolved.dealer]}!` : `${NAME_EN[pick]} beats ${NAME_EN[resolved.dealer]}!`, sub: `+${fmt(payout)} ${th ? "พอยต์" : "pts"} · ×${RPS.win}` });
    } else if (resolved.draw) {
      setTally((t) => ({ ...t, draw: t.draw + 1 }));
      sfx.push();
      fx.sparks(0.5, 0.52, "#e2e8f0", 8);
      setBanner({ won: true, text: th ? "เสมอ — คืนพอยต์" : "Draw — stake refunded", sub: `${fmt(stake)} ${th ? "พอยต์" : "pts"}` });
    } else {
      setTally((t) => ({ ...t, lose: t.lose + 1 }));
      sfx.lose();
      shake.fire(0.5);
      setBanner({ won: false, text: th ? `${NAME_TH[resolved.dealer]} ชนะ ${NAME_TH[pick]}` : `${NAME_EN[resolved.dealer]} beats ${NAME_EN[pick]}`, sub: `-${fmt(stake)} ${th ? "พอยต์" : "pts"}` });
    }

    await wait(420);
    setPhase("reveal");
    setBusy(false);
  }

  const playerFace = phase === "countdown" ? RPS_CHOICES[flicker % 3].id : lastPick;
  const dealerFace = phase === "countdown" ? RPS_CHOICES[(flicker + 1) % 3].id : dealer;

  return (
    <ArcadeLayout
      title={th ? "เป่ายิ้งฉุบ" : "Rock Paper Scissors"}
      sub={
        th
          ? "เลือกมือของคุณ · ชนะจ่าย 1.88× · เสมอคืนเดิมพัน · RTP 96%"
          : "Pick your hand · a win pays 1.88× · a draw refunds the stake · 96% RTP"
      }
      stage={
        <FortuneStage
          accent="#22d3ee"
          banner={banner}
          fx={fx}
          minH="min-h-[26rem] sm:min-h-[30rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-400/10 text-cyan-200">
                  <Swords className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "สถิติรอบนี้" : "This session"}</HudLabel>
                  <div className="font-display text-sm font-black leading-tight text-white">
                    <span className="text-emerald-300">{tally.win}</span>
                    <span className="mx-1 text-white/25">/</span>
                    <span className="text-white/60">{tally.draw}</span>
                    <span className="mx-1 text-white/25">/</span>
                    <span className="text-rose-300">{tally.lose}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "คุณ" : "You"} value={playerFace ? GLYPH[playerFace] : "—"} accent="#67e8f9" />
                <StageStat label={th ? "เจ้ามือ" : "Dealer"} value={dealerFace ? GLYPH[dealerFace] : "—"} accent="#f0abfc" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-4", shake.className)} style={shake.style}>
            <Stage3D intensity={0.7} glow="#22d3ee" className="w-full" floor={false}>
              <div className="relative mx-auto flex w-full max-w-[34rem] items-center justify-center gap-3 sm:gap-6">
                {/* felt table */}
                <div className="pointer-events-none absolute inset-x-4 bottom-2 h-10 rounded-[50%] bg-cyan-500/10 blur-xl" />
                <HandCard
                  key={`p-${round}-${phase}`}
                  label={th ? "คุณ" : "You"}
                  glyph={playerFace ? GLYPH[playerFace] : "?"}
                  name={playerFace ? (th ? NAME_TH[playerFace] : NAME_EN[playerFace]) : ""}
                  accent="#22d3ee"
                  state={phase === "reveal" && lastPick && dealer && (lastPick === dealer || RPS_CHOICES.find((c) => c.id === lastPick)?.beats === dealer) ? "win" : phase === "reveal" ? "lose" : "idle"}
                  shaking={phase === "countdown"}
                />

                <div className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/60 font-display text-xs font-black text-white/60 shadow-[0_0_20px_rgba(34,211,238,0.35)]">
                  VS
                </div>

                <HandCard
                  key={`d-${round}-${phase}`}
                  label={th ? "เจ้ามือ" : "Dealer"}
                  glyph={dealerFace ? GLYPH[dealerFace] : "?"}
                  name={dealerFace ? (th ? NAME_TH[dealerFace] : NAME_EN[dealerFace]) : ""}
                  accent="#e879f9"
                  state={phase === "reveal" && dealer && lastPick ? (dealer === lastPick ? "draw" : RPS_CHOICES.find((c) => c.id === lastPick)?.beats === dealer ? "lose" : "win") : "idle"}
                  shaking={phase === "countdown"}
                />

                {phase === "countdown" && (
                  <div className="absolute -top-6 left-1/2 -translate-x-1/2 font-display text-3xl font-black text-white/80 drop-shadow-[0_0_18px_rgba(34,211,238,0.8)]">
                    {3 - Math.floor((flicker % 9) / 3)}
                  </div>
                )}
              </div>
            </Stage3D>

            <div className="grid w-full max-w-[34rem] grid-cols-3 gap-2">
              {RPS_CHOICES.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  disabled={busy}
                  onClick={() => play(choice.id)}
                  className={cn(
                    "group relative overflow-hidden rounded-2xl border py-3 transition disabled:opacity-50",
                    lastPick === choice.id
                      ? "border-cyan-300/70 bg-cyan-400/15 shadow-[0_10px_30px_-16px_rgba(34,211,238,0.9)]"
                      : "border-white/10 bg-white/[0.04] hover:border-cyan-300/40 hover:bg-white/[0.07]",
                  )}
                >
                  <span className="block text-3xl transition group-hover:scale-110">{GLYPH[choice.id]}</span>
                  <span className="mt-1 block text-[11px] font-bold text-white/70">{th ? choice.th : choice.en}</span>
                  <span className="mt-0.5 block text-[9px] text-white/30">
                    {th ? "ชนะ" : "beats"} {th ? NAME_TH[choice.beats] : NAME_EN[choice.beats]}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-center text-[10px] leading-4 text-white/30">
              {th ? "แตะมือที่ต้องการเพื่อเริ่มนับ 3-2-1" : "Tap a hand to start the 3-2-1 countdown."}
            </p>
          </div>
        </FortuneStage>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={wallet.effectiveBalance} demo={wallet.demo} th={th} />
            <ResultSummary result={banner} className="lg:hidden" />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={busy} accent="#22d3ee" />
            <div className="grid grid-cols-3 gap-1.5">
              {RPS_CHOICES.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  disabled={busy || stake < config.min_points || stake > balance}
                  onClick={() => play(choice.id)}
                  className="flex h-11 items-center justify-center gap-1 rounded-xl border border-white/12 bg-white/[0.05] text-lg transition hover:border-cyan-300/50 hover:bg-cyan-400/10 disabled:opacity-40"
                  aria-label={th ? choice.th : choice.en}
                >
                  {GLYPH[choice.id]}
                </button>
              ))}
            </div>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ทั้งสองฝ่ายมีโอกาสเท่ากันทุกมือ — ไม่มีการล็อกผล" : "Both sides pick uniformly — no result is forced."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-3.5 w-3.5 text-amber-300" />
              <HudLabel>{th ? "การจ่าย" : "Payouts"}</HudLabel>
            </div>
            <div className="mt-2 space-y-1.5 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-1.5">
                <span className="text-emerald-200">{th ? "ชนะ" : "Win"}</span>
                <span className="font-mono font-bold text-emerald-200">×{RPS.win.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5">
                <span className="text-white/60">{th ? "เสมอ" : "Draw"}</span>
                <span className="font-mono font-bold text-white/80">{th ? "คืนเต็ม" : "Refund ×1.00"}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5">
                <span className="text-white/60">{th ? "แพ้" : "Lose"}</span>
                <span className="font-mono font-bold text-white/40">×0</span>
              </div>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[10px] text-white/30">
              <Hand className="h-3 w-3 text-cyan-300" /> {th ? "1/3 ชนะ, 1/3 เสมอ, 1/3 แพ้ → คืนทุน 96%" : "1/3 win, 1/3 draw, 1/3 lose → 96% return"}
            </p>
          </Card>
        </>
      }
    />
  );
}

function HandCard({
  label,
  glyph,
  name,
  accent,
  state,
  shaking,
}: {
  label: string;
  glyph: string;
  name: string;
  accent: string;
  state: "idle" | "win" | "lose" | "draw";
  shaking: boolean;
}) {
  return (
    <div
      className={cn(
        "relative flex-1 rounded-[22px] border-2 bg-gradient-to-b from-white/[0.07] to-black/40 px-2 py-3 text-center shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] transition",
        state === "win" && "border-emerald-400/70 shadow-[0_0_28px_rgba(52,211,153,0.45)]",
        state === "lose" && "border-rose-400/40 opacity-80",
        state === "draw" && "border-amber-300/60",
        state === "idle" && "border-white/12",
        shaking && "arcade-sway",
      )}
      style={{ ["--card-accent" as string]: accent }}
    >
      <div className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/40">{label}</div>
      <div className="mt-1 flex h-16 items-center justify-center">
        <span
          className="text-[2.9rem] leading-none drop-shadow-[0_10px_16px_rgba(0,0,0,0.6)] transition-transform duration-300"
          style={{ transform: state === "win" ? "scale(1.12)" : "scale(1)" }}
        >
          {glyph}
        </span>
      </div>
      <StockBadge />
      <div className="mt-1 h-4 text-[10px] font-bold text-white/55">{name}</div>
    </div>
  );
}

/** Decorative stock stamp on the card. */
function StockBadge() {
  return (
    <div className="mx-auto -mt-1 w-fit rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.2em] text-white/25">
      RPS
    </div>
  );
}
