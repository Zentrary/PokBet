/**
 * Resolve or reject a promise within `ms`.
 *
 * A board's skeleton is gated on `loading` flags that only clear in `.finally()`, so a request
 * that never settles (offline tab, captive portal, a hung proxy) leaves the whole game on a
 * spinner that looks like a broken site. Racing the read against a timer turns "hangs forever"
 * into "falls back to defaults and says so" — which every caller already knows how to render.
 *
 * The timer is always cleared, so a fast success never keeps a pending timeout alive.
 */
export function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("TIMEOUT")), ms);
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  }) as Promise<T>;
}
