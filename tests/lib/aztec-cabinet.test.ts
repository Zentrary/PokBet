import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BET_STEPS,
  FRAME,
  SYM,
  WILD_ART,
  WILD_STAGE,
  blockArt,
  idleBoard,
  stepWays,
  wildArt,
  winSet,
  type Step,
} from "@/components/games/aztec/aztec-engine";

const PUBLIC_DIR = fileURLToPath(new URL("../../public", import.meta.url));

/** "/games/aztec/s-lady.webp" -> does that file really exist in the repo? */
const onDisk = (url: string) => existsSync(`${PUBLIC_DIR}${url}`);

/**
 * The engine is the one place that names art, and every name is a public URL. A typo there does not
 * fail a build — it renders a broken tile in production — so the paths are checked against the
 * filesystem here instead.
 */
describe("aztec art contract", () => {
  it("points every symbol tile at a file that exists", () => {
    const missing = Object.entries(SYM).flatMap(([code, art]) =>
      [art.img, art.lit].filter((src) => !onDisk(src)).map((src) => `${code} -> ${src}`),
    );
    expect(missing).toEqual([]);
  });

  it("points the wild stages and frames at real files", () => {
    const art = [...Object.values(WILD_STAGE), ...Object.values(FRAME)];
    expect(art.filter((src) => !onDisk(src))).toEqual([]);
  });

  it("gives the wild its own art for every standing height", () => {
    // PG ships `s_wild_a/b/c/d` at 210 × 210 / 280 / 350 / 455 — one file per number of rows the
    // totem covers. A two-row wild must not be the square tile stretched, so the span picks the file.
    expect(WILD_ART.filter((src) => !onDisk(src))).toEqual([]);
    expect(new Set(WILD_ART).size).toBe(WILD_ART.length);
    expect(wildArt(1)).toBe(WILD_ART[0]);
    expect(wildArt(2)).toBe(WILD_ART[1]);
  });

  it("clamps a bad span instead of naming a file that is not there", () => {
    expect(wildArt(0)).toBe(WILD_ART[0]);
    expect(wildArt(-3)).toBe(WILD_ART[0]);
    expect(wildArt(9)).toBe(WILD_ART[WILD_ART.length - 1]);
    expect(wildArt(Number.NaN)).toBe(WILD_ART[0]);
  });

  it("ships a carved block for every row span the board can ask for", () => {
    for (let span = 0; span <= 6; span++) {
      expect(onDisk(blockArt(span))).toBe(true);
    }
  });

  it("carries PG's thirteen paying symbols plus the scatter", () => {
    // The wild pays on its own line (30/40/60/80 for 3/4/5/6), so it is one of the thirteen;
    // the scatter only opens the feature and never pays by ways.
    const paying = Object.keys(SYM).filter((code) => code !== "scatter");
    expect(paying).toHaveLength(13);
    expect(paying).toContain("wild");
    expect(SYM.wild.tall).toBe(true);
    expect(SYM.scatter.tall).toBe(true);
  });
});

describe("aztec board geometry", () => {
  it("gives reels 2-5 the extra top row and the outside reels five cells", () => {
    expect(idleBoard().reels.map((reel) => reel.cells.length)).toEqual([5, 6, 6, 6, 6, 5]);
  });

  it("only asks for block art the pack actually ships", () => {
    expect(blockArt(0)).toBe("/games/aztec/block-a.webp");
    expect(blockArt(1)).toBe("/games/aztec/block-a.webp");
    expect(blockArt(2)).toBe("/games/aztec/block-b.webp");
    expect(blockArt(4)).toBe("/games/aztec/block-d.webp");
    expect(blockArt(99)).toBe("/games/aztec/block-d.webp");
  });
});

const step = (wins: Step["wins"]): Step => ({
  board: idleBoard(),
  wins,
  mult: 1,
  win: wins.reduce((sum, hit) => sum + hit.win, 0),
  scatters: 0,
});

describe("aztec win helpers", () => {
  it("adds up the ways of every winning symbol", () => {
    const s = step([
      { sym: "lady", n: 4, ways: 36, pay: 50, win: 500, pos: ["1.0", "2.1", "3.2", "4.3"] },
      { sym: "a", n: 3, ways: 12, pay: 6, win: 18, pos: ["1.1", "2.2", "3.3"] },
    ]);
    expect(stepWays(s)).toBe(48);
  });

  it("reports zero ways for a board with no win, and for no step at all", () => {
    expect(stepWays(step([]))).toBe(0);
    expect(stepWays(null)).toBe(0);
  });

  it("marks exactly the cells a paid line touched", () => {
    const s = step([
      { sym: "lady", n: 4, ways: 36, pay: 50, win: 500, pos: ["1.0", "2.1", "3.2", "4.3"] },
    ]);
    expect(winSet(s)).toEqual(new Set(["1.0", "2.1", "3.2", "4.3"]));
    expect(winSet(null).size).toBe(0);
  });
});

describe("aztec bets", () => {
  it("offers the stakes the machine advertises, smallest first", () => {
    expect(BET_STEPS[0]).toBe(10);
    expect(BET_STEPS).toContain(100);
    expect([...BET_STEPS].sort((a, b) => a - b)).toEqual(BET_STEPS);
  });
});
