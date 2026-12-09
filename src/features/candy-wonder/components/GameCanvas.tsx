"use client";

/**
 * Candy Wonderland — PixiJS stage.
 *
 * Responsibilities:
 *  - boot a PixiJS v8 Application into the middle flex cell of the page,
 *  - keep the 6:5 stage letterboxed inside that cell via ResizeObserver (never overflow),
 *  - own the Ticker, the six reels, the masks, the confetti and the anticipation glow,
 *  - implement `ControllerHost` so the round orchestrator can drive the visuals.
 *
 * The React tree only ever renders a <div>; every symbol is a pooled Pixi object.
 */

import { useEffect, useRef, useState } from "react";
import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import gsap from "gsap";
import { createBackground, createGridFrame } from "./art";
import { createReels, WINDOW_ROWS, type Reel } from "./Reel";
import { publishBoard } from "./board-bridge";
import DomBoard from "./DomBoard";
import type { Cell } from "../lib/tumble-logic";
import type { SymbolId } from "../lib/math-model";
import type { ControllerHost } from "../lib/game-controller";
import { audio } from "../lib/audio-manager";
import { useGame } from "../lib/fsm";

export interface GameCanvasProps {
  /** Registers the host implementation with the page (which owns the controller). */
  onReady: (host: ControllerHost) => void;
  /** Called once the Pixi app is alive so the page can enable the spin button. */
  onBoot?: () => void;
  /** Thai locale, forwarded to the HTML fallback board. */
  th?: boolean;
}

interface FloatSprite {
  view: Graphics;
  vx: number;
  vy: number;
  spin: number;
  phase: number;
}

const COLS = 6;
const ROWS = 5;
/**
 * The host the controller talks to when the Pixi stage could not start.
 *
 * Every visual call resolves immediately and every delay is skipped, so a round still runs its
 * maths, pays out and advances the FSM — the player keeps a working game deck (spin, bet, buy,
 * auto) even if this device cannot rasterise the reel window. It implements `ControllerHost`
 * exactly, so nothing in the controller needs to know the difference.
 */
function createHeadlessHost(): ControllerHost {
  return {
    setReelWindow: (columns) => publishBoard(columns),
    spinReels: async (options) => {
      options.onStop?.(0);
    },
    playWins: async () => undefined,
    playTumble: async () => undefined,
    showWin: async () => undefined,
    celebrate: () => undefined,
    setAnticipation: () => undefined,
  };
}


/**
 * Renderer preferences, tried in order inside a single `init` call.
 *
 * This is the fix for the "blank cabinet" report. With Pixi v8 a *string* preference is a fallback
 * chain (`webgl` → `webgpu` → `canvas`), but an *array* preference is taken literally: if WebGL
 * cannot be created the whole `init` rejects and nothing is ever drawn. The stage used to ask for
 * `"webgl"` alone, so a device with a blocked/blacklisted GPU context (Chrome with hardware
 * acceleration off, a locked-down in-app browser, low-memory iOS) threw away the entire game while
 * the React chrome kept rendering perfectly — exactly the reported screenshot.
 *
 * Listing WebGL first and Canvas2D last keeps hardware acceleration whenever it exists, and keeps
 * the game *playable* everywhere else instead of leaving an empty pink panel.
 */
const RENDERER_PREFERENCE = ["webgl", "webgpu", "canvas"] as const;

