"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Coins, FlaskConical, History, Volume2, VolumeX } from "lucide-react";
import { PlayModeToggle } from "@/components/play-mode-toggle";
import { ResultSummary, type ResultMessage } from "@/components/result-banner";
import { useAuth } from "@/components/providers";
import { Button, Card } from "@/components/ui";
import { useDeferredEffect } from "@/lib/use-deferred-effect";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import type { RoundRow } from "@/lib/use-game-config";
import { supabase } from "@/lib/supabase";
import { setSoundEnabled, sfx, unlockAudio } from "@/lib/sound";
import { useSoundEnabled } from "@/lib/use-sound-enabled";
import { PointGameIdentity, usePointGameScene } from "@/components/points-game-experience";
import { cn, fmt } from "@/lib/utils";

/**
 * Shared chrome for the Round-52 arcade games (Plinko, Limbo, Dice, Wheel, Keno,
 * Coin Flip, Hi-Lo, Tower, Blackjack, Chicken). Points-only, one RPC per action,
 * demo simulated locally with the same maths. Everything game-specific lives in
 * each game's stage; this file is the frame, the wallet read, the error voice and
 * the history list so ten games do not grow ten copies of them.
 */

/** A locally simulated round shown in the history panel for demo-only arcade games. */
export type ArcadeHistoryRow = {
  id: string;
  stake: number;
  payout: number;
  net: number;
  label: string;
  createdAt: string;
};

/** The signed-in player's real point balance (null while loading / signed out). */
export function useArcadeWallet(profileId: string | null) {
  const [wallet, setWallet] = useState<number | null>(null);
  const { demo } = usePlayMode();
  const { balance: demoBalance, spend: spendDemo, gain: gainDemo } = useDemoWallet();
  const { setBalance } = useAuth();
  // The header chip reads the auth context, not this hook — mirror every
  // wallet change up there so the top bar moves in real time as rounds
  // settle instead of staying stale until a full page reload. (Games only
  // call setWallet at settle, so the header still never spoils a result
  // mid-animation.)
  useEffect(() => {
    if (typeof wallet === "number") setBalance(wallet);
  }, [wallet, setBalance]);
  useDeferredEffect(() => {
    if (!profileId) {
      setWallet(null);
      return;
    }
    void supabase
      .from("tcg_wallets")
      .select("balance_points")
      .eq("user_id", profileId)
      .maybeSingle()
      .then(({ data }) => {
        const balance = (data as { balance_points: number } | null)?.balance_points;
        setWallet(balance === undefined || balance === null ? null : Number(balance));
      });
  }, [profileId]);

  const applyDemoDelta = useCallback((delta: number) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    if (delta < 0) spendDemo(-delta);
    else gainDemo(delta);
  }, [gainDemo, spendDemo]);

  return {
    wallet,
    setWallet,
    demo,
    effectiveBalance: demo ? demoBalance : wallet,
    applyDemoDelta,
  };
}

type RpcError = { message?: string } | null | undefined;

/** One voice for every arcade RPC failure. */
export function arcadeError(error: RpcError, th: boolean): string {
  const m = error?.message ?? "";
  if (m.includes("INSUFFICIENT_POINTS")) return th ? "พอยต์ไม่พอ" : "Not enough points";
  // Round 75: the loot-box RPC now caps a wallet at 40 opens a minute, so a scripted burst gets
  // a sentence instead of the generic "something went wrong".
  if (m.includes("RATE_LIMITED")) return th ? "เปิดถี่เกินไป รอสักครู่แล้วลองใหม่" : "Too many opens — wait a moment";
  if (m.includes("POINTS_BELOW_MIN")) return th ? "เดิมพันต่ำกว่าขั้นต่ำ" : "Stake below the minimum";
  if (m.includes("STAKE_ABOVE_MAX")) return th ? "เดิมพันเกินเพดานของเกมนี้" : "Stake above this game's maximum";
  if (m.includes("GAME_DISABLED")) return th ? "เกมปิดชั่วคราว" : "Game is disabled";
  if (m.includes("DAILY_LIMIT_REACHED")) return th ? "ถึงเพดานรอบต่อวันแล้ว" : "Daily round limit reached";
  if (m.includes("AGE_RESTRICTED") || m.includes("ACCOUNT_INACTIVE")) return th ? "บัญชีนี้ยังเล่นไม่ได้" : "This account cannot play yet";
  if (m.includes("AUTH_REQUIRED")) return th ? "กรุณาเข้าสู่ระบบก่อน" : "Please sign in first";
  if (m.includes("NO_PICKS_YET")) return th ? "ต้องทายถูกอย่างน้อย 1 ครั้งก่อนถอน" : "Get one right before cashing out";
  if (m.includes("ROUND_NOT_FOUND")) return th ? "ไม่พบรอบนี้แล้ว" : "That round is gone";
  if (m.includes("INVALID")) return th ? "ตัวเลือกไม่ถูกต้อง" : "Invalid choice";
  return th ? "เกิดข้อผิดพลาด ลองอีกครั้ง" : "Something went wrong — try again";
}

