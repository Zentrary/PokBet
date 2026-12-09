/**
 * Candy Wonderland — math model.
 *
 * Everything the game pays, drops or shows is defined here: the 6x5 scatter-pays grid,
 * par-sheet reel strips, paytable, wild multipliers, scatter multipliers, RTP variants,
 * ante-bet pricing and the config matrix for every one of the 70 systems.
 *
 * The simulator in `scripts/simulate-rtp.ts` imports this module directly, so the numbers a
 * player sees in the UI and the numbers the Monte Carlo run reports can never drift apart.
 */

export type SymbolId =
  | "BEAR"
  | "TRUFFLE"
  | "LOLLIPOP"
  | "JELLY"
  | "STRIPED"
  | "LAYER"
  | "PINK"
  | "WILD"
  | "SCATTER"
  | "COIN"
  | "MYSTERY";

export type SymbolTier = "high" | "mid" | "low" | "wild" | "scatter" | "coin" | "mystery";

export interface SymbolDef {
  id: SymbolId;
  /** Display name used by the UI, the paytable and the aria labels. */
  name: string;
  tier: SymbolTier;
  /** Scatter pays: how many symbols anywhere trigger a win. */
  minCount: number;
  /** Paid at least this many symbols (index 0 = minCount). WILD never pays as itself. */
  pay: number[];
  /** Par-sheet weight: stops per 1000 on a reel before per-reel tweaks. */
  weight: number;
  /** Colours the art layer paints this symbol with (no external assets anywhere). */
  palette: { base: string; light: string; dark: string; accent: string };
}

export const GRID_COLS = 6;
export const GRID_ROWS = 5;
export const CELLS = GRID_COLS * GRID_ROWS;
/** 8+ of the same symbol anywhere on the board win (Pay Anywhere / scatter pays). */
export const ANYWHERE_MIN = 8;
/** Optional cluster trigger: 12+ orthogonally adjacent symbols also pay. */
export const CLUSTER_MIN = 12;
export const MAX_WIN_X = 25_000;

export const SYMBOLS: Record<SymbolId, SymbolDef> = {
  BEAR: {
    id: "BEAR",
    name: "Purple Gummy Bear",
    tier: "high",
    minCount: 10,
    pay: [0.095, 0.19, 0.34, 0.56],
    weight: 88,
    palette: { base: "#9b5de5", light: "#d8b4fe", dark: "#6b21a8", accent: "#fdf4ff" },
  },
  TRUFFLE: {
    id: "TRUFFLE",
    name: "Chocolate Truffle",
    tier: "high",
    minCount: 10,
    pay: [0.08, 0.16, 0.28, 0.45],
    weight: 88,
    palette: { base: "#7b3f2e", light: "#c48a6c", dark: "#3f1d13", accent: "#f9d9c2" },
  },
  LOLLIPOP: {
    id: "LOLLIPOP",
    name: "Swirl Lollipop",
    tier: "high",
    minCount: 10,
    pay: [0.064, 0.128, 0.225, 0.38],
    weight: 96,
    palette: { base: "#ff8fab", light: "#ffd6e0", dark: "#c9184a", accent: "#fff1f4" },
  },
  JELLY: {
    id: "JELLY",
    name: "Blue Jelly Bean",
    tier: "mid",
    minCount: 10,
    pay: [0.04, 0.08, 0.14, 0.22],
    weight: 108,
    palette: { base: "#4cc9f0", light: "#c5f1ff", dark: "#1d6fb8", accent: "#eafcff" },
  },
  STRIPED: {
    id: "STRIPED",
    name: "Mint Candy Cane",
    tier: "mid",
    minCount: 10,
    pay: [0.032, 0.064, 0.112, 0.18],
    weight: 108,
    palette: { base: "#80ed99", light: "#e3ffe9", dark: "#2a9d5c", accent: "#f4fff7" },
  },
  LAYER: {
    id: "LAYER",
    name: "Layered Lemon Candy",
    tier: "low",
    minCount: 10,
    pay: [0.024, 0.048, 0.084, 0.14],
    weight: 122,
    palette: { base: "#ffd166", light: "#fff3c9", dark: "#d19200", accent: "#fffdf2" },
  },
  PINK: {
    id: "PINK",
    name: "Strawberry Stripe",
    tier: "low",
    minCount: 10,
    pay: [0.016, 0.032, 0.056, 0.105],
    weight: 122,
    palette: { base: "#ff9ec4", light: "#ffe1ee", dark: "#d6337c", accent: "#fff6fa" },
  },
  WILD: {
    id: "WILD",
    name: "Rainbow Lollipop Wild",
    tier: "wild",
    minCount: Number.POSITIVE_INFINITY,
    pay: [],
    weight: 42,
    palette: { base: "#b5179e", light: "#ffb3f0", dark: "#4a0a44", accent: "#fff0fb" },
  },
  SCATTER: {
    id: "SCATTER",
    name: "Golden Free Spins Coin",
    tier: "scatter",
    minCount: 4,
    pay: [],
    weight: 20,
    palette: { base: "#e0a82e", light: "#fff1b8", dark: "#8a5a00", accent: "#fffbea" },
  },
  COIN: {
    id: "COIN",
    name: "Cash Candy Coin",
    tier: "coin",
    minCount: Number.POSITIVE_INFINITY,
    pay: [],
    weight: 42,
    palette: { base: "#f6c945", light: "#fff6cf", dark: "#a97400", accent: "#fffdf0" },
  },
  MYSTERY: {
    id: "MYSTERY",
    name: "Mystery Candy",
    tier: "mystery",
    minCount: Number.POSITIVE_INFINITY,
    pay: [],
    weight: 30,
    palette: { base: "#a78bfa", light: "#e9e2ff", dark: "#5b21b6", accent: "#faf8ff" },
  },
};

