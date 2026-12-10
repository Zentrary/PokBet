"use client";

/**
 * Seasonal site themes, chosen by the operator.
 *
 * The theme is a single server-side setting (`tcg_settings.site_theme`) plus an on/off switch, so a
 * player cannot change it locally: the shell reads it once, sets `<html data-season>` for the colour
 * accents and mounts the matching particle layer (`SeasonalFx`). Nothing about gameplay changes.
 *
 * Read path: `tcg_games_public_config()` (anon-granted) exposes both keys, with a direct
 * `tcg_settings` fallback for deployments that have not run the latest migration.
 */

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type SiteTheme = "default" | "christmas" | "newyear" | "halloween" | "songkran";

export const SITE_THEME_KEY = "site_theme";
export const SITE_FX_KEY = "site_fx_enabled";

export type ThemeOption = {
  id: SiteTheme;
  emoji: string;
  label: [string, string];
  hint: [string, string];
  /** preview gradient for the admin cards */
  preview: string;
  accent: string;
};

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: "default",
    emoji: "🌙",
    label: ["ปกติ (ไม่มีเอฟเฟกต์)", "Default (no effect)"],
    hint: ["หน้าตาเว็บปกติทั้งปี", "The regular look, all year"],
    preview: "linear-gradient(135deg,#1b1f27,#0e1116 60%,#1d2b24)",
    accent: "#33ff88",
  },
  {
    id: "christmas",
    emoji: "🎄",
    label: ["คริสต์มาส", "Christmas"],
    hint: ["หิมะตก + ประกายสีแดง-เขียว", "Falling snow + red/green sparkle"],
    preview: "linear-gradient(135deg,#10261c,#0e1116 55%,#3a1216)",
    accent: "#ff5a5f",
  },
  {
    id: "newyear",
    emoji: "🎆",
    label: ["ปีใหม่", "New Year"],
    hint: ["คอนเฟตตีสีทอง + ดอกไม้ไฟ", "Gold confetti + fireworks"],
    preview: "linear-gradient(135deg,#2a2208,#0e1116 55%,#1b1f3a)",
    accent: "#ffd166",
  },
  {
    id: "halloween",
    emoji: "🎃",
    label: ["ฮาโลวีน", "Halloween"],
    hint: ["ค้างคาว + หมอกสีส้ม", "Bats + orange fog"],
    preview: "linear-gradient(135deg,#2a1408,#0e1116 55%,#241033)",
    accent: "#ff8c42",
  },
  {
    id: "songkran",
    emoji: "💦",
    label: ["สงกรานต์", "Songkran"],
    hint: ["ละอองน้ำ + ดอกไม้ไทย", "Water droplets + Thai blooms"],
    preview: "linear-gradient(135deg,#0b2a33,#0e1116 55%,#2a1030)",
    accent: "#59d7ff",
  },
];

const VALID = new Set<string>(THEME_OPTIONS.map((t) => t.id));

function normaliseTheme(value: unknown): SiteTheme {
  const text = typeof value === "string" ? value.replace(/^"|"$/g, "").trim().toLowerCase() : "";
  return VALID.has(text) ? (text as SiteTheme) : "default";
}

function parseFlag(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  const text = typeof value === "string" ? value.replace(/^"|"$/g, "").trim() : String(value ?? "");
  return text === "1" || text === "true" || text === "on";
}

export type SiteThemeState = { theme: SiteTheme; effects: boolean };

let cached: SiteThemeState | null = null;
let inflight: Promise<SiteThemeState> | null = null;
const listeners = new Set<(state: SiteThemeState) => void>();

export function fetchSiteTheme(): Promise<SiteThemeState> {
  if (cached) return Promise.resolve(cached);
  if (inflight) return inflight;
  inflight = Promise.resolve(supabase.rpc("tcg_games_public_config"))
    .then(async ({ data, error }) => {
      if (!error && data && Object.prototype.hasOwnProperty.call(data, SITE_THEME_KEY)) {
        const row = data as Record<string, unknown>;
        return { theme: normaliseTheme(row[SITE_THEME_KEY]), effects: parseFlag(row[SITE_FX_KEY]) };
      }
      const { data: rows, error: rowError } = await supabase
        .from("tcg_settings")
        .select("key,value")
        .in("key", [SITE_THEME_KEY, SITE_FX_KEY]);
      if (rowError) return { theme: "default" as SiteTheme, effects: false };
      const map = new Map<string, unknown>();
      (rows ?? []).forEach((r) => map.set(String(r.key), r.value));
      return { theme: normaliseTheme(map.get(SITE_THEME_KEY)), effects: parseFlag(map.get(SITE_FX_KEY)) };
    })
    .catch(() => ({ theme: "default" as SiteTheme, effects: false }))
    .then((state) => {
      inflight = null;
      cached = state;
      return state;
    });
  return inflight;
}

/** Called by the backoffice after saving so the current tab previews the new theme immediately. */
export function setSiteThemeCache(state: SiteThemeState) {
  cached = state;
  for (const listener of listeners) listener(state);
}

export function useSiteTheme() {
  const [state, setState] = useState<SiteThemeState>(cached ?? { theme: "default", effects: false });
  const [loading, setLoading] = useState(cached === null);

  useEffect(() => {
    let alive = true;
    listeners.add(setState);
    void fetchSiteTheme().then((value) => {
      if (!alive) return;
      setState(value);
      setLoading(false);
    });
    return () => {
      alive = false;
      listeners.delete(setState);
    };
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.season = state.effects ? state.theme : "default";
    return () => {
      delete document.documentElement.dataset.season;
    };
  }, [state]);

  return { ...state, loading };
}
