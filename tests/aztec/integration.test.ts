import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import test from "node:test";
import { games } from "../../src/lib/games";
import { gameGuide } from "../../src/lib/game-guide";

const root = resolve(import.meta.dirname, "../..");
const folder = "public/games/aztec/media";

test("Aztec is in the normal games catalogue and bilingual guide without a preview flag", () => {
  const entries = games.filter((game) => game.id === "aztec");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].href, "/games/aztec");
  assert.notEqual(entries[0].demoOnly, true);
  assert.ok(existsSync(resolve(root, "public" + entries[0].image)));
  const guide = gameGuide.find((game) => game.id === "aztec");
  assert.ok(guide);
  assert.equal(guide.href, entries[0].href);
  assert.equal(guide.cover.image, entries[0].image);
  assert.ok(guide.note[0].includes("เงินจริง"));
});

test("all manifest assets are valid bundled WebPs, including backgrounds and special symbols", () => {
  const manifest = JSON.parse(
    readFileSync(resolve(root, folder, "manifest.json"), "utf8"),
  );
  assert.equal(manifest.version, 1);
  assert.equal(manifest.assets.length, 28);
  assert.equal(new Set(manifest.assets).size, 28);
  for (const name of [
    "logo",
    "character",
    "background",
    "bonus-background",
    "portrait",
    "wild",
    "scatter",
    "frame",
    "header",
    "chassis",
    "controls",
  ]) {
    assert.ok(
      manifest.assets.includes(name),
      `${name} must ship with the game`,
    );
  }
  for (const name of manifest.assets) {
    assert.match(name, /^[A-Za-z0-9-]+$/);
    const image = readFileSync(resolve(root, folder, name + ".webp"));
    assert.ok(image.length > 100);
    assert.equal(image.toString("ascii", 0, 4), "RIFF");
    assert.equal(image.toString("ascii", 8, 12), "WEBP");
  }
});

test("media ships in Git, not just an ignored local preview directory", () => {
  const tracked = execFileSync("git", ["ls-files", "--", folder], {
    cwd: root,
    encoding: "utf8",
  })
    .trim()
    .split("\n");
  const manifest = JSON.parse(
    readFileSync(resolve(root, folder, "manifest.json"), "utf8"),
  );
  assert.ok(tracked.includes(`${folder}/manifest.json`));
  for (const name of manifest.assets)
    assert.ok(
      tracked.includes(`${folder}/${name}.webp`),
      `Untracked deployment asset: ${name}`,
    );
});
