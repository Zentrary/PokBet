"use client";

/**
 * Enhanced Game Framework
 *
 * Unified base class for all games with shared features:
 * - Sound management
 * - Animation system
 * - State management
 * - Provably fair integration
 * - RTP stats reporting
 * - Demo/real wallet handling
 * - Mobile optimizations
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth, useToast } from "@/components/providers";
import { useI18n } from "@/lib/i18n";
import { useGameConfig, useRoundHistory, type HistoryGame } from "@/lib/use-game-config";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { sfx, setSoundEnabled } from "@/lib/sound";
import { fmt, uid } from "@/lib/utils";
import { rtpEngine } from "@/lib/rtp-stats";
import {
  sha256Hex,
  generateSeed,
  generateClientSeed,
  ClientSeedManager,
  verifyRound,
  CrashResult,
  MinesResult,
  DiceResult,
  PlinkoResult,
  WheelResult,
  SlotResult,
} from "@/lib/provably-fair";
import type { VerificationResult } from "@/lib/provably-fair";

/** Parameters sent to a game's Supabase RPC function. */
export type RpcParams = Record<string, unknown>;

/** Untyped JSON payload returned by a game's Supabase RPC function. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPC rows are dynamic JSON keyed per game.
export type RpcPayload = Record<string, any>;

/** Narrow an unknown catch binding to a displayable message. */
function errMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export type GamePhase = "idle" | "loading" | "ready" | "playing" | "winning" | "losing" | "settled" | "error";

export interface GameConfig {
  gameId: string;
  gameName: string;
  category: "slots" | "points" | "cards" | "tables" | "arcade";
  minStake: number;
  maxStake: number;
  houseEdgePercent: number;
  rtpTarget: number;
  features: GameFeature[];
}

export type GameFeature =
  | "provably-fair"
  | "auto-play"
  | "turbo-mode"
  | "bonus-buy"
  | "progressive-jackpot"
  | "multiplayer"
  | "tournament"
  | "leaderboard"
  | "chat"
  | "replay"
  | "statistics"
  | "sound"
  | "haptics"
  | "gestures";

export interface GameState<T = unknown> {
  phase: GamePhase;
  stake: number;
  balance: number | null;
  demoBalance: number;
  isDemo: boolean;
  canPlay: boolean;
  busy: boolean;
  lastResult: T | null;
  history: GameRound[];
  sessionStats: SessionStats;
  settings: GameSettings;
  error: string | null;
}

export interface GameRound {
  id: string;
  timestamp: number;
  stake: number;
  payout: number;
  won: boolean;
  multiplier: number;
  detail: Record<string, unknown> | null;
  isDemo: boolean;
  verified?: boolean;
  serverSeed?: string;
  clientSeed?: string;
  nonce?: number;
}

export interface SessionStats {
  rounds: number;
  wagered: number;
  won: number;
  net: number;
  rtp: number;
  biggestWin: { multiplier: number; payout: number; timestamp: number } | null;
  biggestLoss: { stake: number; timestamp: number } | null;
  currentStreak: { type: "win" | "loss"; count: number };
  longestWinStreak: number;
  longestLossStreak: number;
}

export interface GameSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  turboMode: boolean;
  autoPlay: boolean;
  autoPlayCount: number;
  autoPlayStopOnWin: boolean;
  autoPlayStopOnLoss: boolean;
  autoPlayStopOnBonus: boolean;
  graphicsQuality: "low" | "medium" | "high";
  reducedMotion: boolean;
  hapticsEnabled: boolean;
  showRTP: boolean;
  showProvablyFair: boolean;
  language: "th" | "en";
}

export interface ProvablyFairState {
  serverSeedCommitment: string | null;
  serverSeed: string | null;
  clientSeed: string;
  nonce: number;
  roundHash: string | null;
  verified: boolean;
  verifying: boolean;
}

export interface UseGameOptions<T = unknown> {
  gameId: string;
  gameConfig: GameConfig;
  initialStake?: number;
  onRoundStart?: (stake: number) => void;
  onRoundEnd?: (result: T, round: GameRound) => void;
  onError?: (error: string) => void;
  onBalanceChange?: (balance: number) => void;
  customRpcStart?: (params: RpcParams) => Promise<RpcPayload>;
  customRpcAction?: (params: RpcParams) => Promise<RpcPayload>;
  customRpcCashout?: (params: RpcParams) => Promise<RpcPayload>;
  generateResult?: (serverSeed: string, clientSeed: string, nonce: number) => T;
  verifyResult?: (result: T, serverSeed: string, clientSeed: string, nonce: number) => boolean;
}

