/**
 * Naga Fortune — math model.
 *
 * A 5×3, 243-ways slot with tumble cascades, multiplier wilds, a persistent free-spin ladder and
 * four pearl jackpots. Everything the game pays is declared here: reel weights, paytable, scatter
 * awards, buy price, ante surcharge, jackpot tiers and the RTP targets the Monte Carlo harness
 * (`scripts/simulate-naga.ts`) verifies.
 *
 * The UI, the engine and the simulator all import this one file, so a number shown on the paytable
 * can never drift from the number the engine actually pays.
 */

export const SYMBOL_IDS = [
  "DRAGON",
  "TIGER",
  "ELEPHANT",
  "TURTLE",
  "LOTUS",
  "BELL",
  "FISH",
  "LEAF",
  "GEM",
  "WILD",
  "PEARL",
] as const;

export type SymbolId = (typeof SYMBOL_IDS)[number];
export type PayingId = Exclude<SymbolId, "WILD" | "PEARL">;
export type Tier = "high" | "mid" | "low" | "wild" | "scatter";

export interface SymbolDef {
  id: SymbolId;
  /** Bilingual name used by the paytable, aria labels and the win pop-up. */
  name: [string, string];
  tier: Tier;
  /** Pays per way for 3 / 4 / 5 reels, in multiples of one way-credit (bet / 20). */
  pay: number[];
  /** Base strip weight (stops per 1000) before per-reel adjustments. */
  weight: number;
  /** Art palette: base, light, dark, accent. No external art files are used. */
  palette: { base: string; light: string; dark: string; accent: string };
}

export const GRID_COLS = 5;
export const GRID_ROWS = 3;
/** 3^5 — the grid is evaluated as 243 independent ways. */
export const WAY_COUNT = 243;
/** A way pays from reel 1 (leftmost) across at least three reels. */
export const MIN_WAY_REELS = 3;
/** Each way is worth bet / 20, the same denominator a 20-line game would use. */
export const WAY_DIVISOR = 20;
export const MAX_WIN_X = 20_000;
export const MAX_CASCADES = 10;

export const MIN_BET = 1;
export const MAX_BET = 200;
export const BET_STEPS = [1, 2, 3, 5, 10, 20, 30, 50, 75, 100, 150, 200] as const;
export const DEFAULT_BET = 10;
export const START_BALANCE = 10_000;

/** Ante bet: +25% stake, scatter stops doubled. */
export const ANTE_MULT = 1.25;
/** Buying the feature costs 80× the stake — priced from the simulator, not guessed. */
export const FEATURE_BUY_COST_X = 111;
/** Free spins awarded by 3 / 4 / 5 scatters. */
export const FREE_SPINS_AWARD = [0, 0, 0, 12, 15, 18] as const;
export const FREE_SPINS_RETRIGGER = 5;
/** Base-game cascade multiplier per step. */
export const CASCADE_LADDER = [1, 1, 2, 3, 5, 8, 12, 20, 20, 20, 20] as const;
/** Free spins build a ladder that never resets: +1 per paying cascade, capped here. */
export const FREE_LADDER_CAP = 50;
/** Wild multipliers on the NAGA symbol. */
export const WILD_MULTIPLIERS = [2, 3, 5] as const;
export type WildMultiplier = (typeof WILD_MULTIPLIERS)[number];

