"use client";

/**
 * Candy Wonderland — HTML/Tailwind shell.
 *
 * Fits inside exactly 100dvh: 60px jackpot ticker, a flex-1 canvas cell, an 80px (mobile) /
 * 120px (desktop) control deck. Nothing here ever produces a scrollbar; every overlay is a
 * fixed-position dialog with its own internal scroll area.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Gift,
  History,
  Info,
  Minus,
  Plus,
  Settings2,
  Sparkles,
  RotateCw as SpinIcon,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import {
  FEATURE_BUY_COST_X,
  FREE_SPINS_AWARDED,
  JACKPOTS,
  MAX_WIN_X,
  RTP_VARIANTS,
  SYMBOLS,
  VIP_TIERS,
  XP_LEVELS,
  type JackpotKey,
  type RtpVariantKey,
} from "../lib/math-model";
import { MISSIONS, MIN_BET, MAX_BET, normalizeBet, spinCost, useFsm, useGame } from "../lib/fsm";
import { audio } from "../lib/audio-manager";
import { Modals } from "./Modals";
import { SlotShell } from "@/components/slot/slot-shell";
import { useI18n } from "@/lib/i18n";

/**
 * Whole-point stakes only — the wallet has no fractional points, so the ladder starts at 1.
 * (Previously 0.1 / 0.2 / 0.5, which let the deck show a stake the balance could not represent.)
 */
const BET_STEPS = [1, 2, 3, 5, 10, 20, 30, 50, 75, 100, 150, 200];

