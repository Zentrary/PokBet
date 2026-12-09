import { expect, test } from "vitest";
import { existsSync } from "node:fs";
import { games } from "../../src/lib/games";

test("Aztec Gold has exactly one reachable demo entry with a bundled cover", () => {
  const entries = games.filter(game => game.id === "aztec-gold");
  expect(entries).toHaveLength(1);
  const [entry] = entries;
  expect(entry.href).toBe("/games/aztec-gold");
  // The slot games live on their own shelf; this assertion used to pin "points", which the
  // shelf regroup moved on purpose.
  expect(entry.category).toBe("slots");
  expect(entry.demoOnly).toBe(true);
  expect(existsSync(`src/app${entry.href}/page.tsx`)).toBe(true);
  expect(existsSync(`public${entry.image}`)).toBe(true);
  expect(new Set(games.map(game => game.href)).size).toBe(games.length);
});