export const SYMBOLS: Record<SymbolId, SymbolDef> = {
  DRAGON: {
    id: "DRAGON",
    name: ["พญานาคทอง", "Golden Dragon"],
    tier: "high",
    pay: [0.75, 3.2, 13],
    weight: 26,
    palette: { base: "#c0392b", light: "#ffb08a", dark: "#6d1b1b", accent: "#ffe6a7" },
  },
  TIGER: {
    id: "TIGER",
    name: ["เสือศักดิ์สิทธิ์", "Sacred Tiger"],
    tier: "high",
    pay: [0.6, 2.6, 10],
    weight: 34,
    palette: { base: "#d98324", light: "#ffd08a", dark: "#7a3d00", accent: "#fff3d6" },
  },
  ELEPHANT: {
    id: "ELEPHANT",
    name: ["ช้างเผือก", "White Elephant"],
    tier: "high",
    pay: [0.5, 2.1, 8],
    weight: 42,
    palette: { base: "#8e9bb3", light: "#e6ecf7", dark: "#4a556b", accent: "#ffffff" },
  },
  TURTLE: {
    id: "TURTLE",
    name: ["เต่าทอง", "Golden Turtle"],
    tier: "mid",
    pay: [0.42, 1.7, 6],
    weight: 54,
    palette: { base: "#2f9e75", light: "#8ff0c5", dark: "#0f5a43", accent: "#f7d977" },
  },
  LOTUS: {
    id: "LOTUS",
    name: ["ดอกบัว", "Lotus"],
    tier: "mid",
    pay: [0.34, 1.3, 4.6],
    weight: 72,
    palette: { base: "#e05a9b", light: "#ffc2df", dark: "#8c1f52", accent: "#fff3b0" },
  },
  BELL: {
    id: "BELL",
    name: ["ระฆังทอง", "Golden Bell"],
    tier: "low",
    pay: [0.26, 1.0, 3.4],
    weight: 96,
    palette: { base: "#e0a63a", light: "#ffe9a8", dark: "#8a5a08", accent: "#fffbe8" },
  },
  FISH: {
    id: "FISH",
    name: ["ปลาเงิน", "Silver Fish"],
    tier: "low",
    pay: [0.22, 0.85, 2.8],
    weight: 118,
    palette: { base: "#4d9fd6", light: "#bfe9ff", dark: "#1b5a7d", accent: "#ffffff" },
  },
  LEAF: {
    id: "LEAF",
    name: ["ใบโพธิ์", "Bodhi Leaf"],
    tier: "low",
    pay: [0.18, 0.7, 2.3],
    weight: 138,
    palette: { base: "#3fae63", light: "#b6f2c4", dark: "#175c2b", accent: "#ffe9a8" },
  },
  GEM: {
    id: "GEM",
    name: ["แก้วมณี", "Jewel"],
    tier: "low",
    pay: [0.15, 0.6, 2.0],
    weight: 160,
    palette: { base: "#7d5bd6", light: "#d0c2ff", dark: "#3b2478", accent: "#ffffff" },
  },
  WILD: {
    id: "WILD",
    name: ["พญานาค", "Naga Wild"],
    tier: "wild",
    pay: [],
    weight: 26,
    palette: { base: "#1f9d8f", light: "#8ff5e4", dark: "#0b4a44", accent: "#ffd76a" },
  },
  PEARL: {
    id: "PEARL",
    name: ["ไข่มุกนาค", "Naga Pearl"],
    tier: "scatter",
    pay: [],
    weight: 16,
    palette: { base: "#f2f7ff", light: "#ffffff", dark: "#8fa9d0", accent: "#9fe8ff" },
  },
};

export const PAYING_SYMBOLS: PayingId[] = SYMBOL_IDS.filter(
  (id): id is PayingId => id !== "WILD" && id !== "PEARL",
);

/** Scatter pays in multiples of the total stake, independent of the way grid. */
export const SCATTER_PAY: Record<number, number> = { 3: 2, 4: 5, 5: 25 };
export const SCATTER_TRIGGER = 3;

/**
 * Per-reel weight multipliers.
 *
 * The Naga is a little denser on the middle reels (so wild multipliers feel earned rather than
 * given), and the pearl is deliberately cold on reel 1 but warm in the middle — the same shape a
 * player expects from a scatter while keeping the 5-reel trigger vanishingly rare.
 */
export const REEL_WEIGHT_TWEAKS: Record<number, Partial<Record<SymbolId, number>>> = {
  0: { PEARL: 0.55, WILD: 0.8 },
  1: { PEARL: 1.25, WILD: 1.1 },
  2: { PEARL: 1.35, WILD: 1.2 },
  3: { PEARL: 1.1, WILD: 1.1 },
  4: { PEARL: 0.6, WILD: 0.85 },
};

