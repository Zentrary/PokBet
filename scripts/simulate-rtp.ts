/**
 * Candy Wonderland — Monte Carlo RTP harness.
 *
 * Runs the real engine (src/features/candy-wonder/lib/tumble-logic.ts) — not a copy of it — for
 * 10,000,000 spins per variant by default and prints the measured RTP, hit frequency and the tail
 * of the win distribution.
 *
 *   npx tsx scripts/simulate-rtp.ts                    # 10M spins, every variant
 *   npx tsx scripts/simulate-rtp.ts --spins=250000     # faster smoke run
 *   npx tsx scripts/simulate-rtp.ts --variant=bonusBuy # one variant only
 *   npx tsx scripts/simulate-rtp.ts --workers=8        # explicit worker count
 *
 * The simulation is single-threaded by default because worker_threads + tsx adds startup noise;
 * `--workers` splits the range across Node's worker pool with the engine imported inside each
 * worker. Results from both paths are identical for the same seed because the engine is seeded.
 */

import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import os from "node:os";
import { fileURLToPath } from "node:url";
import {
  FEATURE_BUY_COST_X,
  MAX_WIN_X,
  RTP_VARIANTS,
  runtimeConfig,
  validateModel,
  type RtpVariantKey,
} from "../src/features/candy-wonder/lib/math-model";
import { spinRound } from "../src/features/candy-wonder/lib/tumble-logic";

interface Stats {
  spins: number;
  totalBet: number;
  totalWin: number;
  hits: number;
  wins: number;
  freeSpinRounds: number;
  capped: number;
  max: number;
  ladderSum: number;
  buckets: number[];
  featureCounts: Map<string, number>;
  scatterHistogram: number[];
  pickRounds: number;
  wheelRounds: number;
  jackpots: number;
}

const BUCKET_EDGES = [0, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 10000, 25000, Infinity];

function emptyStats(): Stats {
  return {
    spins: 0,
    totalBet: 0,
    totalWin: 0,
    hits: 0,
    wins: 0,
    freeSpinRounds: 0,
    capped: 0,
    max: 0,
    ladderSum: 0,
    buckets: new Array(BUCKET_EDGES.length - 1).fill(0),
    featureCounts: new Map(),
    scatterHistogram: new Array(9).fill(0),
    pickRounds: 0,
    wheelRounds: 0,
    jackpots: 0,
  };
}

function bucketIndex(x: number): number {
  for (let i = BUCKET_EDGES.length - 2; i >= 0; i -= 1) {
    if (x >= BUCKET_EDGES[i]) return i;
  }
  return 0;
}

/** Mulberry32 — fast, seedable, good enough for a 10M-spin distribution check. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One paid spin. For the buy variant a "spin" is one 100x purchase that starts directly in free
 * spins, so the stake booked is 100x and no base game is played.
 */
function simulateSpin(options: {
  variant: RtpVariantKey;
  ante: boolean;
  rng: () => number;
  stats: Stats;
}): void {
  const { rng, stats } = options;
  const bet = 1;
  const config = runtimeConfig(options.variant, options.ante, 1);
  const isBuy = options.variant === "bonusBuy";
  const stake = isBuy ? FEATURE_BUY_COST_X : config.ante ? 1.25 : 1;

  stats.spins += 1;
  stats.totalBet += stake;
  stats.wins += 1;

  let win = 0;
  let triggeredFreeSpins = 0;

  if (isBuy) {
    triggeredFreeSpins = 10;
  } else {
    const result = spinRound({
      bet,
      config,
      rolls: [rng(), rng(), rng(), rng()],
      seed: Math.floor(rng() * 0x7fffffff),
      mode: "base",
    });
    win += result.totalWin;
    stats.scatterHistogram[Math.min(8, result.scatterCount)] += 1;
    stats.ladderSum += result.ladderPeak;
    if (result.capped) stats.capped += 1;
    if (result.pendingPick) stats.pickRounds += 1;
    if (result.pendingWheel) stats.wheelRounds += 1;
    result.features.forEach((f) => {
      stats.featureCounts.set(f.label, (stats.featureCounts.get(f.label) ?? 0) + 1);
    });
    triggeredFreeSpins = result.freeSpinsAwarded;
  }

  if (triggeredFreeSpins > 0) {
    stats.freeSpinRounds += 1;
    let ladder = 1;
    let remaining = triggeredFreeSpins;
    let guard = 0;
    while (remaining > 0 && guard < 240) {
      guard += 1;
      const free = spinRound({
        bet,
        config,
        rolls: [rng(), rng(), rng(), rng()],
        seed: Math.floor(rng() * 0x7fffffff),
        mode: "free",
        freeLadder: ladder,
      });
      win += free.totalWin;
      ladder = Math.max(ladder, free.ladderPeak);
      remaining -= 1;
      if (free.retriggers > 0) remaining += free.retriggers;
      if (free.capped) stats.capped += 1;
      if (free.pendingPick) stats.pickRounds += 1;
    }
  }

  const cappedWin = Math.min(MAX_WIN_X * bet, win);
  const x = cappedWin / stake;
  stats.totalWin += cappedWin;
  stats.max = Math.max(stats.max, x);
  stats.buckets[bucketIndex(x)] += 1;
  if (x > 0) stats.hits += 1;
}

