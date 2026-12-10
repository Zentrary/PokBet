"use client";

/**
 * One switch for the whole slot shelf.
 *
 * The operator can hide every slot game from the public site (lobby + direct URLs) without deleting
 * anything: the games, their art, math and routes stay in the codebase, and the backoffice toggle in
 * Admin → Games flips `tcg_settings.slots_public_enabled`.
 *
 * Read path: the public `tcg_games_public_config()` RPC (granted to `anon`) returns the same
 * boolean the database clamps, so a guest loads it without touching `tcg_settings` directly.
 * Failure behaviour is deliberately *hidden* — the safe default for a gambling product is "off".
 */

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export const SLOTS_PUBLIC_KEY = "slots_public_enabled";

let cached: boolean | null = null;
let inflight: Promise<boolean> | null = null;
const listeners = new Set<(visible: boolean) => void>();

function publish(visible: boolean) {
  cached = visible;
  for (const listener of listeners) listener(visible);
}

function parseFlag(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

/** Resolve the shelf flag once per page load; concurrent callers share the same request. */
export function fetchSlotsVisible(): Promise<boolean> {
  if (cached !== null) return Promise.resolve(cached);
  if (inflight) return inflight;
  inflight = Promise.resolve(supabase.rpc("tcg_games_public_config"))
    .then(async ({ data, error }) => {
      if (!error && data && Object.prototype.hasOwnProperty.call(data, "slots_public_enabled")) {
        return parseFlag((data as { slots_public_enabled?: unknown }).slots_public_enabled);
      }
      // A deployment that has not applied the visibility migration yet returns the old RPC body.
      // Fall back to the settings row so the backoffice switch still works for signed-in readers.
      const row = await supabase
        .from("tcg_settings")
        .select("value")
        .eq("key", SLOTS_PUBLIC_KEY)
        .maybeSingle();
      if (row.error) return false;
      return parseFlag(row.data?.value);
    })
    .catch(() => false)
    .then((visible: boolean) => {
      inflight = null;
      publish(visible);
      return visible;
    });
  return inflight;
}

/** Called by the backoffice after it saves the switch, so open tabs flip instantly. */
export function setSlotsVisibleCache(visible: boolean) {
  publish(visible);
}

export function useSlotsVisible() {
  const [visible, setVisible] = useState<boolean>(cached ?? false);
  const [loading, setLoading] = useState<boolean>(cached === null);

  useEffect(() => {
    let alive = true;
    if (cached === null) {
      listeners.add(setVisible);
      void fetchSlotsVisible();
    }
    void fetchSlotsVisible().then((value) => {
      if (!alive) return;
      setVisible(value);
      setLoading(false);
    });
    return () => {
      alive = false;
      listeners.delete(setVisible);
    };
  }, []);

  return { visible, loading };
}
