/**
 * Naga Fortune — finite state machine + player store.
 *
 * Two stores on purpose: the FSM holds "what is the cabinet doing right now" and is written only
 * by the controller, while the player store holds balance, bet, settings, history and jackpot
 * pools. A wallet change therefore never re-renders the Pixi stage, and an animation callback can
 * never silently move money.
 */

import { create } from "zustand";
import {
  DEFAULT_BET,
  JACKPOTS,
  MAX_WIN_X,
  MIN_BET,
  START_BALANCE,
  freeSpinsFor,
  nextBet,
  normalizeBet,
  winTierFor,
  type JackpotKey,
  type PayingId,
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
  | { type: "SPIN" }
  | { type: "REELS_STARTED" }
  | { type: "REELS_STOPPED" }
  | { type: "EVALUATION_DONE"; hasWins: boolean; nextIsFeature?: boolean }
  | { type: "TUMBLE_START" }
  | { type: "TUMBLE_DONE"; hasWins: boolean }
  | { type: "FEATURE_START" }
  | { type: "FEATURE_END" }
  | { type: "ROUND_COMPLETE" }
  | { type: "ABORT" };

/** Every legal edge. Anything else is ignored (and logged in development). */
export const TRANSITIONS: Record<Phase, readonly Phase[]> = {
  IDLE: ["SPIN_REQUESTED", "FEATURE_TRIGGER"],
  SPIN_REQUESTED: ["REELS_SPINNING", "IDLE"],
  REELS_SPINNING: ["EVALUATING_WINS"],
  REELS_STOPPING: ["EVALUATING_WINS"],
  EVALUATING_WINS: ["TUMBLE_ACTIVE", "FEATURE_TRIGGER", "IDLE"],
  TUMBLE_ACTIVE: ["EVALUATING_WINS", "FEATURE_TRIGGER", "IDLE"],
  FEATURE_TRIGGER: ["SPIN_REQUESTED", "IDLE", "FEATURE_TRIGGER"],
};

export function nextPhase(from: Phase, event: FsmEvent): Phase {
  const allowed = TRANSITIONS[from];
  switch (event.type) {
    case "SPIN":
      return allowed.includes("SPIN_REQUESTED") ? "SPIN_REQUESTED" : from;
    case "REELS_STARTED":
      return allowed.includes("REELS_SPINNING") ? "REELS_SPINNING" : from;
    case "REELS_STOPPED":
      // The reels land straight into evaluation; `REELS_STOPPING` remains only for replays.
      return allowed.includes("EVALUATING_WINS") ? "EVALUATING_WINS" : from;
    case "EVALUATION_DONE":
      if (event.nextIsFeature && allowed.includes("FEATURE_TRIGGER")) return "FEATURE_TRIGGER";
      if (event.hasWins && allowed.includes("TUMBLE_ACTIVE")) return "TUMBLE_ACTIVE";
      return allowed.includes("IDLE") ? "IDLE" : from;
    case "TUMBLE_START":
      return allowed.includes("TUMBLE_ACTIVE") ? "TUMBLE_ACTIVE" : from;
    case "TUMBLE_DONE":
      return allowed.includes("EVALUATING_WINS") ? "EVALUATING_WINS" : from;
    case "FEATURE_START":
    case "FEATURE_END":
    case "ROUND_COMPLETE":
      return allowed.includes("IDLE") ? "IDLE" : from;
    case "ABORT":
      return "IDLE";
    default:
      return from;
  }
}

export function canTransition(from: Phase, to: Phase): boolean {
  return TRANSITIONS[from].includes(to);
}

export interface TransitionRecord {
  from: Phase;
  to: Phase;
  event: string;
  at: number;
  accepted: boolean;
}

interface FsmState {
  phase: Phase;
  busy: boolean;
  history: TransitionRecord[];
  send: (event: FsmEvent) => Phase;
  reset: () => void;
}

const MAX_HISTORY = 60;

export const useFsm = create<FsmState>((set, get) => ({
  phase: "IDLE",
  busy: false,
  history: [],
  send: (event) => {
    const from = get().phase;
    const to = nextPhase(from, event);
    const accepted = to !== from;
    const record: TransitionRecord = { from, to, event: event.type, at: Date.now(), accepted };
    if (!accepted && process.env.NODE_ENV !== "production") {
      console.warn(`[naga-fsm] ignored ${event.type} in ${from}`);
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

// ---------------------------------------------------------------------------------------------
// Player store
// ---------------------------------------------------------------------------------------------

export interface HistoryEntry {
  id: string;
  bet: number;
  win: number;
  x: number;
  mode: "base" | "free" | "buy";
  tumbles: number;
  freeSpins: number;
  jackpot: JackpotKey | null;
  topMultiplier: number;
  at: number;
}

export interface SessionStats {
  spins: number;
  wins: number;
  tumbles: number;
  freeRounds: number;
  freeSpins: number;
  bestX: number;
  wagered: number;
  returned: number;
  jackpots: number;
}

export type ModalKind =
  | "paytable"
  | "rules"
  | "history"
  | "settings"
  | "buy"
  | "stats"
  | "freeSpins"
  | "gamble";

export interface Toast {
  text: string;
  detail?: string;
  tone: "info" | "win" | "feature" | "error";
}

export interface JackpotState {
  mini: number;
  minor: number;
  major: number;
  grand: number;
}

export interface GameStore {
  balance: number;
  bet: number;
  ante: boolean;
  turbo: boolean;
  soundOn: boolean;
  autoSpins: number;
  autoTarget: number;
  // free-spin session
  freeSpinsLeft: number;
  freeSpinsTotal: number;
  freeSpinsWin: number;
  ladder: number;
  isFreeRun: boolean;
  mode: "base" | "free" | "buy";
  // presentation
  lastWin: number;
  lastTier: ReturnType<typeof winTierFor>;
  lastJackpot: { key: JackpotKey; value: number } | null;
  scatters: number;
  history: HistoryEntry[];
  stats: SessionStats;
  jackpots: JackpotState;
  modal: ModalKind | null;
  toast: Toast | null;
  sessionStartedAt: number;
  // actions
  setBet: (bet: number) => void;
  bumpBet: (direction: 1 | -1) => void;
  setAnte: (ante: boolean) => void;
  toggleTurbo: () => void;
  toggleSound: () => void;
  setAuto: (count: number) => void;
  tickAuto: () => void;
  clearAuto: () => void;
  debit: (amount: number) => boolean;
  credit: (amount: number) => void;
  setScatters: (count: number) => void;
  beginFreeRun: (scatters: number) => void;
  advanceFreeRun: (ladder: number) => void;
  endFreeRun: () => void;
  registerRound: (input: {
    bet: number;
    win: number;
    mode: GameStore["mode"];
    tumbles: number;
    freeSpins: number;
    topMultiplier: number;
    jackpot: JackpotKey | null;
  }) => void;
  growJackpots: (stake: number) => void;
  claimJackpot: (key: JackpotKey) => number;
  openModal: (modal: ModalKind | null) => void;
  setToast: (toast: Toast | null) => void;
  hydrate: () => void;
  persist: () => void;
  resetWallet: () => void;
}

const STORAGE_KEY = "naga-fortune:v1";

function seededJackpots(): JackpotState {
  return {
    mini: Math.round(JACKPOTS.mini.seedX * 10),
    minor: Math.round(JACKPOTS.minor.seedX * 10),
    major: Math.round(JACKPOTS.major.seedX * 10),
    grand: Math.round(JACKPOTS.grand.seedX * 10),
  };
}

function freshStats(): SessionStats {
  return {
    spins: 0,
    wins: 0,
    tumbles: 0,
    freeRounds: 0,
    freeSpins: 0,
    bestX: 0,
    wagered: 0,
    returned: 0,
    jackpots: 0,
  };
}

function readPersisted(): Partial<GameStore> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      balance: typeof parsed.balance === "number" ? parsed.balance : undefined,
      bet: typeof parsed.bet === "number" ? normalizeBet(parsed.bet) : undefined,
      ante: typeof parsed.ante === "boolean" ? parsed.ante : undefined,
      turbo: typeof parsed.turbo === "boolean" ? parsed.turbo : undefined,
      soundOn: typeof parsed.soundOn === "boolean" ? parsed.soundOn : undefined,
      jackpots: (parsed.jackpots as JackpotState) ?? undefined,
      stats: (parsed.stats as SessionStats) ?? undefined,
      history: Array.isArray(parsed.history) ? (parsed.history as HistoryEntry[]) : undefined,
    } as Partial<GameStore>;
  } catch {
    return null;
  }
}

export const useGame = create<GameStore>((set, get) => ({
  balance: START_BALANCE,
  bet: DEFAULT_BET,
  ante: false,
  turbo: false,
  soundOn: true,
  autoSpins: 0,
  autoTarget: 0,
  freeSpinsLeft: 0,
  freeSpinsTotal: 0,
  freeSpinsWin: 0,
  ladder: 1,
  isFreeRun: false,
  mode: "base",
  lastWin: 0,
  lastTier: null,
  lastJackpot: null,
  scatters: 0,
  history: [],
  stats: freshStats(),
  jackpots: seededJackpots(),
  modal: null,
  toast: null,
  sessionStartedAt: Date.now(),

  setBet: (bet) => {
    if (get().isFreeRun) return;
    const next = normalizeBet(bet);
    set({ bet: next });
    get().persist();
  },
  bumpBet: (direction) => {
    const { bet, setBet } = get();
    setBet(nextBet(bet, direction));
  },
  setAnte: (ante) => {
    if (get().isFreeRun) return;
    set({ ante });
    get().persist();
  },
  toggleTurbo: () => {
    set({ turbo: !get().turbo });
    get().persist();
  },
  toggleSound: () => {
    set({ soundOn: !get().soundOn });
    get().persist();
  },
  setAuto: (count) => set({ autoSpins: Math.max(0, count), autoTarget: Math.max(0, count) }),
  tickAuto: () => {
    const left = Math.max(0, get().autoSpins - 1);
    set({ autoSpins: left, autoTarget: left > 0 ? get().autoTarget : 0 });
  },
  clearAuto: () => set({ autoSpins: 0, autoTarget: 0 }),

  debit: (amount) => {
    const balance = get().balance;
    if (!Number.isFinite(amount) || amount <= 0) return false;
    if (balance < amount) {
      set({ toast: { text: "พอยต์ไม่พอ", detail: "Not enough points", tone: "error" } });
      return false;
    }
    set({ balance: Math.round(balance - amount) });
    get().persist();
    return true;
  },
  credit: (amount) => {
    if (!(amount > 0)) return;
    set({ balance: Math.round(get().balance + amount) });
    get().persist();
  },

  setScatters: (count) => set({ scatters: Math.max(0, Math.min(15, count)) }),

  beginFreeRun: (scatters) => {
    const awarded = freeSpinsFor(scatters) || 12;
    set({
      isFreeRun: true,
      mode: "free",
      freeSpinsLeft: awarded,
      freeSpinsTotal: awarded,
      freeSpinsWin: 0,
      ladder: 1,
      stats: { ...get().stats, freeRounds: get().stats.freeRounds + 1 },
    });
  },
  advanceFreeRun: (ladder) => {
    const left = Math.max(0, get().freeSpinsLeft - 1);
    set({ freeSpinsLeft: left, ladder });
  },
  endFreeRun: () => {
    set({ isFreeRun: false, freeSpinsLeft: 0, ladder: 1, mode: "base" });
  },

  registerRound: ({ bet, win, mode, tumbles, freeSpins, topMultiplier, jackpot }) => {
    const x = bet > 0 ? win / bet : 0;
    const entry: HistoryEntry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      bet,
      win: Math.round(win * 100) / 100,
      x: Math.round(x * 100) / 100,
      mode,
      tumbles,
      freeSpins,
      jackpot,
      topMultiplier,
      at: Date.now(),
    };
    const stats = get().stats;
    set({
      history: [entry, ...get().history].slice(0, 30),
      stats: {
        ...stats,
        spins: stats.spins + (mode === "free" ? 0 : 1),
        wins: stats.wins + (win > 0 ? 1 : 0),
        tumbles: stats.tumbles + tumbles,
        freeSpins: stats.freeSpins + freeSpins,
        bestX: Math.max(stats.bestX, x),
        wagered: Math.round(stats.wagered + bet),
        returned: Math.round(stats.returned + win),
        jackpots: stats.jackpots + (jackpot ? 1 : 0),
      },
      lastWin: Math.round(win * 100) / 100,
      lastTier: winTierFor(x),
      lastJackpot: jackpot ? { key: jackpot, value: 0 } : get().lastJackpot,
    });
    get().persist();
  },

  growJackpots: (stake) => {
    if (!(stake > 0)) return;
    const pool = get().jackpots;
    const feed = stake * 0.01;
    set({
      jackpots: {
        mini: Math.round((pool.mini + feed * 0.45) * 100) / 100,
        minor: Math.round((pool.minor + feed * 0.3) * 100) / 100,
        major: Math.round((pool.major + feed * 0.18) * 100) / 100,
        grand: Math.round((pool.grand + feed * 0.07) * 100) / 100,
      },
    });
  },
  claimJackpot: (key) => {
    const value = Math.round(get().jackpots[key]);
    const pool = get().jackpots;
    set({
      jackpots: { ...pool, [key]: Math.round(JACKPOTS[key].seedX * 10) },
      balance: Math.round(get().balance + value),
      lastJackpot: { key, value },
    });
    get().persist();
    return value;
  },

  openModal: (modal) => set({ modal }),
  setToast: (toast) => set({ toast }),

  hydrate: () => {
    const saved = readPersisted();
    if (!saved) return;
    set({
      balance: typeof saved.balance === "number" ? Math.max(0, Math.round(saved.balance)) : get().balance,
      bet: saved.bet ?? get().bet,
      ante: saved.ante ?? get().ante,
      turbo: saved.turbo ?? get().turbo,
      soundOn: saved.soundOn ?? get().soundOn,
      jackpots: saved.jackpots ?? get().jackpots,
      stats: saved.stats ?? get().stats,
      history: saved.history ?? get().history,
      sessionStartedAt: Date.now(),
    });
  },
  persist: () => {
    if (typeof window === "undefined") return;
    const state = get();
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          balance: state.balance,
          bet: state.bet,
          ante: state.ante,
          turbo: state.turbo,
          soundOn: state.soundOn,
          jackpots: state.jackpots,
          stats: state.stats,
          history: state.history.slice(0, 15),
        }),
      );
    } catch {
      // Private mode / quota — the game still plays, it just forgets between sessions.
    }
  },
  resetWallet: () => {
    set({
      balance: START_BALANCE,
      stats: freshStats(),
      history: [],
      freeSpinsLeft: 0,
      freeSpinsWin: 0,
      isFreeRun: false,
      mode: "base",
      jackpots: seededJackpots(),
      lastWin: 0,
      lastTier: null,
    });
    get().persist();
  },
}));

/** Weighted label for the paytable: one row per symbol, highest pay first. */
export const PAYTABLE_SYMBOLS: PayingId[] = [
  "DRAGON",
  "TIGER",
  "ELEPHANT",
  "TURTLE",
  "LOTUS",
  "BELL",
  "FISH",
  "LEAF",
  "GEM",
];

export const BET_MIN = MIN_BET;
export const BET_MAX = MAX_WIN_X;