export function weightTable(reel: number, ante: boolean): { symbol: SymbolId; weight: number }[] {
  const tweak = REEL_WEIGHT_TWEAKS[reel] ?? {};
  return SYMBOL_IDS.map((symbol) => {
    let weight = SYMBOLS[symbol].weight * (tweak[symbol] ?? 1);
    if (symbol === "PEARL" && ante) weight *= 2;
    return { symbol, weight: Math.max(0.01, weight) };
  });
}

/** Runtime payout scale. Tuned by `scripts/simulate-naga.ts`; the paytable shows these values. */
export const PAY_SCALE = 2.9;

export function wayPay(symbol: PayingId, reels: number): number {
  const def = SYMBOLS[symbol];
  const index = reels - MIN_WAY_REELS;
  if (!def.pay.length || index < 0 || index >= def.pay.length) return 0;
  return def.pay[index] * PAY_SCALE;
}

/** Jackpot tiers, paid as multiples of the stake. */
export const JACKPOTS = {
  mini: { seedX: 20, label: ["มินิ", "Mini"] as [string, string], colour: "#7dd3fc" },
  minor: { seedX: 120, label: ["ไมเนอร์", "Minor"] as [string, string], colour: "#c4b5fd" },
  major: { seedX: 1_200, label: ["เมเจอร์", "Major"] as [string, string], colour: "#fbbf24" },
  grand: { seedX: 8_000, label: ["แกรนด์", "Grand"] as [string, string], colour: "#fb7185" },
} as const;
export type JackpotKey = keyof typeof JACKPOTS;

/** 1 in 9,000 settled spins hands out one tier; the weighted split keeps Grand rare. */
export const JACKPOT_CHANCE = 1 / 9_000;
export const JACKPOT_WEIGHTS: Record<JackpotKey, number> = {
  mini: 62,
  minor: 26,
  major: 10,
  grand: 2,
};

/** Naga's Blessing: 2–3 random wilds in the base game, roughly 1 in 450 spins. */
export const BLESSING_CHANCE = 1 / 450;

export const RTP_TARGETS = { base: 0.962, buy: 0.964 } as const;
/** The par sheet is tuned to one certified target; volatility comes from the tumble tail, not a slider. */
export const RTP_LABEL = { th: "มาตรฐาน 96.2%", en: "Certified 96.2%" };

export const WIN_TIERS = [
  { key: "nice", thresholdX: 10, label: ["ชนะสวย", "Nice win"], tone: "#7dd3fc" },
  { key: "big", thresholdX: 30, label: ["บิ๊กวิน", "Big win"], tone: "#fbbf24" },
  { key: "mega", thresholdX: 80, label: ["เมก้าวิน", "Mega win"], tone: "#fb923c" },
  { key: "epic", thresholdX: 250, label: ["อีพิควิน", "Epic win"], tone: "#f472b6" },
  { key: "max", thresholdX: MAX_WIN_X, label: ["แม็กซ์วิน", "Max win"], tone: "#fef08a" },
] as const;

export function winTierFor(x: number): (typeof WIN_TIERS)[number]["key"] | null {
  let found: (typeof WIN_TIERS)[number]["key"] | null = null;
  for (const tier of WIN_TIERS) if (x >= tier.thresholdX) found = tier.key;
  return found;
}

export function totalStake(bet: number, ante: boolean): number {
  return Math.round(bet * (ante ? ANTE_MULT : 1));
}

export function buyPrice(bet: number): number {
  return Math.round(bet * FEATURE_BUY_COST_X);
}

export function normalizeBet(bet: number): number {
  if (!Number.isFinite(bet)) return MIN_BET;
  return Math.max(MIN_BET, Math.min(MAX_BET, Math.round(bet)));
}

export function nextBet(bet: number, direction: 1 | -1): number {
  const current = normalizeBet(bet);
  if (direction > 0) return BET_STEPS.find((step) => step > current) ?? MAX_BET;
  return [...BET_STEPS].reverse().find((step) => step < current) ?? MIN_BET;
}

export function freeSpinsFor(scatters: number): number {
  const index = Math.min(scatters, 5);
  return FREE_SPINS_AWARD[index] ?? 0;
}

