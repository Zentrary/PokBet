"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowLeft, Bomb, Gem, ShieldQuestion } from "lucide-react";
import { BalanceLine, GameSoundToggle, MobileBarButton, MobilePlayBar, ResultBanner, scrollToGameStage } from "@/components/arcade-ui";
import { PointGameIdentity } from "@/components/points-game-experience";
import { ConfigWarning } from "@/components/stake-builder";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { PlayModeToggle } from "@/components/play-mode-toggle";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useAuth, useToast } from "@/components/providers";
import { Badge, Button, Card, Skeleton } from "@/components/ui";
import { useDeferredEffect } from "@/lib/use-deferred-effect";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { fmt, uid } from "@/lib/utils";
import { sfx } from "@/lib/sound";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * Card Mines.
 *
 * A 20-tile board hides M mines whose positions are drawn and committed on the server at
 * round start (in a column the player role cannot read — positions only ever come back
 * inside RPC responses after the round settles). Every safe pick raises the multiplier by
 * the fair combinatorial odds discounted by the house edge:
 *   multiplier(k) = (1 − edge) × C(20,k) / C(20−M,k), capped
 * The client mirrors that formula only for display (resume + next-pick preview); every
 * pick, cash-out and payout is settled by `tcg_mines_pick` / `tcg_mines_cashout`.
 *
 * Points only. A round left alive survives a refresh: its picks are read back from the
 * rounds table (safe columns) and play continues where it stopped.
 */

// 5x5, matching `tcg_mines_start`, which seeds 25 tiles and accepts 1..24 mines.
const TILES = 25;

type MinesStart = {
  ok: boolean;
  round_id: string;
  stake_value: number;
  tiles: number;
  mines: number;
  picks: number[];
  status: string;
  multiplier: number;
  next_multiplier: number;
  balance?: number;
  replayed?: boolean;
};

type MinesPick = {
  ok: boolean;
  status: "alive" | "busted" | "cashed";
  picks: number[];
  picks_count: number;
  multiplier: number;
  next_multiplier?: number;
  potential?: number;
  hit_tile?: number;
  mine_positions?: number[] | null;
  payout_points?: number;
  payout_value?: number;
  balance?: number;
  stake_value?: number;
};

type MinesCashout = {
  ok: boolean;
  status: "cashed" | "cancelled";
  refunded?: boolean;
  picks_count: number;
  multiplier: number;
  stake_value: number;
  payout_points: number;
  mine_positions?: number[] | null;
  balance?: number;
};

type Phase = "idle" | "playing" | "busted" | "cashed";

/** Display mirror of the server formula (server stays the source of truth at settle). */
function minesMultiplier(tiles: number, mines: number, k: number, edge: number, cap: number) {
  if (k <= 0) return 1;
  let raw = 1;
  for (let i = 0; i < k; i++) raw *= (tiles - i) / (tiles - mines - i);
  return Math.round(Math.min(cap, (1 - edge / 100) * raw) * 10000) / 10000;
}

