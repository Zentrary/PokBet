"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/providers";
import { supabase } from "./supabase";
import { useSlotRealPlayGate } from "./use-slot-real-play";
export type SlotConfig = {
  revision: number;
  enabled: boolean;
  max_stake: number;
  payout_percent: number;
  /** Tuning exposed by scatter/wild games; Ayutthaya ships fixed weights. */
  scatter_weight?: number;
};
export type SlotRound<O, C> = {
  id: string;
  at: string;
  bet: number;
  payout: number;
  balance: number;
  outcome: O;
  config: C;
};
type Pending = { idem: string; bet: number; revision: number; legal?: true };
export function useSlotWallet<C extends SlotConfig, O>(
  game: "aztec" | "solara" | "ayutthaya" | "mahjong",
  parseConfig: (v: unknown) => C,
) {
  const auth = useAuth();
  const [real, setReal] = useState(false),
    [selected, setSelected] = useState(false),
    [restored, setRestored] = useState(false);
  const [config, setConfig] = useState<C | null>(null),
    [pending, setPending] = useState<Pending | null>(null);
  const [history, setHistory] = useState<SlotRound<O, C>[]>([]),
    [error, setError] = useState("");
  const userId = auth.profile?.id;
  const key = userId ? `${game}_pending_${userId}` : null;
  const loadVersion = useRef(0);
  const historyVersion = useRef(0);
  const reload = useCallback(async () => {
    const version = ++loadVersion.current;
    const historyAtStart = historyVersion.current;
    const { data, error: e } = await supabase
      .from(`tcg_${game}_config`)
      .select("*")
      .eq("id", true)
      .single();
    if (version !== loadVersion.current) return;
    try {
      if (e) throw e;
      setConfig(parseConfig(data));
    } catch {
      setConfig(null);
    }
    if (userId) {
      const rows = await supabase
        .from("tcg_game_rounds")
        .select("detail")
        .eq("user_id", userId)
        .eq("game", game)
        .order("created_at", { ascending: false })
        .limit(30);
      // An older history read must not erase a round received during playback.
      if (
        version === loadVersion.current &&
        historyAtStart === historyVersion.current &&
        !rows.error
      )
        setHistory((rows.data ?? []).map((r) => r.detail as SlotRound<O, C>));
    } else setHistory([]);
  }, [game, parseConfig, userId]);
  const invalidateLoads = useCallback(() => {
    loadVersion.current++;
  }, []);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve()
      .then(() => {
        if (!cancelled) return reload();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      invalidateLoads();
    };
  }, [reload, invalidateLoads]);
  useEffect(() => {
    if (auth.loading) return;
    let cancelled = false;
    const read = () => {
      try {
        return key
          ? (JSON.parse(localStorage.getItem(key) ?? "null") as Pending | null)
          : null;
      } catch {
        return null;
      }
    };
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const p = read();
      setPending(p);
      setReal(!!p);
      setSelected(!!p);
      setRestored(true);
      setError("");
    });
    const sync = (e: StorageEvent) => {
      if (e.key === key) {
        const p = read();
        setPending(p);
        if (p) {
          setReal(true);
          setSelected(true);
        }
      }
    };
    window.addEventListener("storage", sync);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", sync);
    };
  }, [key, auth.loading]);
  const eligible =
    !!auth.profile &&
    auth.profile.status === "active" &&
    (auth.profile.age ?? 0) >= 18;
  const realPlay = useSlotRealPlayGate();
  const chooseMode = (paid: boolean) => {
    // Defence in depth: the entry dialog disables the button, but a stale component or a keyboard
    // shortcut must not slip into points play while the operator has the site-wide gate closed.
    // While the read is still in flight the choice is allowed through, because the settlement API
    // re-checks the gate server-side and refuses the round if it is shut.
    if (paid && !realPlay.loading && !realPlay.allowed) return;
    if (pending || !restored || (paid && (!eligible || !config?.enabled)))
      return;
    setReal(paid);
    setSelected(true);
    setError("");
  };
  const play = async (bet: number) => {
    setError("");
    const session = (await supabase.auth.getSession()).data.session;
    if (!key || !session || session.user.id !== auth.profile?.id)
      throw new Error("AUTH_REQUIRED");
    const saved = JSON.parse(
      localStorage.getItem(key) ?? "null",
    ) as Pending | null;
    const recovery = saved ?? pending;
    if (!recovery && (!selected || !real || !eligible || !config?.enabled))
      throw new Error("ACCOUNT_OR_CONFIG_REQUIRED");
    const input: Pending = recovery ?? {
      idem: crypto.randomUUID(),
      bet,
      revision: config!.revision,
    };
    localStorage.setItem(key, JSON.stringify(input));
    setPending(input);
    let response: Response;
    try {
      response = await fetch(`/api/games/${game}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": input.idem,
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw new Error("RESULT_UNKNOWN_RETRY");
    }
    const result = await response.json();
    if (!response.ok) {
      // Only known definitive rejections may discard a recovery key. Proxies can return arbitrary 4xx.
      const rejected = [
        "GAME_DISABLED",
        "CONFIG_CHANGED",
        "INVALID_BET",
        "INSUFFICIENT_POINTS",
        "DAILY_LIMIT_REACHED",
        "ACCOUNT_INELIGIBLE",
        "INVALID_REQUEST",
        "IDEMPOTENCY_CONFLICT",
      ].includes(result.error);
      if (rejected) {
        localStorage.removeItem(key);
        setPending(null);
      }
      // Surface the error immediately; config/history availability cannot keep
      // cosmetic reels or the UI lock waiting after a definitive API response.
      void reload().catch(() => {});
      if (result.error === "CONFIG_CHANGED") setSelected(false);
      throw new Error(result.error ?? "RESULT_UNKNOWN_RETRY");
    }
    localStorage.removeItem(key);
    setPending(null);
    const round = result as SlotRound<O, C>;
    auth.setBalance(round.balance);
    historyVersion.current++;
    setHistory((old) =>
      [round, ...old.filter((r) => r.id !== round.id)].slice(0, 30),
    );
    return round;
  };
  return {
    ...auth,
    real,
    selected,
    restored,
    chooseMode,
    eligible,
    config,
    pending,
    history,
    error,
    setError,
    play,
    // Reconcile once playback is over, not in the animation's critical path.
    reconcile: () => auth.refresh().catch(() => {}),
    reload,
  };
}
