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
  type Spritesheet,
} from "pixi.js";
import {
  ATTRACT_GRID,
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
const easeOut = (v: number) => 1 - (1 - v) ** 3;
const easeInOut = (v: number) =>
  v < 0.5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2;
const pause = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** Pixi owns all per-frame work; React sees only semantic stage transitions. */
export class SolaraRenderer {
  private app = new Application();
  private root = new Container();
  private cells: Container[] = [];
  private art: (Sprite | Text)[] = [];
  private highlights: Graphics[] = [];
  private textures: Record<string, Texture> = {};
  private grid: SolaraGrid = ATTRACT_GRID;
  private disposed = false;
  private playing = false;
  private reduced = false;
  private idleTime = 0;
  private visibility = () => {
    if (this.disposed) return;
    if (document.hidden) this.app.ticker.stop();
    else this.app.ticker.start();
  };
  private particles: {
    sprite: Graphics;
    x: number;
    y: number;
    speed: number;
    phase: number;
  }[] = [];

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
      antialias: true,
      resolution: Math.min(devicePixelRatio || 1, 2),
      autoDensity: true,
      preference: ["webgl"],
      powerPreference: "low-power",
    });
    progress(0.4);
    // The site deliberately disallows blob workers. Decode this small local atlas
    // on the main thread instead of weakening the site-wide CSP.
    Assets.setPreferences({ preferWorkers: false });
    const sheet = await Assets.load<Spritesheet>("/games/solara/symbols.json");
    this.textures = { ...sheet.textures, wild: sheet.textures.sun };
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
        const base = new Graphics()
          .roundRect(2, 2, CELL - 4, CELL - 4, 6)
          .fill({ color: (reel + row) % 2 ? 0x082d31 : 0x0b3739, alpha: 0.7 })
          .stroke({ color: 0xcaa35b, alpha: 0.11, width: 1 });
        const glow = new Graphics()
          .roundRect(3, 3, CELL - 6, CELL - 6, 7)
          .fill({ color: 0xf5c875, alpha: 0.14 })
          .stroke({ color: 0xffdf87, width: 2 });
        glow.alpha = 0;
        cell.addChild(base, glow);
        this.highlights[id] = glow;
        this.cells[id] = cell;
        this.root.addChild(cell);
        const placeholder = new Sprite(Texture.EMPTY);
        cell.addChild(placeholder);
        this.art[id] = placeholder;
      }
    }
    const mask = new Graphics().rect(0, 0, WIDTH, HEIGHT).fill(0xffffff);
    this.app.stage.addChild(mask);
    this.root.mask = mask;
    this.setGrid(this.grid);
    for (let i = 0; i < 12; i++) {
      const mote = new Graphics()
        .circle(0, 0, i % 3 === 0 ? 1.6 : 0.8)
        .fill(0xffdc88);
      const x = (i * 173 + 31) % WIDTH,
        y = (i * 97) % HEIGHT;
      this.app.stage.addChild(mote);
      this.particles.push({
        sprite: mote,
        x,
        y,
        speed: 8 + (i % 5),
        phase: i * 1.7,
      });
    }
    document.addEventListener("visibilitychange", this.visibility);
    this.app.ticker.maxFPS = 60;
    this.app.ticker.add((ticker) => {
      if (document.hidden || this.reduced) return;
      this.idleTime += ticker.deltaMS / 1000;
      for (const p of this.particles) {
        p.sprite.x = p.x + Math.sin(this.idleTime * 0.4 + p.phase) * 12;
        p.sprite.y =
          (p.y - ((this.idleTime * p.speed) % HEIGHT) + HEIGHT) % HEIGHT;
        p.sprite.alpha = 0.15 + Math.sin(this.idleTime + p.phase) ** 2 * 0.3;
      }
      if (!this.playing)
        this.art.forEach((art, i) => {
          const symbol = this.grid[Math.floor(i / ROWS)][i % ROWS];
          if (symbol === "wild" || symbol === "scatter")
            art.rotation = Math.sin(this.idleTime * 0.7 + i) * 0.025;
        });
    });
    progress(1);
  }
  private makeSymbol(symbol: SolaraSymbol, id: number) {
    this.art[id]?.destroy();
    let art: Sprite | Text;
    if (this.textures[symbol]) {
      art = new Sprite(this.textures[symbol]);
      art.anchor.set(0.5);
      art.width = 109;
      art.height = 109;
      if (symbol === "wild" || symbol === "scatter") {
        art.width = 116;
        art.height = 116;
      }
    } else {
      art = new Text({
        text: symbol,
        style: {
          fontFamily: "Cinzel",
          fontSize: 67,
          fontWeight: "800",
          fill: COLORS[symbol] ?? 0xf5da98,
          stroke: { color: 0x153435, width: 3 },
          dropShadow: { color: 0x000000, alpha: 0.65, blur: 2, distance: 4 },
        },
      });
      art.anchor.set(0.5);
    }
    art.position.set(CELL / 2, CELL / 2);
    this.cells[id].addChild(art);
    this.art[id] = art;
  }
  setGrid(grid: SolaraGrid) {
    if (this.disposed || !this.cells.length) return;
    this.grid = grid;
    grid.forEach((column, reel) =>
      column.forEach((symbol, row) =>
        this.makeSymbol(symbol, cellId(reel, row)),
      ),
    );
    this.clearHighlights();
  }
  clearHighlights() {
    this.highlights.forEach((g) => {
      g.alpha = 0;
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
    const start = performance.now();
    while (!this.disposed && !signal.aborted) {
      const p = Math.min(
        1,
        (performance.now() - start) / (this.reduced ? Math.min(ms, 70) : ms),
      );
      frame(p);
      if (p >= 1) return;
      await pause();
    }
  }
  async spin(
    grid: SolaraGrid,
    fast: boolean,
    signal: AbortSignal,
    onStop: (reel: number) => void,
  ) {
    this.playing = true;
    this.clearHighlights();
    // Real reel strips: masked moving symbol containers, not a CSS blur over the result.
    const strips: Container[] = [];
    const temp: Container[] = [];
    for (let reel = 0; reel < REELS; reel++) {
      const strip = new Container({ x: reel * CELL });
      const clip = new Graphics()
        .rect(reel * CELL, 0, CELL, HEIGHT)
        .fill(0xffffff);
      this.app.stage.addChild(strip, clip);
      strip.mask = clip;
      strips.push(strip);
      temp.push(clip);
      const sequence = [
        ...grid[reel],
        ...this.grid[(reel + 2) % REELS],
        ...this.grid[reel],
        ...this.grid[reel],
      ];
      sequence.forEach((symbol, index) => {
        const art = this.textures[symbol]
          ? new Sprite(this.textures[symbol])
          : new Text({
              text: symbol,
              style: {
                fontFamily: "Cinzel",
                fontSize: 67,
                fontWeight: "800",
                fill: COLORS[symbol] ?? 0xf5da98,
              },
            });
        art.anchor.set(0.5);
        if (art instanceof Sprite) {
          art.width = 109;
          art.height = 109;
        }
        art.position.set(CELL / 2, index * CELL + CELL / 2 - ROWS * CELL * 3);
        strip.addChild(art);
      });
      for (let row = 0; row < ROWS; row++)
        this.art[cellId(reel, row)].visible = false;
    }
    const stopped = new Set<number>();
    try {
      const duration = fast ? 650 : 1450;
      await this.tween(
        duration,
        (p) => {
          for (let reel = 0; reel < REELS; reel++) {
            const t = Math.min(1, p / (0.64 + reel * 0.09));
            strips[reel].y =
              easeOut(t) * ROWS * CELL * 3 + Math.sin(t * Math.PI) * 14;
            if (t === 1 && !stopped.has(reel)) {
              stopped.add(reel);
              onStop(reel);
            }
          }
        },
        signal,
      );
    } finally {
      strips.forEach((s) => s.destroy({ children: true }));
      temp.forEach((s) => s.destroy());
      if (!this.disposed) {
        this.setGrid(grid);
        this.art.forEach((a) => {
          a.visible = true;
        });
      }
      this.playing = false;
    }
  }
  async celebrate(cells: number[], fast: boolean, signal: AbortSignal) {
    this.playing = true;
    const set = new Set(cells);
    await this.tween(
      fast ? 260 : 650,
      (p) => {
        this.art.forEach((a, i) => {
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
      fast ? 130 : 260,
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
    this.setGrid(grid);
    await this.tween(
      fast ? 200 : 420,
      (p) => {
        this.art.forEach((art, i) => {
          const reel = Math.floor(i / ROWS),
            row = i % ROWS;
          const missing = removed.filter(
            (n) => Math.floor(n / ROWS) === reel,
          ).length;
          const distance =
            row < missing
              ? (missing + 1) * CELL
              : (row - survivors[reel][row - missing]) * CELL;
          art.y = CELL / 2 - (1 - easeInOut(p)) * distance;
        });
      },
      signal,
    );
    this.playing = false;
  }
  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    document.removeEventListener("visibilitychange", this.visibility);
    try {
      this.app.destroy(true, {
        children: true,
        texture: false,
        textureSource: false,
      });
    } catch {
      /* init may have failed before a renderer existed */
    }
  }
}