export function GameSoundToggle() {
  const soundEnabled = useSoundEnabled();
  const { lang } = useI18n();
  const th = lang === "th";
  const label = soundEnabled
    ? th ? "ปิดเสียงเกม" : "Mute game sounds"
    : th ? "เปิดเสียงเกม" : "Enable game sounds";

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={soundEnabled}
      onClick={() => {
        const next = !soundEnabled;
        setSoundEnabled(next);
        if (next) {
          unlockAudio();
          sfx.click();
        }
      }}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/65 transition hover:border-gold/40 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/70"
    >
      {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
    </button>
  );
}

/** Page frame: back link, title, sound control, real/demo switch, stage + side panel. */
export function ArcadeLayout({
  title,
  sub,
  stage,
  panel,
  below,
  mobileBar,
  fillStage = false,
  stickyStage = false,
  playModeDisabled = false,
  compactLayout = false,
}: {
  title: string;
  sub: string;
  stage: React.ReactNode;
  panel: React.ReactNode;
  /** Optional content below the stage and main controls. */
  below?: React.ReactNode;
  /** Optional thumb-reachable action bar shown below the lg breakpoint. */
  mobileBar?: React.ReactNode;
  /** Let an immersive stage fill the card when the side panel is taller. */
  fillStage?: boolean;
  /** Keep a compact stage visible while a very tall desktop betting panel scrolls. */
  stickyStage?: boolean;
  playModeDisabled?: boolean;
  /** Content-sized frame for the ten new originals; never stretch the board to match history. */
  compactLayout?: boolean;
}) {
  const { lang } = useI18n();
  const pointGame = usePointGameScene();
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Link
            href="/games"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/60 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d14]"
            aria-label="Games"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0 flex-1">
            {pointGame && <PointGameIdentity />}
            <h1 className="truncate font-display text-2xl font-extrabold leading-tight sm:text-3xl">{title}</h1>
            <p className="mt-0.5 truncate text-[11px] font-medium tracking-wide text-white/40 sm:text-xs">{sub}</p>
          </div>
          <GameSoundToggle />
        </div>
        {/* Keep this width independent of a changing wallet so the stage doesn't jump after a result. */}
        <div className={cn("w-full lg:shrink-0", compactLayout ? "lg:w-[36rem]" : "lg:w-[34rem]")}>
          <PlayModeToggle th={lang === "th"} disabled={playModeDisabled} hideBalance={playModeDisabled} />
        </div>
      </div>

      <div className={cn("mt-5 grid gap-4", compactLayout ? "originals-layout items-start lg:grid-cols-[minmax(0,1fr)_320px]" : "items-stretch lg:grid-cols-[minmax(0,1fr)_360px]")}>
        <Card className={cn("relative min-w-0 p-0", pointGame && "points-game-frame", !compactLayout && "h-full", stickyStage ? "overflow-clip" : "overflow-hidden", compactLayout && "shadow-[0_16px_48px_-28px_#000]")}>
          <div data-game-stage className={cn("flex w-full flex-col", !compactLayout && "h-full")}>
            <div className={cn("w-full", compactLayout ? "originals-stage" : fillStage ? "flex flex-1" : stickyStage ? "lg:sticky lg:top-20" : "m-auto")}>{stage}</div>
          </div>
        </Card>
        <div data-game-controls className="flex min-h-0 min-w-0 flex-col gap-4 lg:sticky lg:top-20 lg:self-start">{panel}</div>
      </div>
      {below && <div className="mt-4">{below}</div>}
      {mobileBar}
      {mobileBar && <div aria-hidden className="mobile-play-bar-spacer h-[calc(10rem+env(safe-area-inset-bottom))] max-[360px]:h-[calc(11rem+env(safe-area-inset-bottom))]" />}
    </div>
  );
}

