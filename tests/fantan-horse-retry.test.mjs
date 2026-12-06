import test from 'node:test';
import assert from 'node:assert/strict';
import { isDefinitiveBetRejection, secureRoundId } from '../src/lib/fantan-horse-retry.ts';
test('only explicit business rejections discard a pending bet', () => {
  assert.equal(isDefinitiveBetRejection({code:'42501',message:'GAME_DISABLED'}),true);
  assert.equal(isDefinitiveBetRejection({code:'22023',message:'IDEMPOTENCY_CONFLICT'}),false);
  assert.equal(isDefinitiveBetRejection({code:'08006',message:'connection failure'}),false);
  assert.equal(isDefinitiveBetRejection({code:'57014',message:'canceling statement'}),false);
  assert.equal(isDefinitiveBetRejection({code:'PGRST003',message:'timeout'}),false);
  assert.equal(isDefinitiveBetRejection(null),false);
});
test('round ids use random 128-bit values', () => {
  const ids=new Set(Array.from({length:1000},secureRoundId));
  assert.equal(ids.size,1000);
  assert.ok([...ids].every(id=>/^[0-9a-f]{32}$/.test(id)));
});
