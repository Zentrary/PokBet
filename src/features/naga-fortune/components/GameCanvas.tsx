"use client";

/**
 * Naga Fortune — PixiJS stage.
 *
 * Boots a Pixi v8 application inside the flexible middle cell of the page, keeps the 5×3 board
 * letterboxed with a ResizeObserver (never a scrollbar), and implements `ControllerHost` so the
 * round orchestrator can drive the visuals without knowing anything about rendering.
 *
 * Two safety nets, both learned from the earlier cabinet: the renderer falls back webgl → webgpu →
 * canvas, and after boot a pixel probe verifies that something was actually painted. If either one
 * fails, a headless host keeps spins, bets and payouts working instead of leaving a dead cabinet.
 */

import { useEffect, useRef, useState } from "react";
import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import gsap from "gsap";
import { createBackground, createGridFrame } from "./art";
import { createReels, WINDOW_ROWS, type Reel } from "./Reel";
import type { ControllerHost } from "../lib/game-controller";
import type { Grid } from "../lib/engine";
import type { SymbolId } from "../lib/math-model";
import { useGame } from "../lib/fsm";
import { audio } from "../lib/audio-manager";

const COLS = 5;
const ROWS = 3;

export interface GameCanvasProps {
  onReady: (host: ControllerHost) => void;
  onBoot?: () => void;
}

const RENDERER_PREFERENCE = ["webgl", "webgpu", "canvas"] as const;

/** True when the stage produced at least one non-transparent pixel. */
function rendererProducedPixels(app: Application): boolean {
  try {
    const renderer = app.renderer as unknown as {
      extract?: { pixels?: (target?: unknown) => { pixels?: Uint8Array } | null };
      gl?: WebGL2RenderingContext | WebGLRenderingContext;
    };
    const extracted = renderer.extract?.pixels?.(app.stage);
    const bytes = extracted?.pixels;
    if (bytes && bytes.length > 0) {
      for (let i = 3; i < bytes.length; i += 4) if (bytes[i] > 0) return true;
      return false;
    }
    const gl = renderer.gl;
    if (gl && typeof gl.readPixels === "function") {
      const px = new Uint8Array(4);
      gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px[3] > 0;
    }
  } catch {
    return true;
  }
  return true;
}

/** Host used when this device cannot rasterise: every call resolves instantly. */
export function createHeadlessHost(): ControllerHost {
  return {
    setBoard: () => undefined,
    spinReels: async (options) => {
      await new Promise<void>((resolve) => setTimeout(resolve, 90));
      options.onStop?.(0);
    },
    playWins: async () => new Promise<void>((resolve) => setTimeout(resolve, 60)),
    settle: () => undefined,
    showWin: async () => new Promise<void>((resolve) => setTimeout(resolve, 40)),
    celebrate: () => undefined,
    showBlessing: () => undefined,
    setMultiplier: () => undefined,
    setAnticipation: () => undefined,
    resetPresentation: () => undefined,
  };
}

interface Spark {
  view: Graphics;
  vx: number;
  vy: number;
  spin: number;
}

