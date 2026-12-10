"use client";

/**
 * Candy Wonderland — overlays.
 *
 * One dialog shell, nine contents: paytable, buy feature, missions, history, settings, gamble,
 * free-spins summary, pick & click and the bonus wheel. Every dialog is fixed-position and scrolls
 * internally so the game page itself never scrolls.
 */

import { useEffect, useMemo, useState } from "react";
import { Candy, Check, ChevronRight, Coins, Gift, HeartCrack, Loader2, Sparkles, Star, X } from "lucide-react";
import {
  ANYWHERE_MIN,
  FEATURE_BUY_COST_X,
  FEATURES,
  FREE_SPINS_AWARDED,
  JACKPOTS,
  MAX_WIN_X,
  PAYING_SYMBOLS,
  RTP_VARIANTS,
  SCATTER_PAYS,
  SYMBOLS,
  VIP_TIERS,
  WHEEL_SLICES,
  XP_LEVELS,
  type RtpVariantKey,
} from "../lib/math-model";
import { MISSIONS, type GameStore, type HistoryEntry, type LeaderboardEntry, type MissionProgress, type PickPrize } from "../lib/fsm";
import { audio } from "../lib/audio-manager";

type ModalKey = GameStore["modal"];

export interface ModalsProps {
  modal: ModalKey;
  close: () => void;
  open: (modal: ModalKey) => void;
  variant: RtpVariantKey;
  setVariant: (variant: RtpVariantKey) => void;
  bet: number;
  balance: number;
  missions: MissionProgress[];
  claimMission: (id: string) => void;
  history: HistoryEntry[];
  leaderboard: LeaderboardEntry[];
  tournament: LeaderboardEntry[];
  onBuy: () => void;
  buyCost: number;
  gamble: {
    flips: number;
    busy: boolean;
    result: { won: boolean; amount: number } | null;
    onGuess: (guess: "heads" | "tails") => void;
    reset: () => void;
  };
  pick: { board: PickPrize[] | null; picksLeft: number; onPick: (id: number) => void };
  wheel: { spinning: boolean; slice: string | null };
}

function Shell({
  title,
  subtitle,
  close,
  children,
  wide,
}: {
  title: string;
  subtitle?: string;
  close: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-[#3b1030]/55 p-2 backdrop-blur-sm sm:p-6">
      <button className="absolute inset-0 cursor-default" aria-hidden onClick={close} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-2xl border border-white/70 bg-gradient-to-b from-[#fff8fc] to-[#ffe6f2] shadow-[0_40px_120px_-40px_rgba(80,0,50,0.7)] ${
          wide ? "max-w-3xl" : "max-w-lg"
        }`}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-pink-200/80 bg-white/60 px-4 py-2.5">
          <div className="min-w-0">
            <h2 className="truncate font-black tracking-tight text-[#7a1240]">{title}</h2>
            {subtitle && <p className="truncate text-[11px] font-semibold text-[#b04a78]">{subtitle}</p>}
          </div>
          <button
            onClick={close}
            aria-label="Close dialog"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-pink-100 text-[#7a1240] transition hover:bg-pink-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-[#5b2b45]">{children}</div>
      </div>
    </div>
  );
}

function SymbolChip({ symbol, size = 46 }: { symbol: string; size?: number }) {
  const colors: Record<string, string> = {
    BEAR: "from-violet-400 to-purple-600",
    TRUFFLE: "from-amber-700 to-amber-900",
    LOLLIPOP: "from-pink-300 to-rose-500",
    JELLY: "from-sky-300 to-blue-500",
    STRIPED: "from-emerald-200 to-green-500",
    LAYER: "from-yellow-200 to-amber-400",
    PINK: "from-pink-200 to-pink-400",
    WILD: "from-fuchsia-400 via-yellow-300 to-sky-400",
    SCATTER: "from-yellow-300 to-amber-500",
    COIN: "from-amber-300 to-yellow-500",
    MYSTERY: "from-violet-300 to-purple-500",
  };
  const glyph: Record<string, string> = {
    BEAR: "🧸",
    TRUFFLE: "🍫",
    LOLLIPOP: "🍭",
    JELLY: "🫘",
    STRIPED: "🍬",
    LAYER: "🍯",
    PINK: "🌸",
    WILD: "🌈",
    SCATTER: "🪙",
    COIN: "💰",
    MYSTERY: "❓",
  };
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-xl bg-gradient-to-br shadow-inner ${colors[symbol] ?? "from-pink-200 to-pink-400"}`}
      style={{ width: size, height: size, fontSize: size * 0.5 }}
      aria-hidden
    >
      {glyph[symbol] ?? "🍬"}
    </span>
  );
}