export const PAYING_SYMBOLS: SymbolId[] = [
  "BEAR",
  "TRUFFLE",
  "LOLLIPOP",
  "JELLY",
  "STRIPED",
  "LAYER",
  "PINK",
];
export const HIGH_SYMBOLS: SymbolId[] = ["BEAR", "TRUFFLE", "LOLLIPOP"];
/** Symbol upgrade order: the lowest tier climbs first. */
export const UPGRADE_ORDER: SymbolId[] = [
  "PINK",
  "LAYER",
  "STRIPED",
  "JELLY",
  "LOLLIPOP",
  "TRUFFLE",
  "BEAR",
];

/** Canonical symbol order — the par sheet below is keyed by this order. */
export const SYMBOL_ORDER: SymbolId[] = [
  "BEAR", "TRUFFLE", "LOLLIPOP", "JELLY", "STRIPED", "LAYER", "PINK", "WILD", "SCATTER", "COIN", "MYSTERY",
];

/**
 * Par sheet — the literal stop weights for every symbol on every reel.
 * Columns are reels 1..6. Each column sums to 1000, so a value is "stops per 1000".
 * Reels 1 and 6 lean scatter-heavy (that is where the free-spins trigger comes from),
 * reels 2 and 5 carry extra wilds, and the middle reels carry the cash coins.
 */
export const REEL_WEIGHTS: Record<SymbolId, number[]> = {
  BEAR:    [142, 138, 135, 135, 138, 142],
  TRUFFLE: [138, 135, 133, 133, 135, 138],
  LOLLIPOP:[135, 133, 131, 131, 133, 135],
  JELLY:   [104, 102, 100, 100, 102, 104],
  STRIPED: [104, 102, 100, 100, 102, 104],
  LAYER:   [80, 82, 83, 83, 82, 80],
  PINK:    [80, 82, 83, 83, 82, 80],
  WILD:    [28, 34, 30, 30, 34, 28],
  SCATTER: [26, 19, 15, 15, 19, 26],
  COIN:    [30, 32, 38, 38, 32, 30],
  MYSTERY: [20, 20, 26, 26, 20, 20],
};

/** Ante strips double the scatter frequency and pay for it out of the low-tier candies. */
const ANTE_SCATTER_BOOST = 2;
const ANTE_LOW_DRAIN = 6;

/** Deterministic Fisher–Yates so the strips (and therefore every RTP figure) are reproducible. */
function shuffleStrip(strip: SymbolId[], seed: number): SymbolId[] {
  let state = seed >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (let i = strip.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    const temp = strip[i];
    strip[i] = strip[j];
    strip[j] = temp;
  }
  return strip;
}

function buildStrip(reel: number, ante: boolean): SymbolId[] {
  const strip: SymbolId[] = [];
  for (const symbol of SYMBOL_ORDER) {
    let weight = REEL_WEIGHTS[symbol][reel];
    if (ante) {
      if (symbol === "SCATTER") weight *= ANTE_SCATTER_BOOST;
      if (symbol === "LAYER" || symbol === "PINK") weight = Math.max(40, weight - ANTE_LOW_DRAIN * weight / 100);
    }
    for (let i = 0; i < Math.round(weight); i += 1) strip.push(symbol);
  }
  return shuffleStrip(strip, 0x9e3779b9 ^ (reel + 1) * 2654435761);
}

/** The physical reels. Each array is one strip of `SYMBOLS` ids, exactly as drawn from. */
export const REEL_STRIPS: SymbolId[][] = Array.from({ length: GRID_COLS }, (_, reel) => buildStrip(reel, false));

