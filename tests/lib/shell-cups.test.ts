import { describe, expect, it } from "vitest";
import {
  SHELL_CUPS,
  applyShuffle,
  buildShuffle,
  clampCups,
  shellPercentForCups,
  shellPayout,
  shellRtp,
  mulberry32,
} from "@/lib/shell";

describe("shell table cups (item 2)", () => {
  it("clamps the table to the two-to-five cups the RPC accepts", () => {
    expect(clampCups(1)).toBe(2);
    expect(clampCups(9)).toBe(5);
    expect(clampCups(4)).toBe(4);
  });

  it("scales the payout with the cup count and keeps the RTP at 95%", () => {
    // 285% on three cups is the admin reference setting
    expect(shellPercentForCups(285, 2)).toBe(190);
    expect(shellPercentForCups(285, 3)).toBe(285);
    expect(shellPercentForCups(285, 4)).toBe(380);
    expect(shellPercentForCups(285, 5)).toBe(475);

    for (const cups of [2, 3, 4, 5]) {
      const percent = shellPercentForCups(285, cups);
      expect(shellRtp(percent, cups)).toBeCloseTo(0.95, 2);
    }
  });

  it("pays the tabulated multiple on a win", () => {
    expect(shellPayout(1000, shellPercentForCups(285, 2))).toBe(1900);
    expect(shellPayout(1000, shellPercentForCups(285, 5))).toBe(4750);
  });

  it("shuffles only slots that exist on the felt", () => {
    for (const cups of [2, 3, 4, 5]) {
      const swaps = buildShuffle(mulberry32(7), 12, cups);
      expect(swaps).toHaveLength(12);
      for (const { a, b } of swaps) {
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThan(cups);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThan(cups);
        expect(a).not.toBe(b);
      }
    }
  });

  it("replays the same shuffle as a permutation of every cup", () => {
    const cups = 5;
    const swaps = buildShuffle(mulberry32(11), 20, cups);
    const order = applyShuffle(
      Array.from({ length: cups }, (_, i) => i),
      swaps,
    );
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("keeps the default table at three cups", () => {
    expect(SHELL_CUPS).toBe(3);
  });
});
