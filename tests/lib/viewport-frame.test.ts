import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Item 13 — one screen per game.
 *
 * There are no screenshots in this sandbox, so the guarantee has to live in two places that can
 * be read back: the CSS that pins the frame, and the layout that applies it to every game. The
 * per-route coverage itself is enforced by `scripts/audit-ui.mjs` (bucket "noFit"), which walks
 * each `/games/*` page and fails when its component has neither `ArcadeLayout` nor its own dvh
 * cap. This file guards the other half: that the rules and the class wiring still exist.
 */
const cwd = process.cwd();
const css = readFileSync(join(cwd, "src", "app", "globals.css"), "utf8");
const layout = readFileSync(join(cwd, "src", "components", "arcade-ui.tsx"), "utf8");

describe("one-screen arcade frame", () => {
  it("pins the frame to the viewport on desktop and only on desktop", () => {
    expect(css).toContain("@media (min-width: 1024px) and (min-height: 560px)");

    const start = css.indexOf(".arcade-fit {");
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, start + 1400);

    // Exactly one viewport under the 56px top bar, with no page-level scroll.
    expect(block).toContain("height: calc(100dvh - 56px)");
    expect(block).toContain("max-height: calc(100dvh - 56px)");
    expect(block).toContain("overflow: hidden");

    // Each column scrolls inside its own card instead of pushing the page.
    expect(block).toContain(".arcade-fit-stage");
    expect(block).toContain(".arcade-fit-panel");
    expect(block).toContain("overflow-y: auto");

    // The rules must not leak into the phone layout: no rule outside the lg media block.
    const beforeMedia = css.slice(0, css.indexOf("@media (min-width: 1024px) and (min-height: 560px)"));
    expect(beforeMedia).not.toContain(".arcade-fit {");
  });

  it("wires every level of the layout to the frame, with a documented opt-out", () => {
    for (const marker of [
      'fitViewport = true',
      'arcade-fit"',
      "arcade-fit-head",
      "arcade-fit-body",
      "arcade-fit-stage",
      "arcade-fit-panel",
    ]) {
      expect(layout).toContain(marker);
    }
  });
});
