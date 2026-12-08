// Static implementations replace runtime code generation; production CSP stays intact.
import "pixi.js/unsafe-eval";
import {
  Application,
  Assets,
  Container,
  Graphics,
  GraphicsContext,
  Sprite,
  Texture,
  Rectangle,
} from "pixi.js";
import { animateSlot, loopSlot, slotResolution } from "../slot-animation";
import { REEL_LOOP_MS, reelLoopOffset, reelStopOffset } from "../reel-motion";
import { all, type Board, type SymbolId, type Tile } from "@/lib/aztec";
const W = 720,
  H = 600,
  CW = 120,
  UNIT = 100;
const names = [
  "gold",
  "mask",
  "bird",
  "serpent",
  "jade",
  "flower",
  "A",
  "K",
  "Q",
  "J",
  "10",
  "wild",
  "scatter",
  "block1",
  "block2",
  "block3",
  "block4",
  "frame",
];
const colors: Record<SymbolId, number> = {
  gold: 0xe9a323,
  mask: 0xdb503b,
  bird: 0xd449a0,
  serpent: 0x7852bc,
  jade: 0x65a447,
  flower: 0x509bc5,
  A: 0xd98b48,
  K: 0xb469ab,
  Q: 0x9b8ad0,
  J: 0x6b9fcc,
  "10": 0x91ae54,
  wild: 0xffd24f,
  scatter: 0xe0a02e,
};
const ease = (p: number) => 1 - (1 - p) ** 3;
class TileView extends Container {
  image = new Sprite(Texture.EMPTY);
  glow: Sprite;
  constructor(glow: Texture) {
    super();
    this.glow = new Sprite(glow);
    this.addChild(this.image, this.glow);
  }
}