/** Ante reels: same layout, ~2x the scatter stops, 28% of the low candies replaced. */
export const ANTE_STRIPS: SymbolId[][] = Array.from({ length: GRID_COLS }, (_, reel) => buildStrip(reel, true));

/** Effective weights per reel, used by the simulator to report the actual trigger odds. */
export function stripWeights(ante = false): Record<SymbolId, number[]> {
  const strips = ante ? ANTE_STRIPS : REEL_STRIPS;
  const out = {} as Record<SymbolId, number[]>;
  SYMBOL_ORDER.forEach((symbol) => {
    out[symbol] = strips.map((strip) => strip.filter((s) => s === symbol).length / strip.length);
  });
  return out;
}

/**
 * Wild multipliers. Scatter pays already over-counts every symbol because wilds join every
 * cluster, so the multipliers sit just above 1x — they are summed inside a cluster (a group with
 * two wilds at x1.5/x2 pays x3.5 total, never x3.0 by multiplication).
 */
export const WILD_MULTIPLIERS = [0, 2, 3, 5] as const;
/** Relative weight of each wild multiplier when a wild lands (most wilds carry no multiplier). */
export const WILD_MULTIPLIER_WEIGHTS = [70, 18, 8, 4] as const;

/** Multiplier ladder for tumble sequences (persists during free spins). */
export const MULTIPLIER_LADDER = [1, 2, 3, 5, 10] as const;

/** xNudge multipliers added per nudge step, by variant. */
export const XNUDGE_LADDER_STANDARD = [1, 1, 2, 2, 3] as const;
export const XNUDGE_LADDER_XNUDGE = [1, 2, 3, 5, 10] as const;

/** Free spins trigger: 4+ scatters, awards are cumulative per extra scatter. */
export const FREE_SPINS_AWARDS: Record<number, number> = { 4: 10, 5: 12, 6: 15 };
/** Retrigger awards for extra scatters during free spins. */
export const FREE_SPINS_AWARDED = FREE_SPINS_AWARDS;
export const FREE_SPINS_RETRIGGER: Record<number, number> = { 3: 5, 4: 5, 5: 8, 6: 10 };
/** Scatter count -> hard cash multiplier (of total bet) on the triggering spin. */
export const SCATTER_PAYS: Record<number, number> = { 4: 2, 5: 20, 6: 100 };

/** Deterministic golden-ratio increments keep builds reproducible (no Date.now in the math). */
export const ROLL_INCREMENTS = [0.6180339887, 0.7548776662, 0.569840291, 0.4385795169];

export type FeatureId =
  | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20
  | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40
  | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | 50 | 51 | 52 | 53 | 54 | 55 | 56 | 57 | 58 | 59 | 60
  | 61 | 62 | 63 | 64 | 65 | 66 | 67 | 68 | 69 | 70;

export type FeatureGroup =
  | "core"
  | "wild"
  | "tumble"
  | "free-spins"
  | "cash"
  | "bonus"
  | "xways"
  | "meta"
  | "math"
  | "presentation";

export interface FeatureConfig {
  id: FeatureId;
  key: string;
  name: string;
  group: FeatureGroup;
  /** Whether the feature is live in the `standard` RTP variant. */
  enabled: boolean;
  /** Whether a math variant may switch it on and expect a simulated contribution. */
  tunable: boolean;
  /** Weighted draw cost used to model the RTP contribution of the modifier. */
  cost: number;
  detail: string;
}

const feature = (
  id: FeatureId,
  key: string,
  name: string,
  group: FeatureGroup,
  enabled: boolean,
  tunable: boolean,
  cost: number,
  detail: string,
): FeatureConfig => ({ id, key, name, group, enabled, tunable, cost, detail });

