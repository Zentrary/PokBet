"use client";

import { createContext, useContext, useEffect, type CSSProperties, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { getPointGameScene, type PointGameScene } from "@/lib/game-scene-assets";

const PointGameSceneContext = createContext<PointGameScene | null>(null);

export function usePointGameScene() {
  return useContext(PointGameSceneContext);
}

/**
 * Route-aware accent dressing for the 37 Points games.
 *
 * CHANGED: the photographic scene art is gone (the owner wants every table to
 * sit on the site's own dark surface and be drawn by hand), so this wrapper now
 * only carries the per-game accent colour, the clipped glow and the tinted grid.
 * Small in-game sprites that are still used by gameplay are pre-warmed here.
 */
export function PointsGameExperience({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const routeGameId = pathname?.match(/^\/games\/([^/]+)\/?$/)?.[1];
  const scene = getPointGameScene(routeGameId);

  useEffect(() => {
    if (!scene?.preloadAssets.length) return;
    const warmedImages = scene.preloadAssets.map((src) => {
      const image = new window.Image();
      image.decoding = "async";
      image.src = src;
      return image;
    });
    return () => {
      for (const image of warmedImages) {
        image.onload = null;
        image.onerror = null;
      }
    };
  }, [scene]);

  if (!scene) return children;

  const sceneStyle = {
    "--points-scene-accent": scene.accentHex,
    "--points-scene-accent-rgb": scene.accentRgb,
  } as CSSProperties;

  return (
    <PointGameSceneContext.Provider value={scene}>
      <div className="points-game-environment" data-points-game={scene.id} style={sceneStyle}>
        {/* CHANGED: the photographic scene art behind every Points game is gone — the owner is
            redesigning the tables by hand and wants the site's own background instead of a
            picture. The wrapper stays because it carries the accent colour, the clip and the
            subtly tinted grid that the boards sit on. */}
        <div className="points-game-environment__content">{children}</div>
      </div>
    </PointGameSceneContext.Provider>
  );
}
