import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The recent-games store talks to localStorage through `window`, which vite-node does not provide,
 * so each test installs a tiny in-memory implementation and a listener counter.
 */
const store = new Map<string, string>();

function installWindow() {
  const localStorage = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
  vi.stubGlobal("window", { localStorage, addEventListener: () => {}, removeEventListener: () => {} });
}

async function load() {
  vi.resetModules();
  return import("@/lib/recent-games");
}

describe("recent games store", () => {
  beforeEach(() => {
    store.clear();
    installWindow();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("starts empty and reports a stable reference", async () => {
    const { getRecentSnapshot } = await load();
    expect(getRecentSnapshot()).toEqual([]);
    expect(getRecentSnapshot()).toBe(getRecentSnapshot());
  });

  it("keeps the newest first, de-duplicates, and caps the shelf at eight", async () => {
    const { getRecentSnapshot, rememberGame } = await load();
    rememberGame("chicken");
    rememberGame("mines");
    rememberGame("chicken");
    expect(getRecentSnapshot()).toEqual(["chicken", "mines"]);

    for (const id of ["a", "b", "c", "d", "e", "f", "g"]) rememberGame(id);
    const snapshot = getRecentSnapshot();
    expect(snapshot.length).toBe(8);
    expect(snapshot[0]).toBe("g");
  });

  it("ignores a corrupted payload instead of throwing", async () => {
    store.set("pokbet.recent-games.v1", "{not json");
    const { getRecentSnapshot } = await load();
    expect(getRecentSnapshot()).toEqual([]);
  });

  it("drops non-string entries", async () => {
    store.set("pokbet.recent-games.v1", JSON.stringify(["chicken", 42, null, "mines"]));
    const { getRecentSnapshot } = await load();
    expect(getRecentSnapshot()).toEqual(["chicken", "mines"]);
  });

  it("survives a storage that throws (private mode)", async () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
        removeItem: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    const { getRecentSnapshot, rememberGame } = await load();
    expect(() => rememberGame("chicken")).not.toThrow();
    expect(getRecentSnapshot()).toEqual([]);
  });

  it("clears the list", async () => {
    const { clearRecentGames, getRecentSnapshot, rememberGame } = await load();
    rememberGame("chicken");
    clearRecentGames();
    expect(getRecentSnapshot()).toEqual([]);
  });
});
