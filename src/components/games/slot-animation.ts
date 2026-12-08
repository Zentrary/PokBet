import { UPDATE_PRIORITY, type Application } from "pixi.js";

/** Match the displayed pixel budget, rather than rendering a phone board at desktop × 2. */
export function slotResolution(
  cssWidth: number,
  logicalWidth: number,
  dpr: number,
) {
  return Math.max(
    0.5,
    Math.min(
      1.5,
      (Math.max(1, cssWidth) * Math.min(dpr || 1, 2)) / logicalWidth,
    ),
  );
}

/** Animate before Pixi's render callback on the SAME clock. Abort also resolves while hidden. */
export function animateSlot(
  app: Application,
  ms: number,
  frame: (p: number) => void,
  signal: AbortSignal,
  idle: boolean,
) {
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const start = performance.now();
    const finish = (error?: unknown) => {
      app.ticker.remove(tick);
      signal.removeEventListener("abort", abort);
      if (!idle) app.ticker.stop();
      if (error) reject(error);
      else resolve();
    };
    const abort = () => finish();
    const tick = () => {
      try {
        const p = Math.min(1, (performance.now() - start) / Math.max(1, ms));
        frame(p);
        if (p === 1) finish();
      } catch (error) {
        finish(error);
      }
    };
    signal.addEventListener("abort", abort, { once: true });
    app.ticker.add(tick, undefined, UPDATE_PRIORITY.HIGH);
    app.ticker.start();
  });
}

/** Cosmetic lead-in only: repeat existing reel art while the authoritative result is in flight. */
export function loopSlot(
  app: Application,
  frame: (elapsed: number) => void,
  signal: AbortSignal,
) {
  if (signal.aborted) return () => {};
  const start = performance.now();
  const tick = () => frame(performance.now() - start);
  const stop = () => {
    app.ticker.remove(tick);
    signal.removeEventListener("abort", stop);
  };
  signal.addEventListener("abort", stop, { once: true });
  app.ticker.add(tick, undefined, UPDATE_PRIORITY.HIGH);
  app.ticker.start();
  return stop;
}
