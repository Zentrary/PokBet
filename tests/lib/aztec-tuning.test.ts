import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");

/**
 * The shipped numbers live in four places that nothing connects: the database settings, the admin
 * registry that offers them, the in-game guide that quotes them, and the fidelity doc that justifies
 * them. They have drifted twice already (42x in three files, 16.3 in two). These tests pin the four
 * to each other so the next change either updates all of them or fails here.
 */
describe("aztec shipped tuning agrees with itself", () => {
  it("the admin defaults are the values the machine was measured at", () => {
    const registry = read("src/components/admin/games-registry.ts");
    expect(registry).toMatch(/key: "aztec_coin_divisor"[^\n]*default: 16\.5/);
    expect(registry).toMatch(/key: "aztec_buy_multiple"[^\n]*default: 44\b/);
  });

  it("the guide quotes the buy price the registry defaults to", () => {
    const guide = read("src/lib/game-guide.ts");
    const aztec = guide.slice(guide.indexOf('id: "aztec"'));
    expect(aztec.slice(0, 4000)).toContain("44 เท่า");
    expect(aztec.slice(0, 4000)).toContain("44x the stake");
    expect(aztec.slice(0, 4000)).toContain("420,000");
  });

  it("the doc's buy row and its RTP row quote the same pair", () => {
    const doc = read("docs/aztec-fidelity-check.md");
    const row = (id: string) => doc.split("\n").find((line) => line.startsWith(`| ${id} |`)) ?? "";
    expect(row("A8")).toContain("44×");
    expect(row("A8")).not.toContain("42×");
    expect(row("A9")).toContain("420,000");
    expect(row("A9")).toContain("16.5");
  });

  it("measures the board the way PG's table does: 1.32 across five rows", () => {
    const css = read("src/components/games/aztec/aztec-slot.css");
    const block = (selector: string) => {
      const at = css.indexOf(`${selector} {`);
      expect(at).toBeGreaterThan(-1);
      return css.slice(at, css.indexOf("}", at));
    };
    // 6 columns of 132 px and 5 rows of 120 px on PG's own 800x1422 capture
    expect(block(".azt-board")).toContain("aspect-ratio: 1.32 / 1;");
    expect(block(".azt-board")).toContain("overflow: visible;");
    expect(css).toContain("var(--s, 1) / 5)");
    expect(block(".azt-reel")).toContain("justify-content: flex-end;");
  });

  it("renders the board, ribbon and HUD as one block so they cannot drift apart", () => {
    const game = read("src/components/games/aztec-game.tsx");
    const play = game.slice(game.indexOf('<div className="azt-play">'));
    expect(play).toContain("azt-plate");
    expect(play).toContain('className="azt-ribbon"');
    expect(play).toContain('className="azt-hud"');
    // the wrapper closes before the controls, or the controls would move with it
    expect(play.indexOf('className="azt-controls"')).toBeGreaterThan(play.indexOf('className="azt-hud"'));
  });
});

/**
 * The wild/scatter `win` clip lives in a Spine skeleton in the capture (`s_wild_b_atlas_symbols`):
 * three staggered shines, a starburst, a zoom flash. The texture is not in the capture, so the FX
 * are CSS — but their keyframe percentages are the clip's own seconds, and these tests keep the two
 * from drifting apart.
 */
describe("aztec win FX follow the Spine clip's timing", () => {
  const css = read("src/components/games/aztec/aztec-slot.css");

  it("staggers the three shines by the clip's 0 / 67 / 167 ms", () => {
    const game = read("src/components/games/aztec-game.tsx");
    for (const delay of ['"0ms"', '"67ms"', '"167ms"']) expect(game).toContain(delay);
    expect(css).toContain("@keyframes azt-fx-sweep");
  });

  it("runs the whole clip for 900 ms with the burst peaking at 37 % alpha", () => {
    expect(css).toMatch(/\.azt-fx-shine \{[^}]*animation: azt-fx-sweep 900ms/);
    const burst = css.slice(css.indexOf("@keyframes azt-fx-burst"), css.indexOf("@keyframes azt-fx-zoom"));
    expect(burst).toContain("opacity: 0.37;");
  });

  it("turns the FX off for a player who asked for less motion", () => {
    const reduced = css.slice(css.indexOf("prefers-reduced-motion: reduce"));
    expect(reduced).toContain(".azt-fx-shine");
  });
});

describe("aztec FX fire on the right symbol", () => {
  const game = read("src/components/games/aztec-game.tsx");

  it("plays the wild's win clip only when the wild is in a paid win", () => {
    expect(game).toContain("{wild && isWin && (");
  });

  it("loops the scatter's glint instead of reacting to a win it never pays", () => {
    expect(game).toContain('{cell.c === "scatter" && (');
    expect(game).toContain("azt-fx-loop");
  });
});

