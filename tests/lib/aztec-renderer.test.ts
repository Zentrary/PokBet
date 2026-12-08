// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { Board, SymbolId } from "../../src/lib/aztec";

const stats = vi.hoisted(() => ({
  nodes: 0,
  destroyed: 0,
  generated: 0,
  atlasDestroyed: 0,
}));
vi.mock("pixi.js/unsafe-eval", () => ({}));
vi.mock("pixi.js", () => {
  class Point {
    constructor(private owner?: { x: number; y: number }) {}
    set(x: number, y = x) {
      if (this.owner) {
        this.owner.x = x;
        this.owner.y = y;
      }
    }
  }
  class Container {
    x = 0;
    y = 0;
    alpha = 1;
    visible = true;
    children: Container[] = [];
    position = new Point(this);
    scale = new Point();
    constructor(options = {}) {
      stats.nodes++;
      Object.assign(this, options);
    }
    addChild(...children: Container[]) {
      this.children.push(...children);
      return children[0];
    }
    removeChildren() {
      return this.children.splice(0);
    }
    removeChildAt(i: number) {
      return this.children.splice(i, 1)[0];
    }
    removeChild(child: Container) {
      this.children.splice(this.children.indexOf(child), 1);
      return child;
    }
    destroy(options?: { children?: boolean }) {
      stats.destroyed++;
      if (options?.children) this.children.forEach((c) => c.destroy(options));
      this.children = [];
    }
  }
  class Context {
    roundRect() {
      return this;
    }
    fill() {
      return this;
    }
    stroke() {
      return this;
    }
    circle() {
      return this;
    }
    moveTo() {
      return this;
    }
    lineTo() {
      return this;
    }
    destroy() {}
  }
  class Graphics extends Container {
    context: Context;
    constructor(options?: { context?: Context }) {
      super();
      this.context = options?.context ?? new Context();
    }
    rect() {
      return this;
    }
    roundRect() {
      return this;
    }
    fill() {
      return this;
    }
    stroke() {
      return this;
    }
  }
  class Texture {
    static EMPTY = new Texture();
    source: object;
    constructor(options?: { source?: object }) {
      this.source = options?.source ?? {};
    }
    destroy(source: boolean) {
      if (source) stats.atlasDestroyed++;
    }
  }
  class Sprite extends Container {
    anchor = new Point();
    width = 0;
    height = 0;
    texture: Texture;
    constructor(texture: Texture) {
      super();
      this.texture = texture;
    }
  }
  class Application {
    stage = new Container();
    canvas = document.createElement("canvas");
    ticker = { maxFPS: 60, start() {}, stop() {}, add() {}, remove() {} };
    renderer = {
      resolution: 1,
      resize() {},
      generateTexture() {
        stats.generated++;
        return new Texture();
      },
    };
    async init() {}
    render() {}
    destroy() {
      this.stage.destroy({ children: true });
      this.canvas.remove();
    }
  }
  return {
    Application,
    Container,
    Graphics,
    GraphicsContext: Context,
    Sprite,
    Texture,
    Rectangle: class {
      constructor(
        public x: number,
        public y: number,
        public width: number,
        public height: number,
      ) {}
    },
    Assets: { setPreferences() {}, load: async () => new Texture() },
    UPDATE_PRIORITY: { HIGH: 25 },
  };
});
import { AztecRenderer } from "../../src/components/games/aztec/renderer";

const board = (round: number, tall = false): Board => {
  const symbols: SymbolId[] = [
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
  ];
  let id = round * 100;
  const tile = (height = 1) => ({
    id: ++id,
    symbol: symbols[id % symbols.length],
    height,
    gold: id % 2 === 0,
  });
  return {
    columns: Array.from({ length: 6 }, () =>
      tall ? [tile(2), tile(3)] : Array.from({ length: 5 }, () => tile()),
    ),
    top: Array.from({ length: 6 }, (_, i) => (i > 0 && i < 5 ? tile() : null)),
  };
};

describe("Aztec renderer resource/loop regressions (mock GPU; real browser suite covers pixels)", () => {
  beforeEach(() => {
    Object.assign(stats, {
      nodes: 0,
      destroyed: 0,
      generated: 0,
      atlasDestroyed: 0,
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(performance.now());
      return 1;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("bakes one source and reuses the preallocated views/columns across 100 maximum/tall boards", async () => {
    const host = document.createElement("div");
    const renderer = await AztecRenderer.create(host, () => {});
    renderer.setBoard(board(0));
    const initial = { ...stats };
    expect(initial.generated).toBe(1);
    for (let i = 1; i <= 100; i++) renderer.setBoard(board(i, i % 2 === 0));
    expect(stats.nodes).toBe(initial.nodes);
    expect(stats.destroyed).toBe(initial.destroyed);
    expect(stats.generated).toBe(1);
    expect(stats.atlasDestroyed).toBe(0);
    const resources = renderer as unknown as {
      composed: Map<string, { source: object }>;
      glows: Map<number, { visible: boolean }>;
      pool: object[];
      columnPool: object[];
    };
    expect(resources.composed.size).toBe(81);
    expect(
      new Set([...resources.composed.values()].map((texture) => texture.source))
        .size,
    ).toBe(1);
    expect(
      [...resources.glows.values()].every((glow) => glow.visible === false),
    ).toBe(true);
    expect(resources.pool.length).toBeGreaterThan(0);
    renderer.destroy();
    expect(stats.atlasDestroyed).toBe(1);
    const destroyed = stats.destroyed;
    renderer.destroy();
    expect(stats.destroyed).toBe(destroyed);
  });

  it("repeats identical artwork at every wrap and submits movement synchronously without allocation", async () => {
    const renderer = await AztecRenderer.create(
      document.createElement("div"),
      () => {},
    );
    renderer.setBoard(board(1));
    const resources = renderer as unknown as {
      strips: Array<{
        y: number;
        children: Array<{
          children: Array<{ y: number; image: { texture: unknown } }>;
        }>;
      }>;
      app: { render: () => void };
    };
    for (const strip of resources.strips) {
      for (const column of strip.children) {
        expect(column.children).toHaveLength(6);
        expect(column.children[0].y).toBe(0);
      }
      const textures = strip.children.map((column) =>
        column.children.map((tile) => tile.image.texture),
      );
      expect(textures[1]).toEqual(textures[0]);
      expect(textures[2]).toEqual(textures[0]);
    }
    const render = vi.spyOn(resources.app, "render");
    const initial = { ...stats };
    for (let i = 0; i < 20; i++) {
      const controller = new AbortController();
      renderer.beginSpin(controller.signal);
      expect(resources.strips.every((strip) => strip.y > 0)).toBe(true);
      renderer.cancelSpin();
    }
    expect(render).toHaveBeenCalledTimes(40);
    expect(stats.nodes).toBe(initial.nodes);
    expect(stats.destroyed).toBe(initial.destroyed);
    renderer.destroy();
  });
});