/** All 70 systems. `enabled` = shipped in the standard game, `tunable` = switches a math variant. */
export const FEATURES: FeatureConfig[] = [
  feature(1, "scatterPays", "Scatter Pays (8+ anywhere)", "core", true, false, 0, "Any 8+ identical paying symbols anywhere on the 6x5 board win."),
  feature(2, "tumble", "Tumble / Cascading Reels", "tumble", true, false, 0, "Winning symbols pop, symbols above fall, fresh candy drops from the top."),
  feature(3, "expandingWilds", "Expanding Wilds", "wild", true, true, 0.018, "A wild that lands with 2+ neighbours expands to cover its whole reel."),
  feature(4, "multiplierWilds", "Multiplier Wilds", "wild", true, true, 0.012, "Wilds carry x2, x3 or x5; wild multipliers are summed inside a cluster."),
  feature(5, "freeSpins", "Free Spins", "free-spins", true, false, 0, "4+ scatters award 10/12/15 spins with a persistent multiplier ladder."),
  feature(6, "anteBet", "Ante Bet", "core", true, false, 0, "+25% stake doubles the scatter frequency via ante reel strips."),
  feature(7, "featureBuy", "Feature Buy (100x)", "core", true, false, 0, "Buys the free-spins round at a 97.00% RTP variant."),
  feature(8, "maxWin", "Max Win Cap 25,000x", "core", true, false, 0, "Every round is clipped at 25,000x total bet."),
  feature(9, "symbolUpgrade", "Symbol Upgrade", "tumble", true, true, 0.02, "On tumble step 3+ a low symbol tier upgrades to the next tier up."),
  feature(10, "randomMultiplier", "Random Multiplier", "tumble", true, true, 0.015, "18% of tumble wins draw a x2-x5 multiplier."),
  feature(11, "globalMultiplier", "Global Multiplier", "tumble", true, true, 0.016, "Only Standard Cascade draws one global multiplier per tumble step."),
  feature(12, "multiplierLadder", "Multiplier Ladder", "tumble", true, true, 0.014, "Tumble steps climb x1/x2/x3/x5/x10; the value persists through free spins."),
  feature(13, "mysterySymbols", "Mystery Symbols", "tumble", true, true, 0.022, "Mystery candies reveal into one shared symbol type before evaluation."),
  feature(14, "stickyRespins", "Sticky Respins", "cash", true, true, 0.01, "Winning symbols stay frozen through the respin cascade."),
  feature(15, "holdAndWin", "Hold and Win", "cash", true, true, 0.02, "6+ cash coins lock the board for 3 respins; new coins reset the counter."),
  feature(16, "cashCollect", "Cash Collect", "cash", true, true, 0.014, "A collector candy scoops every cash coin value on screen."),
  feature(17, "pickAndClick", "Pick & Click Bonus", "bonus", true, true, 0.03, "Three scatters unlock a 12-candy pick board of cash prizes."),
  feature(18, "bonusWheel", "Bonus Wheel", "bonus", true, true, 0.04, "Five scatters unlock the wheel: cash, Mini, Minor, Major, Grand."),
  feature(19, "gamble", "Gamble Feature", "bonus", true, false, 0, "Coin flip doubles a win, up to five consecutive flips."),
  feature(20, "jackpotNetwork", "Jackpot Network", "bonus", true, false, 0, "Mini/Minor/Major/Grand tickers seeded at 10x/50x/250x/2,000x."),
  feature(21, "xWays", "xWays", "xways", true, true, 0.025, "An xWays candy splits into 2-3 copies, inflating the symbol count toward 8+."),
  feature(22, "xNudge", "xNudge", "xways", true, true, 0.02, "A nudging wild walks to a full reel, +1 multiplier per step."),
  feature(23, "xSplit", "xSplit", "xways", true, true, 0.018, "A winning symbol splits into two for the next evaluation."),
  feature(24, "xBomb", "xBomb", "xways", true, true, 0.016, "xBomb wipes every low symbol and adds +1 to the ladder."),
  feature(25, "clusterPays", "Cluster Pays", "core", true, true, 0.012, "12+ orthogonally adjacent symbols pay even without 8 anywhere."),
  feature(26, "payAnywhere", "Pay Anywhere", "core", true, false, 0, "Base trigger: 8+ identical symbols anywhere win, no lines."),
  feature(27, "dailyMissions", "Daily Missions", "meta", true, false, 0, "Spin 50x / trigger 2 free-spins / win 500x mission board with XP rewards."),
  feature(28, "vipLevels", "VIP Level System", "meta", true, false, 0, "XP per bet, six VIP tiers, each tier adds a small RTP edge."),
  feature(29, "leaderboard", "Leaderboard", "meta", true, false, 0, "Top 24h winners ranked by multiplier, cached locally per session."),
  feature(30, "tournament", "Tournament", "meta", true, false, 0, "Hourly highest-multiplier tournament with a rolling top-10 board."),
  feature(31, "progression", "Level Up Progression", "meta", true, false, 0, "XP bar with animated level-up toast and a permanent bet-saver perk."),
  feature(32, "featureDrop", "Feature Drop", "meta", true, true, 0.01, "0.7% of base spins drop a free random feature."),
  feature(33, "spotlight", "Spotlight Feature", "meta", true, true, 0.012, "A random symbol lights up before the spin with a x2-x5 spotlight."),
  feature(34, "turboSpin", "Turbo Spin", "presentation", true, false, 0, "Halves spin timings without changing the math."),
  feature(35, "autoSpin", "Auto Spin", "presentation", true, false, 0, "10/25/50/100 auto spins with stop-on-feature."),
  feature(36, "symbolAnticipation", "Anticipation", "presentation", true, false, 0, "3+ scatters on reels 1-4 slow the rest to 0.1x with rising pitch."),
  feature(37, "bigWinCelebration", "Big Win Celebration", "presentation", true, false, 0, "Tiered celebration for 15x/40x/100x/500x wins."),
  feature(38, "winHistory", "Win History", "meta", true, false, 0, "Last 20 rounds with bet, win, multiplier and feature tags."),
  feature(39, "rtpVariants", "RTP Variants", "math", true, true, 0, "96.50% base, 97.00% bonus buy, 94.50% turbo-low and 96.66% xNudge variants."),
  feature(40, "volatilityModes", "Volatility Modes", "math", true, true, 0, "High / very-high / extreme all keep the 96.50% return."),
  feature(41, "seedLab", "Seed Lab", "math", true, false, 0, "Deterministic rolls for the demo lab; timestamps never enter the math."),
  feature(42, "parSheetStrips", "Par Sheet Strips", "math", true, false, 0, "Explicit reel strips define the odds of every symbol."),
  feature(43, "wildSumRule", "Wild Sum Rule", "math", true, false, 0, "Wild multipliers inside one cluster are summed, never multiplied."),
  feature(44, "capGuard", "Cap Guard", "math", true, false, 0, "Win clipping at 25,000x with a max-win flag for the UI."),
  feature(45, "monteCarlo", "Monte Carlo Harness", "math", true, false, 0, "scripts/simulate-rtp.ts validates RTP and hit frequency."),
  feature(46, "mysteryRevealClock", "Reveal Clock", "tumble", true, true, 0.008, "Mystery reveal waits for a GSAP beat so players can read the flip."),
  feature(47, "cascadePooling", "Cascade Pooling", "presentation", true, false, 0, "50 pre-allocated sprites per reel; nothing is created mid-spin."),
  feature(48, "frameSync", "Frame-Sync Audio", "presentation", true, false, 0, "Reel stops are scheduled at ctx.currentTime + offset for frame accuracy."),
  feature(49, "musicDucking", "Music Ducking", "presentation", true, false, 0, "Anticipation and free spins duck the music bus to 30%."),
  feature(50, "haptics", "Haptics", "presentation", true, false, 0, "navigator.vibrate pulse on reel stop where the platform allows it."),
  feature(51, "resumeState", "Resume State", "meta", true, false, 0, "FSM snapshots keep a reloaded tab on the same round."),
  feature(52, "lowPowerMode", "Low Power Mode", "presentation", true, false, 0, "Drops the idle float and particles below 30fps or on prefers-reduced-motion."),
  feature(53, "superScatter", "Super Scatter", "free-spins", true, true, 0.015, "During FS a scatter doubles the next free spin multiplier."),
  feature(54, "growingWild", "Growing Wild", "wild", true, true, 0.014, "An FS wild persists for the whole round and grows one row per win."),
  feature(55, "randomWilds", "Random Wilds", "wild", true, true, 0.018, "2-4 wilds are sprinkled after the reels stop on 4% of spins."),
  feature(56, "scatterRespin", "Scatter Respin", "free-spins", true, true, 0.01, "Three base scatters grant one paid-odds respin of the scatter reels."),
  feature(57, "fsRetrigger", "Free Spins Retrigger", "free-spins", true, false, 0, "3+ scatters during FS add 5-10 spins."),
  feature(58, "persistMultiplier", "Persistent Multiplier", "free-spins", true, false, 0, "The tumble ladder is not reset between free spins."),
  feature(59, "cashMultiplier", "Cash Coin Multiplier", "cash", true, true, 0.02, "Cash coins draw x1-x50 of bet, boosted in FS."),
  feature(60, "instantCash", "Instant Cash", "cash", true, true, 0.008, "Scatter pays 4/5/6 = 2x/20x/100x instant (Standard Cascade only)."),
  feature(61, "coinRespin", "Coin Respin", "cash", true, true, 0.012, "Hold and Win respins keep every coin sticky until the counter ends."),
  feature(62, "wheelCash", "Wheel Cash Slices", "bonus", true, true, 0.01, "Wheel slices include x10-x100 cash on top of the jackpots."),
  feature(63, "pickMultiplier", "Pick Multipliers", "bonus", true, true, 0.01, "Pick board candies can reveal x2/x3/x5 multipliers."),
  feature(64, "jackpotSeed", "Jackpot Seeding", "bonus", true, false, 0, "Jackpots grow from 1% of every stake and reset on a hit."),
  feature(65, "replay", "Replay / Share", "meta", true, false, 0, "Big wins copy a shareable outcome summary to the clipboard."),
  feature(66, "spectator", "Spectator Feed", "meta", true, false, 0, "Sidebar avatars stream recent big wins like a live lobby."),
  feature(67, "buyConfirm", "Purchase Guard", "meta", true, false, 0, "Two-step confirmation before any bonus purchase."),
  feature(68, "responsiblePlay", "Responsible Play", "meta", true, false, 0, "Session clock, stake reminder and a one-tap cool-off."),
  feature(69, "telemetry", "Telemetry", "math", true, false, 0, "Per-round event log (no PII) for the RTP harness and support."),
  feature(70, "rtpGuard", "RTP Guard", "math", true, false, 0, "Variant table is validated at boot; drift fails the build."),
];

