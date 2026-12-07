import test from 'node:test';
import assert from 'node:assert/strict';
import { drawTimeFor, drawTimeLabel, drawDateLabel, validDigits, windowState, ticketMatchesQuery } from '../src/lib/lottery.ts';

test('six numeric digits are required', () => {
  assert.equal(validDigits(['0','1','2','3','4','5']), true);
  assert.equal(validDigits(['0','1','2','3','4','x']), false);
  assert.equal(validDigits(['1']), false);
});
test('labels use configured schedule and saved draw time', () => {
  const config = {drawsPerDay: 2};
  assert.equal(drawTimeFor('2026-12-07-d1', config).toISOString(), '2026-12-07T05:00:00.000Z');
  assert.equal(drawTimeLabel('2026-12-07-d1', 'en', config), '12:00');
  assert.equal(drawTimeLabel('2026-12-07-d1', 'en', {drawsPerDay: 4}, '2026-12-07T05:00:00Z'), '12:00');
  assert.ok(drawDateLabel('2026-12-07-d10', 'en', {drawsPerDay: 24}).includes('2026'));
});
test('purchase window closes at boundary', () => {
  const draw = {status:'open',draws_at:'2026-12-07T05:00:00Z'};
  assert.equal(windowState(draw,new Date('2026-12-07T04:29:59Z'),{closeMinutes:30}),'open');
  assert.equal(windowState(draw,new Date('2026-12-07T04:30:00Z'),{closeMinutes:30}),'closing');
});

test('search matches slip number including leading zeros, draw key or ID', () => {
  const ticket = {id:'ab12-test', draw_key:'2026-12-07-d1', numbers:['0','0','1','2','3','4']};
  assert.equal(ticketMatchesQuery(ticket, '0012'), true);
  assert.equal(ticketMatchesQuery(ticket, '0 0 1 2'), true);
  assert.equal(ticketMatchesQuery(ticket, '2026-12-07'), true);
  assert.equal(ticketMatchesQuery(ticket, 'AB12'), true);
  assert.equal(ticketMatchesQuery(ticket, '999'), false);
});
test('a manually closed draw cannot appear open', () => {
  assert.equal(windowState({status:'closed', draws_at:'2099-01-01T00:00:00Z'}, new Date('2026-01-01T00:00:00Z')), 'closed');
});

test('checker follows the same first-applicable server tier order', async () => {
  const {matchLotteryTier,randomLotteryDigits}=await import('../src/lib/lottery.ts');
  const draw='123456'.split('');
  const cases={'123456':'1','123457':'2','123477':'3','123999':'4','999456':'5','129999':'6','999956':'7','999999':null};
  for(const [value,tier] of Object.entries(cases)) assert.equal(matchLotteryTier(draw,value.split('')),tier,value);
  assert.equal(matchLotteryTier(draw,'123'.split('')),null);
  for(let i=0;i<100;i++) assert.equal(validDigits(randomLotteryDigits()),true);
});
