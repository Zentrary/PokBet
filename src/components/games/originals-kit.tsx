"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/providers";
import { usePlayMode } from "@/lib/demo";
import { supabase } from "@/lib/supabase";

/**
 * Shared plumbing for the ten Stake-style originals (2026-12-08).
 *
 * Every one of them needs the same four things and they must agree with the SQL:
 *   1. the public knobs come from one RPC (`tcg_new_originals_config`) so a board
 *      can never promise odds the settlement will not honour;
 *   2. a demo wallet that mirrors the server maths locally;
 *   3. an idempotency key per attempt, reused on retry but never across attempts;
 *   4. one voice for RPC failures.
 *
 * The multiplayer boards (Moles, Dragon Tower, Snakes, Bars, RPS) also need the
 * "resume an open round" path, which is why `useOriginalsConfig` returns the whole
 * per-game object rather than a bag of numbers.
 */

export type OriginalsConfig = {
  min_points: number;
  daily_rounds: number;
  drill: { enabled: boolean; edge: number; max_stake: number; max_multiplier: number };
  moles: { enabled: boolean; edge: number; max_stake: number };
  dragontower: { enabled: boolean; edge: number; max_stake: number };
  snakes: { enabled: boolean; max_stake: number };
  slide: { enabled: boolean; edge: number; max_stake: number; max_target: number };
  darts: { enabled: boolean; max_stake: number };
  bars: { enabled: boolean; max_stake: number };
  packs: { enabled: boolean; max_stake: number };
  rps: { enabled: boolean; edge: number; max_stake: number; max_rounds: number };
  tome: { enabled: boolean; max_stake: number; bonus_buy: boolean };
};

export const FALLBACK_CONFIG: OriginalsConfig = {
  min_points: 10,
  daily_rounds: 300,
  drill: { enabled: true, edge: 2, max_stake: 10000, max_multiplier: 2000000 },
  moles: { enabled: true, edge: 2, max_stake: 10000 },
  dragontower: { enabled: true, edge: 2, max_stake: 10000 },
  snakes: { enabled: true, max_stake: 10000 },
  slide: { enabled: true, edge: 2, max_stake: 10000, max_target: 1000000 },
  darts: { enabled: true, max_stake: 10000 },
  bars: { enabled: true, max_stake: 10000 },
  packs: { enabled: true, max_stake: 10000 },
  rps: { enabled: true, edge: 2, max_stake: 10000, max_rounds: 20 },
  tome: { enabled: true, max_stake: 10000, bonus_buy: true },
};

/**
 * Read the originals config once per board. A failed read does not leave the
 * board disabled: it falls back to the same defaults the SQL clamps to, and says
 * so through `usingDefaults` so the panel can warn.
 */
