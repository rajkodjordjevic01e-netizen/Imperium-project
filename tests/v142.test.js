// 1.4.2: cumulative counters, coalition scaling, AI plans, unit card info, localisation, cultures
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame } from './helpers.js';
import { chronicle, eventCount } from '../src/events/history.js';
import { serialize, deserialize } from '../src/persistence/save.js';

test('event counters survive chronicle pruning and save/load', () => {
  const s = smallGame();
  const before = eventCount(s, 'battle');
  for (let i = 0; i < 7000; i++) chronicle(s, 'battle', 'x', [], 1);
  assert.ok(s.history.length <= 6000, 'chronicle stays bounded');
  assert.equal(eventCount(s, 'battle'), before + 7000);
  const back = deserialize(serialize(s));
  assert.equal(eventCount(back, 'battle'), before + 7000);
});
test('old saves seed counters from history and mark them partial', async () => {
  const { MIGRATE_1_4_2 } = await import('../src/persistence/save.js');
  const s = { stats: { yearly: [] }, history: [{ type: 'battle' }, { type: 'battle' }, { type: 'war' }] };
  for (const f of MIGRATE_1_4_2) f(s);
  assert.equal(s.stats.counts.battle, 2); assert.equal(s.stats.countsPartial, true);
});