/**
 * Verifies the renderer actually produced pixels — and only reports failure on real evidence.
 *
 * `app.init` resolving is not proof that anything was drawn: a lost, blacklisted or software-only
 * GPU can hand back a perfectly valid WebGL context whose draw calls silently go nowhere. That is
 * the second half of the "blank cabinet" report — the chrome paints, the canvas stays empty, and
 * no error is ever raised.
 *
 * ## Why the previous probe was unreliable
 *
 * It asked `extract.pixels(stage)` two frames after mount and read a single "no alpha anywhere"
 * as proof the device was broken. On the first frames that question cannot be answered honestly:
 *
 *  - symbols fade in with GSAP, so early frames legitimately have alpha ≈ 0 in most cells;
 *  - the Canvas2D fallback renderer answers `extract.pixels` differently from WebGL, and a
 *    `{ pixels: null }` reply was read as "nothing painted";
 *  - two frames is before the ticker has presented a frame at all on a busy iPad.
 *
 * A false negative is expensive: it hides the canvas, shows the "reels paused" notice and
 * downgrades a healthy device. So the probe now requires *evidence of failure*:
 *
 *  1. extraction that throws or returns nothing is inconclusive → keep the canvas;
 *  2. real bytes that are implausibly short are inconclusive → keep the canvas;
 *  3. an all-zero alpha buffer is a genuine "drew nothing" — and even then the caller retries
 *     after the board has settled before giving anything up.
 *
 * Returns `null` when the renderer cannot be judged.
 */
export function probeStagePixels(app: Application): boolean | null {
  try {
    const renderer = app.renderer as unknown as {
      extract?: { pixels?: (target?: unknown) => { pixels?: Uint8Array } | null };
      gl?: WebGL2RenderingContext | WebGLRenderingContext;
      canvas?: HTMLCanvasElement;
    };
    const extracted = renderer.extract?.pixels?.(app.stage);
    const bytes = extracted?.pixels;
    if (bytes && bytes.length > 0) {
      // A truncated or garbage buffer cannot be read as an image, so it proves nothing either way.
      if (bytes.length < 64) return null;
      for (let i = 3; i < bytes.length; i += 4) {
        if (bytes[i] > 0) return true;
      }
      return false;
    }
    // WebGL without the extract extension: ask the context directly.
    const gl = renderer.gl;
    if (gl && typeof gl.readPixels === "function") {
      const px = new Uint8Array(4);
      gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px[3] > 0;
    }
    // 2D canvas: sample the actual bitmap instead of guessing.
    const canvas = renderer.canvas;
    const ctx = canvas?.getContext?.("2d") as CanvasRenderingContext2D | null;
    if (ctx && canvas) {
      const data = ctx.getImageData(0, 0, Math.max(1, canvas.width | 0), Math.max(1, canvas.height | 0)).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) return true;
      }
      return false;
    }
  } catch {
    // A probe failure must never be treated as a game failure.
    return null;
  }
  return null;
}


