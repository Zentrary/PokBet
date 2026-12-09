/**
 * Candy Wonderland — finite state machine + global stores.
 *
 * The FSM is the single source of truth for "what is the game doing right now". Every animation
 * callback must go through `send()`; illegal transitions are rejected (and logged in dev) instead
 * of letting the UI and the reels drift out of sync.
 *
 * Values that belong to the player (balance, bet, missions, VIP, boards) live in a second store
 * so a re-render of the wallet never re-renders the canvas.
 */

import { create } from "zustand";
import {
  MAX_WIN_X,
  XP_LEVELS,
  XP_PER_BET,
  FEATURE_BUY_COST_X,
  JACKPOTS,
  vipEdgeFor,
  vipTierFor,
  type FeatureId,
  type JackpotKey,
  type RtpVariantKey,
} from "./math-model";

export const PHASES = [
  "IDLE",
  "SPIN_REQUESTED",
  "REELS_SPINNING",
  "REELS_STOPPING",
  "EVALUATING_WINS",
  "TUMBLE_ACTIVE",
  "FEATURE_TRIGGER",
] as const;

export type Phase = (typeof PHASES)[number];

export type FsmEvent =
  | { type: "SPIN"; free?: boolean }
  | { type: "REELS_STARTED" }
  | { type: "REELS_STOPPED" }
  | { type: "EVALUATION_DONE"; hasWins: boolean; nextIsFeature?: boolean }
  | { type: "TUMBLE_START" }
  | { type: "TUMBLE_DONE"; hasWins: boolean }
  | { type: "FEATURE_START" }
  | { type: "FEATURE_END" }
  | { type: "ROUND_COMPLETE" }
  | { type: "ABORT" };

/** Allowed edges. Anything not listed here is a bug in the orchestrator, not a player action. */
export const TRANSITIONS: Record<Phase, readonly Phase[]> = {
  IDLE: ["SPIN_REQUESTED", "FEATURE_TRIGGER"],
  SPIN_REQUESTED: ["REELS_SPINNING", "IDLE"],
  REELS_SPINNING: ["REELS_STOPPING"],
  REELS_STOPPING: ["EVALUATING_WINS"],
  EVALUATING_WINS: ["TUMBLE_ACTIVE", "FEATURE_TRIGGER", "IDLE"],
  TUMBLE_ACTIVE: ["EVALUATING_WINS", "FEATURE_TRIGGER", "IDLE"],
  FEATURE_TRIGGER: ["SPIN_REQUESTED", "IDLE", "FEATURE_TRIGGER"],
};

export function canTransition(from: Phase, to: Phase): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Pure reducer: phase + event -> phase (or the unchanged phase when the event does not apply). */
export function nextPhase(phase: Phase, event: FsmEvent): Phase {
  switch (event.type) {
    case "SPIN":
      return phase === "IDLE" || phase === "FEATURE_TRIGGER" ? "SPIN_REQUESTED" : phase;
    case "REELS_STARTED":
      return phase === "SPIN_REQUESTED" ? "REELS_SPINNING" : phase;
    case "REELS_STOPPED":
      return phase === "REELS_SPINNING" ? "REELS_STOPPING" : phase;
    case "EVALUATION_DONE":
      if (phase !== "REELS_STOPPING" && phase !== "TUMBLE_ACTIVE") return phase;
      if (event.nextIsFeature) return "FEATURE_TRIGGER";
      return event.hasWins ? "TUMBLE_ACTIVE" : "IDLE";
    case "TUMBLE_START":
      return "TUMBLE_ACTIVE";
    case "TUMBLE_DONE":
      if (phase !== "TUMBLE_ACTIVE") return phase;
      return event.hasWins ? "EVALUATING_WINS" : "IDLE";
    case "FEATURE_START":
      return "FEATURE_TRIGGER";
    case "FEATURE_END":
    case "ROUND_COMPLETE":
      return "IDLE";
    case "ABORT":
      return "IDLE";
    default:
      return phase;
  }
}