export interface UseGameReturn<T = unknown> {
  state: GameState<T>;
  pfState: ProvablyFairState;
  actions: GameActions<T>;
  settings: GameSettings;
  updateSettings: (settings: Partial<GameSettings>) => void;
  resetSession: () => void;
}

export interface GameActions<T = unknown> {
  startRound: (stake?: number) => Promise<void>;
  performAction: (action: RpcParams) => Promise<void>;
  cashOut: () => Promise<void>;
  setStake: (stake: number) => void;
  toggleDemo: () => void;
  toggleAutoPlay: () => void;
  stopAutoPlay: () => void;
  toggleTurbo: () => void;
  toggleSound: () => void;
  toggleMusic: () => void;
  rotateClientSeed: () => void;
  verifyLastRound: () => Promise<void>;
  loadHistory: () => Promise<void>;
}

/**
 * Default session stats
 */
const defaultSessionStats: SessionStats = {
  rounds: 0,
  wagered: 0,
  won: 0,
  net: 0,
  rtp: 0,
  biggestWin: null,
  biggestLoss: null,
  currentStreak: { type: "win", count: 0 },
  longestWinStreak: 0,
  longestLossStreak: 0,
};

/**
 * Default game settings
 */
const defaultGameSettings: GameSettings = {
  soundEnabled: true,
  musicEnabled: false,
  turboMode: false,
  autoPlay: false,
  autoPlayCount: 10,
  autoPlayStopOnWin: false,
  autoPlayStopOnLoss: false,
  autoPlayStopOnBonus: true,
  graphicsQuality: "high",
  reducedMotion: false,
  hapticsEnabled: true,
  showRTP: true,
  showProvablyFair: true,
  language: "en",
};

/**
 * Load settings from localStorage
 */
function loadGameSettings(gameId: string): GameSettings {
  if (typeof window === "undefined") return defaultGameSettings;
  try {
    const stored = localStorage.getItem(`game_settings_${gameId}`);
    if (stored) {
      return { ...defaultGameSettings, ...JSON.parse(stored) };
    }
  } catch {
    // Ignore parse errors
  }
  return defaultGameSettings;
}

/**
 * Save settings to localStorage
 */
function saveGameSettings(gameId: string, settings: GameSettings): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`game_settings_${gameId}`, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Load session stats from localStorage
 */
function loadSessionStats(gameId: string): SessionStats {
  if (typeof window === "undefined") return defaultSessionStats;
  try {
    const stored = localStorage.getItem(`session_stats_${gameId}`);
    if (stored) {
      return { ...defaultSessionStats, ...JSON.parse(stored) };
    }
  } catch {
    // Ignore parse errors
  }
  return defaultSessionStats;
}

/**
 * Save session stats to localStorage
 */
function saveSessionStats(gameId: string, stats: SessionStats): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`session_stats_${gameId}`, JSON.stringify(stats));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Main game hook - provides unified game logic
 */
