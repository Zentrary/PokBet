import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { games } from "@/lib/games";

const pointsGames = games.filter((game) => game.category === "points");

/**
 * Fullscreen cabinets: games that paint their own cabinet edge to edge (no arcade chrome, no
 * MobilePlayBar, no result summary strip). Empty since Treasures of Aztec left the line-up — the
 * branch is kept so a future cabinet can opt out without rewriting the test.
 */
const FULLSCREEN = new Set<string>([]);

function routeComponent(gameId: string) {
  const pagePath = path.join(process.cwd(), "src/app/games", gameId, "page.tsx");
  expect(existsSync(pagePath), `missing route for ${gameId}`).toBe(true);
  const page = readFileSync(pagePath, "utf8");
  const imported = page.match(/from\s+["'](@\/components\/games\/[^"']+)["']/)?.[1];
  expect(imported, `missing game component import for ${gameId}`).toBeTruthy();
  const componentPath = path.join(process.cwd(), "src", `${imported!.replace(/^@\//, "")}.tsx`);
  expect(existsSync(componentPath), `missing component for ${gameId}`).toBe(true);
  return readFileSync(componentPath, "utf8");
}

describe("Points games shared presentation", () => {
  it("wraps every Points route in its route-specific scene and accent frame", () => {
    const appShell = readFileSync(path.join(process.cwd(), "src/components/app-shell.tsx"), "utf8");
    const sharedExperience = readFileSync(path.join(process.cwd(), "src/components/points-game-experience.tsx"), "utf8");
    expect(appShell).toContain("<PointsGameExperience>{children}</PointsGameExperience>");
    expect(sharedExperience).toContain("data-points-game={scene.id}");
    expect(sharedExperience).toContain("scene.preloadAssets.map");

    for (const game of pointsGames) {
      const source = routeComponent(game.id);
      // CHANGED: the header is the game name on its own, so "has a header" now means the
      // shared ArcadeLayout or a hand-rolled <h1> — not the removed series marker.
      if (FULLSCREEN.has(game.id)) {
        const page = readFileSync(path.join(process.cwd(), "src/app/games", game.id, "page.tsx"), "utf8");
        expect(page, `${game.id} has no visible page title`).toMatch(/<h1/);
      } else {
        expect(source, `${game.id} has no visible page title`).toMatch(/ArcadeLayout|<h1/);
        expect(source, `${game.id} is missing the mobile play bar`).toContain("MobilePlayBar");
        expect(source, `${game.id} is missing the sticky result summary`).toContain("result=");
      }
      // Exactly one sound control per screen: the one in the top bar. The in-page toggle
      // and the "เกมพอยต์ | n / 37" marker were removed on purpose, so guard against them
      // creeping back into a game component.
      expect(source, `${game.id} renders a duplicate sound control`).not.toContain("GameSoundToggle");
      expect(source, `${game.id} renders the removed series/index line`).not.toContain("PointGameIdentity");
      expect(source, `${game.id} renders the removed bottom status strip`).not.toContain("TableStatus");
    }
  });
});
