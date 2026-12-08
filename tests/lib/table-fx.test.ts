import { describe, expect, it } from "vitest";
import { makeSpeckles } from "../../src/lib/table-fx";

describe("decorative speckle PRNG lint fix", () => {
  it("preserves the old LCG sequence exactly without mutating state in a closure", () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const previous = Array.from({ length: 20 }, () => ({
      x: next() * 100,
      y: next() * 100,
      r: 0.25 + next() * 0.85,
      o: 0.04 + next() * 0.16,
    }));
    expect(makeSpeckles(20)).toEqual(previous);
    expect(makeSpeckles(20)).toEqual(makeSpeckles(20, 7));
    expect(makeSpeckles(20, 8)).not.toEqual(previous);
    expect(makeSpeckles(0)).toEqual([]);
    for (const point of previous) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThan(100);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThan(100);
      expect(point.r).toBeGreaterThanOrEqual(0.25);
      expect(point.r).toBeLessThan(1.1);
      expect(point.o).toBeGreaterThanOrEqual(0.04);
      expect(point.o).toBeLessThan(0.2);
    }
  });
});
