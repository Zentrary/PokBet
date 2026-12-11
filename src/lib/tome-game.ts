export const TOME_FREE_SPINS = 8;
export const TOME_BONUS_COST_MULTIPLIER = 7;

export function tomeBonusCost(stake: number): number {
  return Math.floor(stake * TOME_BONUS_COST_MULTIPLIER);
}

/** A null live balance means it has not loaded yet; the server remains authoritative. */
export function canAffordTomeBonus(balance: number | null, cost: number): boolean {
  return balance === null || balance >= cost;
}