export default function GameCanvas({ onReady, onBoot, th = false }: GameCanvasProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const hostRef = useRef<ControllerHost | null>(null);
  const bootedRef = useRef(false);
  /** True when the GPU path is unavailable and the HTML reel board is standing in for it. */
  const [stageFailed, setStageFailed] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;
    let removeTicker: (() => void) | null = null;
    let watchdog: number = 0;
    const reducedMotion =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const app = new Application();
    appRef.current = app;

    const boot = async () => {
      await app.init({
        antialias: true,
        backgroundAlpha: 0,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
        width: Math.max(320, mount.clientWidth),
        height: Math.max(240, mount.clientHeight),
        preference: [...RENDERER_PREFERENCE],
        powerPreference: "high-performance",
      });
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

      // --- layout -------------------------------------------------------------------------
      let cellSize = 64;
      let gap = 6;
      let boardW = COLS * (cellSize + gap);
      let boardH = ROWS * (cellSize + gap);
      let stageScale = 1;
      let columnHeight = 0;

      const frame = createGridFrame(boardW, boardH);
      const reelRoot = new Container();
      const boardShadow = new Graphics();
      const glow = new Graphics();
      glow.visible = false;
      gameRoot.addChild(boardShadow, frame, reelRoot, glow);

      const reels: Reel[] = createReels(reelRoot, COLS, cellSize, gap);
      columnHeight = (cellSize + gap) * ROWS;

      // The backdrop is a 2x-supersampled candy field, scrolled slowly for parallax life.
      backdrop.addChild(createBackground(1600, 1200));

      const confetti: FloatSprite[] = [];
      const confettiRoot = new Container();
      fxLayer.addChild(confettiRoot);

      const winText = new Text({
        text: "",
        style: new TextStyle({
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
          fontSize: 46,
          fontWeight: "900",
          fill: 0xffffff,
          stroke: { color: 0xd6337c, width: 8 },
          align: "center",
          dropShadow: { color: 0x7a1240, blur: 8, distance: 3, angle: Math.PI / 3, alpha: 0.5 },
        }),
      });
      winText.anchor.set(0.5);
      winText.alpha = 0;
      fxLayer.addChild(winText);

      const layout = () => {
        const rect = mount.getBoundingClientRect();
        const width = Math.max(200, Math.floor(rect.width));
        const height = Math.max(160, Math.floor(rect.height));
        app.renderer.resize(width, height);

        const aspect = COLS / ROWS;
        const pad = Math.min(24, width * 0.04);
        const availW = width - pad * 2;
        const availH = height - pad * 2;
        const fitW = Math.min(availW, availH * aspect);
        const boardWidth = fitW;
        cellSize = Math.floor((boardWidth - (COLS - 1) * gap) / COLS);
        gap = Math.max(3, Math.round(cellSize * 0.08));
        boardW = COLS * cellSize + (COLS - 1) * gap;
        boardH = ROWS * cellSize + (ROWS - 1) * gap;
        stageScale = boardWidth / (COLS * (cellSize + gap));

        gameRoot.position.set((width - boardW) / 2, (height - boardH) / 2);
        gameRoot.scale.set(1);

        frame.clear();
        frame.roundRect(-12, -12, boardW + 24, boardH + 24, 24).fill({ color: 0xffffff, alpha: 0.18 });
        frame.roundRect(-12, -12, boardW + 24, boardH + 24, 24).stroke({ width: 2.5, color: 0xffffff, alpha: 0.65 });

        boardShadow.clear();
        boardShadow.roundRect(-18, -10, boardW + 36, boardH + 42, 28).fill({ color: 0xb04a78, alpha: 0.18 });

        glow.clear();
        glow.roundRect(-22, -22, boardW + 44, boardH + 44, 28);
        glow.stroke({ width: 10, color: 0xffe066, alpha: 0.85 });
        glow.roundRect(-14, -14, boardW + 28, boardH + 28, 24).stroke({ width: 4, color: 0xfff6c9, alpha: 0.9 });

        columnHeight = cellSize * WINDOW_ROWS + (WINDOW_ROWS - 1) * gap;
        reels.forEach((reel, i) => {
          reel.resize(cellSize, cellSize, columnHeight, gap);
          reel.container.position.set(i * (cellSize + gap), 0);
        });
        backdrop.position.set((width - 1600) / 2, (height - 1200) / 2);
        backdrop.scale.set(Math.max(width / 1400, 0.6));
        winText.position.set(width / 2, height * 0.32);
        confettiRoot.position.set(width / 2, height / 2);
        void stageScale;
      };

      // --- host implementation ----------------------------------------------------------
      const ensureConfetti = (count: number) => {
        while (confetti.length < count) {
          const view = new Graphics();
          const colors = [0xff8fab, 0xffd166, 0x80ed99, 0x4cc9f0, 0xc084fc, 0xffffff];
          const color = colors[confetti.length % colors.length];
          view.roundRect(-6, -3, 12, 6, 3).fill({ color });
          view.circle(0, 0, 2).fill({ color: 0xffffff, alpha: 0.8 });
          view.visible = false;
          confettiRoot.addChild(view);
          confetti.push({
            view,
            vx: 0,
            vy: 0,
            spin: 0,
            phase: Math.random() * Math.PI * 2,
          });
        }
      };
      ensureConfetti(90);

      const burst = (strength: number) => {
        confetti.forEach((piece, i) => {
          if (i > strength * 90) {
            piece.view.visible = false;
            return;
          }
          piece.view.visible = true;
          piece.view.position.set((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40);
          piece.view.rotation = Math.random() * Math.PI;
          piece.vx = (Math.random() - 0.5) * 9;
          piece.vy = -Math.random() * 9 - 2;
          piece.spin = (Math.random() - 0.5) * 0.35;
        });
      };

      const tickConfetti = (deltaMS: number) => {
        const dt = Math.min(2.5, deltaMS / 16.6667);
        confetti.forEach((piece) => {
          if (!piece.view.visible) return;
          piece.vy += 0.22 * dt;
          piece.view.x += piece.vx * dt;
          piece.view.y += piece.vy * dt;
          piece.view.rotation += piece.spin * dt;
          if (piece.view.y > app.renderer.height) piece.view.visible = false;
        });
      };

      let anticipationTween: gsap.core.Tween | null = null;
      const setAnticipation = (active: boolean) => {
        glow.visible = active;
        anticipationTween?.kill();
        if (active) {
          glow.alpha = 0.35;
          anticipationTween = gsap.to(glow, { alpha: 1, duration: 0.4, yoyo: true, repeat: -1, ease: "sine.inOut" });
        } else {
          glow.alpha = 1;
        }
      };

      const setReelWindow = (columns: Cell[][]) => {
        reels.forEach((reel, i) => {
          const column = columns[i] ?? [];
          reel.setWindow(column);
        });
        // Keep the HTML fallback board in step with the GPU one, so switching between the two
        // (a lost context, a device that cannot rasterise) never shows a stale round.
        publishBoard(columns);
      };

      const spinReels: ControllerHost["spinReels"] = async (options) => {
        const { columns, startDelayMs, spinMs, stopDelayMs, anticipationReels = [], onStop } = options;
        const anticipation = new Set(anticipationReels);
        ensureConfetti(90);
        audio.duck(false);

        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, startDelayMs);
        });

        reels.forEach((reel, i) => {
          reel.killIdleFloat();
          reel.startSpin();
          if (anticipation.has(i)) reel.setAnticipation(true);
        });

        const landing = reels.map((reel, i) => {
          const delay = spinMs + i * stopDelayMs + (anticipation.has(i) ? spinMs * 1.6 : 0);
          const column = columns[i] ?? [];
          return new Promise<void>((resolve) => {
            window.setTimeout(() => {
              if (anticipation.has(i)) {
                reel.setAnticipation(false);
                options.onAnticipation?.(false);
              }
              void reel
                .stopOn(column, {
                  delay: 0,
                  bounce: !reducedMotion,
                  onLanded: () => {
                    onStop?.(i);
                    resolve();
                  },
                })
                .then(() => undefined);
            }, delay);
          });
        });

        // While the reels free-spin, the ticker refills recycled slots with random symbols.
        const refillPool: SymbolId[] = ["BEAR", "TRUFFLE", "LOLLIPOP", "JELLY", "STRIPED", "LAYER", "PINK", "WILD", "SCATTER", "COIN", "MYSTERY"];
        const spinUntil = performance.now() + spinMs + reels.length * stopDelayMs + 400;
        const refillTick = () => {
          if (performance.now() > spinUntil) return;
          reels.forEach((reel) => {
            if (reel.spinning) {
              const pick = Array.from({ length: 12 }, () => refillPool[Math.floor(Math.random() * refillPool.length)]);
              reel.refill(pick);
            }
          });
          requestAnimationFrame(refillTick);
        };
        requestAnimationFrame(refillTick);

        await Promise.all(landing);
        reels.forEach((reel, i) => {
          reel.startIdleFloat(!reducedMotion && !useGame.getState().turbo);
          void i;
        });
      };

      const playWins: ControllerHost["playWins"] = async (cells, totalX) => {
        if (cells.length === 0) return;
        const byReel = new Map<number, number[]>();
        cells.forEach(({ col, row }) => {
          const rows = byReel.get(col) ?? [];
          rows.push(row);
          byReel.set(col, rows);
        });
        byReel.forEach((rows, col) => reels[col]?.highlightRows(rows, true));
        await new Promise<void>((resolve) => {
          let pending = byReel.size;
          if (pending === 0) resolve();
          byReel.forEach((rows, col) => {
            reels[col]?.popRows(rows, () => {
              pending -= 1;
              if (pending === 0) resolve();
            });
          });
        });
        audio.play("win", 1 + Math.min(0.6, totalX / 100));
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, useGame.getState().turbo ? 60 : 160);
        });
        byReel.forEach((rows, col) => reels[col]?.highlightRows(rows, false));
      };

      const playTumble: ControllerHost["playTumble"] = async (columns) => {
        const duration = useGame.getState().turbo ? 0.16 : 0.3;
        await Promise.all(
          reels.map(
            (reel, i) =>
              new Promise<void>((resolve) => {
                const column = columns[i] ?? [];
                gsap.to(reel.container, {
                  alpha: 0.35,
                  duration: duration * 0.4,
                  onComplete: () => {
                    reel.setWindow(column);
                    gsap.to(reel.container, {
                      alpha: 1,
                      duration: duration * 0.6,
                      onComplete: () => resolve(),
                    });
                  },
                });
              }),
          ),
        );
        audio.play("cascade");
      };

      const showWin: ControllerHost["showWin"] = async (amount, x) => {
        winText.text = x >= 1 ? `${x.toFixed(2)}x` : `+${amount.toFixed(2)}`;
        const tone = x >= 40 ? 0xd6337c : x >= 10 ? 0xe0a82e : 0x9b5de5;
        winText.style.fill = 0xffffff;
        winText.style.stroke = { color: tone, width: 8 };
        winText.alpha = 0;
        winText.scale.set(0.6);
        await new Promise<void>((resolve) => {
          gsap
            .timeline({ onComplete: () => resolve() })
            .to(winText, { alpha: 1, duration: 0.16, ease: "back.out(2)" })
            .to(winText.scale, { x: 1, y: 1, duration: 0.28, ease: "back.out(1.8)" }, 0)
            .to(winText, { alpha: 0, duration: 0.3, delay: x >= 40 ? 1.1 : 0.55 });
        });
      };

      const celebrate: ControllerHost["celebrate"] = (tier) => {
        const strength = tier === "max" ? 1 : tier === "epic" ? 0.8 : tier === "mega" ? 0.6 : 0.4;
        burst(strength);
      };

      const host: ControllerHost = {
        setReelWindow,
        spinReels,
        playWins,
        playTumble,
        showWin,
        celebrate,
        setAnticipation,
      };
      hostRef.current = host;

      // --- ticker ------------------------------------------------------------------------
      const tickerFn = (ticker: { deltaMS: number }) => {
        const dt = ticker.deltaMS / 1000;
        reels.forEach((reel) => {
          if (reel.spinning) reel.tick(Math.min(0.05, dt));
        });
        if (confetti.some((piece) => piece.view.visible)) tickConfetti(ticker.deltaMS);
        backdrop.y += Math.sin(performance.now() / 4200) * 0.06;
      };
      app.ticker.add(tickerFn);
      removeTicker = () => app.ticker.remove(tickerFn);

      // Seed the window with a static board so the first paint is never empty.
      const seed: Cell[][] = Array.from({ length: COLS }, (_, col) =>
        Array.from({ length: ROWS }, (_, row) => {
          const pool: SymbolId[] = ["BEAR", "TRUFFLE", "LOLLIPOP", "JELLY", "STRIPED", "LAYER", "PINK"];
          return { symbol: pool[(col * ROWS + row) % pool.length], wildMult: 0, coin: 0, split: 1 };
        }),
      );
      setReelWindow(seed);
      reels.forEach((reel) => reel.startIdleFloat(!reducedMotion));

      layout();
      resizeObserver = new ResizeObserver(() => layout());
      resizeObserver.observe(mount);
      window.addEventListener("orientationchange", layout);

      onReady(host);
      if (!bootedRef.current) {
        bootedRef.current = true;
        onBoot?.();
      }

      // `init` resolving does not prove a single pixel reached the screen. Give the board real
      // time to settle (the idle float and the first GSAP fades take ~1s), then look. A "no
      // pixels" answer is retried twice before the DOM board takes over, because the cost of a
      // wrong verdict — hiding a perfectly healthy canvas — is far worse than a late fallback.
      let attempts = 0;
      watchdog = window.setInterval(() => {
        if (disposed || !app.renderer) return;
        attempts += 1;
        const verdict = probeStagePixels(app);
        if (verdict === true || verdict === null) {
          window.clearInterval(watchdog);
          watchdog = 0;
          return;
        }
        if (attempts < 3) return;
        window.clearInterval(watchdog);
        watchdog = 0;
        console.warn("[candy-wonder] renderer drew nothing after retries; using the HTML reel board");
        setStageFailed(true);
      }, 700);

      // A lost GPU context is momentary on iOS (backgrounding the tab, memory pressure). Listen
      // for it instead of treating the resulting empty frame as a dead device.
      const onContextLost = () => {
        if (disposed) return;
        console.warn("[candy-wonder] GPU context lost; waiting for restore");
        setStageFailed(true);
      };
      const onContextRestored = () => {
        if (disposed) return;
        console.info("[candy-wonder] GPU context restored; resuming the canvas");
        setStageFailed(false);
        layout();
      };
      const canvasEl = app.canvas;
      canvasEl.addEventListener("webglcontextlost", onContextLost, false);
      canvasEl.addEventListener("webglcontextrestored", onContextRestored, false);
      canvasEl.addEventListener("contextlost", onContextLost, false);
      canvasEl.addEventListener("contextrestored", onContextRestored, false);

      return () => {
        window.removeEventListener("orientationchange", layout);
        canvasEl.removeEventListener("webglcontextlost", onContextLost);
        canvasEl.removeEventListener("webglcontextrestored", onContextRestored);
        canvasEl.removeEventListener("contextlost", onContextLost);
        canvasEl.removeEventListener("contextrestored", onContextRestored);
      };
    };

    let cleanup: (() => void) | null = null;
    // `boot` used to be fired without a handler, so a rejected `app.init` left the cabinet on an
    // empty panel forever and the spin button stayed disabled with no explanation. Any renderer
    // failure is now surfaced in the UI itself instead of vanishing into an unhandled rejection.
    boot()
      .then((fn) => {
        cleanup = fn ?? null;
      })
      .catch((error: unknown) => {
        if (disposed) return;
        console.error("[candy-wonder] Pixi stage failed to start:", error);
        // A dead canvas must never lock the player out: hand the controller a no-op host so spins
        // still settle their maths and the deck stays interactive, and show the HTML board so the
        // round is still visible.
        setStageFailed(true);
        onReady(createHeadlessHost());
        // `booted` gates the spin button. Leaving it false here is what made the cabinet look
        // "not playable at all" rather than "not animated".
        if (!bootedRef.current) {
          bootedRef.current = true;
          onBoot?.();
        }
      });

    return () => {
      disposed = true;
      window.clearInterval(watchdog);
      resizeObserver?.disconnect();
      resizeObserver = null;
      cleanup?.();
      removeTicker?.();
      hostRef.current = null;
      gsap.killTweensOf("*");
      try {
        app.destroy(true, { children: true });
      } catch {
        // The app may already have been torn down by a fast route change.
      }
      appRef.current = null;
    };
  }, [onBoot, onReady]);

  return (
    <div className="relative h-full w-full">
      <div
        ref={mountRef}
        className="h-full w-full"
        aria-label="Candy Wonderland reel grid"
        role="img"
        aria-hidden={stageFailed}
        style={stageFailed ? { display: "none" } : undefined}
      />
      {stageFailed && (
        // Not a placeholder and not a dead end: this is a real 6x5 reel window driven by the same
        // round data as the GPU path, so the cabinet stays fully playable on devices with no
        // usable canvas. There is no "cannot draw" notice to dismiss any more.
        <DomBoard th={th} />
      )}
    </div>
  );
}