/**
 * Thumb-reachable action bar for the casino boards.
 *
 * Board games put the betting surface in the stage and the action button in a
 * side panel. On a phone that meant scrolling down to bet, back up to aim, then
 * down again to play. This bar keeps the current stake and primary action under
 * the player's thumb. Visibility is limited to touch-first phone-sized viewports;
 * desktop mouse/trackpad and tablet-sized layouts remain unchanged.
 */
export function scrollToGameStage() {
  if (typeof document === "undefined") return;
  const stage = document.querySelector<HTMLElement>("[data-game-stage]");
  if (!stage) return;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  stage.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
}

export function MobilePlayBar({
  label,
  value,
  actionLabel,
  onAction,
  disabled = false,
  loading = false,
  secondary,
  result,
}: {
  label: string;
  value: string;
  actionLabel: string;
  onAction: () => void;
  disabled?: boolean;
  loading?: boolean;
  secondary?: React.ReactNode;
  /** Mirror the last result in the existing bar when the game is above the viewport. */
  result?: ResultMessage | null;
}) {
  // CHANGED: the app's mobile tab bar is a 64px fixed strip at z-30 and this bar lives inside
  // a stacking context below it (points-game-environment__content), so a `bottom-0` bar was
  // painted underneath the tabs and swallowed every tap. Sit above the tabs instead.
  return (
    <div className="mobile-play-bar fixed inset-x-0 bottom-[64px] z-40 border-t border-white/10 bg-[#090b12]/95 shadow-[0_-12px_35px_-18px_rgba(0,0,0,0.9)] backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className={cn(
            "min-w-0 flex-1",
            secondary && "max-[360px]:flex max-[360px]:flex-auto max-[360px]:basis-full max-[360px]:items-baseline max-[360px]:justify-between max-[360px]:gap-2",
          )}>
            <div className="truncate text-[11px] font-medium uppercase tracking-wider text-white/55">{label}</div>
            <div className="truncate font-mono text-base font-black tabular-nums text-white max-[360px]:text-xs">{value}</div>
          </div>
          {secondary}
          <Button
            variant="gold"
            size="lg"
            onClick={onAction}
            loading={loading}
            disabled={disabled}
            className={cn(
              "min-w-[8.5rem] max-w-[52vw] shrink-0 px-4",
              secondary && "max-[360px]:min-w-0 max-[360px]:max-w-none max-[360px]:flex-1",
            )}
          >
            {actionLabel}
          </Button>
        </div>
        {result && <ResultSummary result={result} className="mt-2" />}
      </div>
    </div>
  );
}

