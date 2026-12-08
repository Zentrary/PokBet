/** Cosmetic reel travel only; no result generation or financial/game math. */
export const REEL_LOOP_MS = 440;

/** @param {number} elapsed Elapsed visible animation milliseconds. @param {number} reel Reel index. @param {number} height Repeating strip height in logical pixels. @returns {number} Constant-speed repeating offset; requires identical adjacent strip artwork. */
export function reelLoopOffset(
  elapsed: number,
  reel: number,
  height: number,
): number {
  return (
    ((Math.max(0, elapsed) / REEL_LOOP_MS) * (1 + reel * 0.025) * height) %
    height
  );
}

/** @param {number} from Current position. @param {number} to Final position. @param {number} progress Normalized stop progress. @param {number} velocity Entry speed in pixels/ms. @param {number} duration Stop duration in ms. @returns {number} Monotonic cubic Hermite travel matching entry speed and ending at zero speed, without a position reset. */
export function reelStopOffset(
  from: number,
  to: number,
  progress: number,
  velocity: number,
  duration: number,
): number {
  const t = Math.max(0, Math.min(1, progress));
  const distance = Math.max(0, to - from);
  const tangent = Math.max(0, Math.min(distance * 3, velocity * duration));
  return (
    from +
    distance * (3 * t * t - 2 * t * t * t) +
    tangent * (t * t * t - 2 * t * t + t)
  );
}