function mergeStats(target: Stats, source: Stats): void {
  target.spins += source.spins;
  target.totalBet += source.totalBet;
  target.totalWin += source.totalWin;
  target.hits += source.hits;
  target.wins += source.wins;
  target.freeSpinRounds += source.freeSpinRounds;
  target.capped += source.capped;
  target.max = Math.max(target.max, source.max);
  target.ladderSum += source.ladderSum;
  target.pickRounds += source.pickRounds;
  target.wheelRounds += source.wheelRounds;
  target.jackpots += source.jackpots;
  source.buckets.forEach((value, i) => {
    target.buckets[i] += value;
  });
  source.scatterHistogram.forEach((value, i) => {
    target.scatterHistogram[i] += value;
  });
  source.featureCounts.forEach((value, key) => {
    target.featureCounts.set(key, (target.featureCounts.get(key) ?? 0) + value);
  });
}

interface ReportInput {
  label: string;
  stats: Stats;
  target: number;
}

function report({ label, stats, target }: ReportInput): boolean {
  const rtp = stats.totalWin / stats.totalBet;
  const hit = stats.hits / stats.spins;
  const freeRate = stats.freeSpinRounds / stats.spins;
  const deviation = (rtp - target) * 100;
  const sigma = Math.sqrt(hit * (1 - hit) / stats.spins);
  console.log(`\n=== ${label} ===`);
  console.log(`spins                ${stats.spins.toLocaleString()}`);
  console.log(`total bet            ${stats.totalBet.toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
  console.log(`total win            ${stats.totalWin.toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
  console.log(`RTP                  ${(rtp * 100).toFixed(4)}%   (target ${(target * 100).toFixed(2)}%, delta ${deviation >= 0 ? "+" : ""}${deviation.toFixed(4)} pp)`);
  console.log(`HIT FREQUENCY        ${(hit * 100).toFixed(3)}%   (±${(sigma * 196).toFixed(3)} pp @95%)`);
  console.log(`free spins trigger   ${(freeRate * 100).toFixed(3)}%  (1 in ${freeRate > 0 ? Math.round(1 / freeRate).toLocaleString() : "∞"})`);
  console.log(`avg ladder peak      ${(stats.ladderSum / stats.spins).toFixed(3)}`);
  console.log(`max win (x bet)      ${stats.max.toFixed(2)}x`);
  console.log(`cap hits             ${stats.capped.toLocaleString()}`);
  console.log(`pick / wheel / jp    ${stats.pickRounds.toLocaleString()} / ${stats.wheelRounds.toLocaleString()} / ${stats.jackpots.toLocaleString()}`);
  console.log("win distribution:");
  for (let i = 0; i < stats.buckets.length; i += 1) {
    const from = BUCKET_EDGES[i];
    const to = BUCKET_EDGES[i + 1];
    const count = stats.buckets[i];
    const pct = (count / stats.spins) * 100;
    const bar = "█".repeat(Math.max(0, Math.min(40, Math.round(pct * 2))));
    console.log(`  ${`${from}-${to === Infinity ? "∞" : to}`.padEnd(12)} ${pct.toFixed(3).padStart(8)}%  ${bar}`);
  }
  console.log("scatter histogram (count: rounds):");
  console.log(
    "  " +
      stats.scatterHistogram
        .map((value, i) => `${i}:${(value / stats.spins * 100).toFixed(3)}%`)
        .join("  "),
  );
  const topFeatures = [...stats.featureCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  console.log("top features:");
  topFeatures.forEach(([name, count]) => {
    console.log(`  ${name.padEnd(22)} ${((count / stats.spins) * 100).toFixed(3)}%`);
  });
  const withinTolerance = Math.abs(deviation) <= 0.25;
  console.log(`verdict              ${withinTolerance ? "IN TOLERANCE (±0.25 pp)" : "OUT OF TOLERANCE — retune the model"}`);
  return withinTolerance;
}

interface CliOptions {
  spins: number;
  variant: RtpVariantKey | "all";
  workers: number;
  seed: number;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    spins: 10_000_000,
    variant: "all",
    workers: 1,
    seed: 20240609,
  };
  argv.forEach((arg) => {
    const [key, raw] = arg.split("=");
    if (key === "--spins" && raw) options.spins = Math.max(1_000, Number(raw));
    if (key === "--variant" && raw) options.variant = raw as RtpVariantKey | "all";
    if (key === "--workers" && raw) options.workers = Math.max(1, Math.min(16, Number(raw)));
    if (key === "--seed" && raw) options.seed = Number(raw) >>> 0;
  });
  return options;
}

// ---------------------------------------------------------------------------------------------
// Worker branch
// ---------------------------------------------------------------------------------------------

if (!isMainThread) {
  const data = workerData as { variant: RtpVariantKey; spins: number; seed: number; offset: number; ante: boolean };
  const stats = emptyStats();
  const rng = mulberry32(data.seed + data.offset * 7919 + 1);
  for (let i = 0; i < data.spins; i += 1) {
    simulateSpin({ variant: data.variant, ante: data.ante, rng, stats });
  }
  parentPort?.postMessage({
    stats: { ...stats, featureCounts: [...stats.featureCounts.entries()] },
  });
  // A worker must not fall through into the reporting main() below.
  process.exit(0);
}

// ---------------------------------------------------------------------------------------------
// Main branch
// ---------------------------------------------------------------------------------------------

function runVariant(variant: RtpVariantKey, spins: number, seed: number, workers: number): Promise<Stats> {
  const stats = emptyStats();

  if (workers <= 1) {
    const rng = mulberry32(seed);
    for (let i = 0; i < spins; i += 1) {
      simulateSpin({ variant, ante: false, rng, stats });
    }
    return Promise.resolve(stats);
  }

  const scriptPath = fileURLToPath(import.meta.url);
  const chunk = Math.floor(spins / workers);
  const jobs: Promise<Stats>[] = [];
  for (let w = 0; w < workers; w += 1) {
    const count = w === workers - 1 ? spins - chunk * (workers - 1) : chunk;
    jobs.push(
      new Promise<Stats>((resolve, reject) => {
        const worker = new Worker(scriptPath, {
          workerData: { variant, spins: count, seed, offset: w + 1, ante: false },
        });
        worker.on("message", (message: { stats: Stats & { featureCounts: [string, number][] } }) => {
          const incoming = { ...message.stats, featureCounts: new Map(message.stats.featureCounts) };
          resolve(incoming);
        });
        worker.on("error", reject);
        worker.on("exit", (code) => {
          if (code !== 0) reject(new Error(`worker exited with code ${code}`));
        });
      }),
    );
  }

  return Promise.all(jobs).then((results) => {
    const merged = emptyStats();
    results.forEach((result) => mergeStats(merged, result));
    return merged;
  });
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const problems = validateModel();
  if (problems.length) {
    console.error("[simulate-rtp] math model is invalid:");
    problems.forEach((problem) => console.error(`  - ${problem}`));
    process.exitCode = 1;
    return;
  }

  const started = Date.now();
  const variants: RtpVariantKey[] =
    options.variant === "all" ? (Object.keys(RTP_VARIANTS) as RtpVariantKey[]) : [options.variant];
  const cores = Math.max(1, Math.min(options.workers, os.cpus().length));

  console.log("Candy Wonderland — Monte Carlo RTP harness");
  console.log(`engine: src/features/candy-wonder/lib/tumble-logic.ts`);
  console.log(`spins per variant: ${options.spins.toLocaleString()} · workers: ${options.workers} · seed: ${options.seed}`);
  console.log(`cores available: ${os.cpus().length} (usable: ${cores})`);

  let ok = true;
  for (const variant of variants) {
    const stats = await runVariant(variant, options.spins, options.seed + variant.length * 104729, options.workers);
    ok = report({ label: RTP_VARIANTS[variant].label, stats, target: RTP_VARIANTS[variant].rtp }) && ok;
  }

  const seconds = (Date.now() - started) / 1000;
  console.log(`\ncompleted in ${seconds.toFixed(1)}s (${(options.spins / seconds).toFixed(0)} spins/s)`);
  if (!ok) process.exitCode = 1;
}

if (isMainThread) {
  void main().catch((error) => {
    console.error("[simulate-rtp] failed:", error);
    process.exitCode = 1;
  });
}
