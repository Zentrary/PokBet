"use client";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/providers";
import { supabase } from "./supabase";
export type SlotConfig = {
  revision: number;
  enabled: boolean;
  max_stake: number;
  payout_percent: number;
  scatter_weight: number;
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
  game: "aztec" | "solara",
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
  const key = auth.profile ? `${game}_pending_${auth.profile.id}` : null;
  const reload = useCallback(async () => {
    const { data, error: e } = await supabase
      .from(`tcg_${game}_config`)
      .select("*")
      .eq("id", true)
      .single();
    try {
      if (e) throw e;
      setConfig(parseConfig(data));
    } catch {
      setConfig(null);
    }
    if (auth.profile) {
      const rows = await supabase
        .from("tcg_game_rounds")
        .select("detail")
        .eq("user_id", auth.profile.id)
        .eq("game", game)
        .order("created_at", { ascending: false })
        .limit(30);
      setHistory((rows.data ?? []).map((r) => r.detail as SlotRound<O, C>));
    }
  }, [game, parseConfig, auth.profile]);
  useEffect(() => {
    void Promise.resolve().then(reload);
  }, [reload]);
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
  const chooseMode = (paid: boolean) => {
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
      await reload();
      if (result.error === "CONFIG_CHANGED") setSelected(false);
      throw new Error(result.error ?? "RESULT_UNKNOWN_RETRY");
    }
    localStorage.removeItem(key);
    setPending(null);
    const round = result as SlotRound<O, C>;
    auth.setBalance(round.balance);
    setHistory((old) =>
      [round, ...old.filter((r) => r.id !== round.id)].slice(0, 30),
    );
    void auth.refresh();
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
    reload,
  };
}
