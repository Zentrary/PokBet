"use client";

/**
 * Naga Fortune — HTML/Tailwind cabinet.
 *
 * Exactly one viewport tall: a compact top bar, a jackpot ticker, the flexible canvas cell and a
 * control deck. Nothing here scrolls the page; the only scrollable surfaces are the dialog bodies
 * in `Modals`.
 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Coins,
  Flame,
  History,
  Info,
  Minus,
  Plus,
  RotateCw,
  Settings2,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import {
  ANTE_MULT,
  BET_STEPS,
  FEATURE_BUY_COST_X,
  JACKPOTS,
  MAX_WIN_X,
  RTP_TARGETS,
  WAY_COUNT,
  buyPrice,
  points,
  totalStake,
  type JackpotKey,
} from "../lib/math-model";
import { useFsm, useGame } from "../lib/fsm";
import { audio } from "../lib/audio-manager";
import { Modals } from "./Modals";

export interface SlotUIProps {
  onSpin: () => void;
  onBuy: () => void;
  busy: boolean;
  booted: boolean;
  children?: React.ReactNode;
}

function JackpotTicker() {
  const jackpots = useGame((state) => state.jackpots);
  return (
    <div className="flex items-stretch gap-1.5 overflow-x-auto px-2 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {(Object.keys(JACKPOTS) as JackpotKey[]).map((key) => (
        <div
          key={key}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-white/10 bg-black/25 px-2 py-1"
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ background: JACKPOTS[key].colour, boxShadow: `0 0 8px ${JACKPOTS[key].colour}` }}
          />
          <span className="truncate text-[8px] font-black uppercase tracking-wider text-teal-200/70">
            {JACKPOTS[key].label[1]}
          </span>
          <span className="ml-auto shrink-0 text-[10px] font-black tabular-nums text-amber-100">
            {points(jackpots[key])}
          </span>
        </div>
      ))}
    </div>
  );
}

function FreeSpinHud() {
  const isFreeRun = useGame((state) => state.isFreeRun);
  const left = useGame((state) => state.freeSpinsLeft);
  const total = useGame((state) => state.freeSpinsTotal);
  const win = useGame((state) => state.freeSpinsWin);
  const ladder = useGame((state) => state.ladder);
  if (!isFreeRun) return null;
  return (
    <div className="pointer-events-none absolute inset-x-2 top-2 z-10 flex items-center gap-2 rounded-xl border border-amber-300/40 bg-[#04181b]/85 px-2.5 py-1.5 backdrop-blur">
      <Sparkles size={13} className="shrink-0 text-amber-300" />
      <span className="text-[9px] font-black uppercase tracking-wider text-amber-200">ฟรีสปิน</span>
      <span className="rounded-md bg-amber-300/20 px-1.5 py-0.5 text-[10px] font-black tabular-nums text-amber-100">
        {left}/{total}
      </span>
      <span className="ml-auto text-[9px] font-black text-teal-100/80">
        x{ladder} · {points(win)} แต้ม
      </span>
    </div>
  );
}

function Toast() {
  const toast = useGame((state) => state.toast);
  const clear = useGame((state) => state.setToast);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => clear(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast, clear]);
  if (!toast) return null;
  const tone =
    toast.tone === "error"
      ? "border-rose-400/40 bg-rose-950/80 text-rose-100"
      : toast.tone === "feature"
        ? "border-amber-300/50 bg-[#0a3b34]/90 text-amber-100"
        : toast.tone === "win"
          ? "border-amber-300/50 bg-[#3a2a05]/90 text-amber-100"
          : "border-white/15 bg-[#04181b]/90 text-teal-100";
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
      <div className={`max-w-[92%] rounded-xl border px-3 py-1.5 text-center shadow-lg ${tone}`}>
        <p className="text-[11px] font-black leading-tight">{toast.text}</p>
        {toast.detail ? <p className="text-[8px] opacity-70">{toast.detail}</p> : null}
      </div>
    </div>
  );
}

function SessionBadge() {
  const startedAt = useGame((state) => state.sessionStartedAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const minutes = Math.max(0, Math.floor((now - startedAt) / 60_000));
  return (
    <span className="pointer-events-none absolute bottom-1 left-2 z-10 rounded-full bg-black/30 px-1.5 py-0.5 text-[8px] font-bold text-teal-200/70">
      {Math.floor(minutes / 60)}h {String(minutes % 60).padStart(2, "0")}m · เล่นอย่างมีสติ
    </span>
  );
}

export function SlotUI({ onSpin, onBuy, busy, booted, children }: SlotUIProps) {
  const bet = useGame((state) => state.bet);
  const balance = useGame((state) => state.balance);
  const ante = useGame((state) => state.ante);
  const turbo = useGame((state) => state.turbo);
  const soundOn = useGame((state) => state.soundOn);
  const autoSpins = useGame((state) => state.autoSpins);
  const isFreeRun = useGame((state) => state.isFreeRun);
  const freeSpinsLeft = useGame((state) => state.freeSpinsLeft);
  const scatters = useGame((state) => state.scatters);
  const lastWin = useGame((state) => state.lastWin);
  const phase = useFsm((state) => state.phase);

  const bumpBet = useGame((state) => state.bumpBet);
  const setAnte = useGame((state) => state.setAnte);
  const toggleTurbo = useGame((state) => state.toggleTurbo);
  const toggleSound = useGame((state) => state.toggleSound);
  const setAuto = useGame((state) => state.setAuto);
  const clearAuto = useGame((state) => state.clearAuto);
  const openModal = useGame((state) => state.openModal);

  const [autoOpen, setAutoOpen] = useState(false);
  const stake = totalStake(bet, ante);
  const price = useMemo(() => buyPrice(bet), [bet]);
  const canSpin = booted && !busy && !isFreeRun && balance >= stake;

  const handleSound = useCallback(() => {
    toggleSound();
    const next = !useGame.getState().soundOn;
    audio.setMuted(!next);
    if (next) audio.unlock();
  }, [toggleSound]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "BUTTON"].includes(target.tagName)) return;
      if (useGame.getState().modal) return;
      if (event.code === "Space") {
        event.preventDefault();
        if (canSpin) onSpin();
      } else if (event.code === "ArrowUp") {
        event.preventDefault();
        bumpBet(1);
      } else if (event.code === "ArrowDown") {
        event.preventDefault();
        bumpBet(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canSpin, onSpin, bumpBet]);

  const spinLabel = isFreeRun ? "ฟรีสปิน" : busy || phase !== "IDLE" ? "กำลังหมุน" : "หมุน";

  return (
    <div className="flex h-[100dvh] w-full max-w-[100vw] flex-col overflow-hidden bg-gradient-to-b from-[#03151c] via-[#062229] to-[#02100f] text-teal-50">
      {/* Top bar */}
      <header className="flex shrink-0 items-center gap-2 px-2 pt-2">
        <Link
          href="/games"
          onClick={() => audio.play("click")}
          className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-teal-100/80 transition hover:bg-white/10"
          aria-label="กลับล็อบบี้ / back to lobby"
        >
          <ArrowLeft size={15} />
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-[13px] font-black leading-tight tracking-wide text-amber-100">
            นาคาธารทรัพย์
          </h1>
          <p className="truncate text-[8px] uppercase tracking-[0.18em] text-teal-200/60">
            Naga Fortune · {WAY_COUNT} ways
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <span className="hidden rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-teal-200/70 sm:block">
            RTP {(RTP_TARGETS.base * 100).toFixed(1)}%
          </span>
          <div className="rounded-lg border border-amber-300/30 bg-black/30 px-2 py-1 text-right">
            <p className="text-[7px] font-black uppercase tracking-wider text-teal-200/60">พอยต์</p>
            <p className="text-[12px] font-black leading-none tabular-nums text-amber-100">{points(balance)}</p>
          </div>
        </div>
      </header>

      <div className="mt-1.5 shrink-0">
        <JackpotTicker />
      </div>

      {/* Reel window */}
      <main className="relative min-h-0 flex-1">
        {children}
        <FreeSpinHud />
        <SessionBadge />
        <Toast />
        {scatters > 0 && !isFreeRun ? (
          <div className="pointer-events-none absolute right-2 top-2 z-10 rounded-lg border border-sky-300/40 bg-sky-950/70 px-2 py-1 text-[9px] font-black text-sky-100">
            ไข่มุก {scatters}/3
          </div>
        ) : null}
        {lastWin > 0 && !isFreeRun ? (
          <div className="pointer-events-none absolute left-2 top-2 z-10 rounded-lg border border-amber-300/30 bg-black/40 px-2 py-1 text-[9px] font-black text-amber-100">
            ชนะล่าสุด +{points(lastWin)}
          </div>
        ) : null}
      </main>

      {/* Control deck */}
      <footer className="shrink-0 border-t border-amber-300/15 bg-[#04181b]/85 px-2 pb-[max(6px,env(safe-area-inset-bottom))] pt-2 backdrop-blur">
        <div className="mb-1.5 flex items-center gap-1.5">
          <button
            onClick={() => {
              setAnte(!ante);
              audio.play("click");
            }}
            disabled={isFreeRun}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[9px] font-black uppercase tracking-wide transition ${
              ante
                ? "border-amber-300/60 bg-amber-300/20 text-amber-100"
                : "border-white/10 bg-white/5 text-teal-200/70"
            } disabled:opacity-40`}
            title={`Ante ×${ANTE_MULT}`}
          >
            <Flame size={11} /> แอนเต้
          </button>
          <button
            onClick={() => {
              toggleTurbo();
              audio.play("click");
            }}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[9px] font-black uppercase tracking-wide transition ${
              turbo
                ? "border-amber-300/60 bg-amber-300/20 text-amber-100"
                : "border-white/10 bg-white/5 text-teal-200/70"
            }`}
            title="Turbo"
          >
            <Zap size={11} /> เร็ว
          </button>
          <button
            onClick={handleSound}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[9px] font-black uppercase tracking-wide text-teal-200/70 transition hover:bg-white/10"
            title="Sound"
          >
            {soundOn ? <Volume2 size={11} /> : <VolumeX size={11} />}
          </button>
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={() => openModal("paytable")}
              className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/5 text-teal-200/70 transition hover:bg-white/10"
              aria-label="paytable"
            >
              <Coins size={13} />
            </button>
            <button
              onClick={() => openModal("rules")}
              className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/5 text-teal-200/70 transition hover:bg-white/10"
              aria-label="rules"
            >
              <Info size={13} />
            </button>
            <button
              onClick={() => openModal("history")}
              className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/5 text-teal-200/70 transition hover:bg-white/10"
              aria-label="history"
            >
              <History size={13} />
            </button>
            <button
              onClick={() => openModal("stats")}
              className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/5 text-teal-200/70 transition hover:bg-white/10"
              aria-label="stats"
            >
              <BarChart3 size={13} />
            </button>
            <button
              onClick={() => openModal("settings")}
              className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/5 text-teal-200/70 transition hover:bg-white/10"
              aria-label="settings"
            >
              <Settings2 size={13} />
            </button>
          </div>
        </div>

        <div className="flex items-stretch gap-1.5">
          {/* Bet stepper */}
          <div className="flex w-[104px] shrink-0 items-center rounded-xl border border-white/10 bg-black/30 sm:w-[128px]">
            <button
              onClick={() => {
                bumpBet(-1);
                audio.play("click");
              }}
              disabled={isFreeRun || busy}
              className="grid h-full w-8 place-items-center rounded-l-xl text-teal-100/80 transition hover:bg-white/10 disabled:opacity-30"
              aria-label="ลดเดิมพัน"
            >
              <Minus size={13} />
            </button>
            <div className="min-w-0 flex-1 text-center">
              <p className="text-[7px] font-black uppercase tracking-wider text-teal-200/55">เดิมพัน</p>
              <p className="truncate text-[12px] font-black leading-tight tabular-nums text-amber-100">
                {points(stake)}
              </p>
              <p className="truncate text-[7px] leading-none text-teal-200/50">
                {ante ? `${points(bet)} ×${ANTE_MULT}` : `x${FEATURE_BUY_COST_X} ซื้อ`}
              </p>
            </div>
            <button
              onClick={() => {
                bumpBet(1);
                audio.play("click");
              }}
              disabled={isFreeRun || busy}
              className="grid h-full w-8 place-items-center rounded-r-xl text-teal-100/80 transition hover:bg-white/10 disabled:opacity-30"
              aria-label="เพิ่มเดิมพัน"
            >
              <Plus size={13} />
            </button>
          </div>

          {/* Spin */}
          <button
            onClick={onSpin}
            disabled={!canSpin}
            className="group relative flex min-w-0 flex-1 flex-col items-center justify-center rounded-xl bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 px-2 py-1.5 font-black text-[#04211f] shadow-[0_4px_0_#7a4a08,0_8px_24px_rgba(255,190,60,.35)] transition active:translate-y-[2px] active:shadow-[0_2px_0_#7a4a08] disabled:cursor-not-allowed disabled:from-teal-800 disabled:via-teal-900 disabled:to-teal-950 disabled:text-teal-300/70 disabled:shadow-none"
          >
            <span className="flex items-center gap-1.5 text-[13px] leading-none">
              <RotateCw size={15} className={busy ? "animate-spin" : ""} />
              {spinLabel}
            </span>
            <span className="mt-0.5 text-[8px] font-bold opacity-70">
              {isFreeRun ? `${points(freeSpinsLeft)} เหลือ` : `หมุน ${points(stake)} พอยต์`}
            </span>
          </button>

          {/* Buy + auto */}
          <div className="flex w-[86px] shrink-0 flex-col gap-1 sm:w-[104px]">
            <button
              onClick={() => {
                openModal("buy");
                audio.play("click");
              }}
              disabled={busy || isFreeRun}
              className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-amber-300/40 bg-amber-300/10 text-[10px] font-black text-amber-100 transition hover:bg-amber-300/20 disabled:opacity-40"
            >
              <Flame size={12} /> ซื้อฟีเจอร์
            </button>
            <div className="relative flex flex-1">
              <button
                onClick={() => {
                  if (autoSpins > 0) {
                    clearAuto();
                    return;
                  }
                  setAutoOpen((open) => !open);
                }}
                disabled={busy && autoSpins === 0}
                className={`flex w-full items-center justify-center gap-1 rounded-xl border text-[10px] font-black transition ${
                  autoSpins > 0
                    ? "border-rose-400/50 bg-rose-500/20 text-rose-100"
                    : "border-white/15 bg-white/5 text-teal-100/85 hover:bg-white/10"
                }`}
              >
                <Sparkles size={12} /> {autoSpins > 0 ? `${autoSpins}` : "ออโต้"}
              </button>
              {autoOpen ? (
                <div className="absolute bottom-full right-0 z-30 mb-1 w-28 overflow-hidden rounded-xl border border-white/15 bg-[#04181b] shadow-xl">
                  {[10, 25, 50, 100].map((count) => (
                    <button
                      key={count}
                      onClick={() => {
                        setAuto(count);
                        setAutoOpen(false);
                        audio.play("click");
                      }}
                      className="block w-full px-3 py-1.5 text-left text-[10px] font-bold text-teal-100/85 transition hover:bg-white/10"
                    >
                      {count} สปินอัตโนมัติ
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <p className="mt-1 text-center text-[7px] leading-none text-teal-200/40">
          ซื้อฟีเจอร์ {points(price)} พอยต์ · แม็กซ์วิน {points(MAX_WIN_X)}× · เดิมพันขั้นต่ำ {BET_STEPS[0]} พอยต์
          {isFreeRun ? " · ฟรีสปินกำลังเล่น" : ""}
        </p>
      </footer>

      <Modals onBuy={onBuy} busy={busy} />
    </div>
  );
}