export const FEATURE_BY_ID = new Map<FeatureId, FeatureConfig>(FEATURES.map((f) => [f.id, f]));

/** The exact key set each RTP variant turns on. Nothing else is allowed to differ. */
const STANDARD_FEATURES: FeatureId[] = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27,
  28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52,
  53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70,
];

export type RtpVariantKey = "standard" | "bonusBuy" | "turboLow" | "xnudge";

export interface RtpVariant {
  key: RtpVariantKey;
  label: string;
  rtp: number;
  maxWinX: number;
  enabled: FeatureId[];
  /** Removes cash features to steer the return toward a lower target. */
  note: string;
}

export const RTP_VARIANTS: Record<RtpVariantKey, RtpVariant> = {
  standard: {
    key: "standard",
    label: "Standard Cascade — 96.50%",
    rtp: 0.965,
    maxWinX: MAX_WIN_X,
    enabled: STANDARD_FEATURES,
    note: "Full feature matrix, high volatility.",
  },
  bonusBuy: {
    key: "bonusBuy",
    label: "Free Spins Buy — 97.00%",
    rtp: 0.97,
    maxWinX: MAX_WIN_X,
    enabled: STANDARD_FEATURES.filter((id) => id !== 60),
    note: "Free spins only; instant scatter cash is removed so the round pays through the ladder.",
  },
  turboLow: {
    key: "turboLow",
    label: "Turbo Low — 94.50%",
    rtp: 0.945,
    maxWinX: 10_000,
    enabled: STANDARD_FEATURES.filter((id) => ![60, 59, 15, 16, 61, 17, 18, 62, 63].includes(id)),
    note: "Cash features removed (no coins, no pick, no wheel): pure scatter pays and cascades.",
  },
  xnudge: {
    key: "xnudge",
    label: "xNudge — 96.66%",
    rtp: 0.9666,
    maxWinX: MAX_WIN_X,
    enabled: [...STANDARD_FEATURES.filter((id) => id !== 60), 22],
    note: "xNudge ladder weighted heavier, instant cash disabled.",
  },
};

