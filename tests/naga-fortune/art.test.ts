// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { Graphics } from "pixi.js";
import { createBackground, createCellVisual, createGridFrame, drawSymbolArt, paintCell, resizeCellVisual } from "@/features/naga-fortune/components/art";
import { SYMBOL_IDS } from "@/features/naga-fortune/lib/math-model";

describe("naga fortune · procedural art", () => {
  it("draws every symbol without a canvas context", () => {
    const g = new Graphics();
    for (const symbol of SYMBOL_IDS) {
      expect(() => drawSymbolArt(g, symbol, 96)).not.toThrow();
    }
    expect(g.context.instructions.length).toBeGreaterThan(0);
  });

  it("paints pooled cells, badges and auras at several sizes", () => {
    const visual = createCellVisual(80);
    for (const symbol of SYMBOL_IDS) {
      expect(() => paintCell(visual, symbol, 80, symbol === "WILD" ? 5 : 0)).not.toThrow();
    }
    paintCell(visual, "WILD", 80, 5);
    expect(visual.badge.visible).toBe(true);
    expect(visual.badge.text).toBe("x5");
    resizeCellVisual(visual, 48);
    expect(() => paintCell(visual, "PEARL", 48)).not.toThrow();
    expect(visual.label.text).toBe("FREE");
  });

  it("draws the backdrop and the cabinet frame", () => {
    expect(() => createBackground(1500, 1100)).not.toThrow();
    expect(() => createGridFrame(500, 300)).not.toThrow();
  });
});
