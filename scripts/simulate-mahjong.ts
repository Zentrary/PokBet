/**
 * Monte Carlo verification for Mahjong Siam.
 *
 * Usage: npx tsx scripts/simulate-mahjong.ts [spins] [seed]
 *
 * Plays full sessions (base spin + free-spin chains, 2,000× cap) with a
 * seeded LCG and reports the measured RTP. The paytable in src/lib/mahjong.ts
 * is calibrated so the measured value lands at 0.97.
 */
import { playSession, type Random } from "../src/lib/mahjong";

function seeded(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const spins = Number(process.argv[2] ?? 500_000);
const seed = Number(process.argv[3] ?? 20261210);
const rng = seeded(seed);

let total = 0;
let wins = 0;
let bonus = 0;
let capped = 0;
let maxWin = 0;
const t0 = Date.now();
for (let i = 0; i < spins; i += 1) {
  const session = playSession(rng);
  total += session.pay;
  if (session.pay > 0) wins += 1;
  if (session.bonus) bonus += 1;
  if (session.capped) capped += 1;
  maxWin = Math.max(maxWin, session.pay);
}
const rtp = total / spins;
console.log(
  [
    `spins      = ${spins}`,
    `seed       = ${seed}`,
    `RTP        = ${rtp.toFixed(5)} (target 0.97)`,
    `hit rate   = ${((wins / spins) * 100).toFixed(2)}%`,
    `bonus rate = ${((bonus / spins) * 100).toFixed(3)}%`,
    `capped     = ${capped}`,
    `max win    = ${maxWin.toFixed(0)}x`,
    `elapsed    = ${Date.now() - t0}ms`,
  ].join("\n"),
);
