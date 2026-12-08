// Despite its name, this Pixi compatibility module REPLACES eval-based code
// generation with static implementations, preserving production CSP.
import "pixi.js/unsafe-eval";
import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
  Rectangle,
  type Spritesheet,
} from "pixi.js";
import { animateSlot, loopSlot, slotResolution } from "../slot-animation";
import { REEL_LOOP_MS, reelLoopOffset, reelStopOffset } from "../reel-motion";
import {
  ATTRACT_GRID,
  SYMBOLS,
  REELS,
  ROWS,
  cellId,
  type SolaraGrid,
  type SolaraSymbol,
} from "@/lib/solara";

const CELL = 120,
  WIDTH = CELL * REELS,
  HEIGHT = CELL * ROWS;
const COLORS: Record<string, number> = {
  A: 0x75d4b4,
  K: 0xcda6ef,
  Q: 0x77cbe3,
  J: 0xd9aa73,
};
const easeInOut = (v: number) =>
  v < 0.5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2;

/** Pixi owns all per-frame work; React sees only semantic stage transitions. */
export class SolaraRenderer {
  private app = new Application();
  private root = new Container();
  private cells: Container[] = [];
  private art: Sprite[] = [];
  private spinLayer = new Container({ visible: false });
  private strips: Container[] = [];
  private stripArt: Sprite[][] = [];
  private generated: Texture[] = [];
  private resize: ResizeObserver | null = null;
  private highlights: Sprite[] = [];
  private textureViews: Texture[] = [];
  private textures: Record<string, Texture> = {};
  private grid: SolaraGrid = ATTRACT_GRID;
  private disposed = false;
  private playing = false;
  private leadIn: (() => void) | null = null;
  private reduced = false;
  private visibility = () => {
    if (this.disposed) return;
    if (document.hidden) this.app.ticker.stop();
    else if (this.playing) this.app.ticker.start();
  };

