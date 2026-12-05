import test from "node:test";
import assert from "node:assert/strict";
import {
  BALLOON,
  BALLOON_LADDER,
  balloonMultiplier,
  balloonPump,
  CLAW_TIERS,
  COIN_PUSHER_TIERS,
  FANTAN,
  FORTUNE_RTP,
  GOLD_MINER_TIERS,
  HORSES,
  MEGA_WHEEL_SLICES,
  MEGA_WHEEL_TIERS,
  PACHINKO_POCKETS,
  PENALTY,
  RPS,
  RPS_CHOICES,
  SCRATCH_TIERS,
  SPACE_DODGE,
  TREASURE_MAP,
  megaWheelRotationFor,
  megaWheelSliceAt,
  resolveClaw,
  resolveCoinPusher,
  resolveFantan,
  resolveGoldMiner,
  resolveHorseRace,
  resolveMegaWheel,
  resolvePachinko,
  resolvePenaltyShot,
  resolveRps,
  resolveScratch,
  tableRtp,
} from "../src/lib/arcade-fortune.ts";

const near = (actual, expected, eps, label) =>
  assert.ok(Math.abs(actual - expected) <= eps, `${label}: ${actual} not within ${eps} of ${expected}`);

test("every fortune game returns 96% ± 1%", () => {
  for (const [game, rtp] of Object.entries(FORTUNE_RTP)) {
    near(rtp, 0.96, 0.01, game);
  }
});

test("mega wheel is 50 real slices that add up to 96%", () => {
  assert.equal(MEGA_WHEEL_SLICES.length, 50);
  const counts = new Map();
  for (const slice of MEGA_WHEEL_SLICES) counts.set(slice.mult, (counts.get(slice.mult) ?? 0) + 1);
  for (const tier of MEGA_WHEEL_TIERS) assert.equal(counts.get(tier.mult), tier.count, `count for ${tier.label}`);
  assert.equal(tableRtp(MEGA_WHEEL_TIERS.map((t) => ({ mult: t.mult, weight: t.count }))), 0.96);
  // A jackpot slice must exist and must not sit next to another jackpot.
  const jackpotAt = MEGA_WHEEL_SLICES.findIndex((s) => s.mult === 10);
  assert.ok(jackpotAt >= 0);
  assert.notEqual(MEGA_WHEEL_SLICES[(jackpotAt + 1) % 50].mult, 10);
});

test("the wheel parks the slice the server picked under the pointer", () => {
  const step = 360 / MEGA_WHEEL_SLICES.length;
  for (let slice = 0; slice < MEGA_WHEEL_SLICES.length; slice += 1) {
    const rotation = megaWheelRotationFor(slice, 4);
    // The pointer reads the slice whose centre is at -rotation; allow half a slice.
    const landed = megaWheelSliceAt(rotation - step / 2 + 0.01);
    assert.equal(landed, slice, `slice ${slice} landed on ${landed}`);
    assert.equal(megaWheelSliceAt(rotation), slice);
  }
});

test("pachinko pockets are symmetric and edge jackpots are rare", () => {
  assert.equal(PACHINKO_POCKETS.length, 9);
  const total = PACHINKO_POCKETS.reduce((s, p) => s + p.weight, 0);
  assert.equal(total, 80);
  for (let i = 0; i < 4; i += 1) {
    assert.equal(PACHINKO_POCKETS[i].mult, PACHINKO_POCKETS[8 - i].mult);
    assert.equal(PACHINKO_POCKETS[i].weight, PACHINKO_POCKETS[8 - i].weight);
  }
  assert.ok(PACHINKO_POCKETS[4].weight > PACHINKO_POCKETS[0].weight * 15);
});

test("horses are priced at their win chance", () => {
  assert.equal(HORSES.reduce((s, h) => s + h.weight, 0), 100);
  for (const horse of HORSES) {
    const implied = (horse.weight / 100) * horse.odds;
    near(implied, 0.96, 0.012, `horse ${horse.id}`);
  }
});

test("rps pays 1.88 on a win and refunds a draw", () => {
  assert.equal(RPS.win, 1.88);
  assert.equal(RPS.draw, 1);
  near((RPS.win + RPS.draw) / 3, 0.96, 0.001, "rps");
  assert.equal(RPS_CHOICES.length, 3);
});

test("penalty and space dodge ladder one step at 96%", () => {
  near(PENALTY.scoreChance * PENALTY.step, 0.96, 0.001, "penalty");
  near((1 - SPACE_DODGE.hitChance) * SPACE_DODGE.step, 0.96, 0.01, "spacedodge");
});

test("balloon pays 96% at every rung of the ladder", () => {
  let survival = 1;
  for (const rung of BALLOON_LADDER) {
    survival *= 1 - rung.popChance;
    near(survival * rung.mult, 0.96, 0.01, `balloon pump ${rung.pump}`);
  }
  assert.equal(BALLOON_LADDER.length, BALLOON.maxPumps);
  assert.ok(balloonMultiplier(12) > 60, "the top rung should be a real jackpot");
  near(balloonMultiplier(0), 0.96, 1e-9, "opening rung");
});

test("balloon pop chance rises and a pop keeps the stake lost", () => {
  const popped = balloonPump(3, () => 0);
  assert.equal(popped.popped, true);
  assert.equal(popped.pumps, 3);
  const safe = balloonPump(3, () => 0.999);
  assert.equal(safe.popped, false);
  assert.equal(safe.pumps, 4);
  assert.ok(safe.multiplier > balloonMultiplier(3));
  for (let i = 2; i <= BALLOON.maxPumps; i += 1) {
    assert.ok(BALLOON.popChance(i) > BALLOON.popChance(i - 1));
  }
});