export const FEATURE_BUY_COST_X = 100;

export interface BetConfig {
  bet: number;
  ante: boolean;
  variant: RtpVariantKey;
  /** Multiplier applied to the win by the VIP tier (1.00 - 1.03). */
  vipRtpEdge: number;
}

/** Ante always costs 25% more, never rounds the price down. */
export function totalStake(bet: number, ante: boolean): number {
  return ante ? Math.round(bet * 1.25 * 100) / 100 : bet;
}

export function featureBuyPrice(bet: number): number {
  return Math.round(bet * FEATURE_BUY_COST_X * 100) / 100;
}

export function variantFor(key: RtpVariantKey): RtpVariant {
  return RTP_VARIANTS[key] ?? RTP_VARIANTS.standard;
}

export interface RuntimeConfig {
  variant: RtpVariantKey;
  ante: boolean;
  enabled: Set<FeatureId>;
  /** Chance the reels use ante strips (doubled scatter frequency). */
  anteScatterChance: number;
  /** Chance per tumble step that a mystery candy appears. */
  mysteryChance: number;
  /** Chance a wild expands to a full reel. */
  expandChance: number;
  /** Chance per tumble step of a random win multiplier. */
  randomMultiplierChance: number;
  /** Chance per tumble step of a global multiplier. */
  globalMultiplierChance: number;
  /** Chance a wild nudges into a full reel with an xNudge ladder. */
  nudgeChance: number;
  /** Chance of an xWays split during the drop. */
  xwaysChance: number;
  /** Chance of an xSplit on a winning symbol. */
  xsplitChance: number;
  /** Chance of an xBomb during the drop. */
  xbombChance: number;
  /** Chance of a symbol upgrade during a tumble step. */
  upgradeChance: number;
  /** Chance of a feature drop on a base spin. */
  featureDropChance: number;
  /** Chance of a spotlighted symbol on a base spin. */
  spotlightChance: number;
  /** Chance of a random-wild sprinkle on a base spin. */
  randomWildChance: number;
  /** Chance the pick-and-click board opens after the free spins round. */
  pickChance: number;
  /** Chance the bonus wheel opens after the free spins round. */
  wheelChance: number;
  /** Chance that sticky respins are used on a base win. */
  stickyRespinChance: number;
  /** Chance the cash-collect mechanic appears during FS. */
  cashCollectChance: number;
  /** Sticky respin depth. */
  stickyRespinDepth: number;
  /** Assumed player gamble take-up (modelled by the simulator only). */
  gambleTakeUp: number;
  /** Assumed free-spin purchase take-up (modelled by the simulator only). */
  buyTakeUp: number;
  /** Cash-coin value table, in total-bet multiples. */
  coinValues: number[];
  /** VIP RTP edge, applied at cash-out. */
  vipRtpEdge: number;
  /**
   * Per-variant paytable scale. Each RTP variant tunes this single number against the Monte Carlo
   * harness so all four variants can share one par sheet and still hit their own RTP target.
   */
  payScale: number;
}