export default function GameCanvas({ onReady, onBoot }: GameCanvasProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [painted, setPainted] = useState(true);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    let observer: ResizeObserver | null = null;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const app = new Application();
    appRef.current = app;

    const boot = async () => {
      try {
        await app.init({
          antialias: true,
          backgroundAlpha: 0,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          autoDensity: true,
          width: Math.max(280, mount.clientWidth),
          height: Math.max(200, mount.clientHeight),
          preference: [...RENDERER_PREFERENCE],
          powerPreference: "high-performance",
        });
      } catch (error) {
        console.error("[naga] Pixi failed to initialise", error);
        if (!disposed) {
          setBootError(error instanceof Error ? error.message : "renderer unavailable");
          setPainted(false);
          onReady(createHeadlessHost());
          onBoot?.();
        }
        return;
      }
      if (disposed) {
        app.destroy(true, { children: true });
        return;
      }

      mount.appendChild(app.canvas);
      app.canvas.style.display = "block";
      app.canvas.style.width = "100%";
      app.canvas.style.height = "100%";
      app.canvas.style.touchAction = "none";

      const stage = app.stage;
      const backdrop = new Container();
      const gameRoot = new Container();
      const fxLayer = new Container();
      stage.addChild(backdrop, gameRoot, fxLayer);

      let cellSize = 92;
      let gap = 8;
      let boardW = COLS * cellSize + (COLS - 1) * gap;
      let boardH = ROWS * cellSize + (ROWS - 1) * gap;

      const frame = createGridFrame(boardW, boardH);
      const reelRoot = new Container();
      const glow = new Graphics();
      glow.visible = false;
      const boardGlass = new Graphics();
      gameRoot.addChild(boardGlass, frame, reelRoot, glow);

      const reels: Reel[] = createReels(reelRoot, COLS, cellSize, gap);

      const backdropSprite = createBackground(1500, 1100);
      backdrop.addChild(backdropSprite);

      const multiplierBadge = new Container();
      const badgeBg = new Graphics();
      const badgeText = new Text({
        text: "x1",
        style: new TextStyle({
          fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          fontSize: 22,
          fontWeight: "900",
          fill: 0xfff6d6,
        }),
      });
      badgeText.anchor.set(0.5);
      multiplierBadge.addChild(badgeBg, badgeText);
      fxLayer.addChild(multiplierBadge);

      const banner = new Text({
        text: "",
        style: new TextStyle({
          fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          fontSize: 44,
          fontWeight: "900",
          fill: 0xfff2c4,
          stroke: { color: 0x071a22, width: 9 },
          align: "center",
          dropShadow: { color: 0xffb347, blur: 12, distance: 0, angle: 0, alpha: 0.8 },
        }),
      });
      banner.anchor.set(0.5);
      banner.alpha = 0;
      fxLayer.addChild(banner);

      const winText = new Text({
        text: "",
        style: new TextStyle({
          fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          fontSize: 34,
          fontWeight: "900",
          fill: 0xffffff,
          stroke: { color: 0x0a2a30, width: 7 },
          align: "center",
        }),
      });
      winText.anchor.set(0.5);
      winText.alpha = 0;
      fxLayer.addChild(winText);

      const sparkRoot = new Container();
      fxLayer.addChild(sparkRoot);
      const sparks: Spark[] = [];
      for (let i = 0; i < 80; i += 1) {
        const view = new Graphics();
        const colours = [0xffd76a, 0x7fe3d4, 0xffffff, 0xff9f6b, 0xa78bfa];
        view.circle(0, 0, 3).fill({ color: colours[i % colours.length] });
        view.visible = false;
        sparkRoot.addChild(view);
        sparks.push({ view, vx: 0, vy: 0, spin: 0 });
      }

      const burst = (strength: number) => {
        const count = Math.round(Math.min(1, strength) * sparks.length);
        sparks.forEach((spark, i) => {
          if (i >= count) {
            spark.view.visible = false;
            return;
          }
          spark.view.visible = true;
          spark.view.position.set((Math.random() - 0.5) * 60, (Math.random() - 0.5) * 40);
          spark.vx = (Math.random() - 0.5) * 10;
          spark.vy = -Math.random() * 11 - 3;
          spark.spin = (Math.random() - 0.5) * 0.4;
        });
      };

      const layout = () => {
        const rect = mount.getBoundingClientRect();
        const width = Math.max(220, Math.floor(rect.width));
        const height = Math.max(180, Math.floor(rect.height));
        app.renderer.resize(width, height);

        // Keep a little air around the frame for the gold rim, then fit 5:3.
        const padX = Math.min(30, width * 0.05);
        const padY = Math.min(26, height * 0.06);
        const availableW = width - padX * 2;
        const availableH = height - padY * 2;
        gap = Math.max(4, Math.round(Math.min(availableW, availableH * 1.66) * 0.014));
        cellSize = Math.floor((availableW - (COLS - 1) * gap) / COLS);
        if (cellSize * ROWS + (ROWS - 1) * gap > availableH) {
          cellSize = Math.floor((availableH - (ROWS + 1) * gap) / ROWS);
        }
        cellSize = Math.max(34, cellSize);
        boardW = COLS * cellSize + (COLS - 1) * gap;
        boardH = ROWS * cellSize + (ROWS - 1) * gap;

        gameRoot.position.set((width - boardW) / 2, (height - boardH) / 2);

        frame.clear();
        frame.roundRect(-16, -16, boardW + 32, boardH + 32, 34).fill({ color: 0x04141a, alpha: 0.55 });
        frame.roundRect(-16, -16, boardW + 32, boardH + 32, 34).stroke({ width: 3, color: 0xd8a63a, alpha: 0.9 });
        frame.roundRect(-9, -9, boardW + 18, boardH + 18, 28).stroke({ width: 1.4, color: 0xffe6a7, alpha: 0.55 });
        frame.roundRect(-2, -2, boardW + 4, boardH + 4, 24).stroke({ width: 2, color: 0x2f7d7a, alpha: 0.85 });
        for (const [x, y] of [
          [-16, -16],
          [boardW + 16, -16],
          [-16, boardH + 16],
          [boardW + 16, boardH + 16],
        ]) {
          frame.circle(x, y, 6).fill({ color: 0xffd76a });
          frame.circle(x, y, 2.4).fill({ color: 0xffffff, alpha: 0.9 });
        }

        boardGlass.clear();
        boardGlass.roundRect(-6, -6, boardW + 12, boardH + 12, 22).fill({ color: 0x02151b, alpha: 0.55 });

        glow.clear();
        glow.roundRect(-22, -22, boardW + 44, boardH + 44, 36).stroke({ width: 9, color: 0xffd76a, alpha: 0.9 });
        glow.roundRect(-14, -14, boardW + 28, boardH + 28, 30).stroke({ width: 3, color: 0xfff6d6, alpha: 0.8 });

        const columnHeight = cellSize * WINDOW_ROWS + (WINDOW_ROWS - 1) * gap;
        reels.forEach((reel, index) => {
          reel.resize(cellSize, cellSize, columnHeight, gap);
          reel.container.position.set(index * (cellSize + gap), 0);
        });

        backdropSprite.position.set((width - 1500) / 2, (height - 1100) / 2);
        backdropSprite.scale.set(Math.max(width / 1300, 0.62));
        banner.position.set(width / 2, height * 0.28);
        banner.style.fontSize = Math.round(Math.min(52, Math.max(26, width * 0.055)));
        winText.position.set(width / 2, height * 0.5);
        winText.style.fontSize = Math.round(Math.min(40, Math.max(20, width * 0.042)));
        multiplierBadge.position.set(width - 74, 18);
        badgeBg.clear();
        badgeBg.roundRect(-34, -18, 68, 36, 14).fill({ color: 0x04141a, alpha: 0.75 });
        badgeBg.roundRect(-34, -18, 68, 36, 14).stroke({ width: 1.6, color: 0xffd76a, alpha: 0.8 });
        sparkRoot.position.set(width / 2, height / 2);
      };

      layout();
      observer = new ResizeObserver(layout);
      observer.observe(mount);

      // --- ticker -----------------------------------------------------------------------
      const refPool: SymbolId[] = ["DRAGON", "TIGER", "ELEPHANT", "GEM", "BELL", "FISH", "LEAF", "LOTUS", "TURTLE", "WILD", "PEARL"];
      const tick = () => {
        const dt = app.ticker.deltaMS / 1000;
        reels.forEach((reel) => {
          if (reel.spinning) {
            reel.tick(dt);
            if (Math.random() < 0.25) {
              reel.refill(Array.from({ length: 10 }, () => refPool[Math.floor(Math.random() * refPool.length)]));
            }
          }
        });
        sparks.forEach((spark) => {
          if (!spark.view.visible) return;
          spark.vy += 22 * dt;
          spark.view.x += spark.vx * dt * 6;
          spark.view.y += spark.vy * dt * 6;
          spark.view.rotation += spark.spin * dt * 6;
          if (spark.view.y > app.renderer.height) spark.view.visible = false;
        });
      };
      app.ticker.add(tick);

      // --- host -------------------------------------------------------------------------
      let anticipationTween: gsap.core.Tween | null = null;

      const setBoard: ControllerHost["setBoard"] = (grid) => {
        reels.forEach((reel, index) => reel.setWindow(grid[index] ?? []));
      };

      const spinReels: ControllerHost["spinReels"] = async (options) => {
        if (reducedMotion) {
          await new Promise<void>((resolve) => setTimeout(resolve, 160));
          options.onStop?.(COLS - 1);
          return;
        }
        reels.forEach((reel) => {
          reel.killIdleFloat();
          reel.startSpin();
        });
        audio.duck(options.anticipation);
        const gapMs = 135;
        await Promise.all(
          reels.map((reel, index) => {
            const isLast = index === COLS - 1;
            const extra = options.anticipation && isLast ? 900 : 0;
            const at = Math.max(0, options.duration + index * gapMs + extra);
            return new Promise<void>((resolve) => {
              window.setTimeout(() => {
                void reel
                  .stopOn(currentBoard[index] ?? [], {
                    delay: 0,
                    bounce: true,
                    onLanded: () => {
                      options.onStop?.(index);
                      resolve();
                    },
                  })
                  .then(() => undefined);
              }, Math.max(80, at));
            });
          }),
        );
        audio.duck(false);
        reels.forEach((reel) => reel.startIdleFloat(!reducedMotion && !useGame.getState().turbo));
      };

      let currentBoard: Grid = [];

      const setBoardTracked: ControllerHost["setBoard"] = (grid, options) => {
        currentBoard = grid;
        setBoard(grid);
        void options;
      };

      const playWins: ControllerHost["playWins"] = async (wins, removed, next) => {
        const cellsByReel = new Map<number, number[]>();
        for (const win of wins) {
          for (const [reel, row] of win.cells) {
            const rows = cellsByReel.get(reel) ?? [];
            if (!rows.includes(row)) rows.push(row);
            cellsByReel.set(reel, rows);
          }
        }
        cellsByReel.forEach((rows, reelIndex) => {
          rows.forEach((row) => reels[reelIndex]?.setHighlight(row, true));
        });
        await new Promise<void>((resolve) => setTimeout(resolve, 220));
        cellsByReel.forEach((rows, reelIndex) => {
          rows.forEach((row) => reels[reelIndex]?.popRow(row));
        });
        audio.play("coin");
        await new Promise<void>((resolve) => setTimeout(resolve, useGame.getState().turbo ? 90 : 240));
        cellsByReel.forEach((rows, reelIndex) => {
          rows.forEach((row) => reels[reelIndex]?.setHighlight(row, false));
        });
        void removed;
        // Drop the refilled board in from above the mask.
        currentBoard = next;
        const dropSeconds = useGame.getState().turbo ? 0.16 : 0.3;
        reels.forEach((reel, index) => reel.setWindow(next[index] ?? []));
        await Promise.all(reels.map((reel) => reel.dropIn(dropSeconds)));
      };

      const settle: ControllerHost["settle"] = (grid) => setBoardTracked(grid);

      const showWin: ControllerHost["showWin"] = async (amount, x) => {
        winText.text = `+${Math.round(amount).toLocaleString("en-US")}${x >= 5 ? `  ·  ${x.toFixed(1)}x` : ""}`;
        winText.alpha = 0;
        winText.scale.set(0.7);
        await new Promise<void>((resolve) => {
          gsap
            .timeline({ onComplete: resolve })
            .to(winText, { alpha: 1, duration: 0.12 })
            .to(winText.scale, { x: 1, y: 1, duration: 0.34, ease: "back.out(2)" }, 0)
            .to(winText, { alpha: 0, duration: 0.3, delay: 0.75 });
        });
      };

      const celebrate: ControllerHost["celebrate"] = (kind, payload) => {
        const labels: Record<string, string> = {
          free: "ฟรีสปิน! · FREE SPINS",
          big: "บิ๊กวิน! · BIG WIN",
          mega: "เมก้าวิน! · MEGA WIN",
          epic: "อีพิควิน! · EPIC WIN",
          max: "แม็กซ์วิน! · MAX WIN",
          jackpot: payload?.jackpot ? `แจ็คพอต ${payload.jackpot.toUpperCase()}` : "แจ็คพอต!",
        };
        burst(kind === "jackpot" ? 1 : kind === "free" ? 0.55 : 0.85);
        banner.text = labels[kind] ?? "";
        banner.alpha = 0;
        banner.scale.set(0.75);
        gsap
          .timeline()
          .to(banner, { alpha: 1, duration: 0.12 })
          .to(banner.scale, { x: 1, y: 1, duration: 0.32, ease: "back.out(2.2)" }, 0)
          .to(banner, { alpha: 0, duration: 0.35, delay: kind === "jackpot" ? 1.8 : 0.9 })
          .to(banner.scale, { x: 1.05, y: 1.05, duration: 0.3 }, 0);
        if (kind === "jackpot" || kind === "max" || kind === "epic") burst(1);
      };

      const showBlessing: ControllerHost["showBlessing"] = (cells) => {
        cells.forEach(([reelIndex, row]) => {
          const reel = reels[reelIndex];
          if (!reel) return;
          reel.setHighlight(row, true);
          window.setTimeout(() => reel.setHighlight(row, false), 900);
        });
      };

      const setMultiplier: ControllerHost["setMultiplier"] = (value) => {
        badgeText.text = `x${value % 1 === 0 ? value : value.toFixed(1)}`;
        badgeText.style.fill = value >= 10 ? 0xff9f6b : value >= 5 ? 0xffd76a : 0xfff6d6;
      };

      const setAnticipation: ControllerHost["setAnticipation"] = (active) => {
        glow.visible = active;
        anticipationTween?.kill();
        if (active && !reducedMotion) {
          glow.alpha = 0.35;
          anticipationTween = gsap.to(glow, {
            alpha: 1,
            duration: 0.35,
            yoyo: true,
            repeat: -1,
            ease: "sine.inOut",
          });
        } else {
          glow.alpha = 1;
        }
      };

      const resetPresentation: ControllerHost["resetPresentation"] = () => {
        reels.forEach((reel) => reel.clearHighlights());
        banner.alpha = 0;
        winText.alpha = 0;
        if (useGame.getState().mode !== "free") badgeText.text = "x1";
      };

      const host: ControllerHost = {
        setBoard: setBoardTracked,
        spinReels,
        playWins,
        settle,
        showWin,
        celebrate,
        showBlessing,
        setMultiplier,
        setAnticipation,
        resetPresentation,
      };

      onReady(host);
      onBoot?.();

      window.setTimeout(() => {
        if (disposed) return;
        const ok = rendererProducedPixels(app);
        if (!ok) {
          console.warn("[naga] renderer produced no pixels — falling back to the headless host");
          setPainted(false);
          setBootError("canvas produced no pixels (GPU blocked)");
          onReady(createHeadlessHost());
        }
      }, 500);
    };

    void boot();

    return () => {
      disposed = true;
      observer?.disconnect();
      appRef.current?.destroy(true, { children: true });
      appRef.current = null;
      audio.suspend();
    };
  }, [onReady, onBoot]);

  return (
    <div className="relative h-full w-full">
      <div ref={mountRef} className="absolute inset-0" />
      {bootError ? (
        <div className="pointer-events-none absolute inset-3 rounded-2xl border border-amber-300/40 bg-[#04141a]/80 p-3 text-center text-[10px] font-bold leading-snug text-amber-200">
          กราฟิกเร่งความเร็วใช้ไม่ได้ — เกมยังเล่นได้ปกติ
          <br />
          <span className="text-amber-100/70">Hardware acceleration unavailable · gameplay still live</span>
          {!painted ? null : null}
        </div>
      ) : null}
    </div>
  );
}
