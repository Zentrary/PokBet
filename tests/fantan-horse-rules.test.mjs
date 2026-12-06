import test from 'node:test';
import assert from 'node:assert/strict';
import { fanTanOutcome, totalReturn, FANTAN_MIN_BEADS, FANTAN_MAX_BEADS, FANTAN_MULTIPLIER_TENTHS, HORSE_MULTIPLIER_TENTHS } from '../src/lib/fantan-horse-rules.ts';

test('fan tan has exactly equal outcomes over the published bead range', () => {
  const counts = [0, 0, 0, 0];
  for (let n = FANTAN_MIN_BEADS; n <= FANTAN_MAX_BEADS; n++) counts[fanTanOutcome(n) - 1]++;
  assert.deepEqual(counts, [16, 16, 16, 16]);
  assert.equal(fanTanOutcome(36), 4);
  assert.equal(fanTanOutcome(37), 1);
  assert.throws(() => fanTanOutcome(100));
});
test('returns include stake and floor fractions', () => {
  assert.equal(totalReturn(100, true, FANTAN_MULTIPLIER_TENTHS), 380);
  assert.equal(totalReturn(1, true, FANTAN_MULTIPLIER_TENTHS), 3);
  assert.equal(totalReturn(100, true, HORSE_MULTIPLIER_TENTHS), 570);
  assert.equal(totalReturn(100, false, HORSE_MULTIPLIER_TENTHS), 0);
  assert.throws(() => totalReturn(-1, true, 38));
});
