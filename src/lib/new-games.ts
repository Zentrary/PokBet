/**
 * Mathematics for the eight second-wave games (Craps, JetX, Crazy Time, Pump, Spaceman,
 * Goal, Big Six and Slots).
 *
 * One module owns every rule so the browser demo and the server RPC cannot drift apart:
 * the demo engine here uses the same tables, the same dice and the same wheel segments the
 * database settles with. Nothing here touches a wallet — the RPCs charge and pay.
 *
 * Two families:
 *   instant — one RPC returns the whole round (craps, Crazy Time, Big Six, slots)
 *   crash   — a round is committed, then stepped and cashed out (JetX, Pump, Spaceman, Goal)
 */

// ---------------------------------------------------------------------------
// identifiers and lobby metadata
// ---------------------------------------------------------------------------

export type InstantGameId = "craps" | "crazytime" | "bigsix" | "slots";
export type CrashGameId = "jetx" | "pump" | "spaceman" | "goal";
export type NewGameId = InstantGameId | CrashGameId;

export type GameMeta = {
  id: NewGameId;
  title: [string, string];
  sub: [string, string];
  accent: "violet" | "gold" | "cyan" | "pink";
  family: "instant" | "crash";
};

export const NEW_GAME_META: Record<NewGameId, GameMeta> = {
  craps: {
    id: "craps",
    title: ["คราปส์", "Craps"],
    sub: ["ทายผลสองลูกเต๋า · ผ่านหรือไม่ผ่าน", "Two dice · pass line or don't pass"],
    accent: "gold",
    family: "instant",
  },
  crazytime: {
    id: "crazytime",
    title: ["เครซี่ ไทม์", "Crazy Time"],
    sub: ["วงล้อ 54 ช่อง · โบนัส 4 รอบ", "54-stop wheel · four bonus rounds"],
    accent: "pink",
    family: "instant",
  },
  bigsix: {
    id: "bigsix",
    title: ["บิ๊กซิกซ์", "Big Six"],
    sub: ["วงล้อ 54 ช่อง · เดาหน้าที่หยุด", "54-stop money wheel · call the segment"],
    accent: "gold",
    family: "instant",
  },
  slots: {
    id: "slots",
    title: ["สล็อต", "Slots"],
    sub: ["วงรีล 5 ตัว · เส้นจ่าย 20 เส้น", "Five reels · twenty paylines"],
    accent: "violet",
    family: "instant",
  },
  jetx: {
    id: "jetx",
    title: ["เจ็ทเอ็กซ์", "JetX"],
    sub: ["ตัวคูณพุ่งขึ้น · ถอนก่อนแตก", "Multiplier climbs · cash out before it busts"],
    accent: "cyan",
    family: "crash",
  },
  pump: {
    id: "pump",
    title: ["พัมพ์", "Pump"],
    sub: ["ตัวคูณสูงสุด 100× · ถอนให้ทัน", "Up to 100× · cash out in time"],
    accent: "pink",
    family: "crash",
  },
  spaceman: {
    id: "spaceman",
    title: ["สเปซแมน", "Spaceman"],
    sub: ["ตัวคูณไหลขึ้น · ถอนก่อนระเบิด", "Multiplier drifts up · cash out before the crash"],
    accent: "violet",
    family: "crash",
  },
  goal: {
    id: "goal",
    title: ["โกล", "Goal"],
    sub: ["ลูกบอลล้มลง · ตัวคูณไต่ระดับ", "The ball rolls down · the multiplier climbs"],
    accent: "cyan",
    family: "crash",
  },
};

// ---------------------------------------------------------------------------
// randomness — the demo engine mirrors the server's rejection sampling
// ---------------------------------------------------------------------------

export type Rng = () => number;

/** Uniform integer in [1, max] with rejection sampling (no modulo bias). */
export function randInt(rng: Rng, max: number): number {
  const limit = Math.floor(4294967296 / max) * max;
  let n = 0;
  do {
    n = Math.floor(rng() * 4294967296);
  } while (n >= limit);
  return (n % max) + 1;
}

/** Uniform pick from a weight table. Weights need not sum to anything. */
export function weightedPick<T extends { weight: number }>(rng: Rng, table: T[]): T {
  const total = table.reduce((sum, row) => sum + row.weight, 0);
  let roll = rng() * total;
  for (const row of table) {
    roll -= row.weight;
    if (roll < 0) return row;
  }
  return table[table.length - 1];
}

/** Uniform float in [0, 1) built on `randInt`, used by the wheel pick. */
export function randUnit(rng: Rng): number {
  return (randInt(rng, 1_000_000) - 1) / 1_000_000;
}

// ---------------------------------------------------------------------------
// craps
// ---------------------------------------------------------------------------

