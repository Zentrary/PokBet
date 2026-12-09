"use client";
import { create } from "zustand";
import { requestRound, type SpinReply } from "./rng-client";
import {
  initialState,
  DEFAULT_CONFIG,
  type Action,
  type Config,
  type Frame,
  type GameState,
  type Request,
} from "./types";
type Store = {
  state: GameState;
  config: Config;
  bet: number;
  demo: boolean;
  token: string;
  busy: boolean;
  error: string | null;
  pending: Request | null;
  reply: SpinReply | null;
  frame: Frame | null;
  featureOpen: boolean;
  devOpen: boolean;
  history: { seq: number; cost: number; payout: number }[];
  setBet: (n: number) => void;
  setConfig: (c: Partial<Config>) => void;
  setDemo: (demo: boolean) => void;
  reset: () => void;
  run: (action: Action, choice?: number) => Promise<void>;
  finish: () => void;
  showFrame: (frame: Frame) => void;
  restorePending: () => void;
};
const blank = () => ({
  state: initialState(),
  config: structuredClone(DEFAULT_CONFIG),
  bet: 10,
  demo: true,
  token: "",
  busy: false,
  error: null,
  pending: null,
  reply: null,
  frame: null,
  featureOpen: false,
  devOpen: false,
  history: [],
});
const pendingKey = "pokbet.aztec-gold.pending.v1";
export const useSlotStore = create<Store>((set, get) => ({
  ...blank(),
  setBet: (n) => {
    if (!get().busy && !get().pending)
      set({ bet: Math.max(1, Math.min(1000, Math.floor(n) || 1)) });
  },
  setConfig: (patch) => {
    const s = get();
    if (
      !s.busy &&
      !s.pending &&
      !s.state.bonus &&
      !s.state.freeSpins &&
      !s.state.respins &&
      s.demo
    )
      set({ config: { ...s.config, ...patch } });
  },
  setDemo: (demo) => {
    if (!get().busy && !get().pending) set({ ...blank(), demo });
  },
  reset: () => {
    if (!get().busy && get().demo) {
      try {
        sessionStorage.removeItem(pendingKey);
      } catch {}
      set(blank());
    }
  },
  restorePending: () => {
    try {
      const saved = sessionStorage.getItem(pendingKey);
      if (saved) {
        const pending = JSON.parse(saved) as Request;
        if (pending.requestId)
          set({
            pending,
            demo: pending.demo,
            error:
              "An unconfirmed request was recovered. Retry it before playing again.",
          });
      }
    } catch {}
  },
  run: async (action, choice) => {
    const s = get();
    if (s.busy) return;
    const request = s.pending ?? {
      action,
      choice,
      bet: s.bet,
      demo: s.demo,
      token: s.token,
      requestId: crypto.randomUUID(),
      ...(s.demo ? { config: s.config } : {}),
    };
    // A development configuration is sent only when no feature is active; feature
    // sequences retain the server-signed rules they started with.
    if (s.state.bonus || s.state.freeSpins || s.state.respins)
      delete request.config;
    set({ busy: true, error: null, pending: request, reply: null });
    try {
      sessionStorage.setItem(pendingKey, JSON.stringify(request));
    } catch {}
    try {
      const reply = await requestRound(request);
      set({ reply, token: reply.token });
      if (reply.frames.length === 0) get().finish();
    } catch (error) {
      set({
        busy: false,
        error:
          error instanceof Error
            ? error.message
            : "Connection lost; retry the same action.",
      });
    }
  },
  finish: () => {
    const s = get();
    if (!s.reply) return;
    const reply = s.reply;
    try {
      sessionStorage.removeItem(pendingKey);
    } catch {}
    set({
      state: reply.state,
      config: reply.state.config,
      token: reply.token,
      busy: false,
      pending: null,
      history: [
        { seq: reply.state.seq, cost: reply.cost, payout: reply.payout },
        ...s.history,
      ].slice(0, 20),
    });
  },
  showFrame: (frame) => set({ frame }),
}));