export interface TransitionRecord {
  from: Phase;
  to: Phase;
  event: FsmEvent["type"];
  at: number;
  accepted: boolean;
}

interface FsmState {
  phase: Phase;
  history: TransitionRecord[];
  /** True while a paid spin or a free spin is in flight. */
  busy: boolean;
  send: (event: FsmEvent) => Phase;
  reset: () => void;
}

const MAX_HISTORY = 80;

export const useFsm = create<FsmState>((set, get) => ({
  phase: "IDLE",
  history: [],
  busy: false,
  send: (event) => {
    const from = get().phase;
    const to = nextPhase(from, event);
    const accepted = to !== from;
    const record: TransitionRecord = { from, to, event: event.type, at: performance.now(), accepted };
    if (!accepted && process.env.NODE_ENV !== "production") {
      console.warn(`[candy-fsm] ignored ${event.type} in ${from}`);
    }
    set((state) => ({
      phase: to,
      busy: to !== "IDLE",
      history: [record, ...state.history].slice(0, MAX_HISTORY),
    }));
    return to;
  },
  reset: () => set({ phase: "IDLE", busy: false, history: [] }),
}));

/** Selector helpers keep canvas components from subscribing to the whole store. */
export const selectPhase = (state: FsmState) => state.phase;
export const selectBusy = (state: FsmState) => state.busy;

// ---------------------------------------------------------------------------------------------
// Player / meta store
// ---------------------------------------------------------------------------------------------

export interface HistoryEntry {
  id: string;
  bet: number;
  win: number;
  x: number;
  features: string[];
  at: number;
}

export interface LeaderboardEntry {
  name: string;
  x: number;
  avatar: string;
  at: number;
}

export interface MissionDef {
  id: string;
  label: string;
  target: number;
  rewardXp: number;
  metric: "spins" | "freeSpins" | "maxWin" | "tumbles";
}

export const MISSIONS: MissionDef[] = [
  { id: "spins-50", label: "Spin 50 times", target: 50, rewardXp: 120, metric: "spins" },
  { id: "fs-2", label: "Trigger 2 Free Spins rounds", target: 2, rewardXp: 200, metric: "freeSpins" },
  { id: "win-500", label: "Win 500x in a single round", target: 500, rewardXp: 300, metric: "maxWin" },
  { id: "tumble-25", label: "Land 25 tumble cascades", target: 25, rewardXp: 150, metric: "tumbles" },
];

export interface MissionProgress {
  id: string;
  progress: number;
  claimed: boolean;
}

export interface JackpotState {
  mini: number;
  minor: number;
  major: number;
  grand: number;
  lastWin: { key: JackpotKey; value: number; at: number } | null;
}

export interface PickPrize {
  id: number;
  kind: "cash" | "multiplier";
  value: number;
  revealed: boolean;
}