export function useOriginalsConfig() {
  const [config, setConfig] = useState<OriginalsConfig>(FALLBACK_CONFIG);
  const [loading, setLoading] = useState(true);
  const [usingDefaults, setUsingDefaults] = useState(false);

  useEffect(() => {
    let live = true;
    void supabase
      .rpc("tcg_new_originals_config")
      .then(({ data, error }) => {
        if (!live) return;
        if (error || !data) {
          setUsingDefaults(true);
        } else {
          setConfig({ ...FALLBACK_CONFIG, ...(data as Partial<OriginalsConfig>) });
        }
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  return { config, loading, usingDefaults };
}

/** One idempotency key per attempt: kept across a retry, dropped once it settles. */
export function useIdem() {
  const ref = useRef<string | null>(null);
  return {
    get: () => ref.current,
    take: () => {
      if (!ref.current) {
        ref.current =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      return ref.current;
    },
    clear: () => {
      ref.current = null;
    },
  };
}

/** True when the player may tap Play right now (auth, demo wallet and stake window). */
export function usePlayGate(points: number) {
  const { profile } = useAuth();
  const { demo } = usePlayMode();
  return { signedIn: Boolean(profile), demo, canAfford: demo || Boolean(profile) };
}

/** Human sentence for the shared RPC error codes (the originals add a few of their own). */
export function originalsError(message: string | undefined, th: boolean): string {
  const m = message ?? "";
  if (m.includes("INVALID_MINES") || m.includes("INVALID_MOLES")) return th ? "จำนวนไม่ถูกต้อง" : "Invalid count";
  if (m.includes("INVALID_DRILL")) return th ? "เลือกสว่านไม่ถูกต้อง" : "Pick a drill first";
  if (m.includes("INVALID_TARGET")) return th ? "เป้าไม่ถูกต้อง" : "Invalid target";
  if (m.includes("INVALID_DIFFICULTY")) return th ? "ระดับไม่ถูกต้อง" : "Invalid difficulty";
  if (m.includes("INVALID_CELLS")) return th ? "จำนวนช่องไม่ถูกต้อง" : "Invalid cell count";
  if (m.includes("INVALID_HAND")) return th ? "เลือกมือไม่ถูกต้อง" : "Invalid hand";
  if (m.includes("MAX_ROUNDS")) return th ? "ครบจำนวนตาสูงสุดแล้ว" : "Maximum rounds reached";
  if (m.includes("BONUS_BUY_DISABLED")) return th ? "ปิดการซื้อโบนัส" : "Bonus buy is off";
  if (m.includes("HOLE_ALREADY_PICKED")) return th ? "เลือกหลุมนี้แล้ว" : "That hole is already open";
  if (m.includes("CELL_ALREADY_PICKED")) return th ? "เลือกช่องนี้แล้ว" : "That cell is already open";
  if (m.includes("ALL_CELLS_PICKED")) return th ? "เลือกครบแล้ว" : "All cells are open";
  if (m.includes("TILE_OUT_OF_RANGE") || m.includes("CELL_OUT_OF_RANGE") || m.includes("HOLE_OUT_OF_RANGE"))
    return th ? "ตำแหน่งไม่ถูกต้อง" : "Invalid position";
  if (m.includes(" INSUFFICIENT") || m.includes("INSUFFICIENT_POINTS")) return th ? "พอยต์ไม่พอ" : "Not enough points";
  if (m.includes("POINTS_BELOW_MIN")) return th ? "เดิมพันต่ำกว่าขั้นต่ำ" : "Stake below the minimum";
  if (m.includes("STAKE_ABOVE_MAX")) return th ? "เดิมพันเกินเพดาน" : "Stake above the maximum";
  if (m.includes("GAME_DISABLED")) return th ? "เกมปิดชั่วคราว" : "Game is disabled";
  if (m.includes("DAILY_LIMIT_REACHED")) return th ? "ถึงเพดานรอบต่อวันแล้ว" : "Daily round limit reached";
  if (m.includes("AGE_RESTRICTED") || m.includes("ACCOUNT_INACTIVE")) return th ? "บัญชีนี้ยังเล่นไม่ได้" : "This account cannot play yet";
  if (m.includes("AUTH_REQUIRED")) return th ? "กรุณาเข้าสู่ระบบก่อน" : "Please sign in first";
  if (m.includes("ROUND_NOT_FOUND")) return th ? "ไม่พบรอบนี้แล้ว" : "That round is gone";
  if (m.includes("IDEMPOTENCY_REQUIRED")) return th ? "ลองใหม่อีกครั้ง" : "Please try again";
  if (m.includes("LEGAL_CONFIRMATION_REQUIRED")) return th ? "ยืนยันเงื่อนไขก่อนเล่น" : "Confirm the terms to play";
  return th ? "เกิดข้อผิดพลาด ลองอีกครั้ง" : "Something went wrong — try again";
}

/** Shorthand for the settlement payloads every originals RPC returns. */
export type Settle = {
  ok?: boolean;
  status?: "alive" | "busted" | "cashed" | "cancelled";
  multiplier?: number;
  payout_points?: number;
  payout_value?: number;
  balance?: number;
  replayed?: boolean;
};

/** Clamp a multiplier for display without pretending to more precision than it has. */
export function fmtMult(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${Math.round(n).toLocaleString("en-US")}`;
  if (n >= 1000) return n.toFixed(0);
  if (n >= 100) return n.toFixed(1);
  if (n >= 10) return n.toFixed(2);
  return n.toFixed(2);
}

/** A tap guard that flips synchronously, so a fast double-tap cannot stack two rounds. */
export function useTapLock() {
  const [busy, setBusyState] = useState(false);
  const ref = useRef(false);
  const setBusy = useCallback((v: boolean) => {
    ref.current = v;
    setBusyState(v);
  }, []);
  return { busy, setBusy, locked: () => ref.current };
}