  static async create(host: HTMLElement, onProgress: (n: number) => void) {
    const renderer = new SolaraRenderer();
    try {
      await renderer.init(host, onProgress);
      return renderer;
    } catch (error) {
      renderer.destroy();
      throw error;
    }
  }
  private async init(host: HTMLElement, progress: (n: number) => void) {
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    await document.fonts.ready;
    progress(0.15);
    await this.app.init({
      width: WIDTH,
      height: HEIGHT,
      backgroundAlpha: 0,
      antialias: false,
      resolution: slotResolution(
        host.clientWidth || WIDTH,
        WIDTH,
        devicePixelRatio,
      ),
      autoStart: false,
      autoDensity: true,
      preference: ["webgl"],
      powerPreference: "low-power",
    });
    progress(0.4);
    // The site deliberately disallows blob workers. Decode this small local atlas
    // on the main thread instead of weakening the site-wide CSP.
    Assets.setPreferences({ preferWorkers: false });
    const sheet = await Assets.load<Spritesheet>("/games/solara/symbols.json");
    this.prepareTextures(sheet);
    this.app.canvas.setAttribute("aria-hidden", "true");
    this.app.canvas.style.width = "100%";
    this.app.canvas.style.height = "100%";
    this.app.canvas.style.display = "block";
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.root);
    for (let reel = 0; reel < REELS; reel++) {
      for (let row = 0; row < ROWS; row++) {
        const id = cellId(reel, row);
        const cell = new Container({ x: reel * CELL, y: row * CELL });
        const base = new Sprite(
          this.textures[(reel + row) % 2 ? "base:odd" : "base:even"],
        );
        const glow = new Sprite(this.textures.glow);
        glow.alpha = 0;
        glow.visible = false;
        cell.addChild(base, glow);
        this.highlights[id] = glow;
        this.cells[id] = cell;
        this.root.addChild(cell);
        const placeholder = new Sprite(Texture.EMPTY);
        // makeSymbol positions artwork at the cell centre; the default top-left
        // anchor shifted every settled symbol half a cell and clipped the edges.
        placeholder.anchor.set(0.5);
        cell.addChild(placeholder);
        this.art[id] = placeholder;
      }
    }
    // Both layers fill the canvas viewport. Native framebuffer clipping already
    // clips offscreen reel/cascade geometry; duplicate full-canvas stencil masks
    // add passes/batch breaks without changing the visible clip.
    this.app.stage.addChild(this.spinLayer);
    for (let reel = 0; reel < REELS; reel++) {
      const strip = new Container({ x: reel * CELL });
      this.spinLayer.addChild(strip);
      this.strips.push(strip);
      this.stripArt[reel] = Array.from({ length: ROWS * 4 }, () => {
        const art = new Sprite(Texture.EMPTY);
        art.anchor.set(0.5);
        strip.addChild(art);
        return art;
      });
    }
    this.setGrid(this.grid);
    // Compile/upload the strip path under the loading screen, before accepting spins.
    this.spinLayer.visible = true;
    this.art.forEach((art) => (art.visible = false));
    this.app.render();
    this.spinLayer.visible = false;
    this.art.forEach((art) => (art.visible = true));
    this.app.render();
    // The CSS ambient layer supplies decoration. Do not redraw a settled WebGL
    // board continuously for particles/rotation, or interleave them with reels.
    document.addEventListener("visibilitychange", this.visibility);
    this.app.ticker.maxFPS = 60;
    this.resize = new ResizeObserver(() => {
      if (this.disposed) return;
      const resolution = slotResolution(
        host.clientWidth || WIDTH,
        WIDTH,
        devicePixelRatio,
      );
      if (Math.abs(this.app.renderer.resolution - resolution) < 0.01) return;
      this.app.renderer.resolution = resolution;
      this.app.renderer.resize(WIDTH, HEIGHT);
      this.app.canvas.style.width = "100%";
      this.app.canvas.style.height = "100%";
      if (!this.app.ticker.started) this.app.render();
    });
    this.resize.observe(host);
    this.app.render();
    progress(1);
  }
  private prepareTextures(sheet: Spritesheet) {
    // All symbols, cell backgrounds and highlights share one GPU source. Avoid
    // breaking batches between letters, art and per-cell Graphics during cascades.
    const atlas = new Container();
    const frames: Array<{ name: string; frame: Rectangle }> = [];
    const add = (name: string, node: Container) => {
      const index = frames.length;
      const x = 2 + (index % 8) * 124,
        y = 2 + Math.floor(index / 8) * 124;
      node.position.set(x, y);
      atlas.addChild(node);
      frames.push({ name, frame: new Rectangle(x, y, CELL, CELL) });
    };
    for (const symbol of SYMBOLS) {
      const image = COLORS[symbol]
        ? new Text({
            text: symbol,
            style: {
              fontFamily: "Cinzel",
              fontSize: 67,
              fontWeight: "800",
              fill: COLORS[symbol],
              stroke: { color: 0x153435, width: 3 },
              dropShadow: {
                color: 0x000000,
                alpha: 0.65,
                blur: 2,
                distance: 4,
              },
            },
          })
        : new Sprite(sheet.textures[symbol === "wild" ? "sun" : symbol]);
      image.width = CELL;
      image.height = CELL;
      add(symbol, image);
    }
    for (const [name, color] of [
      ["base:odd", 0x082d31],
      ["base:even", 0x0b3739],
    ] as const)
      add(
        name,
        new Graphics()
          .roundRect(2, 2, CELL - 4, CELL - 4, 6)
          .fill({ color, alpha: 0.7 })
          .stroke({ color: 0xcaa35b, alpha: 0.11, width: 1 }),
      );
    add(
      "glow",
      new Graphics()
        .roundRect(3, 3, CELL - 6, CELL - 6, 7)
        .fill({ color: 0xf5c875, alpha: 0.14 })
        .stroke({ color: 0xffdf87, width: 2 }),
    );
    try {
      const texture = this.app.renderer.generateTexture({
        target: atlas,
        frame: new Rectangle(0, 0, 1024, 256),
        resolution: 1,
        antialias: false,
        textureSourceOptions: {
          scaleMode: "linear",
          autoGenerateMipmaps: false,
        },
      });
      this.generated.push(texture);
      for (const { name, frame } of frames) {
        const view = new Texture({ source: texture.source, frame });
        this.textures[name] = view;
        this.textureViews.push(view);
      }
    } finally {
      atlas.destroy({ children: true });
    }
  }
  private makeSymbol(symbol: SolaraSymbol, id: number) {
    const art = this.art[id];
    art.texture = this.textures[symbol];
    const size = symbol === "wild" || symbol === "scatter" ? 116 : 109;
    art.width = size;
    art.height = size;
    art.position.set(CELL / 2, CELL / 2);
  }

  setGrid(grid: SolaraGrid, render = true) {
    if (this.disposed || !this.cells.length) return;
    this.grid = grid;
    grid.forEach((column, reel) =>
      column.forEach((symbol, row) =>
        this.makeSymbol(symbol, cellId(reel, row)),
      ),
    );
    this.clearHighlights();
    this.prepareReels(grid);
    if (render && !this.app.ticker.started) this.app.render();
  }
  clearHighlights() {
    this.highlights.forEach((g) => {
      g.alpha = 0;
      g.visible = false;
    });
    this.art.forEach((a) => {
      a.alpha = 1;
      a.rotation = 0;
    });
  }
  private async tween(
    ms: number,
    frame: (p: number) => void,
    signal: AbortSignal,
  ) {
    this.app.ticker.maxFPS = 60;
    try {
      await animateSlot(
        this.app,
        this.reduced ? Math.min(ms, 70) : ms,
        frame,
        signal,
        false,
      );
    } finally {
      this.app.ticker.maxFPS = 60;
    }
  }

  private prepareReels(grid: SolaraGrid) {
    for (let reel = 0; reel < REELS; reel++) {
      this.strips[reel].y = 0;
      const sequence = [
        ...grid[reel],
        ...grid[(reel + 2) % REELS],
        ...grid[reel],
        ...grid[reel],
      ];
      sequence.forEach((symbol, index) => {
        const art = this.stripArt[reel][index];
        art.texture = this.textures[symbol];
        art.width = 109;
        art.height = 109;
        art.position.set(CELL / 2, index * CELL + CELL / 2 - ROWS * CELL * 3);
      });
    }
  }
  private showReels() {
    this.playing = true;
    this.clearHighlights();
    this.spinLayer.visible = true;
    this.art.forEach((art) => (art.visible = false));
  }
  beginSpin(signal: AbortSignal) {
    if (this.disposed || signal.aborted || this.leadIn) return;
    this.showReels();
    this.app.ticker.maxFPS = 60;
    const move = (elapsed: number) => {
      this.strips.forEach((strip, r) => {
        strip.y = reelLoopOffset(elapsed + 12, r, HEIGHT);
      });
    };
    move(0);
    this.app.render();
    this.leadIn = loopSlot(this.app, move, signal);
  }
  cancelSpin(restore = true) {
    if (!this.leadIn) return;
    this.leadIn();
    this.leadIn = null;
    this.app.ticker.stop();
    if (restore && !this.disposed) {
      this.playing = false;
      this.spinLayer.visible = false;
      this.art.forEach((art) => (art.visible = true));
      this.strips.forEach((strip) => (strip.y = 0));
      this.app.ticker.maxFPS = 60;
      this.app.render();
    }
  }
  async spin(
    grid: SolaraGrid,
    fast: boolean,
    signal: AbortSignal,
    onStop: (reel: number) => void,
  ) {
    const continuing = !!this.leadIn;
    this.cancelSpin(false);
    this.showReels();
    const strips = this.strips;
    for (let reel = 0; reel < REELS; reel++) {
      if (!continuing) strips[reel].y = 0;
      grid[reel].forEach((symbol, row) => {
        const art = this.stripArt[reel][row];
        art.texture = this.textures[symbol];
        art.width = 109;
        art.height = 109;
      });
    }
    const from = strips.map((strip) => strip.y);
    const stopped = new Set<number>();
    try {
      const duration = fast ? 450 : 1050;
      await this.tween(
        duration,
        (p) => {
          for (let reel = 0; reel < REELS; reel++) {
            const t = Math.min(1, p / (0.64 + reel * 0.09));
            strips[reel].y = reelStopOffset(
              from[reel],
              HEIGHT * 3,
              t,
              continuing ? (HEIGHT / REEL_LOOP_MS) * (1 + reel * 0.025) : 0,
              (this.reduced ? Math.min(duration, 70) : duration) *
                (0.64 + reel * 0.09),
            );
            if (t === 1 && !stopped.has(reel)) {
              stopped.add(reel);
              onStop(reel);
            }
          }
        },
        signal,
      );
    } finally {
      this.spinLayer.visible = false;
      if (!this.disposed) {
        this.art.forEach((a) => {
          a.visible = true;
        });
        this.setGrid(grid);
      }
      this.playing = false;
    }
  }
  async celebrate(cells: number[], fast: boolean, signal: AbortSignal) {
    this.playing = true;
    const set = new Set(cells);
    await this.tween(
      fast ? 210 : 440,
      (p) => {
        this.art.forEach((a, i) => {
          this.highlights[i].visible = set.has(i);
          this.highlights[i].alpha = set.has(i)
            ? 0.65 + Math.sin(p * Math.PI * 3) * 0.35
            : 0;
          a.alpha = set.has(i) ? 1 : 0.38;
          if (set.has(i))
            a.scale.set(
              (a instanceof Sprite
                ? a.texture.width
                  ? 109 / a.texture.width
                  : 1
                : 1) *
                (1 + Math.sin(p * Math.PI) * 0.12),
            );
        });
      },
      signal,
    );
    this.playing = false;
  }
  async tumble(
    grid: SolaraGrid,
    removed: number[],
    fast: boolean,
    signal: AbortSignal,
  ) {
    this.playing = true;
    const set = new Set(removed);
    await this.tween(
      fast ? 100 : 160,
      (p) => {
        this.art.forEach((art, i) => {
          if (set.has(i)) {
            art.alpha = 1 - p;
            art.rotation = p * 0.15;
          }
        });
      },
      signal,
    );
    if (signal.aborted || this.disposed) return;
    const survivors = Array.from({ length: REELS }, (_, reel) =>
      Array.from({ length: ROWS }, (_, row) => row).filter(
        (row) => !set.has(cellId(reel, row)),
      ),
    );
    this.setGrid(grid, false);
    const distances = this.art.map((_, i) => {
      const reel = Math.floor(i / ROWS),
        row = i % ROWS,
        missing = ROWS - survivors[reel].length;
      return row < missing
        ? (missing + 1) * CELL
        : (row - survivors[reel][row - missing]) * CELL;
    });
    await this.tween(
      fast ? 160 : 280,
      (p) => {
        this.art.forEach((art, i) => {
          art.y = CELL / 2 - (1 - easeInOut(p)) * distances[i];
        });
      },
      signal,
    );
    this.playing = false;
  }
  destroy() {
    if (this.disposed) return;
    this.cancelSpin(false);
    this.disposed = true;
    document.removeEventListener("visibilitychange", this.visibility);
    this.resize?.disconnect();
    try {
      this.app.destroy(true, {
        children: true,
        texture: false,
        textureSource: false,
      });
    } catch {
      /* init may have failed before a renderer existed */
    }
    this.textureViews.forEach((texture) => texture.destroy(false));
    this.textureViews = [];
    this.generated.forEach((texture) => texture.destroy(true));
    this.generated = [];
  }
}