export interface GameStore {
  // wallet
  balance: number;
  bet: number;
  ante: boolean;
  variant: RtpVariantKey;
  turbo: boolean;
  soundOn: boolean;
  // round bookkeeping
  roundWin: number;
  roundX: number;
  lastWin: number;
  lastTier: "none" | "big" | "mega" | "epic" | "max";
  freeSpinsLeft: number;
  freeSpinsAwarded: number;
  freeSpinsTotalWin: number;
  freeLadder: number;
  isFreeRun: boolean;
  /** 'base' | 'free' | 'buy' — drives the badge in the top bar. */
  mode: "base" | "free" | "buy";
  /** Scatters on the settled board of the current round, for the "x/4" badge. */
  scatters: number;
  autoSpins: number;
  autoTarget: number;
  autoStopOnFeature: boolean;
  // meta
  xp: number;
  level: number;
  vipTier: number;
  missions: MissionProgress[];
  history: HistoryEntry[];
  leaderboard: LeaderboardEntry[];
  tournament: LeaderboardEntry[];
  jackpots: JackpotState;
  sessionStartedAt: number;
  // UI
  modal: null | "missions" | "buy" | "paytable" | "freeSpins" | "pick" | "wheel" | "gamble" | "settings" | "history";
  toast: { text: string; tone: "info" | "win" | "level" } | null;
  pickBoard: PickPrize[] | null;
  pickPicksLeft: number;
  wheelSpinning: boolean;
  /** Slice the wheel will land on, decided by the math engine before the animation starts. */
  wheelSlice: string | null;
  spotlight: { symbol: string; multiplier: number } | null;
  lastFeatures: string[];
  // actions
  setBet: (bet: number) => void;
  setAnte: (ante: boolean) => void;
  setVariant: (variant: RtpVariantKey) => void;
  toggleTurbo: () => void;
  toggleSound: () => void;
  openModal: (modal: GameStore["modal"]) => void;
  closeModal: () => void;
  setToast: (toast: GameStore["toast"]) => void;
  debit: (amount: number) => boolean;
  credit: (amount: number) => void;
  registerRound: (input: {
    bet: number;
    win: number;
    features: string[];
    freeSpinsTriggered: number;
    tumbles: number;
  }) => void;
  startFreeRun: (awarded: number) => void;
  setFreeSpinsLeft: (left: number) => void;
  setMode: (mode: GameStore["mode"]) => void;
  setScatters: (count: number) => void;
  addFreeWin: (win: number, ladder: number) => void;
  endFreeRun: () => void;
  addLadder: (value: number) => void;
  setAuto: (count: number, stopOnFeature?: boolean) => void;
  tickAuto: () => void;
  claimMission: (id: string) => void;
  rollJackpots: (stake: number) => void;
  awardJackpot: (key: JackpotKey) => number;
  setPickBoard: (board: PickPrize[] | null, picks: number) => void;
  revealPick: (id: number) => PickPrize | null;
  seedBoards: () => void;
  setWheelSpinning: (spinning: boolean) => void;
  setWheelSlice: (slice: string | null) => void;
  setSpotlight: (spotlight: GameStore["spotlight"]) => void;
  hydrate: () => void;
  persist: () => void;
  resetSession: () => void;
}

const NAMES = [
  "SugarRush", "BonbonBoi", "MintMika", "TruffleTy", "JellyJo", "LolliLena", "GummyGus",
  "CocoaKit", "SweetSana", "Praline",
];
const AVATARS = ["🍬", "🍭", "🧸", "🍫", "🫧", "🌈", "🍩", "🍪", "🍡", "🧁"];

function seedEntry(index: number, multiplier: number): LeaderboardEntry {
  return {
    name: NAMES[index % NAMES.length],
    avatar: AVATARS[index % AVATARS.length],
    x: multiplier,
    at: Date.now() - index * 37 * 60_000,
  };
}

const START_BALANCE = 10_000;

/**
 * The site has no fractional points, so a wager is always a whole number of points.
 *
 * These bounds are the single source of truth for the deck, the persisted balance and the admin
 * form; the previous decimal steps (0.1 / 0.2 / 0.5) let a player stake a fraction of a point that
 * the wallet could never represent.
 */
export const MIN_BET = 1;
export const MAX_BET = 200;

/** Rounds any incoming wager to a legal whole-point stake. */
export function normalizeBet(bet: number): number {
  if (!Number.isFinite(bet)) return MIN_BET;
  return Math.max(MIN_BET, Math.min(MAX_BET, Math.round(bet)));
}
const STORAGE_KEY = "candy-wonder:v1";

function initialJackpots(): JackpotState {
  const base = 1;
  return {
    mini: Math.round(JACKPOTS.mini.seedX * base),
    minor: Math.round(JACKPOTS.minor.seedX * base),
    major: Math.round(JACKPOTS.major.seedX * base),
    grand: Math.round(JACKPOTS.grand.seedX * base),
    lastWin: null,
  };
}

