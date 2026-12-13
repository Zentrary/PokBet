"use client";

import { useEffect } from "react";

/**
 * Recovers a tab that is still running yesterday's build.
 *
 * After every deploy the old JS chunks are gone, so a page left open in a tab (or a phone that
 * restored from bfcache) fails the moment it lazy-loads a game bundle: "Loading chunk failed",
 * "Failed to fetch dynamically imported module". To the player that is simply "เกมโหลดไม่ขึ้น",
 * and it hits hardest right after a release — exactly when the owner is checking the site.
 *
 * A hard reload fixes it, so do it for them: once per session, with a cooldown so a genuinely
 * broken build cannot turn into a reload loop (the second failure falls through to the game error
 * card, which explains what to do).
 */
const RELOAD_AT_KEY = "tcg_chunk_reload_at";
const COOLDOWN_MS = 20_000;

const CHUNK_FAILURE =
  /chunkloaderror|loading chunk [\w.-]+ failed|failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i;

function describe(reason: unknown): string {
  if (!reason) return "";
  if (typeof reason === "string") return reason;
  const err = reason as { name?: string; message?: string };
  return `${err.name ?? ""} ${err.message ?? ""}`;
}

function claimReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_AT_KEY) ?? 0);
    if (Number.isFinite(last) && Date.now() - last < COOLDOWN_MS) return false;
    sessionStorage.setItem(RELOAD_AT_KEY, String(Date.now()));
    return true;
  } catch {
    // Private mode without storage: one reload is still better than a dead page.
    return true;
  }
}

function recover(reason: unknown) {
  if (!CHUNK_FAILURE.test(describe(reason))) return;
  if (!claimReload()) return;
  window.location.reload();
}

export function ChunkRecovery() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => recover(event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => recover(event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