/** 1 = pass line, 2 = don't pass (bar 12). */
export type CrapsBet = 1 | 2;

export type CrapsResult = {
  bet: CrapsBet;
  rolls: number[];
  point: number | null;
  outcome: "win" | "lose" | "push";
  /** total return multiplier: 2 on a win, 1 on a push, 0 on a loss */
  multiplier: number;
};

const dice = (rng: Rng) => randInt(rng, 6) + randInt(rng, 6);

/** Settle a craps bet from the full roll list (come-out first). */
export function crapsSettle(bet: CrapsBet, rolls: number[]): CrapsResult {
  const first = rolls[0];
  const isPass = bet === 1;
  const instant = isPass
    ? first === 7 || first === 11
      ? "win"
      : first === 2 || first === 3 || first === 12
        ? "lose"
        : null
    : first === 7 || first === 11
      ? "lose"
      : first === 2 || first === 3
        ? "win"
        : first === 12
          ? "push"
          : null;
  if (instant) {
    return { bet, rolls, point: null, outcome: instant, multiplier: instant === "win" ? 2 : instant === "push" ? 1 : 0 };
  }
  const point = first;
  let outcome: "win" | "lose" = "lose";
  for (let i = 1; i < rolls.length; i += 1) {
    if (rolls[i] === point) {
      outcome = isPass ? "win" : "lose";
      break;
    }
    if (rolls[i] === 7) {
      outcome = isPass ? "lose" : "win";
      break;
    }
  }
  return { bet, rolls, point, outcome, multiplier: outcome === "win" ? 2 : 0 };
}

/** Roll until the bet is decided; capped so a long point phase always ends. */
export function crapsRoll(rng: Rng, bet: CrapsBet): CrapsResult {
  const rolls: number[] = [dice(rng)];
  const first = rolls[0];
  const isPass = bet === 1;
  const decided =
    isPass
      ? first === 7 || first === 11 || first === 2 || first === 3 || first === 12
      : first === 7 || first === 11 || first === 2 || first === 3 || first === 12;
  if (!decided) {
    for (let i = 0; i < 40; i += 1) {
      const next = dice(rng);
      rolls.push(next);
      if (next === first || next === 7) break;
    }
  }
  return crapsSettle(bet, rolls);
}

// ---------------------------------------------------------------------------
// wheels — Crazy Time and Big Six
// ---------------------------------------------------------------------------

export type WheelSegment = {
  /** stable index used as the bet choice */
  choice: number;
  /** short label shown on the wheel */
  label: string;
  /** total-return multiplier for a number segment */
  payout: number;
  kind: "number" | "bonus";
  /** bonus round id, present only on a bonus segment */
  bonus?: string;
};

export type WheelTable = {
  segments: WheelSegment[];
  /** bet choices in display order */
  choices: WheelSegment[];
  /** bonus round tables, keyed by bonus id */
  bonuses: Record<string, { multiplier: number; weight: number }[]>;
  /** Top Slot multiplier table (Crazy Time only) */
  topSlot: { multiplier: number; weight: number }[];
};

const seg = (choice: number, label: string, payout: number, kind: "number" | "bonus" = "number", bonus?: string): WheelSegment => ({
  choice,
  label,
  payout,
  kind,
  bonus,
});

/** Big Six money wheel: 54 stops, 1:1 / 2:1 / 5:1 / 10:1 / 20:1 / 40:1. */
export const BIG_SIX: WheelTable = (() => {
  const segments: WheelSegment[] = [];
  const push = (count: number, s: WheelSegment) => {
    for (let i = 0; i < count; i += 1) segments.push(s);
  };
  push(24, seg(1, "1", 2));
  push(15, seg(2, "2", 3));
  push(7, seg(3, "5", 6));
  push(4, seg(4, "10", 11));
  push(2, seg(5, "20", 21));
  push(1, seg(6, "J", 41));
  push(1, seg(7, "L", 41));
  const order = [1, 2, 3, 4, 5, 6, 7];
  return { segments, choices: order.map((c) => segments.find((s) => s.choice === c)!), bonuses: {}, topSlot: [{ multiplier: 1, weight: 1 }] };
})();

