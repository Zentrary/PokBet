"use client";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/providers";
import { supabase } from "@/lib/supabase";
import {
  parseWalletConfig,
  type WalletConfig,
  type WalletRound,
} from "./aztec-wallet";
type Pending = { idem: string; bet: number; revision: number; legal: true };
export function useAztecWallet() {
  const auth = useAuth();
  const [real, setReal] = useState(false);
  const [config, setConfig] = useState<WalletConfig | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [history, setHistory] = useState<WalletRound[]>([]);
  const [error, setError] = useState("");
  const key = auth.profile ? `aztec_pending_${auth.profile.id}` : null;
  const reload = useCallback(async () => {
    const { data } = await supabase
      .from("tcg_aztec_config")
      .select("*")
      .eq("id", true)
      .single();
    try {
      setConfig(parseWalletConfig(data));
    } catch {
      setConfig(null);
    }
    if (auth.profile) {
      const rows = await supabase
        .from("tcg_game_rounds")
        .select("detail")
        .eq("user_id", auth.profile.id)
        .eq("game", "aztec")
        .order("created_at", { ascending: false })
        .limit(30);
      setHistory((rows.data ?? []).map((r) => r.detail as WalletRound));
    }
  }, [auth.profile]);
  useEffect(() => {
    void Promise.resolve().then(reload);
  }, [reload]);
  useEffect(() => {
    let p: Pending | null = null;
    try {
      p = key ? JSON.parse(localStorage.getItem(key) ?? "null") : null;
    } catch {
      /* storage error is reported on play */
    }
    void Promise.resolve().then(() => {
      setPending(p);
      setReal(!!p);
      setError("");
      setHistory([]);
    });
  }, [key]);
  const play = async (bet: number, legal: boolean) => {
    setError("");
    const session = (await supabase.auth.getSession()).data.session;
    if (!key || !session) throw new Error("AUTH_REQUIRED");
    if (!pending && (!config?.enabled || !legal))
      throw new Error("CONSENT_OR_CONFIG_REQUIRED");
    const input: Pending = pending ?? {
      idem: crypto.randomUUID(),
      bet,
      revision: config!.revision,
      legal: true,
    };
    // Refuse new stakes if durable recovery storage is unavailable.
    localStorage.setItem(key, JSON.stringify(input));
    setPending(input);
    let response: Response;
    try {
      response = await fetch("/api/games/aztec", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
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
      if (response.status < 500 && response.status !== 401) {
        localStorage.removeItem(key);
        setPending(null);
      }
      await reload();
      throw new Error(result.error ?? "RESULT_UNKNOWN_RETRY");
    }
    localStorage.removeItem(key);
    setPending(null);
    const round = result as WalletRound;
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
    setReal,
    config,
    pending,
    history,
    error,
    setError,
    play,
    reload,
  };
}
