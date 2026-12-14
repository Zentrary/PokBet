/**
 * Treasures of Aztec — shared types, the picture book, and the cabinet's geometry.
 *
 * The server owns every number: this file only names the shapes the SQL functions return and maps
 * symbol codes to art, so the board can never disagree with what settlement paid.
 *
 * Art: all tiles come from the operator's own PG Soft asset pack (Treasures of Aztec, 88 files),
 * converted to webp by `scripts/build-aztec-assets.mjs`. Each symbol ships an idle tile and the
 * "lit" variant the machine shows while the symbol is part of a payline — the `_b` files in the
 * pack — so a win looks like the real game instead of a CSS glow on the idle art.
 */

export type Cell = { c: string; s: number; f: "silver" | "gold" | null };
export type Board = { reels: { cells: Cell[] }[] };
export type Hit = { sym: string; n: number; ways: number; pay: number; win: number; pos: string[] };
export type Step = { board: Board; wins: Hit[]; mult: number; win: number; scatters: number };
export type Play = {
  steps: Step[];
  total: number;
  scatters: number;
  free_spins_won: number;
  cascades: number;
  /** Free spins only: the multiplier the next free spin starts from (it grows and stays). */
  mult_end?: number;
};
export type SpinReply = Play & {
  bet: number;
  free: boolean;
  balance?: number;
  free_spins_left?: number;
  fs_mult?: number;
  replayed?: boolean;
};

export type Info = {
  enabled: boolean;
  rtp: number;
  max_bet: number;
  min_bet: number;
  buy_cost_multiple: number;
  ways_min: number;
  ways_max: number;
  paytable: { code: string; name: string; pays: number[]; wild: boolean; scatter: boolean }[];
};

export type SymArt = { img: string; lit: string; th: string; en: string; tall?: boolean };

const A = (name: string) => `/games/aztec/${name}.webp`;

export const SYM: Record<string, SymArt> = {
  lady: { img: A("s-lady"), lit: A("s-lady"), th: "เจ้าหญิง", en: "Princess" },
  "mask-red": { img: A("s-mask-red"), lit: A("s-mask-red-win"), th: "หน้ากากทองแดง", en: "Red mask" },
  "mask-violet": { img: A("s-mask-violet"), lit: A("s-mask-violet-win"), th: "หน้ากากม่วงชมพู", en: "Violet mask" },
  "mask-purple": { img: A("s-mask-purple"), lit: A("s-mask-purple"), th: "หน้ากากม่วงเข้ม", en: "Purple mask" },
  "mask-brown": { img: A("s-mask-brown"), lit: A("s-mask-brown-win"), th: "หน้ากากหิน", en: "Brown mask" },
  flower: { img: A("s-flower"), lit: A("s-flower-win"), th: "ดอกไม้หิน", en: "Flower" },
  grass: { img: A("s-grass"), lit: A("s-grass"), th: "หญ้า", en: "Grass" },
  a: { img: A("s-a"), lit: A("s-a"), th: "A", en: "A" },
  k: { img: A("s-k"), lit: A("s-k"), th: "K", en: "K" },
  q: { img: A("s-q"), lit: A("s-q"), th: "Q", en: "Q" },
  j: { img: A("s-j"), lit: A("s-j"), th: "J", en: "J" },
  t10: { img: A("s-10"), lit: A("s-10"), th: "10", en: "10" },
  wild: { img: A("s-wild"), lit: A("s-wild"), th: "ไวลด์", en: "Wild", tall: true },
  scatter: { img: A("s-scatter"), lit: A("s-scatter-win"), th: "สแคทเทอร์", en: "Scatter", tall: true },
};

/**
 * The totem ships at four heights in PG's own pack — `s_wild_a/b/c/d`, 210 × 210 / 280 / 350 / 455 —
 * because a wild can stand two rows tall and the real game swaps in the art for that height instead
 * of stretching a square one. `height_max` for wild is 2 today, so only the first two are reachable;
 * the 3- and 4-row frames are sliced from the same dump so a taller setting would already have art.
 */