test("weighted tables sum to their stated totals", () => {
  assert.equal(tableRtp(SCRATCH_TIERS.map((t) => ({ mult: t.mult, weight: t.weight }))), 0.955);
  assert.equal(tableRtp(CLAW_TIERS.map((t) => ({ mult: t.mult, weight: t.weight }))), 0.96);
  assert.equal(tableRtp(COIN_PUSHER_TIERS.map((t) => ({ mult: t.mult, weight: t.weight }))), 0.96);
  assert.equal(tableRtp(GOLD_MINER_TIERS.map((t) => ({ mult: t.mult, weight: t.weight }))), 0.96);
  assert.equal(FANTAN.pay * 0.25, 0.96);
  assert.equal(TREASURE_MAP.multiplier(1), 1.45);
});

test("demo resolvers take the same branches the SQL does", () => {
  // r() === 0 lands on the first table row everywhere.
  const first = resolveFantan(1, () => 0);
  assert.equal(first.beads, FANTAN.minBeads);
  assert.equal(first.remainder, ((FANTAN.minBeads - 1) % 4) + 1);
  assert.equal(first.won, first.remainder === 1);
  assert.equal(first.multiplier, first.won ? 3.84 : 0);
  assert.equal(resolveScratch(() => 0).mult, 25);
  assert.equal(resolveScratch(() => 0.9999).mult, 0);
  assert.equal(resolveClaw(() => 0).mult, 25);
  assert.equal(resolveCoinPusher(() => 0.5).mult, 1);
  assert.equal(resolveGoldMiner(() => 0).mult, 15);
  assert.equal(resolvePachinko(() => 0.5).mult, 0.1);
  assert.equal(resolveMegaWheel(() => 0).segment, 1);
  assert.equal(resolveMegaWheel(() => 0.999).segment, 50);
  assert.equal(resolveHorseRace(() => 0).winner, 1);
  assert.equal(resolveHorseRace(() => 0.99).winner, 4);
  assert.equal(resolveRps("rock", () => 0).dealer, "rock");
  assert.equal(resolveRps("rock", () => 0).draw, true);
  assert.equal(resolveRps("rock", () => 0.34).dealer, "paper");
  assert.equal(resolveRps("rock", () => 0.34).won, false);
  const goal = resolvePenaltyShot(2, () => 0.1);
  assert.equal(goal.scored, true);
  assert.notEqual(goal.saveZone, 2);
  const save = resolvePenaltyShot(2, () => 0.9);
  assert.equal(save.scored, false);
  assert.equal(save.saveZone, 2);
});

test("demo payout math matches the server's floor()", () => {
  const stake = 100;
  for (const rtp of Object.values(FORTUNE_RTP)) assert.ok(rtp < 1);
  assert.equal(Math.floor(stake * FANTAN.pay), 384);
  assert.equal(Math.floor(stake * RPS.win), 188);
  assert.equal(Math.floor(stake * MEGA_WHEEL_TIERS[0].mult), 1000);
});

test("the SQL migration still carries the same numbers as this module", async () => {
  const { readFile } = await import("node:fs/promises");
  const sql = await readFile(new URL("../supabase/migrations/20261205000100_arcade_fortune_rebalance.sql", import.meta.url), "utf8");

  // Mega Wheel: every slice index must map to the same multiplier on both sides.
  const wheel = sql.slice(sql.indexOf("v_mult := case v_slice"), sql.indexOf("v_payout := floor(p_points * v_mult)", sql.indexOf("v_mult := case v_slice")));
  const arms = new Map([...wheel.matchAll(/when (\d+) then ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]));
  assert.equal(arms.size, 50);
  MEGA_WHEEL_SLICES.forEach((slice, i) => assert.equal(arms.get(i + 1), slice.mult, `slice ${i + 1}`));

  // Pachinko: cumulative weights must reproduce the pocket table.
  let cum = 0;
  const expected = PACHINKO_POCKETS.map((p) => (cum += p.weight));
  const pocketBlock = sql.slice(sql.indexOf("v_pocket := case"), sql.indexOf("v_mult := case v_pocket"));
  const thresholds = [...pocketBlock.matchAll(/v_roll <= (\d+) then (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  thresholds.forEach(([limit, pocket], i) => {
    assert.equal(limit, expected[i], `pocket ${pocket} threshold`);
    assert.equal(pocket, i + 1);
  });

  // The other ranches: compare the first threshold of each weighted table.
  assert.match(sql, /v_roll <= 100 then 15/); // gold miner diamond
  assert.match(sql, /v_roll <= 500 then 4/); // gold miner gold
  assert.match(sql, /v_roll <= 1700 then 2/); // coin pusher 2x / gold miner silver
  assert.match(sql, /v_roll <= 5900 then 1/); // coin pusher 1x
  assert.match(sql, /v_roll <= 45 then 1/); // horse #1
  assert.match(sql, /v_roll <= 72 then 2/); // horse #2
  assert.match(sql, /v_roll <= 90 then 3/); // horse #3
  assert.match(sql, /p_points \* 1\.88/); // rps win
  assert.match(sql, /power\(2, v_goals\)/); // penalty step
  assert.match(sql, /tcg_rand_int\(100\) > 77/); // space dodge hit chance
  assert.match(sql, /array\[1200,1500,1800,2100,2400,2700,3000,3400,3800,4200,4600,5000\]/);
});