/**
 * `general_audio` is the game's effect bank, not a music bed: decoded, it holds 52 separate events
 * with silence between them, where `bgm_mg` is one unbroken 46.6 s segment. The action sounds are
 * slices of it, so every slice has to sit inside the file and every slice has to be cut short
 * before the next effect in the bank starts.
 */
describe("aztec sound bank", () => {
  const audio = read("src/components/games/aztec/aztec-audio.ts");

  it("keeps the effect bank out of the music mixer", () => {
    expect(audio).not.toMatch(/general:\s*\{\s*src:/);
    expect(audio).toContain('playMusic("main")');
  });

  it("cuts every effect out of the bank well inside the 64.03 s clip", () => {
    const table = audio.slice(audio.indexOf("const SFX = {"), audio.indexOf("} as const;"));
    const slices = [...table.matchAll(/at:\s*([\d.]+),\s*dur:\s*([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(slices.length).toBeGreaterThanOrEqual(5);
    for (const [at, dur] of slices) {
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at + dur).toBeLessThanOrEqual(64.03);
      expect(dur).toBeLessThanOrEqual(2.5);
    }
  });

  it("plays a bank slice for every action that used to be synthesised", () => {
    const game = read("src/components/games/aztec-game.tsx");
    for (const kind of ["spin", "stop", "drop", "coin", "feature"]) {
      expect(game).toContain(`playSfx("${kind}"`);
    }
    expect(game).not.toContain("sfx.");
  });

  it("puts the seven UI clicks on their measured onsets", () => {
    expect(audio).toContain("stop: 4.3,");
  });
});

/**
 * The block slabs in PG's own pack: `h_block_back_{a,b,c,d}` are the stone cell at 1–4 rows tall,
 * and `h_block_back_a{4,5,6}` are the same slab painted for a 4-, 5- and 6-of-a-kind win. The
 * colours we measured off the board before the pack arrived — #963e67, #b23d3d, #d8740d — are
 * those three paints, which is why 4/5/6 now picks art instead of a CSS filter.
 */
describe("aztec win slabs", () => {
  const engine = read("src/components/games/aztec/aztec-engine.ts");

  it("maps a 4/5/6 match to the painted slab and everything else to the stone", () => {
    expect(engine).toContain('if (matched >= 6) return A("block-win6")');
    expect(engine).toContain('if (matched === 5) return A("block-win5")');
    expect(engine).toContain('if (matched === 4) return A("block-win4")');
    expect(engine).toContain('["a", "b", "c", "d"][n - 1]');
  });

  it("takes the match length from the hit, not guessed from the board", () => {
    expect(engine).toContain("export function winCounts");
    expect(engine).toContain("counts.set(pos, Math.max(counts.get(pos) ?? 0, hit.n))");
    expect(read("src/components/games/aztec-game.tsx")).toContain("blockArt(cell.s, n, cell.c)");
  });

  it("paints a slab per symbol instead of filtering the stone at runtime", () => {
    const game = read("src/components/games/aztec-game.tsx");
    expect(game).not.toContain("SLAB_TINT");
    expect(read("src/components/games/aztec/aztec-slot.css")).not.toContain("--tint");
    expect(engine).toContain("block-${sym}-${n}");
  });

  it("ships a slab for all fourteen symbols at all four heights", () => {
    const syms = ["t10", "a", "j", "k", "q", "flower", "grass", "mask-brown", "mask-violet", "mask-purple", "mask-red", "lady", "wild", "scatter"];
    for (const sym of syms) {
      for (const rows of [1, 2, 3, 4]) {
        expect(existsSync(`public/games/aztec/block-${sym}-${rows}.webp`), `${sym}/${rows}`).toBe(true);
      }
    }
  });

  it("ships all seven slabs", () => {
    for (const n of ["a", "b", "c", "d", "win4", "win5", "win6"]) {
      expect(existsSync(`public/games/aztec/block-${n}.webp`)).toBe(true);
    }
  });

  it("ships PG's own tiles at PG's own sizes, not crops", () => {
    const wh = (file: string) => {
      const b = readFileSync(`public/games/aztec/${file}`);
      const i = b.indexOf(Buffer.from("VP8X"));
      return [1 + b.readUIntLE(i + 12, 3), 1 + b.readUIntLE(i + 15, 3)];
    };
    expect(wh("s-wild.webp")).toEqual([210, 210]);
    expect(wh("s-wild-2.webp")).toEqual([210, 280]);
    expect(wh("s-wild-3.webp")).toEqual([210, 350]);
    expect(wh("s-wild-4.webp")).toEqual([210, 455]);
    expect(wh("s-scatter.webp")).toEqual([210, 210]);
    expect(wh("s-scatter-2.webp")).toEqual([210, 280]);
  });
});
