// Static implementations replace runtime code generation; production CSP stays intact.
import "pixi.js/unsafe-eval";
import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  type Texture,
} from "pixi.js";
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
  gold: 0xe1b16c,
  mask: 0xd88479,
  bird: 0xd77ab0,
  serpent: 0xa48bc5,
  jade: 0xa9bd7d,
  flower: 0x91b6c7,
  A: 0xcda182,
  K: 0xb18ea7,
  Q: 0xaaa0be,
  J: 0x9eb0c6,
  "10": 0xb3bb91,
  wild: 0xf5c65f,
  scatter: 0xdca656,
};
const ease = (p: number) => 1 - (1 - p) ** 3;
export class AztecRenderer {
  private app = new Application();
  private textures: Record<string, Texture> = {};
  private layer = new Container();
  private cells = new Map<number, Container>();
  private glows = new Map<number, Graphics>();
  private board: Board | null = null;
  private dead = false;
  private ready = false;
  private visibility = () => {
    if (this.ready && !this.dead) {
      if (document.hidden) this.app.ticker.stop();
      else this.app.ticker.start();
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
      antialias: true,
      resolution: Math.min(devicePixelRatio || 1, 2),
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
    this.app.canvas.style.cssText = "width:100%;height:100%;display:block";
    this.app.canvas.setAttribute("aria-hidden", "true");
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.layer);
    this.app.ticker.maxFPS = 60;
    document.addEventListener("visibilitychange", this.visibility);
  }
  private tile(tile: Tile, y: number, track: boolean) {
    const node = new Container({ y });
    const height = tile.height * UNIT;
    node.addChild(
      new Graphics()
        .roundRect(1, 1, CW - 2, height - 2, 4)
        .fill(colors[tile.symbol]),
    );
    const back = new Sprite(this.textures[`block${Math.min(tile.height, 4)}`]);
    back.tint = colors[tile.symbol];
    back.alpha = 0.4;
    back.width = CW - 3;
    back.height = height - 3;
    back.position.set(1.5, 1.5);
    node.addChild(back);
    const image = new Sprite(this.textures[tile.symbol]);
    image.anchor.set(0.5);
    const bound = Math.min(CW - 6, height - 5);
    image.width = bound;
    image.height = bound;
    image.position.set(CW / 2, height / 2);
    node.addChild(image);
    if (tile.gold) {
      const frame = new Sprite(this.textures.frame);
      frame.width = CW - 1;
      frame.height = height - 1;
      node.addChild(frame);
    }
    const glow = new Graphics()
      .roundRect(2, 2, CW - 4, height - 4, 5)
      .fill({ color: 0xffe6a3, alpha: 0.19 })
      .stroke({ color: 0xffdf87, width: 3 });
    glow.alpha = 0;
    node.addChild(glow);
    if (track) {
      this.cells.set(tile.id, node);
      this.glows.set(tile.id, glow);
    }
    return node;
  }
  private column(board: Board, r: number, track: boolean) {
    const col = new Container({ x: r * CW });
    if (board.top[r]) col.addChild(this.tile(board.top[r]!, 0, track));
    let y = UNIT;
    for (const t of board.columns[r]) {
      col.addChild(this.tile(t, y, track));
      y += t.height * UNIT;
    }
    return col;
  }
  setBoard(board: Board) {
    if (this.dead) return;
    this.board = board;
    this.layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.cells.clear();
    this.glows.clear();
    for (let r = 0; r < 6; r++)
      this.layer.addChild(this.column(board, r, true));
  }
  private async tween(
    ms: number,
    fn: (p: number) => void,
    signal: AbortSignal,
  ) {
    const start = performance.now();
    while (!signal.aborted && !this.dead) {
      const p = Math.min(1, (performance.now() - start) / ms);
      fn(p);
      if (p === 1) break;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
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
    const temp: Container[] = [],
      masks: Graphics[] = [];
    this.layer.visible = false;
    for (let r = 0; r < 6; r++) {
      const strip = new Container();
      const a = this.column(this.board, r, false),
        b = this.column(this.board, (r + 2) % 6, false),
        c = this.column(board, r, false);
      b.x = c.x = r * CW;
      b.y = -H;
      c.y = -2 * H;
      strip.addChild(a, b, c);
      const mask = new Graphics().rect(r * CW, 0, CW, H).fill(0xffffff);
      strip.mask = mask;
      this.app.stage.addChild(strip, mask);
      temp.push(strip);
      masks.push(mask);
    }
    const stopped = new Set<number>();
    try {
      await this.tween(
        reduced ? 80 : fast ? 650 : 1350,
        (p) => {
          temp.forEach((strip, r) => {
            const t = Math.min(1, p / (0.65 + r * 0.07));
            strip.y = ease(t) * H * 2;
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
        temp.forEach((c) => c.destroy({ children: true }));
        masks.forEach((m) => m.destroy());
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
          node.alpha = hit.has(id) ? 1 : 0.42;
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
          if (remove.has(id)) c.alpha = 1 - p;
          if (trans.has(id)) c.alpha = 0.5 + Math.sin(p * Math.PI) * 0.5;
        }
      },
      signal,
    );
    if (this.dead || signal.aborted) return;
    this.setBoard(board);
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
    this.dead = true;
    document.removeEventListener("visibilitychange", this.visibility);
    try {
      this.app.destroy(true, {
        children: true,
        texture: false,
        textureSource: false,
      });
    } catch {
      /* partial init */
    }
  }
}