export function useGame<T = unknown>(options: UseGameOptions<T>): UseGameReturn<T> {
  const {
    gameId,
    gameConfig,
    initialStake = gameConfig.minStake,
    onRoundStart,
    onRoundEnd,
    onError,
    onBalanceChange,
    customRpcStart,
    customRpcAction,
    customRpcCashout,
    generateResult,
    verifyResult,
  } = options;

  const { lang } = useI18n();
  const th = lang === "th";
  const { profile, refresh: refreshAuth } = useAuth();
  const { push } = useToast();
  const { config: siteConfig, loading: configLoading } = useGameConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { rows: history, reload: reloadHistory } = useRoundHistory(gameId as HistoryGame, profile?.id ?? null);

  // Refs for async operations
  const operationKey = useRef<string | null>(null);
  const autoPlayRef = useRef(false);
  const autoPlayCountRef = useRef(0);
  const autoPlayStopRef = useRef(false);
  const roundRef = useRef<{ id: string; stake: number } | null>(null);
  const lockedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  // Provably fair state
  const pfManagerRef = useRef<ClientSeedManager | null>(null);
  const [pfState, setPfState] = useState<ProvablyFairState>({
    serverSeedCommitment: null,
    serverSeed: null,
    clientSeed: generateClientSeed(),
    nonce: 0,
    roundHash: null,
    verified: false,
    verifying: false,
  });

  // Game state
  const [state, setState] = useState<GameState<T>>({
    phase: "loading",
    stake: initialStake,
    balance: null,
    demoBalance: demoWallet.balance,
    isDemo: demo,
    canPlay: false,
    busy: false,
    lastResult: null,
    history: [],
    sessionStats: loadSessionStats(gameId),
    settings: loadGameSettings(gameId),
    error: null,
  });

  // Initialize PF manager
  useEffect(() => {
    pfManagerRef.current = new ClientSeedManager(gameId);
    setPfState((prev) => ({ ...prev, clientSeed: pfManagerRef.current!.getClientSeed() }));
  }, [gameId]);

  // Load wallet balance
  useEffect(() => {
    if (!profile) {
      setState((s) => ({ ...s, balance: null }));
      return;
    }

    supabase
      .from("tcg_wallets")
      .select("balance_points")
      .eq("user_id", profile.id)
      .maybeSingle()
      .then(({ data }) => {
        const balance = (data as { balance_points: number } | null)?.balance_points;
        setState((s) => ({ ...s, balance: balance === undefined || balance === null ? null : Number(balance) }));
      });
  }, [profile]);

  // Sync demo balance
  useEffect(() => {
    setState((s) => ({ ...s, demoBalance: demoWallet.balance }));
  }, [demoWallet.balance]);

  // Sync demo mode
  useEffect(() => {
    setState((s) => ({ ...s, isDemo: demo }));
  }, [demo]);

  // Compute canPlay
  useEffect(() => {
    const site = siteConfig as unknown as Record<string, unknown>;
    const maxStake = Number(site[`${gameId}_max_stake`] ?? gameConfig.maxStake);
    const minStake = Number(site.min_points ?? gameConfig.minStake);
    const enabled = site[`${gameId}_enabled`] !== false;

    const effectiveBalance = demo ? demoWallet.balance : state.balance;
    const canPlay = enabled &&
      !configLoading &&
      !state.busy &&
      state.phase !== "playing" &&
      state.stake >= minStake &&
      state.stake <= maxStake &&
      (demo ? state.stake <= demoWallet.balance : Boolean(profile) && (state.balance === null || state.stake <= state.balance));

    setState((s) => ({ ...s, canPlay }));
  }, [demo, demoWallet.balance, state.balance, state.busy, state.phase, state.stake, configLoading, siteConfig, gameConfig, profile, gameId]);

  // Load history
  const loadHistory = useCallback(async () => {
    await reloadHistory();
    // Convert history to GameRound format
    const rounds: GameRound[] = history.map((row, index) => ({
      id: `${row.created_at}-${index}`,
      timestamp: new Date(row.created_at).getTime(),
      stake: Number(row.stake_value || 0),
      payout: Number(row.payout_value || 0),
      won: row.won,
      multiplier: Number(row.detail?.multiplier ?? 1) || 1,
      detail: row.detail,
      isDemo: demo,
    }));
    setState((s) => ({ ...s, history: rounds }));
  }, [reloadHistory, history, demo]);

  // Update session stats
  const updateSessionStats = useCallback((round: GameRound) => {
    setState((s) => {
      const stats = { ...s.sessionStats };
      stats.rounds += 1;
      stats.wagered += round.stake;
      stats.won += round.payout;
      stats.net = stats.won - stats.wagered;
      stats.rtp = stats.wagered > 0 ? stats.won / stats.wagered : 0;

      if (round.won) {
        const multiplier = round.multiplier;
        if (!stats.biggestWin || multiplier > stats.biggestWin.multiplier) {
          stats.biggestWin = { multiplier, payout: round.payout, timestamp: round.timestamp };
        }
        stats.currentStreak = stats.currentStreak.type === "win"
          ? { type: "win", count: stats.currentStreak.count + 1 }
          : { type: "win", count: 1 };
        stats.longestWinStreak = Math.max(stats.longestWinStreak, stats.currentStreak.count);
      } else {
        if (!stats.biggestLoss || round.stake > stats.biggestLoss.stake) {
          stats.biggestLoss = { stake: round.stake, timestamp: round.timestamp };
        }
        stats.currentStreak = stats.currentStreak.type === "loss"
          ? { type: "loss", count: stats.currentStreak.count + 1 }
          : { type: "loss", count: 1 };
        stats.longestLossStreak = Math.max(stats.longestLossStreak, stats.currentStreak.count);
      }

      saveSessionStats(gameId, stats);
      return { ...s, sessionStats: stats };
    });

    // Report to RTP engine
    rtpEngine.recordRound(gameId, round.stake, round.payout, round.isDemo);
  }, [gameId, demo]);

  // Start round
  const startRound = useCallback(async (stake?: number) => {
    if (lockedRef.current || !state.canPlay) return;
    lockedRef.current = true;

    const stakeValue = stake ?? state.stake;
    setState((s) => ({ ...s, busy: true, phase: "playing", error: null }));
    sfx.bet();

    // Generate new nonce
    const nonce = pfState.nonce + 1;
    const clientSeed = pfManagerRef.current?.getClientSeed() || generateClientSeed();

    // For demo mode, generate result locally
    if (demo) {
      demoWallet.spend(stakeValue);
      const result = generateResult
        ? generateResult("", clientSeed, nonce)
        : (null as T | null);

      const round: GameRound = {
        id: uid(),
        timestamp: Date.now(),
        stake: stakeValue,
        payout: 0, // Will be calculated by game
        won: false,
        multiplier: 1,
        detail: {},
        isDemo: true,
      };

      // Simulate round completion
      setTimeout(() => {
        // Game-specific logic would set actual result
        lockedRef.current = false;
        setState((s) => ({ ...s, busy: false }));
      }, 1000);

      onRoundStart?.(stakeValue);
      return;
    }

    // Real mode: call RPC
    try {
      const idem = operationKey.current ?? uid();
      operationKey.current = idem;

      const rpcParams = {
        p_points: stakeValue,
        p_idem: idem,
        p_legal_confirmed: true,
        // Game-specific params would be added here
      };

      let data: RpcPayload;
      if (customRpcStart) {
        data = await customRpcStart(rpcParams);
      } else {
        // Default RPC call pattern
        const { data: rpcData, error } = await supabase.rpc(`tcg_${gameId}_start`, rpcParams);
        if (error) throw error;
        data = rpcData;
      }

      operationKey.current = null;
      roundRef.current = { id: data.round_id, stake: stakeValue };

      // Store server seed commitment for provably fair
      if (data.server_seed_commitment) {
        setPfState((prev) => ({
          ...prev,
          serverSeedCommitment: data.server_seed_commitment,
          nonce,
          clientSeed,
        }));
      }

      onRoundStart?.(stakeValue);
      setState((s) => ({ ...s, busy: false }));
    } catch (error) {
      lockedRef.current = false;
      const message = errMessage(error, "Round failed");
      setState((s) => ({ ...s, busy: false, phase: "idle", error: message }));
      onError?.(message);
      push(th ? "เริ่มรอบไม่สำเร็จ" : "Round failed", "error");
    }
  }, [state.canPlay, state.stake, demo, demoWallet, pfState.nonce, gameId, customRpcStart, onRoundStart, onError, push, th]);

  // Perform game action (pick, roll, etc.)
  const performAction = useCallback(async (action: RpcParams) => {
    if (lockedRef.current || state.phase !== "playing") return;
    lockedRef.current = true;
    setState((s) => ({ ...s, busy: true }));

    try {
      let data: RpcPayload;
      if (customRpcAction) {
        data = await customRpcAction({ ...action, p_round_id: roundRef.current?.id });
      } else {
        const { data: rpcData, error } = await supabase.rpc(`tcg_${gameId}_action`, {
          p_round_id: roundRef.current?.id,
          ...action,
        });
        if (error) throw error;
        data = rpcData;
      }

      // Handle result
      if (data.status === "busted" || data.status === "lost") {
        await handleRoundEnd(data, false);
      } else if (data.status === "cashed" || data.status === "won") {
        await handleRoundEnd(data, true);
      } else {
        // Continue playing
        setState((s) => ({ ...s, busy: false }));
      }
    } catch (error) {
      setState((s) => ({ ...s, busy: false, error: errMessage(error, "Action failed") }));
      push(th ? "การกระทำไม่สำเร็จ" : "Action failed", "error");
    } finally {
      lockedRef.current = false;
    }
  }, [state.phase, gameId, customRpcAction, push, th]);

  // Cash out
  const cashOut = useCallback(async () => {
    if (lockedRef.current || state.phase !== "playing") return;
    lockedRef.current = true;
    setState((s) => ({ ...s, busy: true }));

    try {
      let data: RpcPayload;
      if (customRpcCashout) {
        data = await customRpcCashout({ p_round_id: roundRef.current?.id });
      } else {
        const { data: rpcData, error } = await supabase.rpc(`tcg_${gameId}_cashout`, {
          p_round_id: roundRef.current?.id,
        });
        if (error) throw error;
        data = rpcData;
      }

      await handleRoundEnd(data, true);
    } catch (error) {
      setState((s) => ({ ...s, busy: false, error: errMessage(error, "Cash out failed") }));
      push(th ? "ถอนไม่สำเร็จ" : "Cash out failed", "error");
    } finally {
      lockedRef.current = false;
    }
  }, [state.phase, gameId, customRpcCashout, push, th]);

  // Handle round end
  const handleRoundEnd = async (data: RpcPayload, won: boolean) => {
    const stakeValue = roundRef.current?.stake || state.stake;
    const payout = Number(data.payout_points || data.payout_value || 0);
    const multiplier = stakeValue > 0 ? payout / stakeValue : 1;

    const round: GameRound = {
      id: roundRef.current?.id || uid(),
      timestamp: Date.now(),
      stake: stakeValue,
      payout,
      won,
      multiplier,
      detail: data.detail || {},
      isDemo: demo,
      verified: false,
    };

    // Verify provably fair if server seed revealed
    if (data.server_seed && pfState.serverSeedCommitment) {
      const verified = verifyServerSeed(data.server_seed, pfState.serverSeedCommitment);
      if (verified && verifyResult) {
        round.verified = verifyResult(round.detail as T, data.server_seed, pfState.clientSeed, pfState.nonce);
      }
      setPfState((prev) => ({
        ...prev,
        serverSeed: data.server_seed,
        roundHash: data.round_hash,
        verified: round.verified ?? false,
      }));
    }

    // Update balance
    if (typeof data.balance === "number") {
      setState((s) => ({ ...s, balance: data.balance }));
      onBalanceChange?.(data.balance);
    } else if (!demo) {
      setState((s) => ({ ...s, balance: s.balance !== null ? s.balance - stakeValue + payout : null }));
    }

    // Play sound
    if (won) sfx.cashout(); else sfx.boom();

    // Update session stats
    updateSessionStats(round);

    // Add to history
    setState((s) => ({
      ...s,
      phase: won ? "winning" : "losing",
      lastResult: data.result || null,
      history: [round, ...s.history].slice(0, 50),
      busy: false,
    }));

    onRoundEnd?.(data.result, round);

    // Auto-reset after delay
    setTimeout(() => {
      setState((s) => ({ ...s, phase: "idle" }));
      roundRef.current = null;
    }, 3000);

    // Handle auto-play
    if (state.settings.autoPlay && !autoPlayStopRef.current) {
      autoPlayCountRef.current -= 1;
      if (autoPlayCountRef.current > 0) {
        setTimeout(() => startRound(), state.settings.turboMode ? 100 : 500);
      } else {
        stopAutoPlay();
      }
    }
  };

  // Verify server seed matches commitment
  const verifyServerSeed = (serverSeed: string, commitment: string): boolean =>
    sha256Hex(serverSeed) === commitment;

  // Verify last round
  const verifyLastRound = useCallback(async () => {
    if (!pfState.serverSeed || !pfState.roundHash) return;

    setPfState((prev) => ({ ...prev, verifying: true }));

    try {
      const result = verifyRound(
        pfState.serverSeed,
        pfState.clientSeed,
        pfState.nonce,
        gameId,
        pfState.roundHash
      );

      setPfState((prev) => ({ ...prev, verified: result.valid, verifying: false }));

      if (result.valid) {
        push(th ? "ยืนยันผลรอบสำเร็จ" : "Round verified successfully", "success");
      } else {
        push(th ? "การยืนยันล้มเหลว - ผลอาจถูกเปลี่ยนแปลง" : "Verification failed - result may be tampered", "error");
      }
    } catch {
      setPfState((prev) => ({ ...prev, verifying: false }));
      push(th ? "การยืนยันล้มเหลว" : "Verification failed", "error");
    }
  }, [pfState, gameId, push, th]);

  // Settings actions
  const updateSettings = useCallback((newSettings: Partial<GameSettings>) => {
    setState((s) => {
      const updated = { ...s.settings, ...newSettings };
      saveGameSettings(gameId, updated);
      return { ...s, settings: updated };
    });
  }, [gameId]);

  const toggleDemo = useCallback(() => {
    // This would switch play mode via usePlayMode context
    // For now, just toggle locally
    setState((s) => ({ ...s, isDemo: !s.isDemo }));
  }, []);

  const toggleAutoPlay = useCallback(() => {
    setState((s) => {
      const newAutoPlay = !s.settings.autoPlay;
      if (newAutoPlay) {
        autoPlayCountRef.current = s.settings.autoPlayCount;
        autoPlayStopRef.current = false;
        startRound();
      } else {
        autoPlayStopRef.current = true;
      }
      const updated = { ...s.settings, autoPlay: newAutoPlay };
      saveGameSettings(gameId, updated);
      return { ...s, settings: updated };
    });
  }, [gameId, startRound]);

  const stopAutoPlay = useCallback(() => {
    autoPlayStopRef.current = true;
    autoPlayCountRef.current = 0;
    setState((s) => {
      const updated = { ...s.settings, autoPlay: false };
      saveGameSettings(gameId, updated);
      return { ...s, settings: updated };
    });
  }, [gameId]);

  const toggleTurbo = useCallback(() => {
    setState((s) => {
      const updated = { ...s.settings, turboMode: !s.settings.turboMode };
      saveGameSettings(gameId, updated);
      return { ...s, settings: updated };
    });
  }, [gameId]);

  const toggleSound = useCallback(() => {
    setState((s) => {
      const updated = { ...s.settings, soundEnabled: !s.settings.soundEnabled };
      saveGameSettings(gameId, updated);
      setSoundEnabled(updated.soundEnabled);
      return { ...s, settings: updated };
    });
  }, [gameId]);

  const toggleMusic = useCallback(() => {
    setState((s) => {
      const updated = { ...s.settings, musicEnabled: !s.settings.musicEnabled };
      saveGameSettings(gameId, updated);
      return { ...s, settings: updated };
    });
  }, [gameId]);

  const rotateClientSeed = useCallback(() => {
    const newSeed = pfManagerRef.current?.rotateSeed() || generateClientSeed();
    setPfState((prev) => ({ ...prev, clientSeed: newSeed }));
    push(th ? "เปลี่ยน Client Seed แล้ว" : "Client seed rotated", "success");
  }, [push, th]);

  const resetSession = useCallback(() => {
    const newStats = { ...defaultSessionStats };
    saveSessionStats(gameId, newStats);
    setState((s) => ({ ...s, sessionStats: newStats, history: [] }));
    rtpEngine.updateSessionStats(gameId, {
      sessionRounds: 0,
      sessionWagered: 0,
      sessionPaidOut: 0,
      sessionRtp: 0,
    });
  }, [gameId]);

  // Set stake
  const setStake = useCallback((stake: number) => {
    setState((s) => ({ ...s, stake: Math.max(gameConfig.minStake, Math.min(gameConfig.maxStake, stake)) }));
  }, [gameConfig.minStake, gameConfig.maxStake]);

  // Initialize
  useEffect(() => {
    loadHistory();
    setSoundEnabled(state.settings.soundEnabled);
  }, []);

  return {
    state,
    pfState,
    actions: {
      startRound,
      performAction,
      cashOut,
      setStake,
      toggleDemo,
      toggleAutoPlay,
      stopAutoPlay,
      toggleTurbo,
      toggleSound,
      toggleMusic,
      rotateClientSeed,
      verifyLastRound,
      loadHistory,
    },
    settings: state.settings,
    updateSettings,
    resetSession,
  };
}

