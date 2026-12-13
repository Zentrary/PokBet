/**
 * Deadlines for every call to Supabase.
 *
 * When the database is wedged (a crashed Postgres, a pooler that accepted the socket and then
 * stopped answering) a request does not fail fast — it stays open until the platform gives up
 * minutes later. That single behaviour produced three different-looking outages on this site:
 * a build that died at Next.js' 60-second static-generation limit (`/live`), a lootbox hall stuck
 * on its skeleton with the counter reading 0, and a sign-in button that never came back.
 *
 * Every read therefore gets a deadline, and a slow server turns into a fast, honest failure the
 * UI already knows how to show.
 */

/** Server-side reads: a statically generated page must not wait on a wedged database. */
export const SERVER_READ_TIMEOUT_MS = 6_000;

/** Browser reads/auth calls: cold Postgres + a phone network still fits well under this. */
export const CLIENT_TIMEOUT_MS = 15_000;

/** Server route handlers (service role) talking to Supabase. */
export const SERVER_ROUTE_TIMEOUT_MS = 12_000;

/**
 * A signal that aborts after `ms`.
 *
 * `AbortSignal.timeout` covers Node 18+ and current browsers; the controller fallback keeps older
 * Safari (which the Thai mobile audience still shows up on) from throwing on the first read.
 */
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(new Error("TIMEOUT")), ms);
  return controller.signal;
}

/** Combine a caller's signal with our deadline, so neither one is dropped. */
export function boundedSignal(
  signal: AbortSignal | null | undefined,
  ms: number,
): AbortSignal {
  const deadline = timeoutSignal(ms);
  if (!signal) return deadline;
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.any === "function") {
    return AbortSignal.any([signal, deadline]);
  }
  // No AbortSignal.any: the deadline is the one that matters, the caller's abort is best-effort.
  return signal.aborted ? signal : deadline;
}