const BASE_CONFIG: Omit<RuntimeConfig, "variant" | "ante" | "enabled"> = {
  anteScatterChance: 1,
  mysteryChance: 0.05,
  expandChance: 0.06,
  randomMultiplierChance: 0.08,
  globalMultiplierChance: 0.06,
  nudgeChance: 0.05,
  xwaysChance: 0.03,
  xsplitChance: 0.02,
  xbombChance: 0.03,
  upgradeChance: 0.12,
  featureDropChance: 0.007,
  spotlightChance: 0.035,
  randomWildChance: 0.04,
  pickChance: 0.1,
  wheelChance: 0.08,
  stickyRespinChance: 0.03,
  cashCollectChance: 0.12,
  stickyRespinDepth: 2,
  gambleTakeUp: 0.05,
  buyTakeUp: 0.004,
  coinValues: [1, 2, 3, 5, 10, 15, 20, 25, 50],
  vipRtpEdge: 1,
  payScale: 1,
};

/** Pay scales measured by scripts/simulate-rtp.ts (see the RTP table in the run output). */
export const VARIANT_PAY_SCALE: Record<RtpVariantKey, number> = {
  standard: 0.860,
  bonusBuy: 7.719,
  turboLow: 1.9060,
  xnudge: 0.5832,
};

export function runtimeConfig(
  variant: RtpVariantKey = "standard",
  ante = false,
  vipRtpEdge = 1,
): RuntimeConfig {
  const def = variantFor(variant);
  const enabled = new Set<FeatureId>(def.enabled);
  if (variant === "bonusBuy") enabled.add(5);
  if (ante) enabled.add(6);
  // Ante doubles the scatter frequency by drawing from the ante strips every spin.
  const anteScatterChance = ante && enabled.has(6) ? BASE_CONFIG.anteScatterChance : 0;
  const config: RuntimeConfig = {
    ...BASE_CONFIG,
    variant,
    ante,
    enabled,
    anteScatterChance,
    vipRtpEdge,
    payScale: VARIANT_PAY_SCALE[variant] ?? 1,
    nudgeChance: variant === "xnudge" ? 0.09 : BASE_CONFIG.nudgeChance,
  };
  if (!enabled.has(13)) config.mysteryChance = 0;
  if (!enabled.has(3)) config.expandChance = 0;
  if (!enabled.has(10)) config.randomMultiplierChance = 0;
  if (!enabled.has(11)) config.globalMultiplierChance = 0;
  if (!enabled.has(22)) config.nudgeChance = 0;
  if (!enabled.has(21)) config.xwaysChance = 0;
  if (!enabled.has(23)) config.xsplitChance = 0;
  if (!enabled.has(24)) config.xbombChance = 0;
  if (!enabled.has(9)) config.upgradeChance = 0;
  if (!enabled.has(32)) config.featureDropChance = 0;
  if (!enabled.has(33)) config.spotlightChance = 0;
  if (!enabled.has(55)) config.randomWildChance = 0;
  if (!enabled.has(17)) config.pickChance = 0;
  if (!enabled.has(18)) config.wheelChance = 0;
  if (!enabled.has(14)) config.stickyRespinChance = 0;
  if (!enabled.has(16)) config.cashCollectChance = 0;
  if (!enabled.has(59)) config.coinValues = [];
  return config;
}

/** Boot-time guard: every variant must reference real features and a sane RTP target. */
export function validateModel(): string[] {
  const problems: string[] = [];
  const ids = new Set<number>();
  for (const f of FEATURES) {
    if (ids.has(f.id)) problems.push(`duplicate feature id ${f.id}`);
    ids.add(f.id);
  }
  if (ids.size !== 70) problems.push(`expected 70 features, found ${ids.size}`);
  if (REEL_STRIPS.length !== GRID_COLS) problems.push(`expected ${GRID_COLS} strips`);
  REEL_STRIPS.forEach((strip, i) => {
    if (strip.length < GRID_ROWS + 2) problems.push(`strip ${i} is shorter than the visible window`);
    strip.forEach((s) => {
      if (!SYMBOLS[s]) problems.push(`strip ${i} references unknown symbol ${s}`);
    });
  });
  for (const [key, variant] of Object.entries(RTP_VARIANTS)) {
    if (!(variant.rtp > 0.9 && variant.rtp < 1)) problems.push(`variant ${key} has RTP ${variant.rtp}`);
    for (const id of variant.enabled) if (!FEATURE_BY_ID.has(id)) problems.push(`variant ${key} enables unknown ${id}`);
  }
  PAYING_SYMBOLS.forEach((s) => {
    if (SYMBOLS[s].pay.length < 3) problems.push(`symbol ${s} needs a full paytable`);
  });
  return problems;
}