function money(value: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Whole points, no decimals — the site wallet has no fractional points. */
function points(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export interface SlotUIProps {
  onSpin: () => void;
  onBuy: () => void;
  onGamble: (flips: number) => { won: boolean; amount: number };
  onPick: (id: number) => void;
  busy: boolean;
  booted: boolean;
  /** The PixiJS stage — mounted exactly once into the flexible middle cell. */
  children?: React.ReactNode;
}

/** Session clock + responsible-play reminder. Rendered bottom-left, out of the way of the reels. */
function SessionBadge() {
  const startedAt = useGame((s) => s.sessionStartedAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const minutes = Math.max(0, Math.floor((now - startedAt) / 60_000));
  return (
    <div className="pointer-events-none absolute bottom-0.5 left-1 z-10 rounded-full bg-white/55 px-1.5 py-0.5 text-[9px] font-bold text-[#7a1240] md:bottom-1 md:left-2">
      Session {Math.floor(minutes / 60)}h {String(minutes % 60).padStart(2, "0")}m · play responsibly
    </div>
  );
}

export function SlotUI({ onSpin, onBuy, onGamble, onPick, busy, booted, children }: SlotUIProps) {
  const { lang } = useI18n();
  const th = lang === "th";
  const phase = useFsm((s) => s.phase);
  const balance = useGame((s) => s.balance);
  const bet = useGame((s) => s.bet);
  const ante = useGame((s) => s.ante);
  const variant = useGame((s) => s.variant);
  const turbo = useGame((s) => s.turbo);
  const soundOn = useGame((s) => s.soundOn);
  const autoSpins = useGame((s) => s.autoSpins);
  const freeSpinsLeft = useGame((s) => s.freeSpinsLeft);
  const isFreeRun = useGame((s) => s.isFreeRun);
  const freeSpinsTotalWin = useGame((s) => s.freeSpinsTotalWin);
  const xp = useGame((s) => s.xp);
  const level = useGame((s) => s.level);
  const vipTier = useGame((s) => s.vipTier);
  const missions = useGame((s) => s.missions);
  const history = useGame((s) => s.history);
  const leaderboard = useGame((s) => s.leaderboard);
  const tournament = useGame((s) => s.tournament);
  const jackpots = useGame((s) => s.jackpots);
  const modal = useGame((s) => s.modal);
  const toast = useGame((s) => s.toast);
  const lastWin = useGame((s) => s.lastWin);
  const lastTier = useGame((s) => s.lastTier);
  const spotlight = useGame((s) => s.spotlight);
  const pickBoard = useGame((s) => s.pickBoard);
  const pickPicksLeft = useGame((s) => s.pickPicksLeft);
  const wheelSpinning = useGame((s) => s.wheelSpinning);
  const wheelSlice = useGame((s) => s.wheelSlice);
  const mode = useGame((s) => s.mode);
  const scatters = useGame((s) => s.scatters);

  const setBet = useGame((s) => s.setBet);
  const setAnte = useGame((s) => s.setAnte);
  const setVariant = useGame((s) => s.setVariant);
  const toggleTurbo = useGame((s) => s.toggleTurbo);
  const toggleSound = useGame((s) => s.toggleSound);
  const openModal = useGame((s) => s.openModal);
  const closeModal = useGame((s) => s.closeModal);
  const setToast = useGame((s) => s.setToast);
  const setAuto = useGame((s) => s.setAuto);
  const claimMission = useGame((s) => s.claimMission);

  const [betSheet, setBetSheet] = useState(false);
  const [autoSheet, setAutoSheet] = useState(false);
  const [flips, setFlips] = useState(0);
  const [flipBusy, setFlipBusy] = useState(false);
  const [flipResult, setFlipResult] = useState<{ won: boolean; amount: number } | null>(null);
  const toastTimer = useRef<number | null>(null);

  const cost = spinCost({ bet, ante });
  const canSpin = booted && !busy && (phase === "IDLE" || phase === "FEATURE_TRIGGER") && !isFreeRun;
  const levelFloor = XP_LEVELS[Math.max(0, level - 1)] ?? 0;
  const levelCeil = XP_LEVELS[Math.min(XP_LEVELS.length - 1, level)] ?? XP_LEVELS[XP_LEVELS.length - 1];
  const levelPct = Math.max(4, Math.min(100, ((xp - levelFloor) / Math.max(1, levelCeil - levelFloor)) * 100));

  useEffect(() => {
    if (!toast) return;
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, [toast, setToast]);

  useEffect(() => {
    audio.setMuted(!soundOn);
  }, [soundOn]);

  const stepBet = useCallback(
    (dir: 1 | -1) => {
      const index = BET_STEPS.findIndex((step) => step >= normalizeBet(bet));
      const next = Math.max(0, Math.min(BET_STEPS.length - 1, (index === -1 ? BET_STEPS.length - 1 : index) + dir));
      setBet(BET_STEPS[next]);
      audio.play("click");
    },
    [bet, setBet],
  );

  const handleSpin = () => {
    audio.unlock();
    if (!canSpin) return;
    audio.play("click");
    onSpin();
  };

  const handleGamble = (guess: "heads" | "tails") => {
    if (flipBusy || flips >= 5) return;
    setFlipBusy(true);
    window.setTimeout(() => {
      const outcome = onGamble(flips);
      setFlipResult(outcome);
      setFlips((f) => f + 1);
      setFlipBusy(false);
      audio.play(outcome.won ? "win" : "error");
    }, 700);
    void guess;
  };

  const jackpotList = useMemo(
    () =>
      (Object.keys(JACKPOTS) as JackpotKey[]).map((key) => ({
        key,
        label: JACKPOTS[key].label,
        value: jackpots[key],
      })),
    [jackpots],
  );

  const missionDone = missions.filter((m) => {
    const def = MISSIONS.find((d) => d.id === m.id)!;
    return m.progress >= def.target && !m.claimed;
  }).length;

  return (
    // The cabinet used to be `fixed inset-0`, covering the site header and footer, which is why
    // opening Candy Wonderland felt like leaving the website. It now sits inside `SlotShell` — the
    // same back control, title, locale switch and wallet chip the other three slots use — so the
    // only thing that changes between slots is the art and the reels.
    <SlotShell
      title={th ? "แคนดี้ วันเดอร์แลนด์" : "Candy Wonderland"}
      tagline={`${RTP_VARIANTS[variant as RtpVariantKey]?.label ?? "96.50%"} · ${
        th ? "สแกตเตอร์จ่าย" : "Scatter pays"
      }`}
      badges={
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/60">
          {th ? "2,000 เท่า สูงสุด" : "MAX 2,000x"}
        </span>
      }
      actions={
        <>
          <button
            type="button"
            onClick={() => {
              toggleSound();
              audio.unlock();
            }}
            aria-label={soundOn ? (th ? "ปิดเสียง" : "Mute sound") : th ? "เปิดเสียง" : "Unmute sound"}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/[0.06] text-white/75 transition hover:bg-white/[0.14] hover:text-white"
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => openModal("settings")}
            aria-label={th ? "ตั้งค่าและตารางจ่าย" : "Settings and paytable"}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/[0.06] text-white/75 transition hover:bg-white/[0.14] hover:text-white"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-gradient-to-b from-sky-200 to-pink-200 text-[#4a2b4a] select-none">
        {/* ---------------------------------------------------------------- jackpot ticker */}
        <div className="relative z-20 flex w-full shrink-0 items-center justify-center gap-1 border-b border-white/60 bg-white/35 px-2 py-1 backdrop-blur-md sm:gap-2">
          {jackpotList.map((jackpot) => (
            <div
              key={jackpot.key}
              className="flex min-w-0 flex-col items-center rounded-lg border border-white/70 bg-white/50 px-1.5 py-0.5 shadow-sm sm:px-2.5"
            >
              <span className="text-[8px] font-bold tracking-[0.14em] text-[#b04a78] sm:text-[9px]">
                {jackpot.label}
              </span>
              <span className="truncate font-mono text-[10px] font-black leading-tight text-[#7a1240] tabular-nums sm:text-xs">
                {money(jackpot.value)}
              </span>
            </div>
          ))}
          <div
            className={`hidden items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black sm:flex ${
              mode === "free" || mode === "buy" ? "bg-fuchsia-500 text-white" : "bg-white/60 text-[#7a1240]"
            }`}
            title={th ? "ต้องได้สแกตเตอร์ 4 ตัวเพื่อฟรีสปิน" : "Scatters needed for free spins: 4"}
          >
            <span>🪙 {Math.min(9, scatters)}/4</span>
            <span className="capitalize">{mode}</span>
          </div>
        </div>

      {/* -------------------------------------------------------------- middle row */}
      <div className="relative flex min-h-0 flex-1 items-stretch gap-2 px-2 py-2 sm:px-3">
        {/* left sidebar: avatars / live feed */}
        <aside className="hidden w-44 shrink-0 flex-col gap-2 md:flex xl:w-52">
          <div className="flex items-center gap-1.5 rounded-xl bg-white/45 px-2 py-1.5 text-[11px] font-black uppercase tracking-wider text-[#7a1240]">
            <Sparkles className="h-3.5 w-3.5" /> {th ? "ล็อบบี้แคนดี้" : "Candy lobby"}
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto rounded-xl bg-white/30 p-1.5 [scrollbar-width:none]">
            {leaderboard.map((entry, index) => (
              <div key={`${entry.name}-${index}`} className="flex items-center gap-2 rounded-lg bg-white/55 px-2 py-1.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-pink-300 to-violet-300 text-sm">
                  {entry.avatar}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-bold leading-tight text-[#5b2b45]">{entry.name}</p>
                  <p className="text-[10px] font-semibold text-fuchsia-600">{entry.x.toFixed(2)}x</p>
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-xl bg-white/45 p-2">
            <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-[#7a1240]">
              <span className="flex items-center gap-1"><Trophy className="h-3 w-3" /> Hourly</span>
              <span>VIP {vipTier}</span>
            </div>
            {tournament.slice(0, 3).map((entry, i) => (
              <div key={`${entry.name}-t-${i}`} className="flex justify-between text-[10px] font-semibold text-[#5b2b45]">
                <span className="truncate">{i + 1}. {entry.name}</span>
                <span className="tabular-nums">{entry.x.toFixed(0)}x</span>
              </div>
            ))}
          </div>
        </aside>

        {/* canvas — the only flexible cell */}
        <section className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
          {/* the Pixi canvas mounts inside this single flex cell (see GameCanvas) */}
          <div id="candy-canvas-portal" className="relative min-h-0 flex-1">
            {children}
          </div>

          {/* free spins counter */}
          {isFreeRun && (
            <div className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center">
              <div className="rounded-full border border-white/70 bg-gradient-to-r from-fuchsia-500 to-pink-500 px-4 py-1 text-center shadow-lg">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/80">{th ? "ฟรีสปิน" : "Free Spins"}</p>
                <p className="font-mono text-sm font-black text-white">
                  {freeSpinsLeft} {th ? "ครั้ง" : "left"} · {money(freeSpinsTotalWin)}
                </p>
              </div>
            </div>
          )}

          {spotlight && (
            <div className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-white/70 px-3 py-0.5 text-[10px] font-bold text-[#7a1240] shadow">
              {th ? "สปอตไลต์" : "Spotlight"}: {SYMBOLS[spotlight.symbol as keyof typeof SYMBOLS]?.name ?? spotlight.symbol} ×{spotlight.multiplier}
            </div>
          )}

          {lastWin > 0 && lastTier !== "none" && (
            <div
              className={`pointer-events-none absolute inset-x-0 top-14 z-10 text-center text-lg font-black drop-shadow ${
                lastTier === "epic" || lastTier === "max" ? "text-fuchsia-600" : "text-amber-500"
              }`}
            >
              {lastTier.toUpperCase()} {th ? "ชนะ" : "WIN"} {money(lastWin)}
            </div>
          )}
        </section>

        {/* right sidebar: buy feature */}
        <aside className="hidden w-40 shrink-0 flex-col gap-2 md:flex xl:w-48">
          <button
            onClick={() => {
              audio.unlock();
              openModal("buy");
            }}
            disabled={busy}
            className="group flex flex-col items-center gap-1 rounded-xl border border-amber-200 bg-gradient-to-b from-amber-300 to-orange-400 px-2 py-3 text-[#4a2b00] shadow-lg shadow-orange-500/25 transition hover:brightness-105 disabled:opacity-50"
          >
            <Gift className="h-6 w-6" />
            <span className="text-[11px] font-black uppercase tracking-wide">{th ? "ซื้อฟรีสปิน" : "Buy Free Spins"}</span>
            <span className="rounded-full bg-[#4a2b00]/85 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-100">
              {FEATURE_BUY_COST_X}× = {money(bet * FEATURE_BUY_COST_X)}
            </span>
            <span className="text-[9px] font-semibold text-[#7a4a00]">97.00% RTP</span>
          </button>

          <button
            onClick={() => openModal("missions")}
            className="relative flex items-center gap-2 rounded-xl border border-white/70 bg-white/50 px-2 py-2 text-left text-[11px] font-bold text-[#7a1240] transition hover:bg-white/75"
          >
            <Trophy className="h-4 w-4 text-fuchsia-500" />
            <span className="flex-1">{th ? "ภารกิจรายวัน" : "Daily Missions"}</span>
            {missionDone > 0 && (
              <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-fuchsia-500 text-[10px] font-black text-white">
                {missionDone}
              </span>
            )}
          </button>

          <button
            onClick={() => openModal("history")}
            className="flex items-center gap-2 rounded-xl border border-white/70 bg-white/50 px-2 py-2 text-left text-[11px] font-bold text-[#7a1240] transition hover:bg-white/75"
          >
            <History className="h-4 w-4 text-sky-500" /> Win History
          </button>

          <div className="flex-1 rounded-xl bg-white/40 p-2">
            <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#7a1240]">Level {level}</p>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/70">
              <div
                className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-amber-400 transition-[width] duration-500"
                style={{ width: `${levelPct}%` }}
              />
            </div>
            <p className="mt-1 text-[9px] font-semibold text-[#9b5de5]">
              {VIP_TIERS[vipTier - 1]?.label} · {xp} XP
            </p>
            <p className="mt-2 text-[9px] font-medium leading-tight text-[#b04a78]">
              Max win {MAX_WIN_X.toLocaleString()}×
              <br />
              Hit rate 24–28%
            </p>
          </div>
        </aside>
      </div>

      {/* ---------------------------------------------------------- bottom deck */}
      <footer className="relative z-30 flex h-[80px] shrink-0 items-center gap-2 border-t border-white/60 bg-white/45 px-2 backdrop-blur-md md:h-[120px] md:px-4">
        {/* left cluster */}
        <div className="flex shrink-0 flex-col gap-1">
          <div className="rounded-lg bg-[#4a2b4a]/85 px-2 py-1 text-right md:px-3">
            <p className="text-[8px] font-bold uppercase tracking-wider text-pink-200">{th ? "ยอดคงเหลือ" : "Balance"}</p>
            <p className="font-mono text-xs font-black text-white tabular-nums md:text-sm">{money(balance)}</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => stepBet(-1)}
              disabled={busy || bet <= MIN_BET}
              aria-label={th ? "ลดเดิมพัน" : "Decrease bet"}
              className="grid h-7 w-7 place-items-center rounded-md bg-white/70 text-[#7a1240] disabled:opacity-40 md:h-8 md:w-8"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setBetSheet((v) => !v)}
              className="min-w-14 rounded-md bg-white/70 px-1.5 py-1 font-mono text-[11px] font-black text-[#7a1240] md:px-3 md:text-sm"
            >
              {points(bet)}
            </button>
            <button
              onClick={() => stepBet(1)}
              disabled={busy || bet >= MAX_BET}
              aria-label={th ? "เพิ่มเดิมพัน" : "Increase bet"}
              className="grid h-7 w-7 place-items-center rounded-md bg-white/70 text-[#7a1240] disabled:opacity-40 md:h-8 md:w-8"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* centre: spin */}
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1">
          <button
            onClick={handleSpin}
            disabled={!canSpin}
            aria-label={th ? "หมุน" : "Spin"}
            className={`relative grid h-14 w-14 place-items-center rounded-full border-4 shadow-xl transition active:scale-95 disabled:cursor-not-allowed md:h-20 md:w-20 ${
              canSpin
                ? "border-white bg-gradient-to-br from-fuchsia-500 via-pink-500 to-rose-500 shadow-pink-500/40 hover:brightness-110"
                : "border-white/60 bg-slate-300/80 shadow-slate-400/20"
            }`}
          >
            <SpinIcon className={`h-7 w-7 text-white md:h-9 md:w-9 ${busy ? "animate-spin" : ""}`} />
            <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 rounded-full bg-white/90 px-1.5 text-[8px] font-black text-[#7a1240] md:text-[9px]">
              {isFreeRun ? "FREE" : money(cost)}
            </span>
          </button>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setAutoSheet((v) => !v)}
              className="rounded-md bg-white/60 px-1.5 py-0.5 text-[9px] font-bold text-[#7a1240] md:text-[10px]"
            >
              {th ? "ออโต้" : "AUTO"} {autoSpins > 0 ? autoSpins : ""}
            </button>
            <button
              onClick={() => {
                toggleTurbo();
                audio.play("click");
              }}
              className={`flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[9px] font-bold md:text-[10px] ${
                turbo ? "bg-amber-400 text-[#4a2b00]" : "bg-white/60 text-[#7a1240]"
              }`}
            >
              <Zap className="h-2.5 w-2.5" /> {th ? "เร็ว" : "TURBO"}
            </button>
            <button
              onClick={() => {
                setAnte(!ante);
                audio.play("click");
              }}
              title="Ante: +25% stake, double scatter frequency"
              className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold md:text-[10px] ${
                ante ? "bg-fuchsia-500 text-white" : "bg-white/60 text-[#7a1240]"
              }`}
            >
              ANTE
            </button>
          </div>
        </div>

        {/* right cluster */}
        <div className="flex shrink-0 flex-col items-end gap-1">
          <div className="rounded-lg bg-white/70 px-2 py-1 text-right">
            <p className="text-[8px] font-bold uppercase tracking-wider text-[#b04a78]">{th ? "ชนะล่าสุด" : "Last win"}</p>
            <p className="font-mono text-xs font-black text-[#7a1240] tabular-nums md:text-sm">{money(lastWin)}</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => openModal("paytable")}
              className="grid h-7 w-7 place-items-center rounded-md bg-white/60 text-[#7a1240] md:h-8 md:w-8"
              aria-label={th ? "ตารางจ่าย" : "Paytable"}
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => openModal("missions")}
              className="relative grid h-7 w-7 place-items-center rounded-md bg-white/60 text-[#7a1240] md:h-8 md:w-8"
              aria-label={th ? "ภารกิจ" : "Missions"}
            >
              <Trophy className="h-3.5 w-3.5" />
              {missionDone > 0 && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-fuchsia-500" />}
            </button>
            <button
              onClick={() => openModal("buy")}
              disabled={busy}
              className="grid h-7 w-7 place-items-center rounded-md bg-amber-400 text-[#4a2b00] disabled:opacity-40 md:h-8 md:w-8"
              aria-label={th ? "ซื้อฟีเจอร์" : "Buy feature"}
            >
              <Gift className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* bet sheet */}
        {betSheet && (
          <>
            <button className="fixed inset-0 z-40 cursor-default" aria-hidden onClick={() => setBetSheet(false)} />
            <div className="absolute bottom-[86px] left-2 z-50 w-56 rounded-xl border border-white/70 bg-white/95 p-2 shadow-2xl md:bottom-[126px] md:left-4">
              <p className="mb-1 px-1 text-[10px] font-black uppercase tracking-wider text-[#b04a78]">{th ? "เลือกเดิมพัน" : "Select bet"}</p>
              <div className="grid grid-cols-4 gap-1">
                {BET_STEPS.map((step) => (
                  <button
                    key={step}
                    onClick={() => {
                      setBet(step);
                      setBetSheet(false);
                      audio.play("click");
                    }}
                    className={`rounded-md py-1 text-[11px] font-bold ${
                      Math.abs(step - bet) < 1e-9 ? "bg-fuchsia-500 text-white" : "bg-[#f6eef8] text-[#7a1240]"
                    }`}
                  >
                    {step}
                  </button>
                ))}
              </div>
              <label className="mt-2 flex items-center justify-between rounded-md bg-[#f6eef8] px-2 py-1 text-[10px] font-bold text-[#7a1240]">
                <span>{th ? "เดิมพันแอนตี้ (+25%)" : "Ante bet (+25%)"}</span>
                <input
                  type="checkbox"
                  checked={ante}
                  onChange={(e) => setAnte(e.target.checked)}
                  className="h-4 w-4 accent-fuchsia-500"
                />
              </label>
            </div>
          </>
        )}

        {/* auto sheet */}
        {autoSheet && (
          <>
            <button className="fixed inset-0 z-40 cursor-default" aria-hidden onClick={() => setAutoSheet(false)} />
            <div className="absolute bottom-[86px] left-1/2 z-50 w-52 -translate-x-1/2 rounded-xl border border-white/70 bg-white/95 p-2 shadow-2xl md:bottom-[126px]">
              <p className="mb-1 px-1 text-[10px] font-black uppercase tracking-wider text-[#b04a78]">{th ? "สปินอัตโนมัติ" : "Auto spins"}</p>
              <div className="grid grid-cols-4 gap-1">
                {[10, 25, 50, 100].map((count) => (
                  <button
                    key={count}
                    onClick={() => {
                      setAuto(count);
                      setAutoSheet(false);
                    }}
                    className="rounded-md bg-[#f6eef8] py-1 text-[11px] font-bold text-[#7a1240] hover:bg-fuchsia-200"
                  >
                    {count}
                  </button>
                ))}
              </div>
              {autoSpins > 0 && (
                <button
                  onClick={() => {
                    setAuto(0);
                    setAutoSheet(false);
                  }}
                  className="mt-1 w-full rounded-md bg-rose-500 py-1 text-[11px] font-black text-white"
                >
                  Stop auto ({autoSpins})
                </button>
              )}
            </div>
          </>
        )}
      </footer>

      <SessionBadge />

      {/* toast */}
      {toast && (
        <div
          className={`pointer-events-none fixed left-1/2 top-[68px] z-[75] -translate-x-1/2 rounded-full px-4 py-1.5 text-xs font-black shadow-xl ${
            toast.tone === "win"
              ? "bg-amber-400 text-[#4a2b00]"
              : toast.tone === "level"
                ? "bg-fuchsia-500 text-white"
                : "bg-white/95 text-[#7a1240]"
          }`}
        >
          {toast.text}
        </div>
      )}

      <Modals
        modal={modal}
        close={closeModal}
        open={openModal}
        variant={variant}
        setVariant={setVariant}
        bet={bet}
        balance={balance}
        missions={missions}
        claimMission={claimMission}
        history={history}
        leaderboard={leaderboard}
        tournament={tournament}
        onBuy={onBuy}
        buyCost={bet * FEATURE_BUY_COST_X}
        gamble={{
          flips,
          busy: flipBusy,
          result: flipResult,
          onGuess: handleGamble,
          reset: () => {
            setFlips(0);
            setFlipResult(null);
          },
        }}
        pick={{ board: pickBoard, picksLeft: pickPicksLeft, onPick }}
        wheel={{ spinning: wheelSpinning, slice: wheelSlice }}
      />

        {/* free spins award table is surfaced in the buy/missions modal footer */}
        <span className="sr-only">
          Free spins: 4 scatters {FREE_SPINS_AWARDED[4]}, 5 scatters {FREE_SPINS_AWARDED[5]}, 6 scatters {FREE_SPINS_AWARDED[6]}.
          Available RTP variants: {Object.values(RTP_VARIANTS).map((v) => `${v.label}`).join(", ")}.
          Selected variant: {RTP_VARIANTS[variant as RtpVariantKey]?.label}.
        </span>
      </div>
    </SlotShell>
  );
}
