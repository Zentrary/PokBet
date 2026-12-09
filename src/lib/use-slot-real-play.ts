"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

/**
 * Site-wide "real account" switch for the slot games.
 *
 * The four slots are still being stabilised, so the operator needs one lever that closes
 * points-staked play across all of them without taking the games down: demo play stays open for
 * everyone, but choosing the site wallet shows a "not ready yet" notice instead of entering.
 *
 * The flag is a single row in `tcg_settings`, read here and — authoritatively — by every
 * settlement path, so a stale browser cache can never spend points the server would refuse.
 */
export const SLOT_REAL_PLAY_KEY = "slots_real_play_enabled";

export type SlotRealPlayGate = {
  /** True when points-staked slot play is open. Defaults to closed: the safe direction. */
  allowed: boolean;
  /** True until the first read settles; callers should not flash a "closed" notice meanwhile. */
  loading: boolean;
};

/**
 * Reads the gate once per mount.
 *
 * Semantics match the server reader in `@/lib/slot/real-play-gate`: the switch is authoritative
 * only when it is actually present. A deployment without the migration (no `tcg_settings` row, or
 * a read that cannot complete) falls back to each game's own `enabled` column rather than taking
 * live games offline — and any settlement path still re-checks server-side, so falling back can
 * never spend points the database would refuse.
 */
export function useSlotRealPlayGate(): SlotRealPlayGate {
  const [gate, setGate] = useState<SlotRealPlayGate>({ allowed: false, loading: true });

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve()
      .then(() =>
        supabase
          .from("tcg_settings")
          .select("value")
          .eq("key", SLOT_REAL_PLAY_KEY)
          .maybeSingle(),
      )
      .catch(() => ({ data: null, error: new Error("unavailable") }))
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) {
          // No switch on this deployment: leave the per-game config in charge.
          setGate({ allowed: true, loading: false });
          return;
        }
        const raw = (data.value ?? "") as unknown;
        const text = typeof raw === "string" ? raw : JSON.stringify(raw);
        setGate({ allowed: /^(1|true|on|yes|"1"|"true")$/i.test(text.replace(/^"|"$/g, "")), loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return gate;
}
