import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { games } from "@/lib/games";

const pointsGames = games.filter((game) => game.category === "points");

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
      expect(source, `${game.id} has no shared play frame or custom scene header`).toMatch(/ArcadeLayout|PointGameIdentity/);
      expect(source, `${game.id} is missing the mobile play bar`).toContain("MobilePlayBar");
      expect(source, `${game.id} is missing the sticky result summary`).toContain("result=");
      expect(source, `${game.id} is missing sound controls`).toMatch(/ArcadeLayout|GameSoundToggle/);
    }
  });
});