export class AztecRenderer {
  private app = new Application();
  private textures: Record<string, Texture> = {};
  private layer = new Container();
  private spinLayer = new Container({ visible: false });
  private strips: Container[] = [];
  private cells = new Map<number, Container>();
  private glows = new Map<number, Sprite>();
  private board: Board | null = null;
  private pool: TileView[] = [];
  private columnPool: Container[] = [];
  private atlas: Texture | null = null;
  private composed = new Map<string, Texture>();
  private effects = new Map<number, GraphicsContext>();
  private resize: ResizeObserver | null = null;
  private active = false;
  private warmed = false;
  private leadIn: (() => void) | null = null;
  private dead = false;
  private ready = false;
  private visibility = () => {
    if (this.ready && !this.dead) {
      if (document.hidden) this.app.ticker.stop();
      else if (this.active) this.app.ticker.start();
    }
  };
  static async create(host: HTMLElement, progress: (v: number) => void) {
    const r = new AztecRenderer();
    try {
      await r.init(host, progress);
      return r;
    } catch (e) {
      r.destroy();
      throw e;
    }
  }
  private async init(host: HTMLElement, progress: (v: number) => void) {
    await this.app.init({
      width: W,
      height: H,
      preference: ["webgl"],
      backgroundAlpha: 0,
      antialias: false,
      resolution: slotResolution(host.clientWidth || W, W, devicePixelRatio),
      autoStart: false,
      autoDensity: true,
      powerPreference: "low-power",
    });
    this.ready = true;
    Assets.setPreferences({ preferWorkers: false });
    let loaded = 0;
    await Promise.all(
      names.map(async (name) => {
        this.textures[name] = await Assets.load<Texture>(
          `/games/aztec/media/${name}.webp`,
        );
        progress(++loaded / names.length);
      }),
    );
    await this.prepareTiles();
    // Upper bound: 34 board tiles + three 36-tile cosmetic strips.
    // Reserve beyond that bound before accepting input; gameplay only reuses views.
    for (let i = 0; i < 160; i++)
      this.pool.push(new TileView(this.composed.get("glow:1")!));
    for (let i = 0; i < 24; i++) this.columnPool.push(new Container());
    this.app.canvas.style.cssText = "width:100%;height:100%;display:block";
    this.app.canvas.setAttribute("aria-hidden", "true");
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.layer, this.spinLayer);
    // The reel clip is exactly the canvas viewport. Use framebuffer clipping,
    // not an extra full-canvas stencil pass on every moving frame.
    for (let r = 0; r < 6; r++) {
      const strip = new Container();
      this.spinLayer.addChild(strip);
      this.strips.push(strip);
    }
    this.app.ticker.maxFPS = 60;
    this.resize = new ResizeObserver(() => {
      if (this.dead) return;
      const resolution = slotResolution(
        host.clientWidth || W,
        W,
        devicePixelRatio,
      );
      if (Math.abs(this.app.renderer.resolution - resolution) < 0.01) return;
      this.app.renderer.resolution = resolution;
      this.app.renderer.resize(W, H);
      this.app.canvas.style.width = "100%";
      this.app.canvas.style.height = "100%";
      if (!this.active) this.app.render();
    });
    this.resize.observe(host);
    document.addEventListener("visibilitychange", this.visibility);
  }
  private async prepareTiles() {
    // ONE shared atlas source: individual render-texture sources and invisible
    // complex Graphics used to split the sprite batch on almost every tile.
    const atlas = new Container();
    const frames: Array<{ key: string; frame: Rectangle }> = [];
    const width = 2048,
      padding = 2;
    let x = padding,
      y = padding,
      rowHeight = 0;
    for (let units = 1; units <= 3; units++) {
      const height = units * UNIT;
      for (const gold of [false, true]) {
        for (const symbol of Object.keys(colors) as SymbolId[]) {
          const node = new Container();
          node.addChild(
            new Graphics()
              .roundRect(1, 1, CW - 2, height - 2, 4)
              .fill(colors[symbol]),
          );
          const back = new Sprite(this.textures[`block${units}`]);
          back.width = CW - 3;
          back.height = height - 3;
          back.position.set(1.5, 1.5);
          back.alpha = 0.45;
          back.blendMode = "multiply";
          node.addChild(back);
          const image = new Sprite(this.textures[symbol]);
          image.anchor.set(0.5);
          const bound = Math.min(CW - 6, height - 5);
          image.width = bound;
          image.height = bound;
          image.position.set(CW / 2, height / 2);
          node.addChild(image);
          if (units > 1 && !gold)
            node.addChild(
              new Graphics()
                .roundRect(2, 2, CW - 4, height - 4, 4)
                .stroke({ color: 0xc7d9d8, width: 2.2, alpha: 0.95 }),
            );
          if (gold) {
            const frame = new Sprite(this.textures.frame);
            frame.width = CW - 1;
            frame.height = height - 1;
            node.addChild(frame);
          }
          if (x + CW + padding > width) {
            x = padding;
            y += rowHeight + padding * 2;
            rowHeight = 0;
          }
          node.position.set(x, y);
          atlas.addChild(node);
          frames.push({
            key: `${symbol}:${units}:${gold}`,
            frame: new Rectangle(x, y, CW, height),
          });
          x += CW + padding * 2;
          rowHeight = Math.max(rowHeight, height);
        }
        // Yield while loading, never in the spin hot path.
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
      }
    }
    // Highlights are atlas sprites too. Complex per-cell Graphics interrupted
    // batching even after base tiles shared a source, especially on winning frames.
    for (let units = 1; units <= 3; units++) {
      const height = units * UNIT;
      if (x + CW + padding > width) {
        x = padding;
        y += rowHeight + padding * 2;
        rowHeight = 0;
      }
      const glow = new Graphics({ context: this.effect(units) });
      glow.position.set(x, y);
      atlas.addChild(glow);
      frames.push({
        key: `glow:${units}`,
        frame: new Rectangle(x, y, CW, height),
      });
      x += CW + padding * 2;
      rowHeight = Math.max(rowHeight, height);
    }
    try {
      this.atlas = this.app.renderer.generateTexture({
        target: atlas,
        frame: new Rectangle(0, 0, width, y + rowHeight + padding),
        resolution: 1,
        antialias: false,
        textureSourceOptions: {
          scaleMode: "linear",
          autoGenerateMipmaps: false,
        },
      });
      for (const { key, frame } of frames)
        this.composed.set(
          key,
          new Texture({ source: this.atlas.source, frame }),
        );
    } finally {
      atlas.destroy({ children: true });
    }
  }
  private effect(units: number) {
    const height = units * UNIT;
    let glow = this.effects.get(units);
    if (!glow) {
      glow = new GraphicsContext()
        .roundRect(2, 2, CW - 4, height - 4, 5)
        .fill({ color: 0xffe6a3, alpha: 0.19 })
        .stroke({ color: 0xffdf87, width: 3 });
      for (let i = 0; i < 5; i++) {
        const x = 5 + ((i * 31 + units * 17) % (CW - 10)),
          sy = 5 + ((i * 19 + units * 13) % (height - 10));
        glow
          .circle(x, sy, i % 2 ? 1.5 : 2.5)
          .fill(0xffffd4)
          .moveTo(x - 4, sy)
          .lineTo(x + 4, sy)
          .moveTo(x, sy - 4)
          .lineTo(x, sy + 4)
          .stroke({ color: 0xffffff, width: 1 });
      }
      this.effects.set(units, glow);
    }
    return glow;
  }
  private tile(tile: Tile, y: number, track: boolean) {
    const node = this.pool.pop();
    if (!node) throw new Error("AZTEC_TILE_POOL_EXHAUSTED");
    node.position.set(0, y);
    node.scale.set(1);
    node.alpha = 1;
    node.image.texture = this.composed.get(
      `${tile.symbol}:${tile.height}:${tile.gold}`,
    )!;
    node.glow.texture = this.composed.get(`glow:${tile.height}`)!;
    node.glow.alpha = 0;
    node.glow.visible = false;
    if (track) {
      this.cells.set(tile.id, node);
      this.glows.set(tile.id, node.glow);
    }
    return node;
  }
  private recycleColumns(columns: Container[]) {
    for (const column of columns) {
      for (const node of column.removeChildren() as TileView[]) {
        this.pool.push(node);
      }
      this.columnPool.push(column);
    }
  }
  private column(board: Board, r: number, track: boolean) {
    const col = this.columnPool.pop();
    if (!col) throw new Error("AZTEC_COLUMN_POOL_EXHAUSTED");
    col.position.set(r * CW, 0);
    if (board.top[r]) col.addChild(this.tile(board.top[r]!, 0, track));
    else if (!track && board.columns[r][0]) {
      // The settled outer top cells are ornamental stones. Fill that space in
      // cosmetic strips only, so an empty band does not scroll through the reel.
      col.addChild(
        this.tile({ ...board.columns[r][0], height: 1, gold: false }, 0, false),
      );
    }
    let y = UNIT;
    for (const t of board.columns[r]) {
      col.addChild(this.tile(t, y, track));
      y += t.height * UNIT;
    }
    return col;
  }
  private prepareReels(board: Board) {
    for (let r = 0; r < 6; r++) {
      const strip = this.strips[r];
      this.recycleColumns(strip.removeChildren() as Container[]);
      strip.y = 0;
      const a = this.column(board, r, false),
        b = this.column(board, r, false),
        c = this.column(board, r, false);
      b.x = c.x = r * CW;
      b.y = -H;
      c.y = -2 * H;
      strip.addChild(a, b, c);
    }
  }
  beginSpin(signal: AbortSignal) {
    if (this.dead || signal.aborted || this.leadIn) return;
    this.active = true;
    this.layer.visible = false;
    this.spinLayer.visible = true;
    const move = (elapsed: number) => {
      this.strips.forEach((strip, r) => {
        strip.y = reelLoopOffset(elapsed + 12, r, H);
      });
    };
    // Submit the first moving frame in the gesture, before React/auth/storage.
    move(0);
    this.app.render();
    this.leadIn = loopSlot(this.app, move, signal);
  }
  cancelSpin(restore = true) {
    if (!this.leadIn) return;
    this.leadIn();
    this.leadIn = null;
    this.active = false;
    this.app.ticker.stop();
    if (restore && !this.dead) {
      this.spinLayer.visible = false;
      this.layer.visible = true;
      this.strips.forEach((strip) => (strip.y = 0));
      this.app.render();
    }
  }
  setBoard(board: Board, render = true) {
    if (this.dead) return;
    this.board = board;
    this.recycleColumns(this.layer.removeChildren() as Container[]);
    this.cells.clear();
    this.glows.clear();
    for (let r = 0; r < 6; r++)
      this.layer.addChild(this.column(board, r, true));
    this.prepareReels(board);
    if (!this.warmed) {
      // Upload reel buffers before the ready state, not during the first click.
      this.warmed = true;
      this.layer.visible = false;
      this.spinLayer.visible = true;
      this.app.render();
      this.spinLayer.visible = false;
      this.layer.visible = true;
    }
    if (render && !this.active) this.app.render();
  }
  private async tween(
    ms: number,
    fn: (p: number) => void,
    signal: AbortSignal,
  ) {
    this.active = true;
    try {
      await animateSlot(this.app, ms, fn, signal, false);
    } finally {
      this.active = false;
    }
  }

  async spin(
    board: Board,
    fast: boolean,
    reduced: boolean,
    signal: AbortSignal,
    onStop: (r: number) => void,
  ) {
    if (!this.board) return;
    const temp = this.strips;
    const continuing = !!this.leadIn;
    this.cancelSpin(false);
    this.layer.visible = false;
    this.spinLayer.visible = true;
    for (let r = 0; r < 6; r++) {
      const strip = temp[r];
      if (!continuing) strip.y = 0;
      const old = strip.removeChildAt(2) as Container;
      this.recycleColumns([old]);
      const target = this.column(board, r, false);
      target.y = -2 * H;
      strip.addChild(target);
    }
    const from = temp.map((strip) => strip.y);
    const stopped = new Set<number>();
    const duration = reduced ? 80 : fast ? 450 : 1050;
    try {
      await this.tween(
        duration,
        (p) => {
          temp.forEach((strip, r) => {
            const t = Math.min(1, p / (0.65 + r * 0.07));
            strip.y = reelStopOffset(
              from[r],
              H * 2,
              t,
              continuing ? (H / REEL_LOOP_MS) * (1 + r * 0.025) : 0,
              duration * (0.65 + r * 0.07),
            );
            if (t === 1 && !stopped.has(r)) {
              stopped.add(r);
              onStop(r);
            }
          });
        },
        signal,
      );
    } finally {
      if (!this.dead) {
        this.spinLayer.visible = false;
        this.layer.visible = true;
        this.setBoard(board);
      }
    }
  }
  async win(ids: number[], ms: number, signal: AbortSignal) {
    const hit = new Set(ids);
    await this.tween(
      ms,
      (p) => {
        for (const [id, node] of this.cells) {
          node.alpha = hit.has(id) ? 1 : 0.64;
          this.glows.get(id)!.visible = hit.has(id);
          this.glows.get(id)!.alpha = hit.has(id)
            ? 0.65 + Math.sin(p * Math.PI * 3) * 0.35
            : 0;
        }
      },
      signal,
    );
  }
  async tumble(
    board: Board,
    removed: number[],
    transformed: number[],
    ms: number,
    signal: AbortSignal,
  ) {
    const remove = new Set(removed),
      trans = new Set(transformed);
    const positions = new Map([...this.cells].map(([id, c]) => [id, c.y]));
    await this.tween(
      ms * 0.35,
      (p) => {
        for (const [id, c] of this.cells) {
          if (remove.has(id)) {
            c.alpha = 1 - p;
            c.scale.set(1 - p * 0.18);
          }
          if (trans.has(id)) c.alpha = 0.5 + Math.sin(p * Math.PI) * 0.5;
        }
      },
      signal,
    );
    if (this.dead || signal.aborted) return;
    this.setBoard(board, false);
    const targets = new Map([...this.cells].map(([id, c]) => [id, c.y]));
    await this.tween(
      ms * 0.65,
      (p) => {
        for (const [id, c] of this.cells) {
          const target = targets.get(id)!;
          const from = positions.get(id) ?? target - H;
          c.y = from + (target - from) * ease(p);
        }
      },
      signal,
    );
  }
  describe() {
    return this.board
      ? this.board.columns.flatMap((_, r) =>
          all(this.board!, r).map((t) => t.symbol),
        )
      : [];
  }
  destroy() {
    if (this.dead) return;
    this.cancelSpin(false);
    this.dead = true;
    document.removeEventListener("visibilitychange", this.visibility);
    this.resize?.disconnect();
    try {
      this.app.destroy(true, {
        children: true,
        texture: false,
        textureSource: false,
      });
    } catch {
      /* partial init */
    }
    this.pool.forEach((node) => node.destroy({ children: true }));
    this.pool = [];
    this.columnPool.forEach((column) => column.destroy());
    this.columnPool = [];
    this.composed.forEach((texture) => texture.destroy(false));
    this.composed.clear();
    this.atlas?.destroy(true);
    this.atlas = null;
    this.effects.forEach((context) => context.destroy());
  }
}