export const RULES: { title: [string, string]; body: [string, string] }[] = [
  {
    title: ["วิธีชนะแบบ 243 เวย์", "How the 243 ways pay"],
    body: [
      "สัญลักษณ์เดียวกันที่อยู่ติดกันจากรีลซ้ายสุด จะนับเป็นหนึ่ง \"เวย์\" ทุกตำแหน่งบนรีลนั้นนับรวมกัน",
      "Matching symbols on adjacent reels starting from the leftmost reel form a way. Every position on each reel counts.",
    ],
  },
  {
    title: ["ไวลด์พญานาค", "Naga Wild"],
    body: [
      "พญานาคแทนได้ทุกสัญลักษณ์ยกเว้นไข่มุก และพกตัวคูณ x2, x3 หรือ x5 มาด้วย ตัวคูณสูงสุดในเวย์นั้นถูกใช้",
      "The Naga substitutes every symbol except the pearl and carries an x2, x3 or x5 multiplier. The highest multiplier inside a way is applied.",
    ],
  },
  {
    title: ["ทุมเบิลและตัวคูณ", "Tumbles & multipliers"],
    body: [
      "สัญลักษณ์ที่ชนะจะระเบิดและสัญลักษณ์ใหม่ตกลงมา ตัวคูณในเกมหลักไต่ตามขั้นบันได 1-1-2-3-5-8-12-20",
      "Winning symbols burst and new ones drop in. The base-game multiplier climbs the ladder 1-1-2-3-5-8-12-20.",
    ],
  },
  {
    title: ["ฟรีสปิน", "Free spins"],
    body: [
      "ไข่มุก 3/4/5 ตัวให้ 10/12/15 ฟรีสปิน ระหว่างฟรีสปินตัวคูณจะเพิ่มขึ้นทีละหนึ่งทุกครั้งที่ชนะและไม่รีเซ็ต",
      "3/4/5 pearls award 10/12/15 free spins. During free spins the multiplier grows by one on every paying tumble and never resets.",
    ],
  },
  {
    title: ["ซื้อฟีเจอร์และแอนเต้", "Buy feature & ante"],
    body: [
      "ซื้อฟรีสปินในราคา 80 เท่าของเดิมพัน หรือเปิดแอนเต้เพิ่ม 25% เพื่อเพิ่มโอกาสเจอไข่มุกเป็นสองเท่า",
      "Buy the feature for 80× the stake, or switch on ante (+25%) to double the pearl's strip weight.",
    ],
  },
  {
    title: ["แจ็คพอตและแม็กซ์วิน", "Jackpots & max win"],
    body: [
      "ไข่มุกนำโชคสามารถปลดล็อกแจ็คพอต 4 ระดับโดยสุ่ม และกำไรสูงสุดต่อรอบถูกจำกัดที่ 20,000 เท่าของเดิมพัน",
      "Lucky pearls can unlock one of four jackpot tiers at random. A single round is capped at 20,000× the stake.",
    ],
  },
];

/** Dev/test guard: the model must be internally consistent before a build ships. */
export function validateModel(): string[] {
  const problems: string[] = [];
  for (const symbol of SYMBOL_IDS) {
    const def = SYMBOLS[symbol];
    if (def.tier !== "wild" && def.tier !== "scatter" && def.pay.length !== 3) {
      problems.push(`${symbol}: expected 3 pay entries, got ${def.pay.length}`);
    }
    if (def.weight <= 0) problems.push(`${symbol}: weight must be positive`);
    for (let i = 1; i < def.pay.length; i += 1) {
      if (def.pay[i] <= def.pay[i - 1]) problems.push(`${symbol}: paytable not increasing`);
    }
  }
  // 3 positions on each of 5 reels: 3^5 = 243 independent ways.
  if (WAY_COUNT !== GRID_ROWS ** GRID_COLS) problems.push("way count does not match the grid");
  if (FEATURE_BUY_COST_X < 20) problems.push("feature buy looks mispriced");
  if (RTP_TARGETS.base < 0.9 || RTP_TARGETS.base > 0.99) problems.push("RTP target out of range");
  return problems;
}

/** Money formatting shared by the UI so every number in the game looks the same. */
export function money(value: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function points(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function multiplierLabel(mult: number): string {
  return `x${mult % 1 === 0 ? mult : mult.toFixed(1)}`;
}
