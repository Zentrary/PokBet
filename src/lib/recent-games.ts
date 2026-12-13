"use client";

/**
 * Recently played games, kept in the browser only.
 *
 * A 43-tile lobby makes returning players hunt for the game they played ten minutes ago, so the
 * lobby grows a "pick up where you left off" shelf once there is something to put on it. Nothing
 * leaves the device: no round data, no balance, no profile — just an ordered list of game ids,
 * capped so the shelf stays one row.
 *
 * The list is exposed as an external store (`useSyncExternalStore`) rather than component state:
 * localStorage is only readable on the client, and a snapshot that changes identity on every read
 * would re-render forever — so the parsed array is cached against the raw string it came from.
 */
const KEY = "pokbet.recent-games.v1";
const LIMIT = 8;
const EMPTY: string[] = [];

const listeners = new Set<() => void>();
let snapshot: string[] = EMPTY;
let snapshotRaw: string | null = null;

function parse(raw: string | null): string[] {
  if (!raw) return EMPTY;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    const ids = parsed.filter((id): id is string => typeof id === "string").slice(0, LIMIT);
    return ids.length ? ids : EMPTY;
  } catch {
    return EMPTY;
  }
}

function emit() {
  listeners.forEach((listener) => listener());
}

/** @returns {string[]} Most-recent-first game ids; stable reference between writes. */
export function getRecentSnapshot(): string[] {
  if (typeof window === "undefined") return EMPTY;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw !== snapshotRaw) {
    snapshotRaw = raw;
    snapshot = parse(raw);
  }
  return snapshot;
}

/** Server + first client render see nothing, so the shelf appears after hydration only. */
export function getRecentServerSnapshot(): string[] {
  return EMPTY;
}

export function subscribeRecent(onChange: () => void): () => void {
  listeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Records a visit. Storage is best-effort: a blocked/full store must never break a click. */
export function rememberGame(id: string): void {
  if (typeof window === "undefined" || !id) return;
  try {
    const next = [id, ...getRecentSnapshot().filter((entry) => entry !== id)].slice(0, LIMIT);
    window.localStorage.setItem(KEY, JSON.stringify(next));
    emit();
  } catch {
    /* ignore — the shelf is a convenience, not state the game depends on */
  }
}

export function clearRecentGames(): void {
  try {
    window.localStorage.removeItem(KEY);
    emit();
  } catch {
    /* ignore */
  }
}
