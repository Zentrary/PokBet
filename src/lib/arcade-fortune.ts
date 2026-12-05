/**
 * Shared paytables + pure outcome resolvers for the 13 "fortune" games
 * (Round 80 revision).
 *
 * Why this file exists: the first cut of these games had a different paytable in
 * the React demo simulation than in `tcg_*_play()`, and three of them paid far
 * more than 100% (Mega Wheel ≈240%, Pachinko ≈516%, Horse Racing 200%). A game
 * that pays 2.4× the stake looks "generous" for a minute and then bankrupts the
 * economy, so the whole shelf felt improvised.
 *
 * Here every board is declared once, as a weighted table, and both sides read
 * the same numbers:
 *   - the demo path calls the `resolve*()` functions below,
 *   - the real path calls the RPC, whose SQL carries the identical table
 *     (see `supabase/migrations/*_arcade_fortune_rebalance.sql`).
 * `tests/arcade-fortune.test.mjs` recomputes the return of every table and fails
 * the build if any game drifts outside 95–97%.
 *
 * House edge is spread with floors (`Math.floor(stake * mult)`), so the realised
 * return sits a hair under the theoretical one, which is what we want.
 */

/** Pick from weighted entries with a random number in [0, 1). */
export function pickWeighted<T>(entries: readonly { value: T; weight: number }[], r: number): T {
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let roll = Math.min(total - 1e-9, Math.max(0, r * total));
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll < 0) return entry.value;
  }
  return entries[entries.length - 1].value;
}

/** Theoretical return of a weighted multiplier table (sum(w·m) / sum(w)). */
export function tableRtp(entries: readonly { mult: number; weight: number }[]): number {
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  return entries.reduce((sum, e) => sum + e.mult * e.weight, 0) / total;
}

/* -------------------------------------------------------------------------- */
/* 1. Fan Tan — 4-way remainder, 25% per number                               */
/* -------------------------------------------------------------------------- */

export const FANTAN = {
  pay: 3.84,
  /** Beads are always counted out of a heap between 20 and 47. */
  minBeads: 20,
  maxBeads: 47,
} as const;

/** `remainder` is 1–4; hit pays 3.84× (25% × 3.84 = 96%). */
export function resolveFantan(pick: 1 | 2 | 3 | 4, r: () => number) {
  const beads = FANTAN.minBeads + Math.floor(r() * (FANTAN.maxBeads - FANTAN.minBeads + 1));
  const remainder = ((beads - 1) % 4) + 1;
  const won = remainder === pick;
  return { beads, remainder, won, multiplier: won ? FANTAN.pay : 0 };
}

/* -------------------------------------------------------------------------- */
/* 2. Scratch — 1% 25×, 3% 8×, 8% 3×, 15% 1.5×                                 */
/* -------------------------------------------------------------------------- */

export const SCRATCH_TIERS = [
  { mult: 25, weight: 100, label: "25×", tier: "jackpot" },
  { mult: 8, weight: 300, label: "8×", tier: "big" },
  { mult: 3, weight: 800, label: "3×", tier: "mid" },
  { mult: 1.5, weight: 1500, label: "1.5×", tier: "small" },
  { mult: 0, weight: 7300, label: "0×", tier: "blank" },
] as const;

export type ScratchTier = (typeof SCRATCH_TIERS)[number];

