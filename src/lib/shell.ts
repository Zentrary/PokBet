/**
 * ถ้วยสลับ (Shell Game).
 *
 * Three cups, one red ball. The round now runs in the fairground order: the player places the bet,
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

export type ShellConfig = {
  enabled: boolean;
  minBet: number;
  maxBet: number;
  /** total return percent, e.g. 285 = 2.85× */
  payoutPercent: number;
};

export const DEFAULT_SHELL_CONFIG: ShellConfig = {
  enabled: true,
  minBet: 10,
  maxBet: 25_000,
  payoutPercent: 285,
};

export function shellMultiplier(payoutPercent: number): number {
  return Math.max(1, payoutPercent) / 100;
}

export function shellPayout(stake: number, payoutPercent: number): number {
  return Math.floor(Math.max(0, stake) * shellMultiplier(payoutPercent));
}

export function shellRtp(payoutPercent: number): number {
  return shellMultiplier(payoutPercent) / SHELL_CUPS;
}

export type ShellSwap = { a: number; b: number };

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

export function buildShuffle(rand: () => number, steps = SHELL_SWAPS): ShellSwap[] {
  const swaps: ShellSwap[] = [];
  let previous = -1;
  for (let i = 0; i < steps; i += 1) {
    let a = Math.floor(rand() * SHELL_CUPS) % SHELL_CUPS;
    // never swap a cup with itself, and never repeat the exact same pair twice in a row
    if (a === previous) a = (a + 1) % SHELL_CUPS;
    const b = (a + 1 + Math.floor(rand() * (SHELL_CUPS - 1))) % SHELL_CUPS;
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
