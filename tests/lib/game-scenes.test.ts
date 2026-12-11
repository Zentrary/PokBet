import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { games } from "@/lib/games";
import { getPointGameScene, POINT_GAME_SCENES } from "@/lib/game-scene-assets";

const pointGames = games.filter((game) => game.category === "points");

describe("Points game scene art", () => {
  it("gives every Points route its own ranked scene and a real cover asset", () => {
    expect(Object.keys(POINT_GAME_SCENES)).toEqual(pointGames.map((game) => game.id));
    expect(pointGames).toHaveLength(37);

    for (const [index, game] of pointGames.entries()) {
      const scene = getPointGameScene(game.id);
      expect(scene, `missing scene metadata for ${game.id}`).not.toBeNull();
      expect(scene?.rank).toBe(index + 1);
      expect(scene?.total).toBe(pointGames.length);
      expect(existsSync(path.join(process.cwd(), "public", game.image.replace(/^\//, ""))), `missing cover ${game.image}`).toBe(true);
      const sceneArt = scene?.sceneArt ?? "";
      expect(sceneArt).toMatch(/^\/games\//);
      expect(existsSync(path.join(process.cwd(), "public", sceneArt.replace(/^\//, ""))), `missing scene art ${sceneArt}`).toBe(true);
      expect(scene?.accentHex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(scene?.accentRgb).toMatch(/^\d+, \d+, \d+$/);
    }

    expect(new Set(pointGames.map((game) => POINT_GAME_SCENES[game.id].accentHex)).size).toBeGreaterThanOrEqual(30);
  });

  it("uses dedicated gameplay backdrops for the first arcade batch", () => {
    const dedicated = {
      crash: "/games/scenes/points-crash.jpg",
      mines: "/games/scenes/points-mines.jpg",
      plinko: "/games/scenes/points-plinko.jpg",
      dice: "/games/scenes/points-dice.jpg",
      coinflip: "/games/scenes/points-coinflip.jpg",
    };

    for (const [gameId, sceneArt] of Object.entries(dedicated)) {
      expect(getPointGameScene(gameId)?.sceneArt).toBe(sceneArt);
      expect(existsSync(path.join(process.cwd(), "public", sceneArt.replace(/^\//, "")))).toBe(true);
    }
  });

  it("only preloads scene artwork that is present in public assets", () => {
    for (const scene of Object.values(POINT_GAME_SCENES)) {
      expect(new Set(scene.preloadAssets).size).toBe(scene.preloadAssets.length);
      for (const asset of scene.preloadAssets) {
        expect(asset.startsWith("/games/"), `${scene.id} asset should be local: ${asset}`).toBe(true);
        expect(existsSync(path.join(process.cwd(), "public", asset.replace(/^\//, ""))), `missing scene asset ${asset}`).toBe(true);
      }
    }
  });
});