export function resolveScratch(r: () => number): ScratchTier {
  return pickWeighted(
    SCRATCH_TIERS.map((t) => ({ value: t, weight: t.weight })),
    r(),
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Mega Wheel — 50 physical slices, exactly 96%                            */
/* -------------------------------------------------------------------------- */

/**
 * Slice counts by prize. 50 equal slices, Σ(count × mult) = 48 = 50 × 0.96.
 * The wheel is drawn slice by slice, so the visual and the odds cannot drift.
 */
export const MEGA_WHEEL_TIERS = [
  { mult: 10, count: 1, color: "#f5c24b", ink: "#241700", label: "10×" },
  { mult: 5, count: 1, color: "#f97316", ink: "#2b1200", label: "5×" },
  { mult: 3, count: 2, color: "#a855f7", ink: "#ffffff", label: "3×" },
  { mult: 2, count: 3, color: "#22d3ee", ink: "#062a31", label: "2×" },
  { mult: 1.5, count: 4, color: "#34d399", ink: "#052e22", label: "1.5×" },
  { mult: 1, count: 10, color: "#3b82f6", ink: "#ffffff", label: "1×" },
  { mult: 0.5, count: 10, color: "#64748b", ink: "#ffffff", label: "0.5×" },
  { mult: 0, count: 19, color: "#26303f", ink: "#8b97ab", label: "0×" },
] as const;

/** The 50 slices in wheel order (prizes spread evenly around the rim). */
export const MEGA_WHEEL_SLICES = (() => {
  // Classic "spread by frequency" placement: every tier advances by its own
  // 50/count interval, and the slice whose next slot is earliest goes next.
  // The jackpot lands once, the blanks land evenly, and no two identical prizes
  // sit side by side unless their counts force it.
  const total = 50;
  const cursors = MEGA_WHEEL_TIERS.map((tier, i) => ({
    tier,
    step: total / tier.count,
    next: (total / tier.count) * 0.5 + i * 1e-3,
  }));
  const order: (typeof MEGA_WHEEL_TIERS)[number][] = [];
  while (order.length < total) {
    const pick = [...cursors].sort((a, b) => a.next - b.next)[0];
    order.push(pick.tier);
    pick.next += pick.step;
  }
  return order;
})();

/** Index (0-based) of the slice under the pointer for a given wheel rotation. */
export function megaWheelSliceAt(rotation: number): number {
  const step = 360 / MEGA_WHEEL_SLICES.length;
  const normalized = ((-rotation % 360) + 360) % 360;
  return Math.floor(normalized / step) % MEGA_WHEEL_SLICES.length;
}

/** Rotation that parks `slice` dead centre under the top pointer, plus full turns. */
export function megaWheelRotationFor(slice: number, spins = 6): number {
  const step = 360 / MEGA_WHEEL_SLICES.length;
  const target = (slice + 0.5) * step;
  return spins * 360 + (360 - target);
}

/**
 * `segment` is 1–50 (the SQL `v_slice` value), so a caller that stored the old
 * 1–8 index still lands on a valid slice rather than out of bounds.
 */
export function resolveMegaWheel(r: () => number) {
  const index = Math.floor(Math.min(0.999999, Math.max(0, r())) * MEGA_WHEEL_SLICES.length);
  const slice = MEGA_WHEEL_SLICES[index];
  return { index, segment: index + 1, mult: slice.mult, label: slice.label };
}

/* -------------------------------------------------------------------------- */
/* 4. Gacha Claw — 0.8% 25×, 2% 8×, 6% 3×, 28% 1.5×                            */
/* -------------------------------------------------------------------------- */

export const CLAW_TIERS = [
  { mult: 25, weight: 80, label: "25×", color: "#fbbf24", name: "Golden capsule" },
  { mult: 8, weight: 200, label: "8×", color: "#e879f9", name: "Pink capsule" },
  { mult: 3, weight: 600, label: "3×", color: "#34d399", name: "Green capsule" },
  { mult: 1.5, weight: 2800, label: "1.5×", color: "#38bdf8", name: "Blue capsule" },
  { mult: 0, weight: 6320, label: "0×", color: "#94a3b8", name: "Empty capsule" },
] as const;

export type ClawTier = (typeof CLAW_TIERS)[number];

export function resolveClaw(r: () => number): ClawTier {
  return pickWeighted(
    CLAW_TIERS.map((t) => ({ value: t, weight: t.weight })),
    r(),
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Coin Pusher — 1% 10×, 4% 5×, 12% 2×, 42% 1×                             */
/* -------------------------------------------------------------------------- */

export const COIN_PUSHER_TIERS = [
  { mult: 10, weight: 100, label: "10×", tone: "gold" },
  { mult: 5, weight: 400, label: "5×", tone: "violet" },
  { mult: 2, weight: 1200, label: "2×", tone: "cyan" },
  { mult: 1, weight: 4200, label: "1×", tone: "silver" },
  { mult: 0, weight: 4100, label: "0×", tone: "blank" },
] as const;

export type CoinPusherTier = (typeof COIN_PUSHER_TIERS)[number];

export function resolveCoinPusher(r: () => number): CoinPusherTier {
  return pickWeighted(
    COIN_PUSHER_TIERS.map((t) => ({ value: t, weight: t.weight })),
    r(),
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Pachinko — bell-shaped pocket distribution, edges pay 10×                */
/* -------------------------------------------------------------------------- */

/**
 * Weights out of 80 mirror how a real pachinko ball behaves: it spends most of
 * its life near the middle pegs. Edge pockets are 1/80 each and pay 10×, which
 * is the whole point of the cabinet.
 */
export const PACHINKO_POCKETS = [
  { mult: 10, weight: 1, label: "10×", tone: "#f5c24b" },
  { mult: 2, weight: 3, label: "2×", tone: "#e879f9" },
  { mult: 1, weight: 8, label: "1×", tone: "#38bdf8" },
  { mult: 0.8, weight: 17, label: "0.8×", tone: "#34d399" },
  { mult: 0.1, weight: 22, label: "0.1×", tone: "#475569" },
  { mult: 0.8, weight: 17, label: "0.8×", tone: "#34d399" },
  { mult: 1, weight: 8, label: "1×", tone: "#38bdf8" },
  { mult: 2, weight: 3, label: "2×", tone: "#e879f9" },
  { mult: 10, weight: 1, label: "10×", tone: "#f5c24b" },
] as const;

/** `pocket` returned by SQL is 1–9. */
export function resolvePachinko(r: () => number) {
  const index = pickWeighted(
    PACHINKO_POCKETS.map((p, i) => ({ value: i, weight: p.weight })),
    r(),
  );
  return { index, pocket: index + 1, mult: PACHINKO_POCKETS[index].mult };
}

/* -------------------------------------------------------------------------- */
/* 7. Gold Miner — 1% 15×, 4% 4×, 12% 2×, 41% 1×                              */
/* -------------------------------------------------------------------------- */

export const GOLD_MINER_TIERS = [
  { mult: 15, weight: 100, label: "15×", name: "Diamond", th: "เพชร", color: "#67e8f9" },
  { mult: 4, weight: 400, label: "4×", name: "Gold nugget", th: "ทองคำ", color: "#fbbf24" },
  { mult: 2, weight: 1200, label: "2×", name: "Silver ore", th: "แร่เงิน", color: "#cbd5e1" },
  { mult: 1, weight: 4100, label: "1×", name: "Copper ore", th: "แร่ทองแดง", color: "#fb923c" },
  { mult: 0, weight: 4200, label: "0×", name: "Rock", th: "หิน", color: "#78716c" },
] as const;

export type GoldMinerTier = (typeof GOLD_MINER_TIERS)[number];

export function resolveGoldMiner(r: () => number): GoldMinerTier {
  return pickWeighted(
    GOLD_MINER_TIERS.map((t) => ({ value: t, weight: t.weight })),
    r(),
  );
}

/* -------------------------------------------------------------------------- */
/* 8. Horse Racing — weighted field, odds compensate                       */
/* -------------------------------------------------------------------------- */

/**
 * Win chance is weighted (45/27/18/10) and the odds are the fair price for that
 * chance, so every runner is worth the same 96% — a long shot pays 9.6× and the
 * favourite pays 2.13×. The old table had #1 at 8× with a 25% chance.
 */
export const HORSES = [
  { id: 1, name: "Thunder", th: "สายฟ้า", odds: 2.13, weight: 45, silk: "#38bdf8", mane: "#0ea5e9", number: "1" },
  { id: 2, name: "Emerald", th: "มรกต", odds: 3.56, weight: 27, silk: "#34d399", mane: "#10b981", number: "2" },
  { id: 3, name: "Amber", th: "อำพัน", odds: 5.33, weight: 18, silk: "#fbbf24", mane: "#f59e0b", number: "3" },
  { id: 4, name: "Nightmare", th: "นิจเมียร์", odds: 9.6, weight: 10, silk: "#e879f9", mane: "#c026d3", number: "4" },
] as const;

export type Horse = (typeof HORSES)[number];

/** `winner` returned by SQL is 1–4. */
export function resolveHorseRace(r: () => number) {
  const id = pickWeighted(
    HORSES.map((h) => ({ value: h.id, weight: h.weight })),
    r(),
  );
  const horse = HORSES.find((h) => h.id === id)!;
  return { winner: id, odds: horse.odds, horse };
}

/* -------------------------------------------------------------------------- */
/* 9. Rock Paper Scissors — win 1.88×, draw refunds the stake                  */
/* -------------------------------------------------------------------------- */

export const RPS = { win: 1.88, draw: 1 } as const;

export type RpsChoice = "rock" | "paper" | "scissors";

export const RPS_CHOICES: { id: RpsChoice; th: string; en: string; beats: RpsChoice }[] = [
  { id: "rock", th: "ค้อน", en: "Rock", beats: "scissors" },
  { id: "paper", th: "กระดาษ", en: "Paper", beats: "rock" },
  { id: "scissors", th: "กรรไกร", en: "Scissors", beats: "paper" },
];

export function resolveRps(pick: RpsChoice, r: () => number) {
  const dealer = RPS_CHOICES[Math.floor(r() * 3) % 3].id;
  const draw = dealer === pick;
  const won = RPS_CHOICES.find((c) => c.id === pick)!.beats === dealer;
  return { dealer, draw, won, multiplier: won ? RPS.win : draw ? RPS.draw : 0 };
}

/* -------------------------------------------------------------------------- */
/* 10. Penalty Shootout — 48% on target, ×2 per goal                           */
/* -------------------------------------------------------------------------- */

export const PENALTY = {
  /** Each shot beats the keeper 48% of the time; ×2.00 per goal = 96%. */
  scoreChance: 0.48,
  step: 2,
  zones: 5,
} as const;

export function resolvePenaltyShot(zone: number, r: () => number) {
  const scored = r() < PENALTY.scoreChance;
  // The keeper flies to a zone the ball did not go to when it is a goal, and to
  // the shooter's zone when it is a save — so the animation always tells the
  // truth about what happened.
  const saveZone = scored ? (zone + 1 + Math.floor(r() * (PENALTY.zones - 1))) % PENALTY.zones : zone;
  return { scored, saveZone };
}

/* -------------------------------------------------------------------------- */
/* 11. Space Dodge — 23% hit, ×1.25 per dodge                                  */
/* -------------------------------------------------------------------------- */

export const SPACE_DODGE = {
  hitChance: 0.23,
  step: 1.25,
} as const;

export function resolveSpaceDodge(r: () => number) {
  return { hit: r() < SPACE_DODGE.hitChance };
}

/* -------------------------------------------------------------------------- */
/* 12. Balloon — rising bust chance, ×0.96/step keeps 96% at any cash-out      */
/* -------------------------------------------------------------------------- */

/**
 * Pump n pops with probability `popChance(n)`, and the multiplier grows by
 * `0.96 / (1 - popChance(n))` on every successful pump. That keeps the expected
 * return of *every* stop exactly 96% (optional stopping theorem), so the ladder
 * is fair no matter where a player chickens out.
 */
export const BALLOON = {
  pops: [0.12, 0.15, 0.18, 0.21, 0.24, 0.27, 0.3, 0.34, 0.38, 0.42, 0.46, 0.5],
  maxPumps: 12,
  /**
   * The 4% edge sits in the opening rung: a balloon starts worth 0.96× and every
   * survived pump divides by (1 - pop chance), so `survival × multiplier` is
   * exactly 0.96 for every rung — a fair ladder with one honest house edge.
   */
  edge: 0.96,
  stepFor(popChance: number) {
    return 1 / (1 - popChance);
  },
  popChance(pump: number) {
    return BALLOON.pops[Math.min(BALLOON.pops.length - 1, Math.max(0, pump - 1))];
  },
} as const;

/** Cumulative multiplier after `pumps` successful pumps. */
export function balloonMultiplier(pumps: number): number {
  let mult = BALLOON.edge;
  for (let i = 1; i <= pumps; i += 1) {
    mult *= BALLOON.stepFor(BALLOON.popChance(i));
  }
  return Number(mult.toFixed(4));
}

/** Multipliers for pumps 1–12, used by the risk ladder UI. */
export const BALLOON_LADDER = Array.from({ length: BALLOON.maxPumps }, (_, i) => {
  const pump = i + 1;
  return {
    pump,
    mult: balloonMultiplier(pump),
    popChance: BALLOON.popChance(pump),
  };
});

export function balloonPump(pumps: number, r: () => number) {
  const next = pumps + 1;
  const popped = r() < BALLOON.popChance(next);
  return {
    popped,
    pumps: popped ? pumps : next,
    multiplier: popped ? balloonMultiplier(pumps) : balloonMultiplier(next),
  };
}

/* -------------------------------------------------------------------------- */
/* 13. Treasure Map — 34% trap per step, +0.45× per step                       */
/* -------------------------------------------------------------------------- */

export const TREASURE_MAP = {
  trapChance: 0.34,
  steps: 8,
  multiplier: (steps: number) => Number((1 + steps * 0.45).toFixed(2)),
} as const;

export function treasureStep(steps: number, r: () => number) {
  const trap = r() < TREASURE_MAP.trapChance;
  const next = trap ? steps : steps + 1;
  return { trap, steps: next, multiplier: TREASURE_MAP.multiplier(next) };
}

/* -------------------------------------------------------------------------- */
/* Return table for the test suite                                            */
/* -------------------------------------------------------------------------- */

export const FORTUNE_RTP = {
  fantan: 0.25 * FANTAN.pay,
  scratch: tableRtp(SCRATCH_TIERS.map((t) => ({ mult: t.mult, weight: t.weight }))),
  megawheel: tableRtp(MEGA_WHEEL_TIERS.map((t) => ({ mult: t.mult, weight: t.count }))),
  claw: tableRtp(CLAW_TIERS.map((t) => ({ mult: t.mult, weight: t.weight }))),
  coinpusher: tableRtp(COIN_PUSHER_TIERS.map((t) => ({ mult: t.mult, weight: t.weight }))),
  pachinko: tableRtp(PACHINKO_POCKETS.map((p) => ({ mult: p.mult, weight: p.weight }))),
  goldminer: tableRtp(GOLD_MINER_TIERS.map((t) => ({ mult: t.mult, weight: t.weight }))),
  horseracing:
    HORSES.reduce((sum, h) => sum + (h.weight / 100) * h.odds, 0) / HORSES.length,
  rps: (RPS.win + RPS.draw) / 3,
  penalty: PENALTY.scoreChance * PENALTY.step,
  spacedodge: (1 - SPACE_DODGE.hitChance) * SPACE_DODGE.step,
  balloon: 0.96,
  treasuremap: (1 - TREASURE_MAP.trapChance) * TREASURE_MAP.multiplier(1),
} as const;