/** Crazy Time: 54 stops — 21/13/7/4 numbers and 4/2/2/1 bonus rounds. */
export const CRAZY_TIME: WheelTable = (() => {
  const segments: WheelSegment[] = [];
  const push = (count: number, s: WheelSegment) => {
    for (let i = 0; i < count; i += 1) segments.push(s);
  };
  push(21, seg(1, "1", 2));
  push(13, seg(2, "2", 3.4));
  push(7, seg(3, "5", 6));
  push(4, seg(4, "10", 11));
  push(4, seg(5, "CF", 0, "bonus", "coinflp"));
  push(2, seg(6, "CH", 0, "bonus", "cashhunt"));
  push(2, seg(7, "PK", 0, "bonus", "pachinko"));
  push(1, seg(8, "CT", 0, "bonus", "crazytime"));
  const order = [1, 2, 3, 4, 5, 6, 7, 8];
  return {
    segments,
    choices: order.map((c) => segments.find((s) => s.choice === c)!),
    bonuses: {
      // total-return multiplier tables, tuned with the simulator
      coinflp: [
        { multiplier: 2, weight: 30 },
        { multiplier: 5, weight: 30 },
        { multiplier: 10, weight: 20 },
        { multiplier: 20, weight: 12 },
        { multiplier: 50, weight: 8 },
      ],
      cashhunt: [
        { multiplier: 5, weight: 30 },
        { multiplier: 10, weight: 30 },
        { multiplier: 20, weight: 20 },
        { multiplier: 50, weight: 12 },
        { multiplier: 100, weight: 8 },
      ],
      pachinko: [
        { multiplier: 5, weight: 30 },
        { multiplier: 10, weight: 30 },
        { multiplier: 20, weight: 20 },
        { multiplier: 50, weight: 12 },
        { multiplier: 100, weight: 8 },
      ],
      crazytime: [
        { multiplier: 10, weight: 31 },
        { multiplier: 20, weight: 30 },
        { multiplier: 50, weight: 20 },
        { multiplier: 100, weight: 12 },
        { multiplier: 200, weight: 7 },
      ],
    },
    topSlot: [
      { multiplier: 1, weight: 915 },
      { multiplier: 2, weight: 50 },
      { multiplier: 3, weight: 20 },
      { multiplier: 5, weight: 10 },
      { multiplier: 10, weight: 5 },
    ],
  };
})();

export type WheelBet = { choice: number; points: number };

export type WheelResult = {
  game: "crazytime" | "bigsix";
  bets: WheelBet[];
  /** index into `table.segments` */
  segmentIndex: number;
  segment: WheelSegment;
  topMultiplier: number;
  /** bonus draw, present when the segment is a bonus */
  bonusMultiplier: number | null;
  payouts: { choice: number; points: number; multiplier: number; payout: number }[];
  payout: number;
  stake: number;
};

export function wheelSpin(rng: Rng, game: "crazytime" | "bigsix", bets: WheelBet[]): WheelResult {
  const table = game === "crazytime" ? CRAZY_TIME : BIG_SIX;
  const segmentIndex = randInt(rng, table.segments.length) - 1;
  const segment = table.segments[segmentIndex];
  const topMultiplier = weightedPick(rng, table.topSlot).multiplier;
  let bonusMultiplier: number | null = null;
  let payout = 0;
  const payouts: WheelResult["payouts"] = [];
  for (const bet of bets) {
    if (bet.choice !== segment.choice || bet.points <= 0) continue;
    let multiplier = segment.payout;
    if (segment.kind === "bonus" && segment.bonus) {
      const draw = weightedPick(rng, table.bonuses[segment.bonus]);
      bonusMultiplier = draw.multiplier;
      multiplier = draw.multiplier;
    }
    multiplier *= topMultiplier;
    const won = Math.floor((bet.points * multiplier) / 10) * 10;
    payout += won;
    payouts.push({ choice: bet.choice, points: bet.points, multiplier, payout: won });
  }
  const stake = bets.reduce((sum, b) => sum + b.points, 0);
  return { game, bets, segmentIndex, segment, topMultiplier, bonusMultiplier, payouts, payout, stake };
}

// ---------------------------------------------------------------------------
// slots
// ---------------------------------------------------------------------------

export type SlotSymbol = {
  id: number;
  label: string;
  glyph: string;
  weight: number;
  /** total-return multiplier for 3 / 4 / 5 of a kind on a payline */
  pay: [number, number, number];
};

export const SLOT_SYMBOLS: SlotSymbol[] = [
  { id: 0, label: "Cherry", glyph: "🍒", weight: 26, pay: [12, 38, 132] },
  { id: 1, label: "Lemon", glyph: "🍋", weight: 22, pay: [12, 38, 132] },
  { id: 2, label: "Plum", glyph: "🫐", weight: 18, pay: [14, 53, 192] },
  { id: 3, label: "Bell", glyph: "🔔", weight: 14, pay: [22, 67, 264] },
  { id: 4, label: "Bar", glyph: "🅱️", weight: 9, pay: [26, 108, 396] },
  { id: 5, label: "Seven", glyph: "7️⃣", weight: 6, pay: [53, 216, 1080] },
  { id: 6, label: "Diamond", glyph: "💎", weight: 3, pay: [108, 408, 2640] },
  { id: 7, label: "Star", glyph: "⭐", weight: 2, pay: [264, 1080, 5280] },
];

