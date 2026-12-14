/**
 * Treasures of Aztec — shared types and the picture book for one board.
 *
 * The server owns every number: this file only names the shapes the SQL functions return and maps
 * symbol codes to art, so the board can never disagree with what settlement paid.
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
};
export type SpinReply = Play & {
  bet: number;
  free: boolean;
  balance?: number;
  free_spins_left?: number;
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

export const SYM: Record<string, { img: string; th: string; en: string }> = {
  lady: { img: "/games/aztec/sym-lady.webp", th: "เจ้าหญิง", en: "Princess" },
  "mask-red": { img: "/games/aztec/sym-mask-red.webp", th: "หน้ากากแดง", en: "Red mask" },
  "mask-violet": { img: "/games/aztec/sym-mask-violet.webp", th: "หน้ากากม่วง", en: "Violet mask" },
  "mask-purple": { img: "/games/aztec/sym-mask-purple.webp", th: "หน้ากากม่วงเข้ม", en: "Purple mask" },
  "mask-brown": { img: "/games/aztec/sym-mask-brown.webp", th: "หน้ากากน้ำตาล", en: "Brown mask" },
  flower: { img: "/games/aztec/sym-flower.webp", th: "ดอกไม้", en: "Flower" },
  grass: { img: "/games/aztec/sym-grass.webp", th: "หญ้า", en: "Grass" },
  a: { img: "/games/aztec/sym-a.webp", th: "A", en: "A" },
  k: { img: "/games/aztec/sym-k.webp", th: "K", en: "K" },
  q: { img: "/games/aztec/sym-q.webp", th: "Q", en: "Q" },
  j: { img: "/games/aztec/sym-j.webp", th: "J", en: "J" },
  t10: { img: "/games/aztec/sym-t10.webp", th: "10", en: "10" },
  wild: { img: "/games/aztec/sym-wild.webp", th: "ไวลด์", en: "Wild" },
  scatter: { img: "/games/aztec/sym-scatter.webp", th: "สแคทเทอร์", en: "Scatter" },
};

export const BET_STEPS = [10, 20, 50, 100, 200, 500, 1000, 2500];

/** A board to paint before the first spin: right heights, no claims about odds. */
export function idleBoard(): Board {
  const codes = ["a", "k", "q", "j", "t10", "flower", "grass", "mask-brown", "mask-violet"];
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
