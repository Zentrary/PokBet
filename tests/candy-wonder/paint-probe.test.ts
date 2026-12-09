import { describe, expect, it, vi } from "vitest";
import { probeStagePixels } from "../../src/features/candy-wonder/components/GameCanvas";

/**
 * The paint probe decides whether the whole cabinet keeps its canvas. A false negative hides a
 * working stage behind the "reels paused" notice — which is exactly the bug that made a healthy
 * iPad look broken. These cases pin the *conservative* contract: only unambiguous evidence of a
 * blank frame is allowed to fail, everything else must keep the canvas.
 */

function appWith(extract: unknown, canvas?: unknown) {
  return {
    renderer: { extract, canvas },
    stage: { name: "stage" },
  } as never;
}

const frame = (alphaAt: (i: number) => number, length = 400) => {
  const bytes = new Uint8Array(length);
  for (let i = 3; i < length; i += 4) bytes[i] = alphaAt(i);
  return { pixels: bytes };
};

describe("candy-wonder paint probe", () => {
  it("keeps the canvas when real pixels were drawn", () => {
    const app = appWith({ pixels: () => frame((i) => (i === 3 ? 255 : 0)) });
    expect(probeStagePixels(app)).toBe(true);
  });

  it("reports a genuinely blank frame", () => {
    const app = appWith({ pixels: () => frame(() => 0) });
    expect(probeStagePixels(app)).toBe(false);
  });

  it("is inconclusive, not fatal, when the extractor throws", () => {
    const app = appWith({
      pixels: () => {
        throw new Error("extract unsupported");
      },
    });
    expect(probeStagePixels(app)).toBeNull();
  });

  it("is inconclusive when the extractor returns nothing", () => {
    expect(probeStagePixels(appWith({ pixels: () => null }))).toBeNull();
    expect(probeStagePixels(appWith({ pixels: () => ({ pixels: undefined }) }))).toBeNull();
  });

  it("is inconclusive on a truncated buffer rather than calling the device broken", () => {
    const short = { pixels: new Uint8Array(8) };
    expect(probeStagePixels(appWith({ pixels: () => short }))).toBeNull();
  });

  it("falls back to the 2D bitmap when there is no extract extension", () => {
    const getImageData = vi.fn(() => ({ data: new Uint8Array([0, 0, 0, 200, 0, 0, 0, 0]) }));
    const app = appWith(undefined, { width: 2, height: 1, getContext: () => ({ getImageData }) });
    expect(probeStagePixels(app)).toBe(true);
  });

  it("never throws into the caller", () => {
    const app = appWith({
      pixels: () => {
        throw new Error("boom");
      },
    });
    expect(() => probeStagePixels(app)).not.toThrow();
  });
});
