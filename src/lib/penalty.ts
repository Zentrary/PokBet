/**
 * ยิงจุดโทษ (Penalty Shootout).
 *
 * Five shots, cash out whenever you like. Pick a corner; the keeper commits to one of three. If he
 * guesses right he saves 72% of those shots, otherwise a reflex save still stops 10%. That averages
 * a 69.33% goal chance, and the ladder is built so cashing out after any goal returns ≈96%:
 *
 *   m(k) = 0.96 / p^k   →   1.38× · 2.00× · 2.88× · 4.15× · 5.99×
 *
 * The ladder is calculated here (and mirrored by the `tcg_penalty_*` RPCs) so the payout preview the
 * player sees before shooting is exactly what the server will pay.
 */

export type Direction = "left" | "center" | "right";
export const DIRECTIONS: Direction[] = ["left", "center", "right"];

export const PENALTY_SHOTS = 5;
export const SAVE_CHANCE_SAME = 0.72;
export const SAVE_CHANCE_OTHER = 0.1;

/** Average goal probability when the keeper picks uniformly at random. */
export const PENALTY_GOAL_CHANCE =
  1 - (SAVE_CHANCE_SAME + 2 * SAVE_CHANCE_OTHER) / 3; // 0.69333…

export const PENALTY_TARGET_RTP = 0.96;

/** Total-return multiplier after `goals` consecutive goals (index 0 = no goal yet). */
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

export function saveChance(dir: Direction, keeper: Direction): number {
  return dir === keeper ? SAVE_CHANCE_SAME : SAVE_CHANCE_OTHER;
}

/** Demo-mode shot: keeper commits first, then the ball is resolved with the same probabilities. */
export function resolveShot(dir: Direction, keeper: Direction, roll: number) {
  const saved = roll < saveChance(dir, keeper);
  return { saved, scored: !saved };
}

export const DIRECTION_LABEL: Record<Direction, [string, string]> = {
  left: ["ซ้าย", "Left"],
  center: ["กลาง", "Center"],
  right: ["ขวา", "Right"],
};