/** Small secondary action used inside MobilePlayBar. */
export function MobileBarButton({
  children,
  onClick,
  active = false,
  disabled = false,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "min-h-11 shrink-0 rounded-xl border px-3 text-[12px] font-bold transition disabled:opacity-40",
        active
          ? "border-rose-300/60 bg-rose-500/20 text-rose-100"
          : "border-white/12 bg-white/[0.05] text-white/70 hover:bg-white/10 hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

/** Balance line used on every bet panel (real wallet or the pretend demo one). */
export function BalanceLine({ balance, demo, th }: { balance: number | null; demo: boolean; th: boolean }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2">
      <span className="flex items-center gap-1.5 text-[12px] font-medium text-white/45">
        {demo ? <FlaskConical className="h-3.5 w-3.5 text-gold" /> : <Coins className="h-3.5 w-3.5 text-gold" />}
        {demo ? (th ? "ยอดทดลอง" : "Demo balance") : th ? "ยอดพอยต์" : "Balance"}
      </span>
      <span className="font-mono text-sm font-bold tabular-nums text-white">
        {balance === null ? "…" : fmt(balance)}
      </span>
    </div>
  );
}

/** Segmented pill control (risk levels, difficulty, sides...). */
export function Seg<T extends string>({
  value,
  onChange,
  options,
  disabled,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  disabled?: boolean;
}) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-white/[0.07] bg-black/25 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          disabled={disabled}
          onClick={() => {
            sfx.click();
            onChange(o.value);
          }}
          className={cn(
            "rounded-lg px-2 py-1.5 text-xs font-semibold transition",
            value === o.value ? "bg-violet text-white shadow-[0_4px_16px_-6px_#7c5cff]" : "text-white/50 hover:bg-white/[0.06] hover:text-white",
            disabled && "cursor-not-allowed opacity-50",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Recent rounds, same shape for real rows and locally simulated demo rows. */
export function ArcadeHistory({
  rows,
  th,
  detail,
  compact = false,
}: {
  rows: (RoundRow | ArcadeHistoryRow)[];
  th: boolean;
  detail?: (row: RoundRow) => string;
  compact?: boolean;
}) {
  // CHANGED (Round 70): the card used to disappear the moment its list went empty, which made the
  // right-hand column collapse and the whole board reflow mid-play. An empty state keeps the
  // space (and tells a new player what the list is) instead of leaving a hole.
  //
  // CHANGED (Round 73): one fixed 13rem card in every state — the list scrolls inside it, so the
  // page height is identical before the first round and after fifty. The empty state is centred so
  // the box reads as "waiting" instead of as a hole in the layout.
  return (
    <Card className={cn("flex w-full shrink-0 flex-col p-4", compact ? "h-36" : "h-[13rem]")}>
      <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.16em] text-white/40">
        <History className="h-3.5 w-3.5" />
        {th ? "รอบล่าสุด" : "Recent rounds"}
      </div>
      {/* Bounded viewport: the list scrolls in place (~4 rows) instead of
          stretching the page taller with every round played. The card around it
          is fixed-height, so this can simply fill whatever is left. */}
      <div className="scroll-slim mt-3 flex min-h-0 flex-1 flex-col divide-y divide-white/[0.05] overflow-y-auto overscroll-contain pr-1">
        {rows.length === 0 && (
          <p className="m-auto py-4 text-center text-xs leading-5 text-white/30">
            {th ? "ยังไม่มีประวัติ" : "No rounds yet"}
          </p>
        )}
        {rows.slice(0, 8).map((row, i) => {
          const local = "stake" in row;
          const stake = local ? row.stake : Number(row.stake_value);
          const payout = local ? row.payout : Number(row.payout_value);
          const net = local ? row.net : payout - stake;
          const won = local ? net >= 0 : row.won;
          const label = local
            ? row.label
            : detail
              ? detail(row)
              : `${fmt(stake)} → ${fmt(payout)}`;
          const rowKey = local ? row.id : row.created_at;
          return (
            <div key={`${rowKey}-${i}`} className="flex items-center gap-3 py-2 text-sm">
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-[3px]", won ? "bg-emerald-400" : "bg-red-400/70")} />
              <span className="min-w-0 flex-1 truncate text-white/55">{label}</span>
              <span
                className={cn(
                  "font-mono text-xs font-bold tabular-nums",
                  net > 0 ? "text-emerald-300" : net < 0 ? "text-red-300/80" : "text-white/40",
                )}
              >
                {net > 0 ? `+${fmt(net)}` : fmt(net)}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export { ResultBanner, ResultSummary } from "@/components/result-banner";

// CHANGED: Export newIdem helper for arcade RPC idempotency keys.
export function newIdem(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
