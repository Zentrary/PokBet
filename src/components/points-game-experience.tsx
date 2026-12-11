"use client";

import { createContext, useContext, useEffect, type CSSProperties, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { getPointGameScene, type PointGameScene } from "@/lib/game-scene-assets";
import { useI18n } from "@/lib/i18n";

const PointGameSceneContext = createContext<PointGameScene | null>(null);

export function usePointGameScene() {
  return useContext(PointGameSceneContext);
}

/** Small, quiet series marker shared by every Points game header. */
export function PointGameIdentity() {
  const scene = usePointGameScene();
  const { lang } = useI18n();
  if (!scene) return null;

  const rank = String(scene.rank).padStart(2, "0");
  const total = String(scene.total).padStart(2, "0");
  return (
    <div className="points-game-identity" aria-label={lang === "th" ? `เกมพอยต์ ${scene.rank} จาก ${scene.total}` : `Points arcade game ${scene.rank} of ${scene.total}`}>
      <span className="points-game-identity__live" aria-hidden="true" />
      <span>{lang === "th" ? "เกมพอยต์" : "POINTS ARCADE"}</span>
      <span className="points-game-identity__divider" aria-hidden="true" />
      <span className="points-game-identity__rank" aria-hidden="true">{rank} / {total}</span>
    </div>
  );
}

/**
 * Route-aware scene dressing for the 37 Points games. Artwork is softly veiled
 * behind the controls so each cabinet feels distinct without reducing contrast;
 * small in-game sprites are fetched as soon as the player enters the route.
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
    "--points-scene-focus": scene.focus,
    "--points-scene-image": `url("${scene.sceneArt}")`,
  } as CSSProperties;

  return (
    <PointGameSceneContext.Provider value={scene}>
      <div className="points-game-environment" data-points-game={scene.id} style={sceneStyle}>
        <div className="points-game-environment__backdrop" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- low-priority scene art, intentionally kept local */}
          <img
            src={scene.sceneArt}
            alt=""
            aria-hidden="true"
            draggable={false}
            decoding="async"
            fetchPriority="high"
          />
        </div>
        <div className="points-game-environment__content">{children}</div>
      </div>
    </PointGameSceneContext.Provider>
  );
}
