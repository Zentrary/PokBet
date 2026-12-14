import { expect, test } from "vitest";
import { existsSync } from "node:fs";
import { gameGuide } from "../../src/lib/game-guide";
import { gameGuideVisuals } from "../../src/lib/game-guide-visuals";
import sizes from "../../src/lib/game-guide-image-sizes.json";

test("every guide has bilingual detailed instructions and actual annotated image assets", () => {
  // 2026-12-11: the two in-house slot guides (solara / ayutthaya) left with their games;
  // 2026-12-18: so did the third (aztec).
  expect(gameGuide).toHaveLength(37);
  expect(Object.keys(gameGuideVisuals).sort()).toEqual(gameGuide.map(e => e.id).sort());
  for (const entry of gameGuide) {
    const steps = gameGuideVisuals[entry.id];
    expect(steps.length, entry.id).toBeGreaterThanOrEqual(3);
    expect((sizes as Record<string, unknown[]>)[entry.id]).toHaveLength(steps.length);
    steps.forEach((step, i) => {
      expect(step.title.every(t => t.length > 5)).toBe(true);
      expect(step.body.every(t => t.length > 70)).toBe(true);
      expect(existsSync(`public/guides/${entry.id}/step-${i + 1}.webp`)).toBe(true);
    });
  }
});
