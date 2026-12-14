/**
 * ถ้วยสลับ (Shell Game).
 *
 * Two to five cups, one red ball. The round now runs in the fairground order: the player places the bet,
 * the dealer shows the ball under the middle cup, the cups close and shuffle fast, and only then
 * does the player pick. The winning slot is drawn server-side when the pick arrives
 * (`tcg_shell_play`), so the shuffle the player watched carries no information about the result —
 * the pick is a clean 1-in-3 for the player and a clean 1-in-3 for the house.
 *
 * Payout is a flat multiple of the stake (default 2.85× on three cups → 95% RTP), tunable from
 * Admin → Games. The animation difficulty (number of swaps) is cosmetic and never changes the odds.
 */

export const SHELL_CUPS = 3;
export const SHELL_SWAPS = 12;

export function shellMultiplier(payoutPercent: number): number {
  return Math.max(1, payoutPercent) / 100;
}

export function shellPayout(stake: number, payoutPercent: number): number {
  return Math.floor(Math.max(0, stake) * shellMultiplier(payoutPercent));
}

export function shellRtp(payoutPercent: number, cups = SHELL_CUPS): number {
  return shellMultiplier(payoutPercent) / cups;
}

/**
 * CHANGED (item 2): the table can now run 2–5 cups. The admin setting
 * (`shell_payout_percent`, 285 on three cups) is the *three-cup* reference, so a
 * four-cup table pays 380% and a two-cup table 190% — the RTP stays put at 95%
 * while fewer cups mean a smaller, more frequent win and more cups a bigger one.
 */
export function shellPercentForCups(basePercent: number, cups: number) {
  const safeCups = Math.min(5, Math.max(2, Math.round(cups)));
  return Math.min(600, Math.max(120, Math.round((basePercent * safeCups) / SHELL_CUPS)));
}

/** Cups on the felt for a round, clamped to what the table supports. */
export function clampCups(cups: number) {
  return Math.min(5, Math.max(2, Math.round(cups)));
}

type ShellSwap = { a: number; b: number };

/** Deterministic PRNG so the browser can replay the same demo round twice in tests. */
export function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildShuffle(rand: () => number, steps = SHELL_SWAPS, cups = SHELL_CUPS): ShellSwap[] {
  const n = clampCups(cups);
  const swaps: ShellSwap[] = [];
  let previous = -1;
  for (let i = 0; i < steps; i += 1) {
    let a = Math.floor(rand() * n) % n;
    // never swap a cup with itself, and never repeat the exact same pair twice in a row
    if (a === previous) a = (a + 1) % n;
    const b = (a + 1 + Math.floor(rand() * (n - 1))) % n;
    swaps.push({ a, b });
    previous = a;
  }
  return swaps;
}

/** Apply swaps to the cup order so the reveal uses the same trail the player saw. */
export function applyShuffle(order: number[], swaps: ShellSwap[]): number[] {
  const next = [...order];
  for (const { a, b } of swaps) {
    const tmp = next[a];
    next[a] = next[b];
    next[b] = tmp;
  }
  return next;
}