export const WILD_ART = [A("s-wild"), A("s-wild-2"), A("s-wild-3"), A("s-wild-4")];

/** Wild art for a 1–4 row span. Clamped, so a bad board cannot produce a broken src. */
export function wildArt(span: number): string {
  const n = Math.min(WILD_ART.length, Math.max(1, Math.round(span || 1)));
  return WILD_ART[n - 1];
}

/** Wilds-on-the-Way stages: silver frame → gold frame → full wild. */
export const WILD_STAGE: Record<"silver" | "gold", string> = {
  silver: A("s-wild-silver"),
  gold: A("s-wild-gold"),
};

export const FRAME: Record<"silver" | "gold", string> = {
  silver: A("frame-silver"),
  gold: A("frame-gold"),
};

/**
 * Block back per grid-row span: the pack ships 1–4 row carved stones, so every height is real art.
 *
 * The pack also paints the *win* states: `…_a4`, `…_a5`, `…_a6` are the same slab in rose, red and
 * orange — one colour per match length. Those three are the colours the board was measured as
 * `#963e67`, `#b23d3d` and `#d8740d` before the pack turned up, which is what they are.
 *
 * The pack ships the stone in grey only, but the game paints a cell in the colour of the symbol
 * standing on it. Those paints are the one thing no file in the capture carries, so each one is
 * rebuilt from two measured things: PG's own stone (luma, bevel and all) repainted in the hue
 * sampled from that symbol's own art. `block-<symbol>-<rows>.webp`, generated, never hand-drawn.
 */
export function blockArt(span: number, matched = 0, sym = ""): string {
  if (matched >= 6) return A("block-win6");
  if (matched === 5) return A("block-win5");
  if (matched === 4) return A("block-win4");
  const n = Math.min(4, Math.max(1, Math.round(span || 1)));
  if (SLAB_PAINT.has(sym)) return A(`block-${sym}-${n}`);
  return A(`block-${["a", "b", "c", "d"][n - 1]}`);
}

/** The fourteen symbols that stand on a painted slab (all of them — scatter included). */
const SLAB_PAINT = new Set([
  "t10", "a", "j", "k", "q",
  "flower", "grass",
  "mask-brown", "mask-violet", "mask-purple", "mask-red",
  "lady", "wild", "scatter",
]);

/** How many symbols each winning cell's line matched (4–6 selects a painted slab; 3 stays stone). */
export function winCounts(step: Step | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const hit of step?.wins ?? []) {
    for (const pos of hit.pos) counts.set(pos, Math.max(counts.get(pos) ?? 0, hit.n));
  }
  return counts;
}

export const BET_STEPS = [10, 20, 50, 100, 200, 500, 1000, 2500];

/** A board to paint before the first spin: right heights, no claims about odds. */
export function idleBoard(): Board {
  const codes = ["a", "k", "q", "j", "t10", "flower", "grass", "mask-brown", "mask-violet", "mask-red"];
  const heights = [5, 6, 6, 6, 6, 5];
  return {
    reels: heights.map((h, r) => ({
      cells: Array.from({ length: h }, (_, i) => ({
        c: codes[(r * 3 + i * 5) % codes.length],
        s: 1,
        f: null,
      })),
    })),
  };
}

/** Sum of ways across the winning symbols of one cascade — the number in the top banner. */
export function stepWays(step: Step | null): number {
  if (!step || step.wins.length === 0) return 0;
  return step.wins.reduce((sum, hit) => sum + Number(hit.ways), 0);
}

/** "3.1" (reel.position) → the cell is part of a paid ways win. */
export function winSet(step: Step | null): Set<string> {
  return new Set(step?.wins.flatMap((hit) => hit.pos) ?? []);
}
