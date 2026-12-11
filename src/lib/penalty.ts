/**
 * ยิงจุดโทษ (Penalty Shootout).
 *
 * Five shots, cash out whenever you like. The goal is divided into the six spots every
 * bookmaker uses — top-left / top-centre / top-right and bottom-left / bottom-centre /
 * bottom-right. The keeper commits to exactly one of the six before the ball is struck:
 *
 *   • ball and keeper in the same spot  → save
 *   • ball anywhere else                → goal
 *
 * That is the whole model on purpose. The old version let a keeper who dived to the far
 * corner "reflex save" a central shot 10% of the time, which is why players saw the
 * keeper fly left, the ball go down the middle and the round end in a loss. One zone per
 * shot, one outcome, and the animation is driven by the same number the settlement uses.
 *
 * With a uniform keeper a shot is scored 5/6 of the time, so the ladder is built to
 * return ≈96% whenever the player banks:
 *
 *   m(k) = 0.96 / (5/6)^k   →   1.15× · 1.38× · 1.66× · 1.99× · 2.39×
 *
 * The ladder is calculated here and mirrored by `tcg_penalty_ladder` /
 * `tcg_penalty_shoot` in Supabase, so the payout preview is what the server pays.
 */

export type PenaltyZone = "tl" | "tc" | "tr" | "bl" | "bc" | "br";

/** Top row first, left to right, then the bottom row — the order the six buttons use. */
export const PENALTY_ZONES: PenaltyZone[] = ["tl", "tc", "tr", "bl", "bc", "br"];

/** Kept as an alias so older imports (`DIRECTIONS`) keep type-checking. */
export type Direction = PenaltyZone;
export const DIRECTIONS = PENALTY_ZONES;

export const PENALTY_SHOTS = 5;

/** The keeper has one zone; hitting any other zone is a goal. */
export const ZONE_COUNT = PENALTY_ZONES.length;

/** Chance a shot beats a keeper who picks one spot at random: 5/6. */
export const PENALTY_GOAL_CHANCE = (ZONE_COUNT - 1) / ZONE_COUNT; // 0.83333…

export const PENALTY_TARGET_RTP = 0.96;

/** Total-return multiplier after `goals` consecutive goals (index 0 = one goal). */
export function penaltyLadder(scalePercent = 100): number[] {
  const scale = Math.max(50, Math.min(150, scalePercent)) / 100;
  return Array.from({ length: PENALTY_SHOTS }, (_, i) => {
    const goals = i + 1;
    return Math.round((PENALTY_TARGET_RTP / Math.pow(PENALTY_GOAL_CHANCE, goals)) * 100 * scale) / 100;
  });
}

export function penaltyMultiplier(goals: number, scalePercent = 100): number {
  if (goals <= 0) return 0;
  const ladder = penaltyLadder(scalePercent);
  return ladder[Math.min(ladder.length, goals) - 1];
}

export function penaltyPayout(stake: number, goals: number, scalePercent = 100): number {
  return Math.floor(Math.max(0, stake) * penaltyMultiplier(goals, scalePercent));
}

/** RTP if the player always cashes out after the k-th goal. */
export function penaltyRtpAtStep(k: number, scalePercent = 100): number {
  return Math.pow(PENALTY_GOAL_CHANCE, k) * penaltyMultiplier(k, scalePercent);
}

/** 1 when the keeper guessed the spot, 0 when the ball went anywhere else. */
export function saveChance(zone: PenaltyZone, keeper: PenaltyZone): number {
  return zone === keeper ? 1 : 0;
}

/** Deterministic outcome: the keeper either is in the spot or is not. */
export function resolveShot(zone: PenaltyZone, keeper: PenaltyZone, _roll = 0.5) {
  void _roll; // kept for call-site compatibility; the outcome no longer needs a roll
  const saved = zone === keeper;
  return { saved, scored: !saved };
}

/** Turn a 0…1 roll into the keeper's zone, so client and SQL agree on the mapping. */
export function keeperFromRoll(roll: number): PenaltyZone {
  const index = Math.min(ZONE_COUNT - 1, Math.max(0, Math.floor(roll * ZONE_COUNT)));
  return PENALTY_ZONES[index];
}

export const ZONE_LABEL: Record<PenaltyZone, [string, string]> = {
  tl: ["บนซ้าย", "Top left"],
  tc: ["บนกลาง", "Top centre"],
  tr: ["บนขวา", "Top right"],
  bl: ["ล่างซ้าย", "Bottom left"],
  bc: ["ล่างกลาง", "Bottom centre"],
  br: ["ล่างขวา", "Bottom right"],
};

/** Short label for the tight pitch badges. */
export const ZONE_SHORT: Record<PenaltyZone, [string, string]> = {
  tl: ["ซ.บน", "TL"],
  tc: ["กลางบน", "TC"],
  tr: ["ข.บน", "TR"],
  bl: ["ซ.ล่าง", "BL"],
  bc: ["กลางล่าง", "BC"],
  br: ["ข.ล่าง", "BR"],
};

/** @deprecated kept for older imports — use ZONE_LABEL. */
export const DIRECTION_LABEL = ZONE_LABEL;
