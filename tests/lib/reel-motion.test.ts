import { describe, expect, it } from "vitest";
import {
  reelLoopOffset,
  reelStopOffset,
  REEL_LOOP_MS,
} from "../../src/components/games/reel-motion";

describe("cosmetic reel timing (not RNG or payout math)", () => {
  it("wraps at exactly one repeated copy and preserves speed before/after the seam", () => {
    for (let reel = 0; reel < 6; reel++) {
      const period = REEL_LOOP_MS / (1 + reel * 0.025);
      const before = reelLoopOffset(period - 0.01, reel, 600);
      const after = reelLoopOffset(period + 0.01, reel, 600);
      expect(before).toBeGreaterThan(599);
      expect(after).toBeLessThan(1);
      expect((after + 600 - before) / 0.02).toBeCloseTo(
        (600 / REEL_LOOP_MS) * (1 + reel * 0.025),
        5,
      );
      expect(reelLoopOffset(-1, reel, 600)).toBe(0);
    }
  });

  it("hands off without snapping position or changing entry speed, then stops at the exact target", () => {
    for (const total of [450, 1050])
      for (let reel = 0; reel < 6; reel++) {
        for (const elapsed of [12, 100, 310, 439, 1200, 2400]) {
          const from = reelLoopOffset(elapsed, reel, 600);
          const velocity = (600 / REEL_LOOP_MS) * (1 + reel * 0.025);
          const duration = total * (0.65 + reel * 0.07);
          expect(reelStopOffset(from, 1200, 0, velocity, duration)).toBe(from);
          expect(reelStopOffset(from, 1200, 1, velocity, duration)).toBe(1200);
          const dt = 0.0001;
          const entry =
            (reelStopOffset(from, 1200, dt / duration, velocity, duration) -
              from) /
            dt;
          const exit =
            (1200 -
              reelStopOffset(
                from,
                1200,
                1 - dt / duration,
                velocity,
                duration,
              )) /
            dt;
          expect(entry).toBeCloseTo(velocity, 4);
          expect(exit).toBeCloseTo(0, 4);
          let previous = from;
          for (let i = 1; i <= 100; i++) {
            const position = reelStopOffset(
              from,
              1200,
              i / 100,
              velocity,
              duration,
            );
            expect(position).toBeGreaterThanOrEqual(previous - 1e-8);
            expect(position).toBeLessThanOrEqual(1200);
            previous = position;
          }
        }
      }
  });

  it("clamps out-of-range progress/speed without overshoot, and supports a stationary start", () => {
    expect(reelStopOffset(0, 100, -1, 2, 400)).toBe(0);
    expect(reelStopOffset(0, 100, 2, 2, 400)).toBe(100);
    for (const velocity of [-1, 0, 1e6])
      for (let i = 0; i <= 100; i++) {
        const position = reelStopOffset(0, 100, i / 100, velocity, 400);
        expect(position).toBeGreaterThanOrEqual(0);
        expect(position).toBeLessThanOrEqual(100);
      }
    expect(reelStopOffset(0, 100, 0.5, 0, 400)).toBe(50);
  });
});
