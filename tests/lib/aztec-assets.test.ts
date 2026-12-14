import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");
const publicDir = fileURLToPath(new URL("../../public/games/aztec", import.meta.url));

/**
 * The cabinet names its art inline — src strings in JSX, url() in the stylesheet, a base path in the
 * audio module. Nothing type-checks those, and next build happily ships a page with a missing tile.
 * This walks every reference the game makes and asks the filesystem.
 */
const REFS = [
  "src/components/games/aztec-game.tsx",
  "src/app/games/aztec/page.tsx",
  "src/lib/games.ts",
  "src/components/games/aztec/aztec-engine.ts",
  "src/components/games/aztec/aztec-audio.ts",
  "src/components/games/aztec/aztec-slot.css",
];

const referenced = () => {
  const found = new Set<string>();
  for (const file of REFS) {
    if (!existsSync(fileURLToPath(new URL(`../../${file}`, import.meta.url)))) continue;
    const text = read(file);
    for (const match of text.matchAll(/\/games\/aztec\/([A-Za-z0-9._/-]+\.(?:webp|png|jpg|mp3|ogg|json))/g)) {
      found.add(match[1]);
    }
    // The engine expands short names through A("…"), so those are references too.
    for (const match of text.matchAll(/\bA\("([A-Za-z0-9-]+)"\)/g)) {
      found.add(`${match[1]}.webp`);
    }
  }
  return [...found].sort();
};

describe("aztec asset references", () => {
  it("finds the references it is supposed to find", () => {
    expect(referenced().length).toBeGreaterThan(20);
  });

  it("every file the game names exists in public/games/aztec", () => {
    const missing = referenced().filter((rel) => !existsSync(`${publicDir}/${rel}`));
    expect(missing).toEqual([]);
  });

  it("covers the symbol tiles that only the engine names", () => {
    const names = referenced();
    for (const tile of ["s-lady.webp", "s-mask-red.webp", "s-wild.webp", "s-scatter.webp", "s-10.webp"]) {
      expect(names).toContain(tile);
    }
  });

  it("ships the six music beds the audio module starts", () => {
    const beds = ["bgm_mg", "bgm_fs", "bgm_bigwin_main", "bgm_bigwin_end", "general_audio", "ui_audio"];
    expect(beds.filter((name) => !existsSync(`${publicDir}/sound/${name}.mp3`))).toEqual([]);
  });

  it("keeps the sprite sheet small enough for a phone to paint thirty tiles", () => {
    // The board paints one tile per cell; a bloated rewrite of the symbols shows up here first.
    const symbols = readdirSync(publicDir).filter((name) => /^s-.*\.webp$/.test(name));
    expect(symbols.length).toBeGreaterThanOrEqual(21);
    for (const name of symbols) {
      const bytes = readFileSync(`${publicDir}/${name}`).length;
      expect(bytes, `${name} is ${(bytes / 1024).toFixed(1)} kB`).toBeLessThan(120_000);
    }
  });
});
