"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { withTimeout } from "@/lib/with-timeout";

/**
 * Theoretical RTP per game, from the database's own published read-out.
 *
 * `tcg_public_rtp()` returns `100 − edge` for every game whose house edge is stored in
 * `tcg_settings`. It is a SECURITY DEFINER function that exposes the derived percentage only —
 * no limits, no enabled flags, no other setting. Boards whose odds come from a fixed pay table
 * (baccarat, craps, hi-lo …) have no configured edge and simply never appear in the map, which
 * is why the UI treats a missing value as "show nothing" instead of guessing.
 *
 * The result is cached for the tab: six boards mount this hook and the wallet behind each one
 * would otherwise refresh the same scalar on every navigation.
 */
let cached: Record<string, number> | null = null;
let inflight: Promise<Record<string, number>> | null = null;

function load(): Promise<Record<string, number>> {
  if (cached) return Promise.resolve(cached);
  if (inflight) return inflight;
  inflight = withTimeout(Promise.resolve(supabase.rpc("tcg_public_rtp")), 6_000)
    .then(({ data, error }) => {
      if (error || !data || typeof data !== "object") return {};
      const out: Record<string, number> = {};
      for (const [game, value] of Object.entries(data as Record<string, unknown>)) {
        const n = Number(value);
        if (Number.isFinite(n) && n > 0 && n <= 100) out[game] = n;
      }
      return out;
    })
    .catch(() => ({}))
    .then((map) => {
      // An empty map is a legitimate answer (older deployment, blocked read) but must not be
      // cached forever: the next mount retries.
      if (Object.keys(map).length) cached = map;
      inflight = null;
      return map;
    });
  return inflight;
}

export function usePublicRtp(): Record<string, number> {
  const [map, setMap] = useState<Record<string, number>>(cached ?? {});
  useEffect(() => {
    let alive = true;
    void load().then((next) => {
      if (alive && Object.keys(next).length) setMap(next);
    });
    return () => {
      alive = false;
    };
  }, []);
  return map;
}