export function MinesGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile, loading: authLoading, refresh } = useAuth();
  const { push } = useToast();

  const { config, loading: configLoading, usingDefaults: warnedDefaults } = useGameConfig();
  const { rows: history, reload: reloadHistory } = useRoundHistory("mines", profile?.id ?? null);
  // CHANGED (Round 50): demo mode — mine positions are drawn locally, same multiplier math
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const demoSpend = demoWallet.spend;
  const demoGain = demoWallet.gain;
  const demoBalance = demoWallet.balance;
  const demoMinesRef = useRef<number[]>([]);

  // Enhancement: Win Celebration
  const { state: winState, celebrate: celebrateWin } = useWinCelebration();

  // Enhancement: Fullscreen Particles
  const { trigger: triggerParticles } = useFullscreenParticles();
  const [demoRounds, setDemoRounds] = useState<
    { created_at: string; won: boolean; stake_value: number; payout_value: number; detail: { mines_count: number; picks_count: number } }[]
  >([]);
  const [wallet, setWallet] = useState<number | null>(null);
  const [pointsText, setPointsText] = useState("10");
  const [minesChoice, setMinesChoice] = useState(3);
  const [phase, setPhase] = useState<Phase>("idle");
  const [roundId, setRoundId] = useState<string | null>(null);
  const [stake, setStake] = useState(0);
  const [minesCount, setMinesCount] = useState(3);
  const [picks, setPicks] = useState<number[]>([]);
  const [multiplier, setMultiplier] = useState(1);
  const [nextMultiplier, setNextMultiplier] = useState(1);
  const [positions, setPositions] = useState<number[] | null>(null);
  const [hitTile, setHitTile] = useState<number | null>(null);
  const [payout, setPayout] = useState(0);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<number | null>(null);
  const [resumed, setResumed] = useState(false);
  const operationKey = useRef<string | null>(null);
  const resetTimer = useRef<number | null>(null);

  useDeferredEffect(() => {
    if (!profile) {
      setWallet(null);
      return;
    }
    void supabase
      .from("tcg_wallets")
      .select("balance_points")
      .eq("user_id", profile.id)
      .maybeSingle()
      .then(({ data }) => {
        const balance = (data as { balance_points: number } | null)?.balance_points;
        setWallet(balance === undefined || balance === null ? null : Number(balance));
      });
  }, [profile]);

  // a round left alive from a previous visit is resumable: picks live server-side
  useDeferredEffect(() => {
    if (!profile || demo) return;
    void supabase
      .from("tcg_mines_rounds")
      .select("id,stake_value,mines_count,tiles,picks,edge_percent")
      .eq("user_id", profile.id)
      .eq("status", "alive")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        const d = data as {
          id: string;
          stake_value: number;
          mines_count: number;
          tiles: number;
          picks: number[];
          edge_percent: number;
        };
        setRoundId(d.id);
        setStake(Number(d.stake_value));
        setMinesCount(Number(d.mines_count));
        setPicks(d.picks ?? []);
        setMultiplier(minesMultiplier(d.tiles, d.mines_count, (d.picks ?? []).length, Number(d.edge_percent), config.mines_max_multiplier));
        setNextMultiplier(
          minesMultiplier(d.tiles, d.mines_count, (d.picks ?? []).length + 1, Number(d.edge_percent), config.mines_max_multiplier),
        );
        setPhase("playing");
        setResumed(true);
      });
  }, [profile, demo]);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.mines_max_stake || 10000);
  const tooSmall = points > 0 && points < config.min_points;
  const effectiveBalance = demo ? demoBalance : wallet;
  const tooBig = points > Math.min(maxStake, effectiveBalance ?? maxStake);
  const potential = Math.floor(stake * multiplier);
  const canStart = demo
    ? config.mines_enabled &&
      !configLoading &&
      !busy &&
      phase === "idle" &&
      points >= config.min_points &&
      points <= maxStake &&
      points <= demoBalance
    : Boolean(profile) &&
      config.mines_enabled &&
      !configLoading &&
      !busy &&
      phase === "idle" &&
      points >= config.min_points &&
      points <= maxStake &&
      (wallet === null || points <= wallet);

  const resetBoard = () => {
    setPhase("idle");
    setRoundId(null);
    setPicks([]);
    setMultiplier(1);
    setNextMultiplier(1);
    setPositions(null);
    setHitTile(null);
    setPayout(0);
    setResumed(false);
    demoMinesRef.current = [];
    operationKey.current = null;
  };

  // win or lose, the board resets itself after ~1s (faster rhythm per owner request)
  useEffect(() => {
    if (phase !== "busted" && phase !== "cashed") return;
    resetTimer.current = window.setTimeout(resetBoard, 1000);
    return () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
      resetTimer.current = null;
    };
  }, [phase]);

  const start = async () => {
    if (!canStart) return;
    // CHANGED (Round 50): demo start — positions drawn locally (demo only; real rounds
    // keep their server-committed positions), stake leaves the pretend wallet.
    if (demo) {
      demoSpend(points);
      const pool = Array.from({ length: TILES }, (_, i) => i);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      demoMinesRef.current = pool.slice(0, minesChoice).sort((a, b) => a - b);
      setRoundId("demo");
      setStake(points);
      setMinesCount(minesChoice);
      setPicks([]);
      setMultiplier(1);
      setNextMultiplier(minesMultiplier(TILES, minesChoice, 1, Number(config.mines_edge_percent || 3), config.mines_max_multiplier));
      setPositions(null);
      setHitTile(null);
      setPayout(0);
      setResumed(false);
      setPhase("playing");
      sfx.bet();
      return;
    }
    setBusy(true);
    const idem = operationKey.current ?? uid();
    operationKey.current = idem;
    const { data, error } = await supabase.rpc("tcg_mines_start", {
      p_points: points,
      p_mines: minesChoice,
      p_idem: idem,
      p_legal_confirmed: true,
    });
    setBusy(false);
    if (error) {
      operationKey.current = null;
      const m = error.message;
      if (m.includes("AGE_RESTRICTED")) push(th ? "ต้องยืนยันอายุ 18+ ก่อนเล่น" : "Confirm you are 18+ first", "error");
      else if (m.includes("INSUFFICIENT_POINTS")) push(th ? "พอยต์ไม่พอ" : "Not enough points", "error");
      else if (m.includes("POINTS_BELOW_MIN")) push(th ? `ขั้นต่ำ ${config.min_points} พอยต์` : `Minimum ${config.min_points} points`, "error");
      else if (m.includes("STAKE_ABOVE_MAX")) push(th ? "เดิมพันเกินเพดาน" : "Stake above the limit", "error");
      else if (m.includes("DAILY_LIMIT_REACHED")) push(th ? "ถึงเพดานรอบต่อวันแล้ว" : "Daily round limit reached", "error");
      else if (m.includes("GAME_DISABLED")) push(th ? "เกมปิดชั่วคราว" : "Game is disabled", "error");
      else push(th ? "เริ่มรอบไม่สำเร็จ กรุณาลองใหม่" : "The round could not start", "error");
      return;
    }
    const payload = data as MinesStart;
    operationKey.current = null;
    setRoundId(payload.round_id);
    setStake(Number(payload.stake_value));
    setMinesCount(Number(payload.mines));
    setPicks(payload.picks ?? []);
    setMultiplier(Number(payload.multiplier) || 1);
    setNextMultiplier(Number(payload.next_multiplier) || 1);
    setPositions(null);
    setHitTile(null);
    setPayout(0);
    setResumed(Boolean(payload.replayed));
    setPhase("playing");
    if (typeof payload.balance === "number") setWallet(payload.balance);
    else setWallet((w) => (w === null ? w : w - points));
    sfx.bet();
  };

  const pick = async (tile: number) => {
    if (phase !== "playing" || !roundId || picking !== null || picks.includes(tile)) return;
    // CHANGED (Round 50): demo pick resolves against the locally drawn positions
    if (demo) {
      const edgeNow = Number(config.mines_edge_percent || 3);
      if (demoMinesRef.current.includes(tile)) {
        setPositions([...demoMinesRef.current]);
        setHitTile(tile);
        setPhase("busted");
        sfx.boom();
        setDemoRounds((rows) =>
          [
            {
              created_at: new Date().toISOString(),
              won: false,
              stake_value: stake,
              payout_value: 0,
              detail: { mines_count: minesCount, picks_count: picks.length },
            },
            ...rows,
          ].slice(0, 8),
        );
        return;
      }
      const nextPicks = [...picks, tile];
      const mult = minesMultiplier(TILES, minesCount, nextPicks.length, edgeNow, config.mines_max_multiplier);
      setPicks(nextPicks);
      setMultiplier(mult);
      if (nextPicks.length >= TILES - minesCount) {
        // board cleared — the server cashes this automatically; mirror it
        const pay = Math.floor(stake * mult);
        setPositions([...demoMinesRef.current]);
        setPayout(pay);
        demoGain(pay);
        setPhase("cashed");
        sfx.cashout();
        setDemoRounds((rows) =>
          [
            {
              created_at: new Date().toISOString(),
              won: true,
              stake_value: stake,
              payout_value: pay,
              detail: { mines_count: minesCount, picks_count: nextPicks.length },
            },
            ...rows,
          ].slice(0, 8),
        );
      } else {
        sfx.pop(nextPicks.length);
        setNextMultiplier(minesMultiplier(TILES, minesCount, nextPicks.length + 1, edgeNow, config.mines_max_multiplier));
      }
      return;
    }
    setPicking(tile);
    const { data, error } = await supabase.rpc("tcg_mines_pick", { p_round_id: roundId, p_tile: tile });
    setPicking(null);
    if (error) {
      push(th ? "เปิดช่องไม่สำเร็จ ลองอีกครั้ง" : "Could not reveal that tile, try again", "error");
      sfx.error();
      return;
    }
    const payload = data as MinesPick;
    setPicks(payload.picks ?? []);
    setMultiplier(Number(payload.multiplier) || 1);
    if (payload.status === "busted") {
      setPositions(payload.mine_positions ?? []);
      setHitTile(payload.hit_tile ?? tile);
      setPhase("busted");
      sfx.boom();
      void reloadHistory();
      return;
    }
    if (payload.status === "cashed") {
      setPositions(payload.mine_positions ?? []);
      setPayout(Number(payload.payout_points) || 0);
      setPhase("cashed");
      sfx.cashout();
      if (typeof payload.balance === "number") setWallet(payload.balance);
      void reloadHistory();
      void refresh();
      return;
    }
    setNextMultiplier(Number(payload.next_multiplier) || 1);
    sfx.pop((payload.picks ?? []).length);
  };

  const cashOut = async () => {
    if (phase !== "playing" || !roundId || busy) return;
    // CHANGED (Round 50): demo cash-out — 0 picks refunds in full, like the server
    if (demo) {
      if (picks.length === 0) {
        demoGain(stake);
        push(th ? `ยกเลิกรอบ คืน ${fmt(stake)} พอยต์` : `Round cancelled, ${fmt(stake)} pts refunded`, "success");
        resetBoard();
        return;
      }
      const pay = Math.floor(stake * multiplier);
      setPositions([...demoMinesRef.current]);
      setPayout(pay);
      demoGain(pay);
      setPhase("cashed");
      sfx.cashout();
      setDemoRounds((rows) =>
        [
          {
            created_at: new Date().toISOString(),
            won: true,
            stake_value: stake,
            payout_value: pay,
            detail: { mines_count: minesCount, picks_count: picks.length },
          },
          ...rows,
        ].slice(0, 8),
      );
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("tcg_mines_cashout", { p_round_id: roundId });
    setBusy(false);
    if (error) {
      push(th ? "ถอนไม่สำเร็จ กรุณาลองใหม่" : "Cash-out failed, try again", "error");
      return;
    }
    const payload = data as MinesCashout;
    if (payload.status === "cancelled") {
      push(th ? `ยกเลิกรอบ คืน ${fmt(payload.payout_points)} พอยต์` : `Round cancelled, ${fmt(payload.payout_points)} pts refunded`, "success");
      if (typeof payload.balance === "number") setWallet(payload.balance);
      resetBoard();
      return;
    }
    setPositions(payload.mine_positions ?? []);
    setPayout(Number(payload.payout_points) || 0);
    setMultiplier(Number(payload.multiplier) || 1);
    setPhase("cashed");
    sfx.cashout();
    if (typeof payload.balance === "number") setWallet(payload.balance);
    void reloadHistory();
    void refresh();

    // Enhancement: RTP tracking
    const payout = Number(payload.payout_points) || 0;
    rtpEngine.recordRound("mines", stake, payout, demo);

    // Enhancement: Win celebration for big wins
    const payoutMultiplier = stake > 0 ? payout / stake : 1;
    if (payoutMultiplier >= 5) {
      celebrateWin({
        tier: payoutMultiplier >= 100 ? "jackpot" : payoutMultiplier >= 20 ? "huge" : payoutMultiplier >= 10 ? "big" : "medium",
        multiplier: payoutMultiplier,
        payout,
        stake,
        gameId: "mines",
        onComplete: () => {},
      });
      triggerParticles("bigWin", window.innerWidth / 2, window.innerHeight / 2);
    }
  };

  if (authLoading || configLoading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-4">
        <PointGameIdentity />
        <Skeleton className="mt-2 h-9 w-48" />
        <Skeleton className="mt-6 h-[26rem]" />
      </div>
    );
  }

  const safeTotal = TILES - minesCount;
  const ended = phase === "busted" || phase === "cashed";
  const resultMessage = ended ? {
    won: phase === "cashed",
    text: phase === "busted" ? (th ? "โดนระเบิด!" : "Mine!") : `${th ? "ถอนสำเร็จ" : "Cashed out"} +${fmt(payout)} ${th ? "พอยต์" : "pts"}`,
    sub: phase === "busted"
      ? `${th ? "เสียเดิมพัน" : "Stake lost"} ${fmt(stake)} ${th ? "พอยต์" : "pts"}${picks.length > 0 ? ` · ${th ? "เปิดรอดมา" : "Survived"} ${picks.length} ${th ? "ช่อง" : "tiles"}` : ""}`
      : `${fmt(stake)} × ${multiplier.toFixed(2)} · ${th ? "เปิด" : "Revealed"} ${picks.length}/${safeTotal}`,
  } : null;

  return (
    <div className="relative mx-auto w-full max-w-6xl px-3 py-4 sm:px-4">
      <ConfigWarning show={warnedDefaults} th={th} />
      <div className="pointer-events-none absolute inset-0 table-grid opacity-40" aria-hidden />

      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/games"
            aria-label={th ? "กลับหน้าศูนย์รวมเกม" : "Back to games"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/55 transition hover:border-white/20 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <PointGameIdentity />
            <h1 className="truncate font-display text-xl font-extrabold sm:text-2xl">
              {th ? "กับระเบิดการ์ด" : "Card mines"}
            </h1>
            <p className="hidden truncate text-[12px] text-white/55 sm:block">
              {th ? "เปิดการ์ดหลบระเบิด · ถอนได้ทุกเมื่อ" : "Reveal cards, dodge the mines, cash out any time"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {effectiveBalance !== null && (
            <span className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-[12px] tabular-nums text-white/55">
              {th ? "มี" : "have"} <span className="font-bold text-gold">{fmt(effectiveBalance)}</span>
            </span>
          )}
          <Badge className={config.mines_enabled ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-300" : "text-white/50"}>
            <span className={`h-1.5 w-1.5 rounded-[3px] ${config.mines_enabled ? "bg-emerald-400" : "bg-white/35"}`} />
            {config.mines_enabled ? (th ? "เปิดเล่น" : "LIVE") : th ? "ปิดชั่วคราว" : "PAUSED"}
          </Badge>
          <GameSoundToggle />
        </div>
      </div>

      <PlayModeToggle th={th} />

      <div className="relative mt-5 grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* ── the stage (first on mobile, left-hand side on desktop) ──── */}
        <Card data-game-stage data-mines-state={phase} className="points-game-frame mines-stage relative overflow-hidden p-0">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: "linear-gradient(to bottom, rgba(32,20,29,0.48) 0%, rgba(23,17,25,0.64) 45%, rgba(14,17,22,0.84) 100%)",
            }}
          />
          <div
            className="pointer-events-none absolute inset-0 opacity-60"
            style={{
              background:
                phase === "busted"
                  ? "radial-gradient(circle at 50% 60%, #ef44442b, transparent 65%)"
                  : "radial-gradient(circle at 50% 60%, #f472b61c, transparent 65%)",
            }}
          />
          <div className="relative border-b border-white/[0.07] px-4 py-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">
                  {th ? "ตัวคูณตอนนี้" : "Current multiplier"}
                </div>
                <div
                  className={`font-display text-4xl font-black tabular-nums leading-none ${
                    phase === "busted" ? "text-red-400" : phase === "cashed" ? "text-emerald-300" : "text-pink-300"
                  }`}
                  style={
                    phase === "playing"
                      ? { textShadow: "0 0 26px rgba(244,114,182,0.45)" }
                      : phase === "cashed"
                        ? { textShadow: "0 0 26px rgba(52,211,153,0.4)" }
                        : undefined
                  }
                >
                  ×{multiplier.toFixed(2)}
                </div>
              </div>
              <div className="text-right text-[11px] leading-4 text-white/55">
                <div>
                  {th ? "เปิดแล้ว" : "Revealed"} <span className="font-bold tabular-nums text-white/80">{picks.length}/{safeTotal}</span>
                  {" · "}
                  <Bomb className="inline h-3 w-3 text-red-300/80" /> <span className="tabular-nums">{minesCount}</span>
                </div>
                {phase === "playing" && (
                  <div>
                    {th ? "เปิดอีกช่อง" : "Next tile"} <span className="font-bold tabular-nums text-pink-200">×{nextMultiplier.toFixed(2)}</span>
                    {" · "}
                    {th ? "ถอนตอนนี้" : "Cash out"} <span className="font-bold tabular-nums text-emerald-300">{fmt(potential)}</span>
                  </div>
                )}
                {resumed && phase === "playing" && (
                  <div className="text-cyan/80">{th ? "มีรอบค้าง — เล่นต่อได้" : "Unfinished round — continue"}</div>
                )}
              </div>
            </div>
            {/* CHANGED (Round 49): one segment per safe tile — the run-up is countable */}
            <div className="mt-2.5 flex gap-[3px]" aria-hidden>
              {Array.from({ length: Math.max(1, safeTotal) }).map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                    i < picks.length
                      ? "bg-gradient-to-r from-emerald-400 to-cyan shadow-[0_0_6px_rgba(52,211,153,0.55)]"
                      : "bg-white/10"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="relative p-3 sm:p-5">
            <div className="mines-board-shell">
              <div className="mines-board-meta" aria-hidden="true">
                <span><i />{th ? "สนามผลึก" : "CRYSTAL FIELD"}</span>
                <span>5 × 5 <b>{String(minesCount).padStart(2, "0")} {th ? "ระเบิด" : "MINES"}</b></span>
              </div>
            {/* CHANGED (Round 47): cap the board width — uncapped, the five aspect-square
                columns stretched with the desktop layout and pushed the board off-screen. */}
            <div className="mines-grid mx-auto grid w-full max-w-[26rem] grid-cols-5 gap-1.5 sm:max-w-[31rem] sm:gap-2.5" data-picks-count={picks.length}>
              {Array.from({ length: TILES }).map((_, tile) => {
                const isPicked = picks.includes(tile);
                const isMine = positions !== null && positions.includes(tile);
                const isHit = hitTile === tile;
                const revealed = ended && positions !== null;
                const tileState = isHit
                  ? "hit"
                  : isMine && revealed
                    ? "mine"
                    : isPicked
                      ? "safe"
                      : revealed
                        ? "spent"
                        : phase === "playing"
                          ? "covered"
                          : "sealed";
                const tileStateLabel = {
                  hit: th ? "โดนระเบิด" : "Mine hit",
                  mine: th ? "ระเบิด" : "Mine revealed",
                  safe: th ? "ปลอดภัย" : "Safe gem",
                  spent: th ? "ช่องที่ไม่ได้เลือก" : "Unpicked tile",
                  covered: th ? "ยังไม่เปิด" : "Unopened tile",
                  sealed: th ? "ช่องปิด" : "Sealed tile",
                }[tileState];
                return (
                  <Fragment key={tile}>
                    <button
                      type="button"
                      disabled={phase !== "playing" || picking !== null || isPicked}
                      onClick={() => void pick(tile)}
                      aria-label={`${th ? "ช่อง" : "Tile"} ${tile + 1} · ${tileStateLabel}`}
                      data-tile-state={tileState}
                      className={`mine-tile relative flex aspect-square items-center justify-center rounded-xl border shadow-[0_10px_24px_-12px_rgba(0,0,0,0.9)] transition ${
                        isHit
                          ? "crash-bust border-red-500 bg-red-500/25"
                          : isPicked
                            ? "border-emerald-400/50 bg-emerald-400/[0.12]"
                            : isMine && revealed
                              ? "border-red-400/30 bg-red-500/[0.07]"
                              : revealed
                                ? "border-white/[0.06] bg-white/[0.02] opacity-50"
                                : phase === "playing"
                                  ? "border-white/12 bg-gradient-to-br from-violet/25 via-white/[0.04] to-cyan/15 hover:-translate-y-0.5 hover:border-pink-300/60 hover:from-violet/35 hover:to-cyan/25 hover:shadow-[0_14px_28px_-12px_rgba(244,114,182,0.5)] active:scale-95"
                                  : "border-white/[0.08] bg-gradient-to-br from-violet/15 to-cyan/10 opacity-60"
                      }`}
                    >
                      {isPicked ? (
                        <span className="mines-tile-safe-reveal slot-pop flex flex-col items-center">
                          <Gem className="mines-tile-gem h-6 w-6 text-emerald-300" />
                          <span className="mt-0.5 text-[9px] font-bold tabular-nums text-emerald-200/80">
                            {String(picks.indexOf(tile) + 1).padStart(2, "0")}
                          </span>
                        </span>
                      ) : isMine && revealed ? (
                        <Bomb className={`mines-tile-bomb h-6 w-6 ${isHit ? "text-red-200" : "text-red-300/65"}`} />
                      ) : revealed ? (
                        <Gem className="mines-tile-spent h-4 w-4 text-white/25" />
                      ) : (
                        <span className="mines-tile-seal" aria-hidden="true">
                          <Gem className="h-5 w-5" />
                        </span>
                      )}
                      {picking === tile && (
                        <span className="absolute inset-0 animate-pulse rounded-lg bg-white/10" aria-hidden />
                      )}
                    </button>
                  </Fragment>
                );
              })}
            </div>
            </div>

            {/* CHANGED (Round 48): next-tile ladder — the multiplier (and payout) of every
                upcoming safe tile, like the reference sites show under the board */}
            {(phase === "idle" || phase === "playing") &&
              (() => {
                const lMines = phase === "idle" ? minesChoice : minesCount;
                const lPicks = phase === "idle" ? 0 : picks.length;
                const lStake = phase === "idle" ? points : stake;
                const safe = TILES - lMines;
                const count = Math.max(0, Math.min(8, safe - lPicks));
                if (count === 0) return null;
                return (
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                      <span>{th ? "ตัวคูณช่องถัดไป" : "Next tiles"}</span>
                      <span>
                        {th ? "ระเบิด" : "Mines"} {lMines} · {th ? "ปลอดภัย" : "Safe"} {safe}
                      </span>
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {Array.from({ length: count }).map((_, i) => {
                        const k = lPicks + i + 1;
                        const m = minesMultiplier(TILES, lMines, k, Number(config.mines_edge_percent || 3), config.mines_max_multiplier);
                        const first = i === 0 && phase === "playing";
                        return (
                          <div
                            key={k}
                            className={`min-w-[4.6rem] shrink-0 rounded-lg border px-2 py-1.5 text-center ${
                              first ? "border-pink-300/50 bg-pink-400/15" : "border-white/[0.08] bg-black/30"
                            }`}
                          >
                            <div className="text-[10px] uppercase tracking-wider text-white/40">
                              {th ? "ช่อง" : "Tile"} {k}
                            </div>
                            <div className={`font-display text-[13px] font-extrabold tabular-nums ${first ? "text-pink-200" : "text-white/80"}`}>
                              ×{m.toFixed(2)}
                            </div>
                            {lStake > 0 && <div className="text-[10px] tabular-nums text-emerald-300/80">{fmt(Math.floor(lStake * m))}</div>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

            {phase === "idle" && (
              <p className="mt-3 text-center text-[12px] text-white/55">
                {th ? "เลือกเดิมพันและจำนวนระเบิด" : "Pick a stake and mine count"}
              </p>
            )}
            {ended && (
              <div className="mt-3 text-center">
                <ResultBanner won={resultMessage?.won ?? null} text={resultMessage?.text ?? ""} sub={resultMessage?.sub} className="mb-0" />
                <div className="mx-auto mt-3 w-44">
                  <div className="h-1 overflow-hidden rounded-full bg-white/10">
                    <div className={`reset-drain h-full ${phase === "busted" ? "bg-red-400/70" : "bg-emerald-400/70"}`} />
                  </div>
                  <p className="mt-1.5 text-[11px] text-white/70">{th ? "เริ่มรอบใหม่ได้ในอีกครู่…" : "New round in a moment…"}</p>
                </div>
              </div>
            )}
          </div>
        </Card>

        {/* ── bet panel (right rail on desktop, below the stage on mobile) ── */}
        <div className="flex flex-col gap-3">
          <Card className="p-3">
            <BalanceLine balance={effectiveBalance} demo={demo} th={th} />
            <div className="mt-2.5">
            {/* CHANGED (Round 49): BC-style amount control (field + ½/2× + presets)
                replaces the old +100…/−100… chip rows; same pointsText state underneath */}
            <StakeAmountInput
              label={th ? "เดิมพัน (พอยต์)" : "Stake (points)"}
              value={pointsText}
              onChange={setPointsText}
              disabled={phase !== "idle" || busy}
              th={th}
              accent="#f472b6"
              min={config.min_points}
              max={Math.min(maxStake, effectiveBalance ?? maxStake)}
            />
            </div>

            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-white/55">{th ? "จำนวนระเบิด" : "Mines"}</span>
                <span className="font-mono font-bold tabular-nums text-pink-200">{phase === "playing" || ended ? minesCount : minesChoice}</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[1, 3, 5, 10].map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={phase !== "idle" || busy}
                    aria-pressed={minesChoice === m}
                    onClick={() => setMinesChoice(m)}
                    className={`h-8 rounded-lg border text-[12px] font-bold tabular-nums transition disabled:opacity-40 ${
                      minesChoice === m && phase === "idle"
                        ? "border-pink-300/60 bg-pink-400/15 text-pink-200"
                        : "border-white/10 bg-white/[0.03] text-white/55 hover:border-pink-300/40 hover:text-pink-200"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={1}
                max={15}
                value={phase === "idle" ? minesChoice : minesCount}
                disabled={phase !== "idle" || busy}
                onChange={(e) => setMinesChoice(Number(e.target.value))}
                aria-label={th ? "ปรับจำนวนระเบิด" : "Adjust mine count"}
                className="mt-2 w-full accent-pink-400 disabled:opacity-40"
              />
              <p className="mt-1 text-[10px] leading-3 text-white/55">
                {th
                  ? "ระเบิดเยอะ = ตัวคูณโตเร็ว แต่พลาดง่าย"
                  : "More mines, bigger multiplier, easier to bust"}
              </p>
            </div>

            {/* CHANGED (Round 48): safe tiles remaining, mirroring the reference panel */}
            <div className="mt-3 flex items-center justify-between rounded-lg border border-white/[0.07] bg-black/25 px-2.5 py-2">
              <span className="flex items-center gap-1.5 text-[11px] text-white/55">
                <Gem className="h-3.5 w-3.5 text-emerald-300/80" /> {th ? "ช่องปลอดภัยที่เหลือ" : "Safe tiles left"}
              </span>
              <span className="font-mono text-xs font-bold tabular-nums text-emerald-300">
                {TILES - (phase === "idle" ? minesChoice : minesCount) - picks.length}
              </span>
            </div>

            {(tooSmall || tooBig) && (
              <p className="mt-1.5 text-[11px] text-amber-200/80">
                {tooSmall
                  ? th ? `ขั้นต่ำ ${config.min_points} พอยต์` : `Minimum ${config.min_points} points`
                  : th ? `สูงสุด ${fmt(Math.min(maxStake, wallet ?? maxStake))}` : `Maximum ${fmt(Math.min(maxStake, wallet ?? maxStake))}`}
              </p>
            )}
            {phase === "playing" ? (
              <div className="mt-2 flex flex-col gap-1.5">
                <Button className="w-full" variant="gold" size="lg" loading={busy} disabled={picks.length === 0} onClick={() => void cashOut()}>
                  {th ? "ถอน" : "Cash out"} <span className="font-mono">{fmt(potential)}</span>
                </Button>
                {picks.length === 0 && (
                  <Button className="w-full" variant="ghost" size="sm" loading={busy} onClick={() => void cashOut()}>
                    {th ? "ยกเลิกรอบ (คืนเงินเต็ม)" : "Cancel round (full refund)"}
                  </Button>
                )}
              </div>
            ) : (
              <Button className="mt-2 w-full" variant="primary" size="lg" loading={busy} disabled={!canStart} onClick={() => void start()}>
                <Bomb className="h-4 w-4" /> {th ? "เริ่มรอบ" : "Start round"}
              </Button>
            )}
            {!profile && !demo && (
              <Link
                href="/login"
                className="mt-2 flex h-10 items-center justify-center rounded-[10px] border border-white/12 text-xs font-semibold text-white/70 transition hover:bg-white/5"
              >
                {th ? "เข้าสู่ระบบเพื่อเล่น" : "Sign in to play"}
              </Link>
            )}
            {!demo && profile && wallet !== null && wallet < config.min_points && (
              <div className="mt-2 rounded-lg border border-amber-300/20 bg-amber-300/[0.05] p-2 text-[11px] leading-4 text-amber-100/75">
                {th ? "พอยต์ไม่พอ — ขายการ์ดในคลังได้" : "Not enough points — sell cards from your vault"}
                <Link href="/account/vault" className="ml-1 font-semibold underline underline-offset-2">
                  {th ? "ไปขายการ์ด" : "Sell cards"}
                </Link>
              </div>
            )}
          </Card>

          <Card className="p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">
                {th ? "รอบล่าสุด" : "Recent rounds"}
              </span>
              <span className="text-[11px] text-white/55">{(demo ? demoRounds : history).length}</span>
            </div>
            {(demo ? demoRounds : history).length === 0 ? (
              <p className="mt-3 text-center text-[12px] text-white/55">{th ? "ยังไม่มีประวัติ" : "No rounds yet"}</p>
            ) : (
              <div className="scroll-slim mt-2 max-h-40 space-y-1 overflow-y-auto overscroll-contain pr-0.5">
                {(demo ? demoRounds : history).map((row, index) => {
                  const mines = Number(row.detail?.mines_count ?? 0);
                  const picked = Number(row.detail?.picks_count ?? 0);
                  return (
                    <div
                      key={`${row.created_at}-${index}`}
                      className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-black/20 px-2.5 py-1.5 text-[11px] tabular-nums"
                    >
                      <span className="flex items-center gap-1.5">
                        <span className={`h-1.5 w-1.5 rounded-[3px] ${row.won ? "bg-emerald-400" : "bg-red-400/70"}`} />
                        <span className="text-white/55">
                          {mines} {th ? "ระเบิด" : "mines"} · {picked} {th ? "ช่อง" : "tiles"}
                        </span>
                      </span>
                      <span className={row.won ? "font-bold text-emerald-300" : "text-red-300/70"}>
                        {row.won ? `+${fmt(row.payout_value - row.stake_value)}` : `-${fmt(row.stake_value)}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <p className="flex items-center gap-1.5 text-[11px] leading-4 text-white/55">
            <ShieldQuestion className="h-3 w-3 shrink-0" />
            {th ? "เล่นได้เฉพาะผู้มีอายุ 18 ปีขึ้นไป" : "18+ only"}
          </p>
        </div>
      </div>
      <MobilePlayBar
        result={resultMessage}
        label={phase === "playing" ? (th ? "ถอนได้ตอนนี้" : "Cash-out value") : th ? "เดิมพัน" : "Stake"}
        value={phase === "playing" ? `${fmt(potential)} · ×${multiplier.toFixed(2)}` : `${fmt(points)} ${th ? "พอยต์" : "pts"}`}
        actionLabel={phase === "playing"
          ? picks.length === 0 ? (th ? "ยกเลิกรอบ · คืนเงิน" : "Cancel · full refund") : th ? "ถอน" : "Cash out"
          : th ? "เริ่มรอบ" : "Start round"}
        onAction={() => void (phase === "playing" ? cashOut() : start())}
        disabled={busy || (phase !== "playing" && !canStart)}
        loading={busy}
        secondary={phase === "playing" ? (
          <MobileBarButton label={th ? "ไปยังกระดานกับระเบิด" : "Go to the mine board"} onClick={scrollToGameStage}>
            {th ? "กระดาน" : "Board"}
          </MobileBarButton>
        ) : null}
      />
      <div aria-hidden className="mobile-play-bar-spacer h-[calc(10rem+env(safe-area-inset-bottom))] max-[360px]:h-[calc(11rem+env(safe-area-inset-bottom))]" />
    </div>
  );
}
