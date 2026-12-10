/**
 * Naga Fortune — Monte Carlo harness.
 *
 * Runs the exact engine the browser plays (base game, free spins and feature buy separately) and
 * reports RTP, hit frequency, feature frequency and the win distribution. This is how the pay
 * scale in `math-model.ts` was set: the number shipped is measured, never guessed.
 *
 *   npx tsx scripts/simulate-naga.ts 1000000
 */

import { createRng, resolveSpin, type SpinResolution } from "../src/features/naga-fortune/lib/engine";
import {
  FEATURE_BUY_COST_X,
  FREE_LADDER_CAP,
  MAX_WIN_X,
  RTP_TARGETS,
  SCATTER_PAY,
  SCATTER_TRIGGER,
  totalStake,
} from "../src/features/naga-fortune/lib/math-model";

const spins = Number(process.argv[2] ?? 200_000);
const bet = 10;
const ante = process.argv.includes("--ante");
const jackpotsOn = !process.argv.includes("--nojackpot");
const blessingOn = !process.argv.includes("--noblessing");
const rng = createRng(0x9e3779b9);

interface Stats {
  cost: number;
  paid: number;
  paidSq: number;
  hits: number;
  features: number;
  jackpots: number;
  maxX: number;
  spins: number;
  freeSpins: number;
}

const empty = (): Stats => ({
  cost: 0,
  paid: 0,
  paidSq: 0,
  hits: 0,
  features: 0,
  jackpots: 0,
  maxX: 0,
  spins: 0,
  freeSpins: 0,
});

function record(stats: Stats, cost: number, paid: number, stake: number) {
  stats.cost += cost;
  stats.paid += paid;
  stats.paidSq += paid * paid;
  stats.spins += 1;
  if (paid > 0) stats.hits += 1;
  stats.maxX = Math.max(stats.maxX, paid / stake);
}

/** Plays a whole free-spin session, collecting the ladder across spins. */
let freeSessions = 0;
let freeSessionPaid = 0;
let freeSessionSpins = 0;

function playFreeSession(scatters: number, stake: number): { paid: number; spent: number } {
  let remaining = 0;
  let ladder = 1;
  let paid = 0;
  if (scatters >= SCATTER_TRIGGER) remaining += scatters === 3 ? 12 : scatters === 4 ? 15 : 18;
  let guard = 0;
  const startPaid = paid;
  let count = 0;
  while (remaining > 0 && guard < 400) {
    count += 1;
    guard += 1;
    remaining -= 1;
    const resolution: SpinResolution = resolveSpin({
      bet: stake,
      rng,
      freeSpin: true,
      ladder,
      jackpot: false,
      blessing: false,
    });
    ladder = Math.min(FREE_LADDER_CAP, resolution.ladderOut);
    paid += resolution.outcome.totalWin;
    const again = resolution.outcome.scatterCount;
    if (again >= SCATTER_TRIGGER) remaining += 5 + (again - 3) * 2;
  }
  freeSessions += 1;
  freeSessionPaid += paid - startPaid;
  freeSessionSpins += count;
  return { paid, spent: 0 };
}

function runBase(count: number): Stats {
  const stats = empty();
  const stake = totalStake(bet, ante);
  for (let i = 0; i < count; i += 1) {
    const resolution = resolveSpin({ bet: stake, rng, ante, jackpot: jackpotsOn, blessing: blessingOn });
    const outcome = resolution.outcome;
    let paid = outcome.totalWin;
    if (outcome.jackpot) stats.jackpots += 1;
    if (outcome.freeSpinsAwarded > 0) {
      stats.features += 1;
      stats.freeSpins += outcome.freeSpinsAwarded;
      paid += playFreeSession(outcome.scatterCount, stake).paid;
    }
    record(stats, stake, paid, stake);
  }
  return stats;
}

function runBuy(count: number): Stats {
  const stats = empty();
  const cost = bet * FEATURE_BUY_COST_X;
  for (let i = 0; i < count; i += 1) {
    const paid = playFreeSession(3, bet).paid;
    record(stats, cost, paid, bet);
  }
  return stats;
}

function report(label: string, stats: Stats) {
  const rtp = (stats.paid / stats.cost) * 100;
  const mean = stats.paid / stats.spins;
  const variance = Math.max(0, stats.paidSq / stats.spins - mean * mean);
  const ci = 1.96 * Math.sqrt(variance / stats.spins) * 100 / (stats.cost / stats.spins);
  console.log(`\n${label}`);
  console.log(`  spins        ${stats.spins.toLocaleString()}`);
  console.log(`  RTP          ${rtp.toFixed(2)}%  (±${ci.toFixed(2)} at 95%)`);
  console.log(`  hit rate     ${((stats.hits / stats.spins) * 100).toFixed(2)}%`);
  console.log(`  features     ${((stats.features / stats.spins) * 100).toFixed(3)}% (1 in ${(stats.spins / Math.max(1, stats.features)).toFixed(0)})`);
  console.log(`  jackpots     ${stats.jackpots}`);
  console.log(`  max win      ${stats.maxX.toFixed(1)}x`);
}

const baseStats = runBase(spins);
report(`BASE GAME (bet ${bet}${ante ? ", ante" : ""}${jackpotsOn ? "" : ", jackpots off"})`, baseStats);
console.log(`  target       ${(RTP_TARGETS.base * 100).toFixed(1)}%`);

if (spins >= 20_000) {
  const buyStats = runBuy(Math.max(2_000, Math.round(spins / 6)));
  report("FEATURE BUY (80x)", buyStats);
  console.log(`  target       ${(RTP_TARGETS.buy * 100).toFixed(1)}%`);
}

console.log(`  free session ${(freeSessionPaid / Math.max(1, freeSessions) / bet).toFixed(2)}x avg over ${(freeSessionSpins / Math.max(1, freeSessions)).toFixed(1)} spins`);
console.log(`\nmax-win cap ${MAX_WIN_X}x · scatter pay ${JSON.stringify(SCATTER_PAY)}`);