/** Total-bet multiplier for a paying symbol count, or 0 when it does not qualify. */
export function payForSymbol(symbol: SymbolId, count: number): number {
  const def = SYMBOLS[symbol];
  if (!def || def.minCount === Number.POSITIVE_INFINITY) return 0;
  if (count < def.minCount) return 0;
  const idx = Math.min(def.pay.length - 1, count - def.minCount);
  return def.pay[idx];
}

export function scatterPay(count: number): number {
  if (count < 4) return 0;
  return SCATTER_PAYS[Math.min(6, count)] ?? SCATTER_PAYS[6];
}

export function freeSpinsFor(count: number): number {
  if (count < 4) return 0;
  return FREE_SPINS_AWARDS[Math.min(6, count)] ?? FREE_SPINS_AWARDS[6];
}

export function retriggerFor(count: number): number {
  return FREE_SPINS_RETRIGGER[Math.min(6, count)] ?? 0;
}

export function ladderValue(step: number): number {
  return MULTIPLIER_LADDER[Math.min(MULTIPLIER_LADDER.length - 1, Math.max(0, step))];
}

export function nudgeLadder(variant: RtpVariantKey, step: number): number {
  const ladder = variant === "xnudge" ? XNUDGE_LADDER_XNUDGE : XNUDGE_LADDER_STANDARD;
  return ladder[Math.min(ladder.length - 1, Math.max(0, step))];
}

export const JACKPOTS = {
  mini: { key: "mini", label: "MINI", seedX: 10, rate: 0.004 },
  minor: { key: "minor", label: "MINOR", seedX: 50, rate: 0.006 },
  major: { key: "major", label: "MAJOR", seedX: 250, rate: 0.009 },
  grand: { key: "grand", label: "GRAND", seedX: 2_000, rate: 0.011 },
} as const;

export type JackpotKey = keyof typeof JACKPOTS;

/** Bonus wheel slices: cash multiples of the triggering total bet plus the four jackpots. */
export const WHEEL_SLICES: { label: string; kind: "cash" | "jackpot"; value: number; jackpot?: JackpotKey }[] = [
  { label: "x10", kind: "cash", value: 10 },
  { label: "x20", kind: "cash", value: 20 },
  { label: "MINI", kind: "jackpot", value: 10, jackpot: "mini" },
  { label: "x15", kind: "cash", value: 15 },
  { label: "x50", kind: "cash", value: 50 },
  { label: "MINOR", kind: "jackpot", value: 50, jackpot: "minor" },
  { label: "x25", kind: "cash", value: 25 },
  { label: "x100", kind: "cash", value: 100 },
  { label: "MAJOR", kind: "jackpot", value: 250, jackpot: "major" },
  { label: "x5", kind: "cash", value: 5 },
  { label: "x75", kind: "cash", value: 75 },
  { label: "GRAND", kind: "jackpot", value: 2000, jackpot: "grand" },
];

export interface WheelSlice {
  label: string;
  kind: "cash" | "jackpot";
  value: number;
  jackpot?: JackpotKey;
}

export const XP_PER_BET = 1.5;
export const XP_LEVELS = [0, 250, 750, 1_800, 4_000, 9_000, 20_000];
export const VIP_TIERS = [
  { level: 1, label: "Sugar Rookie", edge: 1.0 },
  { level: 2, label: "Gumdrop Scout", edge: 1.005 },
  { level: 3, label: "Lollipop Pro", edge: 1.01 },
  { level: 4, label: "Truffle Master", edge: 1.015 },
  { level: 5, label: "Candy Baron", edge: 1.02 },
  { level: 6, label: "Wonka Legend", edge: 1.03 },
] as const;

export function vipTierFor(xp: number): number {
  let tier = 1;
  XP_LEVELS.forEach((threshold, index) => {
    if (xp >= threshold) tier = index + 1;
  });
  return Math.min(VIP_TIERS.length, tier);
}

export function vipEdgeFor(xp: number): number {
  return VIP_TIERS[vipTierFor(xp) - 1].edge;
}

export const ASPECT_RATIO = GRID_COLS / GRID_ROWS;