function tierFor(x: number): GameStore["lastTier"] {
  if (x >= MAX_WIN_X) return "max";
  if (x >= 500) return "epic";
  if (x >= 100) return "mega";
  if (x >= 40) return "big";
  return "none";
}

export const useGame = create<GameStore>((set, get) => ({
  balance: START_BALANCE,
  bet: MIN_BET,
  ante: false,
  variant: "standard",
  turbo: false,
  soundOn: true,
  roundWin: 0,
  roundX: 0,
  lastWin: 0,
  lastTier: "none",
  freeSpinsLeft: 0,
  freeSpinsAwarded: 0,
  freeSpinsTotalWin: 0,
  freeLadder: 1,
  isFreeRun: false,
  mode: "base",
  scatters: 0,
  autoSpins: 0,
  autoTarget: 0,
  autoStopOnFeature: true,
  xp: 0,
  level: 1,
  vipTier: 1,
  missions: MISSIONS.map((m) => ({ id: m.id, progress: 0, claimed: false })),
  history: [],
  leaderboard: Array.from({ length: 10 }, (_, i) => seedEntry(i, [1875, 1540, 980, 720, 512, 404, 388, 240, 190, 150][i])),
  tournament: Array.from({ length: 10 }, (_, i) => seedEntry(i + 3, [640, 512, 480, 320, 288, 250, 210, 190, 150, 120][i])),
  jackpots: initialJackpots(),
  sessionStartedAt: Date.now(),
  modal: null,
  toast: null,
  pickBoard: null,
  pickPicksLeft: 0,
  wheelSpinning: false,
  wheelSlice: null,
  spotlight: null,
  lastFeatures: [],

  setBet: (bet) => {
    const clamped = normalizeBet(bet);
    set({ bet: clamped });
    get().persist();
  },
  setAnte: (ante) => {
    set({ ante });
    get().persist();
  },
  setVariant: (variant) => {
    set({ variant });
    get().persist();
  },
  toggleTurbo: () => set((s) => ({ turbo: !s.turbo })),
  toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  setToast: (toast) => set({ toast }),

  debit: (amount) => {
    const { balance } = get();
    if (balance + 1e-9 < amount) return false;
    set({ balance: Math.round((balance - amount) * 100) / 100 });
    return true;
  },
  credit: (amount) => {
    if (amount <= 0) return;
    const rounded = Math.round(amount * 100) / 100;
    set((s) => ({ balance: Math.round((s.balance + rounded) * 100) / 100 }));
  },

  registerRound: ({ bet, win, features, freeSpinsTriggered, tumbles }) => {
    const state = get();
    const x = bet > 0 ? win / bet : 0;
    const id = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    const entry: HistoryEntry = {
      id,
      bet,
      win: Math.round(win * 100) / 100,
      x: Math.round(x * 100) / 100,
      features,
      at: Date.now(),
    };
    const gainedXp = Math.round(bet * XP_PER_BET + Math.min(500, x));
    const nextXp = state.xp + gainedXp;
    let level = state.level;
    XP_LEVELS.forEach((threshold, index) => {
      if (nextXp >= threshold) level = Math.max(level, index + 1);
    });
    const missions = state.missions.map((m) => {
      const def = MISSIONS.find((d) => d.id === m.id)!;
      let progress = m.progress;
      if (def.metric === "spins") progress += 1;
      if (def.metric === "freeSpins") progress += freeSpinsTriggered > 0 ? 1 : 0;
      if (def.metric === "tumbles") progress += tumbles;
      if (def.metric === "maxWin") progress = Math.max(progress, Math.round(x));
      return progress === m.progress ? m : { ...m, progress: Math.min(def.target, progress) };
    });
    const board = [...state.leaderboard];
    if (x >= 10) {
      board.push({ name: "You", avatar: "⭐", x: Math.round(x * 100) / 100, at: Date.now() });
      board.sort((a, b) => b.x - a.x);
    }
    const tournament = [...state.tournament];
    tournament.push({ name: "You", avatar: "⭐", x: Math.round(x * 100) / 100, at: Date.now() });
    tournament.sort((a, b) => b.x - a.x);
    set({
      xp: nextXp,
      level,
      vipTier: vipTierFor(nextXp),
      missions,
      history: [entry, ...state.history].slice(0, 20),
      leaderboard: board.slice(0, 10),
      tournament: tournament.slice(0, 10),
      lastWin: entry.win,
      lastTier: tierFor(entry.win / Math.max(0.01, bet)),
      roundWin: 0,
      roundX: 0,
      // A new round clears the spotlight that the previous round's pre-spin draw may have left on.
      spotlight: null,
    });
    if (level !== state.level) {
      set({ toast: { text: `Level ${level}! VIP perk unlocked.`, tone: "level" } });
    }
    get().persist();
  },

  startFreeRun: (awarded) =>
    set({
      isFreeRun: true,
      mode: "free",
      freeSpinsLeft: awarded,
      freeSpinsAwarded: awarded,
      freeSpinsTotalWin: 0,
      freeLadder: 1,
    }),
  setFreeSpinsLeft: (left) => set({ freeSpinsLeft: Math.max(0, left) }),
  setMode: (mode) => set({ mode }),
  setScatters: (count) => set({ scatters: count }),
  addFreeWin: (win, ladder) =>
    set((s) => ({
      freeSpinsTotalWin: s.freeSpinsTotalWin + win,
      freeLadder: Math.max(s.freeLadder, ladder),
    })),
  endFreeRun: () =>
    set({
      isFreeRun: false,
      mode: "base",
      freeSpinsLeft: 0,
      freeLadder: 1,
    }),
  addLadder: (value) => set((s) => ({ freeLadder: Math.max(s.freeLadder, value) })),

  setAuto: (count, stopOnFeature = true) =>
    set({ autoSpins: count, autoTarget: count, autoStopOnFeature: stopOnFeature }),
  tickAuto: () => set((s) => ({ autoSpins: Math.max(0, s.autoSpins - 1) })),

  claimMission: (id) => {
    const { missions, xp } = get();
    const def = MISSIONS.find((m) => m.id === id);
    const mission = missions.find((m) => m.id === id);
    if (!def || !mission || mission.claimed || mission.progress < def.target) return;
    set({
      missions: missions.map((m) => (m.id === id ? { ...m, claimed: true } : m)),
      xp: xp + def.rewardXp,
      toast: { text: `Mission complete +${def.rewardXp} XP`, tone: "level" },
    });
    get().persist();
  },

  rollJackpots: (stake) => {
    set((s) => {
      const j = s.jackpots;
      return {
        jackpots: {
          mini: j.mini + stake * JACKPOTS.mini.rate,
          minor: j.minor + stake * JACKPOTS.minor.rate,
          major: j.major + stake * JACKPOTS.major.rate,
          grand: j.grand + stake * JACKPOTS.grand.rate,
          lastWin: j.lastWin,
        },
      };
    });
  },
  awardJackpot: (key) => {
    const { jackpots, bet } = get();
    const value = Math.round(jackpots[key] * 100) / 100;
    const seed = JACKPOTS[key].seedX * Math.max(1, bet);
    set((s) => ({
      jackpots: { ...s.jackpots, [key]: seed, lastWin: { key, value, at: Date.now() } },
      balance: Math.round((s.balance + value) * 100) / 100,
    }));
    return value;
  },

  setPickBoard: (board, picks) => set({ pickBoard: board, pickPicksLeft: picks }),
  revealPick: (id) => {
    const { pickBoard, pickPicksLeft } = get();
    if (!pickBoard || pickPicksLeft <= 0) return null;
    const prize = pickBoard.find((p) => p.id === id);
    if (!prize || prize.revealed) return null;
    set({
      pickBoard: pickBoard.map((p) => (p.id === id ? { ...p, revealed: true } : p)),
      pickPicksLeft: pickPicksLeft - 1,
    });
    return prize;
  },
  seedBoards: () => {
    const board: PickPrize[] = Array.from({ length: 12 }, (_, index) => {
      const roll = Math.random();
      if (roll < 0.2) return { id: index, kind: "multiplier", value: [2, 3, 5][Math.floor(Math.random() * 3)], revealed: false };
      return { id: index, kind: "cash", value: [2, 5, 10, 20, 50, 100, 200][Math.floor(Math.random() * 7)], revealed: false };
    });
    set({ pickBoard: board, pickPicksLeft: 3 });
  },
  setWheelSpinning: (spinning) => set({ wheelSpinning: spinning }),
  setWheelSlice: (slice) => set({ wheelSlice: slice }),
  setSpotlight: (spotlight) => set({ spotlight }),

  hydrate: () => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<{
        balance: number;
        bet: number;
        ante: boolean;
        variant: RtpVariantKey;
        xp: number;
        missions: MissionProgress[];
        leaderboard: LeaderboardEntry[];
        tournament: LeaderboardEntry[];
        history: HistoryEntry[];
        soundOn: boolean;
        turbo: boolean;
      }>;
      const xp = typeof saved.xp === "number" ? saved.xp : 0;
      set({
        balance: typeof saved.balance === "number" ? saved.balance : START_BALANCE,
        bet: typeof saved.bet === "number" ? normalizeBet(saved.bet) : MIN_BET,
        ante: Boolean(saved.ante),
        variant: saved.variant ?? "standard",
        soundOn: saved.soundOn ?? true,
        turbo: saved.turbo ?? false,
        xp,
        level: XP_LEVELS.filter((t) => xp >= t).length || 1,
        vipTier: vipTierFor(xp),
        missions: saved.missions?.length === MISSIONS.length ? saved.missions : MISSIONS.map((m) => ({ id: m.id, progress: 0, claimed: false })),
        history: saved.history ?? [],
        leaderboard: saved.leaderboard?.length ? saved.leaderboard : get().leaderboard,
        tournament: saved.tournament?.length ? saved.tournament : get().tournament,
      });
    } catch {
      // Corrupt storage must never block the game: fall back to the seeded defaults.
    }
  },
  persist: () => {
    if (typeof window === "undefined") return;
    const { balance, bet, ante, variant, xp, missions, leaderboard, tournament, history, soundOn, turbo } = get();
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ balance, bet, ante, variant, xp, missions, leaderboard, tournament, history, soundOn, turbo }),
      );
    } catch {
      // Private-mode quota errors are non-fatal.
    }
  },
  resetSession: () =>
    set({
      balance: START_BALANCE,
      xp: 0,
      level: 1,
      vipTier: 1,
      missions: MISSIONS.map((m) => ({ id: m.id, progress: 0, claimed: false })),
      history: [],
      lastWin: 0,
      lastTier: "none",
      freeSpinsLeft: 0,
      isFreeRun: false,
      sessionStartedAt: Date.now(),
    }),
}));

/** Convenience for UI: the price of the next paid spin. */
export function spinCost(state: Pick<GameStore, "bet" | "ante">): number {
  return state.ante ? Math.round(state.bet * 1.25) : state.bet;
}

export function buyCost(bet: number): number {
  return Math.round(normalizeBet(bet) * FEATURE_BUY_COST_X);
}

/** Only these features count toward the "features" tag chips in the history table. */
export const TRACKED_FEATURES: FeatureId[] = [2, 3, 4, 5, 13, 15, 17, 18, 21, 22, 24, 25];

export function vipEdge(xp: number): number {
  return vipEdgeFor(xp);
}
