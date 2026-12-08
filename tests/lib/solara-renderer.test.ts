// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const stats = vi.hoisted(() => ({
  nodes: 0,
  destroyed: 0,
  generated: 0,
  atlasDestroyed: 0,
}));
vi.mock("pixi.js/unsafe-eval", () => ({}));
vi.mock("pixi.js", () => {
  class Point {
    x = 0;
    y = 0;
    constructor(private owner?: { x: number; y: number }) {}
    set(x: number, y = x) {
      this.x = x;
      this.y = y;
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
    ticker = {
      maxFPS: 60,
      started: false,
      listeners: new Set<() => void>(),
      start() {
        this.started = true;
      },
      stop() {
        this.started = false;
      },
      add(fn: () => void) {
        this.listeners.add(fn);
      },
      remove(fn: () => void) {
        this.listeners.delete(fn);
      },
    };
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
    Text: class extends Container {
      width = 0;
      height = 0;
    },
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
    Assets: {
      setPreferences() {},
      load: async () => ({
        textures: Object.fromEntries(
          ["jaguar", "quetzal", "serpent", "sun", "scatter"].map((s) => [
            s,
            new Texture(),
          ]),
        ),
      }),
    },
    UPDATE_PRIORITY: { HIGH: 25 },
  };
});

import { SolaraRenderer } from "../../src/components/games/solara/renderer";
import { ATTRACT_GRID, type SolaraGrid } from "../../src/lib/solara";

type Internals = {
  app: {
    render: () => void;
    ticker: { started: boolean; listeners: Set<() => void> };
  };
  textures: Record<string, { source: object }>;
  strips: Array<{ y: number }>;
  grid: SolaraGrid;
  art: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    anchor: { x: number; y: number };
  }>;
};
const state = (renderer: SolaraRenderer) => renderer as unknown as Internals;
const fontDescriptor = Object.getOwnPropertyDescriptor(document, "fonts");
beforeEach(() => {
  Object.assign(stats, {
    nodes: 0,
    destroyed: 0,
    generated: 0,
    atlasDestroyed: 0,
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { ready: Promise.resolve() },
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (fontDescriptor) Object.defineProperty(document, "fonts", fontDescriptor);
  else Reflect.deleteProperty(document, "fonts");
});
describe("Solara renderer regressions (mock GPU)", () => {
  it("bakes one shared source, reuses views across 100 grids, and never runs an idle ticker", async () => {
    const renderer = await SolaraRenderer.create(
      document.createElement("div"),
      () => {},
    );
    const internal = state(renderer),
      initial = { ...stats };
    expect(stats.generated).toBe(1);
    expect(
      new Set(Object.values(internal.textures).map((v) => v.source)).size,
    ).toBe(1);
    expect(Object.keys(internal.textures)).toHaveLength(12);
    for (const art of internal.art) {
      expect(art.anchor).toMatchObject({ x: 0.5, y: 0.5 });
      expect(art.x).toBe(60);
      expect(art.y).toBe(60);
      expect(art.x - art.width / 2).toBeGreaterThanOrEqual(0);
      expect(art.x + art.width / 2).toBeLessThanOrEqual(120);
    }
    for (let i = 0; i < 100; i++) renderer.setGrid(ATTRACT_GRID);
    expect(stats.nodes).toBe(initial.nodes);
    expect(stats.destroyed).toBe(initial.destroyed);
    expect(internal.app.ticker.started).toBe(false);
    expect(internal.app.ticker.listeners.size).toBe(0);
    renderer.destroy();
    renderer.destroy();
    expect(stats.atlasDestroyed).toBe(1);
  });
  it("renders movement synchronously and removes every lead-in callback on cancel", async () => {
    const renderer = await SolaraRenderer.create(
      document.createElement("div"),
      () => {},
    );
    const internal = state(renderer),
      render = vi.spyOn(internal.app, "render");
    const initial = { ...stats };
    for (let i = 0; i < 20; i++) {
      renderer.beginSpin(new AbortController().signal);
      expect(internal.strips.every((s) => s.y > 0)).toBe(true);
      expect(internal.app.ticker.listeners.size).toBe(1);
      renderer.cancelSpin();
      expect(internal.app.ticker.listeners.size).toBe(0);
      expect(internal.app.ticker.started).toBe(false);
    }
    expect(render).toHaveBeenCalledTimes(40);
    expect(stats.nodes).toBe(initial.nodes);
    renderer.destroy();
  });
  it.each([false, true])(
    "hands off at current velocity, stops once per reel and cleans up (turbo=%s)",
    async (fast) => {
      let now = 0;
      vi.spyOn(performance, "now").mockImplementation(() => now);
      const renderer = await SolaraRenderer.create(
        document.createElement("div"),
        () => {},
      );
      const internal = state(renderer),
        stopped = vi.fn();
      renderer.beginSpin(new AbortController().signal);
      internal.strips.forEach((s) => {
        s.y = 240;
      });
      const playback = renderer.spin(
        ATTRACT_GRID,
        fast,
        new AbortController().signal,
        stopped,
      );
      const tick = () =>
        [...internal.app.ticker.listeners].forEach((fn) => fn());
      tick();
      expect(internal.strips[0].y).toBe(240);
      now = 0.001;
      tick();
      expect((internal.strips[0].y - 240) / 0.001).toBeCloseTo(480 / 440, 3);
      now = fast ? 450 : 1050;
      tick();
      await playback;
      expect(stopped.mock.calls.map((c) => c[0])).toEqual([0, 1, 2, 3, 4]);
      expect(internal.app.ticker.started).toBe(false);
      expect(internal.app.ticker.listeners.size).toBe(0);
      renderer.destroy();
    },
  );
});
