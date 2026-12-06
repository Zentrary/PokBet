/** Shared, deterministic rules only. Real-money-equivalent outcomes must be generated and
 * settled by the server; these helpers are not authoritative for wallet operations. */
export const FANTAN_MIN_BEADS = 36;
export const FANTAN_MAX_BEADS = 99;
export const FANTAN_MULTIPLIER_TENTHS = 38;
export const HORSE_COUNT = 6;
export const HORSE_MULTIPLIER_TENTHS = 57;

/** Fan Tan counts in groups of four; a multiple of four leaves four. */
export function fanTanOutcome(beads: number): number {
  if (!Number.isInteger(beads) || beads < FANTAN_MIN_BEADS || beads > FANTAN_MAX_BEADS) throw new RangeError("Invalid bead count");
  return ((beads - 1) % 4) + 1;
}

/** Total return including stake, rounded down to whole points. */
export function totalReturn(stake: number, winner: boolean, multiplierTenths: number): number {
  if (!Number.isSafeInteger(stake) || stake < 0 || !Number.isSafeInteger(multiplierTenths) || multiplierTenths < 0 || !Number.isSafeInteger(stake * multiplierTenths)) throw new RangeError("Invalid payout");
  return winner ? Math.floor(stake * multiplierTenths / 10) : 0;
}