function Paytable() {
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-white/70 p-2.5 text-[11px] font-medium leading-relaxed">
        {ANYWHERE_MIN}+ identical candies pay <b>anywhere</b> on the 6×5 board — no paylines. Wilds
        substitute for every paying candy and are counted inside the cluster; their multipliers are
        <b> summed</b> (never multiplied). 4+ golden coins award free spins.
      </p>

      <div>
        <h3 className="mb-1.5 text-xs font-black uppercase tracking-wider text-[#b04a78]">Paytable (× bet)</h3>
        <div className="overflow-hidden rounded-xl border border-pink-200 bg-white/70">
          <table className="w-full text-[11px]">
            <thead className="bg-pink-100/80 text-[10px] uppercase text-[#7a1240]">
              <tr>
                <th className="px-2 py-1 text-left">Symbol</th>
                <th className="px-1 py-1">{ANYWHERE_MIN}</th>
                <th className="px-1 py-1">10</th>
                <th className="px-1 py-1">12</th>
                <th className="px-1 py-1">15+</th>
              </tr>
            </thead>
            <tbody>
              {PAYING_SYMBOLS.map((symbol) => (
                <tr key={symbol} className="border-t border-pink-100">
                  <td className="flex items-center gap-1.5 px-2 py-1 font-bold">
                    <SymbolChip symbol={symbol} size={26} />
                    <span className="truncate">{SYMBOLS[symbol].name}</span>
                  </td>
                  {SYMBOLS[symbol].pay.map((pay, i) => (
                    <td key={i} className="px-1 py-1 text-center font-mono font-semibold tabular-nums">
                      {pay}×
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[10px] font-medium text-[#b04a78]">
          Extra candies past 15 add +1 step on the same row. Wild pays nothing on its own.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-white/70 p-2">
          <h4 className="mb-1 text-[11px] font-black uppercase text-[#b04a78]">Wild multipliers</h4>
          <div className="flex items-center gap-2">
            <SymbolChip symbol="WILD" size={34} />
            <span className="font-mono text-sm font-black text-fuchsia-600">×2 / ×3 / ×5</span>
          </div>
          <p className="mt-1 text-[10px]">Summed inside a cluster, then the ladder applies.</p>
        </div>
        <div className="rounded-xl bg-white/70 p-2">
          <h4 className="mb-1 text-[11px] font-black uppercase text-[#b04a78]">Scatters</h4>
          <div className="flex items-center gap-2">
            <SymbolChip symbol="SCATTER" size={34} />
            <span className="font-mono text-sm font-black text-amber-600">4 = 2×</span>
          </div>
          <p className="mt-1 text-[10px]">
            5 scatters {SCATTER_PAYS[5]}×, 6 scatters {SCATTER_PAYS[6]}× plus{" "}
            {FREE_SPINS_AWARDED[4]}/{FREE_SPINS_AWARDED[5]}/{FREE_SPINS_AWARDED[6]} free spins.
          </p>
        </div>
      </div>

      <div>
        <h3 className="mb-1.5 text-xs font-black uppercase tracking-wider text-[#b04a78]">
          The 70 systems
        </h3>
        <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-pink-200 bg-white/60 p-1.5">
          {FEATURES.map((feature) => (
            <div key={feature.id} className="flex items-start gap-1.5 rounded-lg px-1.5 py-1 odd:bg-white/50">
              <span className="mt-0.5 w-5 shrink-0 text-right font-mono text-[10px] font-black text-pink-400">
                {feature.id}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold leading-tight text-[#5b2b45]">
                  {feature.name}
                  <span className="ml-1 rounded bg-pink-100 px-1 text-[9px] font-bold uppercase text-[#b04a78]">
                    {feature.group}
                  </span>
                </p>
                <p className="text-[10px] leading-snug text-[#8a5570]">{feature.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Modals({
  modal,
  close,
  open,
  variant,
  setVariant,
  bet,
  balance,
  missions,
  claimMission,
  history,
  leaderboard,
  tournament,
  onBuy,
  buyCost,
  gamble,
  pick,
  wheel,
}: ModalsProps) {
  const [confirmBuy, setConfirmBuy] = useState(false);
  const [revealed, setRevealed] = useState(false);

  // The slice the wheel stops on is decided by the engine before the dialog opens, so the wheel is
  // purely decorative: no randomness in render, and the animation can never disagree with the pay.
  const wheelOutcome = useMemo(() => {
    if (modal !== "wheel") return null;
    const index = Math.max(0, WHEEL_SLICES.findIndex((slice) => slice.label === wheel.slice));
    const sliceAngle = 360 / WHEEL_SLICES.length;
    return {
      label: WHEEL_SLICES[index].label,
      angle: 360 * 6 + (360 - index * sliceAngle - sliceAngle / 2),
    };
  }, [modal, wheel.slice]);

  useEffect(() => {
    if (!wheelOutcome) return;
    const timer = window.setTimeout(() => setRevealed(true), 2400);
    return () => {
      window.clearTimeout(timer);
      setRevealed(false);
    };
  }, [wheelOutcome]);

  const tier = VIP_TIERS[0];

  if (!modal) return null;

  if (modal === "paytable") {
    return (
      <Shell title="Candy Wonderland — Paytable" subtitle="Scatter Pays · 6×5 · 25,000× max win" close={close} wide>
        <Paytable />
      </Shell>
    );
  }

  if (modal === "buy") {
    return (
      <Shell title="Buy Free Spins" subtitle="100× bet · 97.00% RTP variant" close={close}>
        <div className="space-y-3">
          <div className="rounded-xl bg-gradient-to-br from-amber-200 to-orange-300 p-3 text-center">
            <Gift className="mx-auto h-8 w-8 text-[#7a4a00]" />
            <p className="mt-1 text-lg font-black text-[#7a4a00]">{FREE_SPINS_AWARDED[4]} Free Spins</p>
            <p className="text-[11px] font-semibold text-[#7a4a00]/80">
              Persistent multiplier ladder · retriggers · pick & click chance
            </p>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-white/70 px-3 py-2 text-sm">
            <span className="font-semibold">Price</span>
            <span className="font-mono font-black text-[#7a1240]">{buyCost.toFixed(2)}</span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-white/70 px-3 py-2 text-sm">
            <span className="font-semibold">Balance after</span>
            <span className={`font-mono font-black ${balance - buyCost < 0 ? "text-rose-600" : "text-[#7a1240]"}`}>
              {(balance - buyCost).toFixed(2)}
            </span>
          </div>
          {!confirmBuy ? (
            <button
              onClick={() => setConfirmBuy(true)}
              disabled={balance < buyCost}
              className="w-full rounded-xl bg-gradient-to-r from-fuchsia-500 to-pink-500 py-2.5 font-black text-white shadow-lg disabled:opacity-50"
            >
              {balance < buyCost ? "Not enough credits" : "Continue"}
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button onClick={close} className="rounded-xl bg-white py-2.5 font-black text-[#7a1240]">
                Cancel
              </button>
              <button
                onClick={() => {
                  setConfirmBuy(false);
                  onBuy();
                }}
                className="rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 py-2.5 font-black text-[#4a2b00] shadow-lg"
              >
                Buy for {buyCost.toFixed(2)}
              </button>
            </div>
          )}
          <p className="text-[10px] leading-snug text-[#8a5570]">
            Purchases skip the base game and start the round directly in free spins. The return of
            this purchase is modelled at 97.00% and is not affected by the ante toggle.
          </p>
        </div>
      </Shell>
    );
  }

  if (modal === "missions") {
    return (
      <Shell title="Daily Missions" subtitle="Complete tasks for XP and VIP progress" close={close}>
        <div className="space-y-2">
          {missions.map((mission) => {
            const def = MISSIONS.find((d) => d.id === mission.id)!;
            const pct = Math.min(100, (mission.progress / def.target) * 100);
            const done = mission.progress >= def.target;
            return (
              <div key={mission.id} className="rounded-xl bg-white/75 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-bold">{def.label}</p>
                    <p className="text-[10px] font-semibold text-[#b04a78]">
                      {Math.min(def.target, Math.round(mission.progress))} / {def.target} · +{def.rewardXp} XP
                    </p>
                  </div>
                  <button
                    disabled={!done || mission.claimed}
                    onClick={() => {
                      claimMission(mission.id);
                      audio.play("levelUp");
                    }}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-black ${
                      mission.claimed
                        ? "bg-emerald-100 text-emerald-700"
                        : done
                          ? "bg-fuchsia-500 text-white"
                          : "bg-pink-100 text-[#b04a78]"
                    }`}
                  >
                    {mission.claimed ? "Claimed" : done ? "Claim" : "Locked"}
                  </button>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-pink-100">
                  <div className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-amber-400" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
          <div className="rounded-xl bg-white/60 p-2.5">
            <p className="text-[11px] font-black uppercase tracking-wider text-[#b04a78]">VIP tiers</p>
            <div className="mt-1 space-y-1">
              {VIP_TIERS.map((t, i) => (
                <div key={t.level} className="flex items-center justify-between text-[11px] font-semibold">
                  <span>
                    {t.level}. {t.label}
                  </span>
                  <span className="font-mono text-[#b04a78]">
                    {XP_LEVELS[i]?.toLocaleString() ?? "max"} XP · +{((t.edge - 1) * 100).toFixed(1)}% RTP
                  </span>
                </div>
              ))}
            </div>
          </div>
          <button
            onClick={() => {
              close();
              open("buy");
            }}
            className="flex w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-fuchsia-500 to-pink-500 py-2 text-xs font-black text-white"
          >
            Buy Free Spins <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </Shell>
    );
  }

  if (modal === "history") {
    return (
      <Shell title="Session History" subtitle={`${history.length} rounds · leaderboard & tournament`} close={close} wide>
        <div className="space-y-3">
          <div className="overflow-hidden rounded-xl border border-pink-200 bg-white/70">
            <table className="w-full text-[11px]">
              <thead className="bg-pink-100/80 text-[10px] uppercase text-[#7a1240]">
                <tr>
                  <th className="px-2 py-1 text-left">Bet</th>
                  <th className="px-2 py-1 text-right">Win</th>
                  <th className="px-2 py-1 text-right">×</th>
                  <th className="px-2 py-1 text-left">Features</th>
                </tr>
              </thead>
              <tbody>
                {history.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-2 py-4 text-center text-[#b04a78]">
                      No rounds yet — hit spin.
                    </td>
                  </tr>
                )}
                {history.map((entry) => (
                  <tr key={entry.id} className="border-t border-pink-100">
                    <td className="px-2 py-1 font-mono">{entry.bet.toFixed(2)}</td>
                    <td className="px-2 py-1 text-right font-mono font-bold">{entry.win.toFixed(2)}</td>
                    <td
                      className={`px-2 py-1 text-right font-mono font-black ${
                        entry.x >= 40 ? "text-fuchsia-600" : entry.x > 0 ? "text-emerald-600" : "text-slate-400"
                      }`}
                    >
                      {entry.x.toFixed(2)}
                    </td>
                    <td className="truncate px-2 py-1 text-[10px]">{entry.features.slice(0, 3).join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-white/65 p-2">
              <p className="text-[11px] font-black uppercase text-[#b04a78]">Top 24h winners</p>
              {leaderboard.slice(0, 5).map((entry, i) => (
                <div key={`${entry.name}-l-${i}`} className="flex justify-between text-[11px] font-semibold">
                  <span className="truncate">
                    {i + 1}. {entry.avatar} {entry.name}
                  </span>
                  <span className="font-mono">{entry.x.toFixed(2)}×</span>
                </div>
              ))}
            </div>
            <div className="rounded-xl bg-white/65 p-2">
              <p className="text-[11px] font-black uppercase text-[#b04a78]">Hourly tournament</p>
              {tournament.slice(0, 5).map((entry, i) => (
                <div key={`${entry.name}-h-${i}`} className="flex justify-between text-[11px] font-semibold">
                  <span className="truncate">
                    {i + 1}. {entry.avatar} {entry.name}
                  </span>
                  <span className="font-mono">{entry.x.toFixed(0)}×</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Shell>
    );
  }

  if (modal === "settings") {
    return (
      <Shell title="Game Settings" subtitle="Math variant, session and responsible play" close={close}>
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-[11px] font-black uppercase tracking-wider text-[#b04a78]">Math variant</p>
            <div className="space-y-1">
              {(Object.keys(RTP_VARIANTS) as RtpVariantKey[]).map((key) => {
                const def = RTP_VARIANTS[key];
                const active = key === variant;
                return (
                  <button
                    key={key}
                    onClick={() => {
                      setVariant(key);
                      audio.play("click");
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-bold ${
                      active ? "bg-fuchsia-500 text-white" : "bg-white/70 text-[#5b2b45] hover:bg-pink-100"
                    }`}
                  >
                    <span>
                      {def.label}
                      <span className={`block text-[10px] font-medium ${active ? "text-white/80" : "text-[#8a5570]"}`}>
                        {def.note}
                      </span>
                    </span>
                    {active && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="rounded-xl bg-white/70 p-2.5 text-[11px] leading-relaxed">
            <p className="font-black text-[#b04a78]">Session</p>
            <p>
              {tier.label} · max win {MAX_WIN_X.toLocaleString()}× · jackpots{" "}
              {Object.values(JACKPOTS).map((j) => `${j.label} ${j.seedX}×`).join(", ")}.
            </p>
            <p className="mt-1">Hit frequency 24–28%. Demo credits only — no real money is involved.</p>
            <p className="mt-1">
              Responsible play: set a budget before you spin, take breaks, and stop when it stops
              being fun. The session clock is on the bottom bar.
            </p>
          </div>
          <div className="rounded-xl bg-white/70 p-2.5">
            <p className="mb-1 font-black text-[#b04a78]">Scatter pays</p>
            <div className="flex flex-wrap gap-1.5">
              {Object.values(SCATTER_PAYS).map((pay, i) => (
                <span key={i} className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                  {i + 4} coins = {pay}×
                </span>
              ))}
            </div>
          </div>
        </div>
      </Shell>
    );
  }

  if (modal === "gamble") {
    return (
      <Shell title="Gamble" subtitle={`Flip ${gamble.flips}/5 — double it or lose it`} close={close}>
        <div className="space-y-3 text-center">
          <div
            className={`mx-auto grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br text-5xl shadow-xl transition ${
              gamble.busy
                ? "animate-pulse from-amber-300 to-orange-400"
                : gamble.result?.won
                  ? "from-emerald-300 to-emerald-500"
                  : gamble.result
                    ? "from-rose-300 to-rose-500"
                    : "from-yellow-200 to-amber-400"
            }`}
          >
            {gamble.busy ? <Loader2 className="h-10 w-10 animate-spin text-white" /> : gamble.result?.won ? <Star className="h-10 w-10 text-white" /> : gamble.result ? <HeartCrack className="h-10 w-10 text-white" /> : <Candy className="h-10 w-10 text-white" />}
          </div>
          <p className="text-sm font-bold">
            {gamble.busy
              ? "Flipping…"
              : gamble.result?.won
                ? `Won ${gamble.result.amount.toFixed(2)}`
                : gamble.result
                  ? "Lost this flip"
                  : "Pick a side to double the last win."}
          </p>
          {gamble.flips >= 5 ? (
            <div className="rounded-xl bg-white/70 p-3">
              <p className="text-xs font-bold">Five flips used — cash out and spin again.</p>
              <button onClick={close} className="mt-2 w-full rounded-xl bg-fuchsia-500 py-2 font-black text-white">
                Back to game
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={gamble.busy}
                onClick={() => gamble.onGuess("heads")}
                className="rounded-xl bg-gradient-to-br from-amber-300 to-orange-400 py-2.5 font-black text-[#4a2b00] disabled:opacity-50"
              >
                Heads
              </button>
              <button
                disabled={gamble.busy}
                onClick={() => gamble.onGuess("tails")}
                className="rounded-xl bg-gradient-to-br from-sky-300 to-blue-400 py-2.5 font-black text-[#0b2b4a] disabled:opacity-50"
              >
                Tails
              </button>
            </div>
          )}
          <button onClick={close} className="text-[11px] font-bold text-[#b04a78] underline">
            Leave the gamble
          </button>
        </div>
      </Shell>
    );
  }

  if (modal === "pick") {
    return (
      <Shell title="Pick & Click" subtitle={`${pick.picksLeft} picks left — reveal candy prizes`} close={close}>
        <div className="grid grid-cols-4 gap-2">
          {(pick.board ?? []).map((prize) => (
            <button
              key={prize.id}
              onClick={() => {
                pick.onPick(prize.id);
                audio.play("coin");
              }}
              disabled={prize.revealed || pick.picksLeft === 0}
              className={`relative grid aspect-square place-items-center rounded-xl text-lg font-black shadow ${
                prize.revealed
                  ? prize.kind === "multiplier"
                    ? "bg-fuchsia-200 text-fuchsia-700"
                    : "bg-amber-200 text-amber-700"
                  : "bg-gradient-to-br from-pink-300 to-fuchsia-400 text-white hover:brightness-110"
              }`}
            >
              {prize.revealed ? (
                <span className="font-mono text-sm">
                  {prize.kind === "multiplier" ? "×" : ""}
                  {prize.value}
                </span>
              ) : (
                "🍬"
              )}
            </button>
          ))}
        </div>
        {pick.picksLeft === 0 && (
          <button onClick={close} className="mt-3 w-full rounded-xl bg-fuchsia-500 py-2 font-black text-white">
            Collect & continue
          </button>
        )}
      </Shell>
    );
  }

  if (modal === "wheel") {
    return (
      <Shell title="Bonus Wheel" subtitle="Cash slices and the four jackpots" close={close}>
        <div className="flex flex-col items-center gap-3">
          <div className="relative h-52 w-52">
            <div
              className="absolute inset-0 rounded-full border-4 border-amber-400 shadow-xl transition-transform duration-[2400ms] ease-out"
              style={{
                transform: `rotate(${wheelOutcome?.angle ?? 0}deg)`,
                background:
                  "conic-gradient(#ff8fab 0deg 30deg, #ffd166 30deg 60deg, #f6c945 60deg 90deg, #80ed99 90deg 120deg, #4cc9f0 120deg 150deg, #33ff88 150deg 180deg, #c084fc 180deg 210deg, #ff9ec4 210deg 240deg, #f6c945 240deg 270deg, #a78bfa 270deg 300deg, #ffd166 300deg 330deg, #f9a8d4 330deg 360deg)",
              }}
            >
              {WHEEL_SLICES.map((slice, i) => (
                <span
                  key={slice.label}
                  className="absolute left-1/2 top-1/2 origin-left font-mono text-[10px] font-black text-[#4a2b00]"
                  style={{ transform: `rotate(${i * 30 + 15}deg) translateX(52px)` }}
                >
                  {slice.label}
                </span>
              ))}
            </div>
            <div className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-gradient-to-br from-pink-400 to-fuchsia-500" />
            <div className="absolute left-1/2 top-0 h-4 w-4 -translate-x-1/2 -translate-y-1 rounded-sm bg-rose-500" />
          </div>
          <p className="text-center text-sm font-black text-[#7a1240]">
            {revealed && wheelOutcome ? `Landed on ${wheelOutcome.label}` : "Spinning…"}
          </p>
          {revealed && (
            <button onClick={close} className="w-full rounded-xl bg-fuchsia-500 py-2 font-black text-white">
              Collect
            </button>
          )}
        </div>
      </Shell>
    );
  }

  if (modal === "freeSpins") {
    return (
      <Shell title="Free Spins Complete" subtitle="Round summary" close={close}>
        <div className="space-y-3 text-center">
          <Sparkles className="mx-auto h-10 w-10 text-fuchsia-500" />
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#b04a78]">
            {bet.toFixed(2)} bet · {FEATURE_BUY_COST_X}× buy
          </p>
          <button onClick={close} className="w-full rounded-xl bg-gradient-to-r from-fuchsia-500 to-pink-500 py-2.5 font-black text-white">
            Back to the reels
          </button>
        </div>
      </Shell>
    );
  }

  return null;
}