/** Twenty fixed paylines over a 5×3 grid (row index per reel). */
export const SLOT_PAYLINES: number[][] = [
  [1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0],
  [2, 2, 2, 2, 2],
  [0, 1, 2, 1, 0],
  [2, 1, 0, 1, 2],
  [0, 0, 1, 0, 0],
  [2, 2, 1, 2, 2],
  [1, 0, 0, 0, 1],
  [1, 2, 2, 2, 1],
  [1, 0, 1, 0, 1],
  [1, 2, 1, 2, 1],
  [0, 1, 0, 1, 0],
  [2, 1, 2, 1, 2],
  [0, 1, 1, 1, 0],
  [2, 1, 1, 1, 2],
  [1, 1, 0, 1, 1],
  [1, 1, 2, 1, 1],
  [0, 0, 2, 0, 0],
  [2, 2, 0, 2, 2],
  [1, 0, 2, 0, 1],
];

export type SlotSpin = {
  grid: number[];
  paylines: { line: number; symbol: number; count: number; multiplier: number; payout: number }[];
  payout: number;
  stake: number;
};

/** Draw 15 symbols and evaluate every payline. */
export function slotSpin(rng: Rng, stake: number): SlotSpin {
  const grid: number[] = [];
  for (let reel = 0; reel < 5; reel += 1) {
    for (let row = 0; row < 3; row += 1) grid.push(weightedPick(rng, SLOT_SYMBOLS.map((s) => ({ value: s.id, weight: s.weight }))).value);
  }
  const at = (reel: number, row: number) => grid[reel * 3 + row];
  const perLine = stake / SLOT_PAYLINES.length;
  const lines: SlotSpin["paylines"] = [];
  let payout = 0;
  SLOT_PAYLINES.forEach((line, index) => {
    const first = at(0, line[0]);
    let count = 1;
    for (let reel = 1; reel < 5; reel += 1) {
      if (at(reel, line[reel]) === first) count += 1;
      else break;
    }
    if (count < 3) return;
    const symbol = SLOT_SYMBOLS[first];
    const multiplier = symbol.pay[count - 3];
    const won = Math.floor(perLine * multiplier);
    payout += won;
    lines.push({ line: index, symbol: first, count, multiplier, payout: won });
  });
  return { grid, paylines: lines, payout, stake };
}

// ---------------------------------------------------------------------------
// crash family — JetX, Pump, Spaceman, Goal
// ---------------------------------------------------------------------------

export const CRASH_STEP_MS = 400;

/**
 * The edge arrives as a percentage (2.5 means 2.5%) and is bounded to 0.1–50%. The bound is
 * applied *after* dividing by 100 — clamping the raw percentage to 0.5 would flatten every
 * table's 1–3% edge into half a percent.
 */
function edgeFraction(edgePercent: number): number {
  return Math.min(0.5, Math.max(0.001, edgePercent / 100));
}

/** Multiplier shown after `step` steps: (1 / (1 - edge))^step. */
export function crashMultiplier(step: number, edgePercent: number): number {
  const edge = edgeFraction(edgePercent);
  return Math.pow(1 / (1 - edge), step);
}

/** Largest step reachable before the multiplier ceiling. */
export function crashMaxStep(edgePercent: number, maxMultiplier: number): number {
  const edge = edgeFraction(edgePercent);
  return Math.max(1, Math.floor(Math.log(maxMultiplier) / Math.log(1 / (1 - edge))));
}

/**
 * Committed death step: the round dies entering step `k`, so `k - 1` is the last safe step.
 * Geometric draw over the survival curve, clamped to the ladder.
 */
export function crashDeathStep(rng: Rng, edgePercent: number, maxMultiplier: number): number {
  const maxStep = crashMaxStep(edgePercent, maxMultiplier);
  const surv = 1 - edgeFraction(edgePercent);
  // `randUnit` is [0, 1); nudge it into (0, 1] so the log never sees zero.
  const u = Math.max(randUnit(rng), 0.001);
  // Death rung K = floor(ln(u) / ln(surv)); K = 0 means the round dies before the first rung.
  // P(K > s) = surv^(s+1) and a cash-out at rung s pays surv^-s, so every cash-out returns
  // surv^(s+1) * surv^-s = surv in expectation — that extra factor of surv is the house edge.
  const k = Math.floor(Math.log(u) / Math.log(surv));
  return Math.min(Math.max(Number.isFinite(k) ? k : maxStep, 0), maxStep);
}

export function formatMultiplier(value: number): string {
  return `${value.toFixed(2)}×`;
}