/**
 * Hook for provably fair display component
 */
export function useProvablyFairDisplay(gameId: string) {
  const [showModal, setShowModal] = useState(false);
  const [verification, setVerification] = useState<VerificationResult | null>(null);

  const openVerification = useCallback((serverSeed: string, clientSeed: string, nonce: number, roundHash: string) => {
    const result = verifyRound(serverSeed, clientSeed, nonce, gameId, roundHash);
    setVerification(result);
    setShowModal(true);
  }, [gameId]);

  const closeVerification = useCallback(() => {
    setShowModal(false);
    setVerification(null);
  }, []);

  return { showModal, verification, openVerification, closeVerification };
}

/**
 * Animation utilities
 */
export const animations = {
  // Screen shake
  shake: (element: HTMLElement, intensity = 10, duration = 300) => {
    const start = performance.now();
    const animate = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const easing = 1 - Math.pow(1 - progress, 3);
      const currentIntensity = intensity * (1 - easing);
      const x = (Math.random() - 0.5) * currentIntensity * 2;
      const y = (Math.random() - 0.5) * currentIntensity * 2;
      element.style.transform = `translate(${x}px, ${y}px)`;
      if (progress < 1) requestAnimationFrame(animate);
      else element.style.transform = "";
    };
    requestAnimationFrame(animate);
  },

  // Cascading coins
  cascadeCoins: (container: HTMLElement, count = 50, color = "#f5c24b") => {
    for (let i = 0; i < count; i++) {
      const coin = document.createElement("div");
      coin.style.cssText = `
        position: absolute;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: ${color};
        left: ${50 + (Math.random() - 0.5) * 40}%;
        top: 20%;
        pointer-events: none;
        z-index: 1000;
        box-shadow: 0 0 8px ${color};
      `;
      container.appendChild(coin);

      const duration = 1500 + Math.random() * 1000;
      const start = performance.now();
      const targetX = (Math.random() - 0.5) * 300;
      const targetY = 200 + Math.random() * 200;
      const rotation = Math.random() * 720;

      const animate = (now: number) => {
        const elapsed = now - start;
        const progress = Math.min(elapsed / duration, 1);
        const easing = 1 - Math.pow(1 - progress, 2);
        coin.style.transform = `translate(${targetX * easing}px, ${targetY * easing}px) rotate(${rotation * easing}deg)`;
        coin.style.opacity = String(1 - progress);
        if (progress < 1) requestAnimationFrame(animate);
        else coin.remove();
      };
      requestAnimationFrame(animate);
    }
  },

  // Multiplier count-up
  countUp: (element: HTMLElement, from: number, to: number, duration = 1000, formatter = (n: number) => n.toFixed(2)) => {
    const start = performance.now();
    const animate = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const easing = 1 - Math.pow(1 - progress, 3);
      const current = from + (to - from) * easing;
      element.textContent = formatter(current);
      if (progress < 1) requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);
  },

  // Pulse glow
  pulseGlow: (element: HTMLElement, color = "#22d3ee", duration = 2000) => {
    const start = performance.now();
    const animate = (now: number) => {
      const elapsed = now - start;
      const progress = (elapsed % duration) / duration;
      const intensity = Math.sin(progress * Math.PI * 2) * 0.5 + 0.5;
      element.style.boxShadow = `0 0 ${20 + intensity * 30}px ${color}`;
      requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);
  },
};

/**
 * Haptic feedback
 */
export const haptics = {
  light: () => {
    if ("vibrate" in navigator) navigator.vibrate(10);
  },
  medium: () => {
    if ("vibrate" in navigator) navigator.vibrate(30);
  },
  heavy: () => {
    if ("vibrate" in navigator) navigator.vibrate([50, 50, 50]);
  },
  success: () => {
    if ("vibrate" in navigator) navigator.vibrate([10, 50, 10]);
  },
  error: () => {
    if ("vibrate" in navigator) navigator.vibrate([100, 50, 100]);
  },
  selection: () => {
    if ("vibrate" in navigator) navigator.vibrate(5);
  },
};

/**
 * Sound utilities
 */
export const gameSounds = {
  play: (sound: "bet" | "win" | "lose" | "spin" | "click" | "cashout" | "bonus" | "jackpot") => {
    const cues: Record<typeof sound, () => void> = {
      bet: sfx.bet,
      win: () => sfx.win(),
      lose: sfx.lose,
      spin: sfx.spinStart,
      click: sfx.click,
      cashout: sfx.cashout,
      bonus: () => sfx.reveal("bonus"),
      jackpot: () => sfx.win(true),
    };
    cues[sound]();
  },
  setVolume: (_volume: number) => {
    // Volume control is managed by the sound module.
  },
  setEnabled: (enabled: boolean) => {
    setSoundEnabled(enabled);
  },
};
