// 1.4.6.3: the AI manages happiness under expected war weariness; tribes scale with the number of starting realms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame } from './helpers.js';
import { createGame } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { ensureMind } from '../src/ai/brain.js';
import { ledger, setTaxes, expectedExhaustion } from '../src/ai/exchequer.js';
import { tribeCountFor } from '../src/territory/tribes.js';
import { TAX_LEVELS } from '../src/data/politics.js';

test('tribes: starting realms / 5, rounded, between 4 and 12', () => {
  assert.deepEqual([10, 20, 30, 40, 41, 50, 60, 80].map(tribeCountFor), [4, 4, 6, 8, 8, 10, 12, 12]);
  const s = createGame({ seed: 'tribes', size: 'large', numAI: 39 });
  assert.equal(s.kingdoms.length, 40);
  assert.equal(s.tribes.length, 8);
});

test('expected exhaustion: never below now, higher at war or when preparing one, learned from past wars', () => {
  const s = smallGame(); const k = s.kingdoms[1]; const m = ensureMind(s, k);
  k.warExhaustion = 10; m.atWar = false; m.plan = { type: 'develop' }; m.threat = 0; m.exPeak = 40;
  const peace = expectedExhaustion(s, k, m);
  assert.ok(peace >= 10 && peace <= 40);
  m.plan = { type: 'prepare', ex: 12 }; assert.ok(expectedExhaustion(s, k, m) >= 40);
  m.plan = { type: 'develop' }; m.atWar = true; assert.ok(expectedExhaustion(s, k, m) >= 40);
});

function taxesAfter(s, k, m, months = 8) {
  const L = ledger(s, k, m, m.knobs);
  for (let i = 0; i < months; i++) setTaxes(s, k, m, L);
  const ps = k.provinces.map((pid) => s.provinces[pid]).filter((p) => p.controller === k.id);
  return ps.reduce((t, p) => t + (p.taxOverride ?? k.taxLevel), 0) / ps.length;
}
test('taxes: a realm bracing for heavy war weariness taxes less than one at peace, under stress', () => {
  const s = smallGame(); for (let d = 0; d < 62; d++) tick(s);
  const k = s.kingdoms.find((x) => x.alive && !x.isPlayer && x.provinces.length >= 2);
  const m = ensureMind(s, k);
  const save = () => ({ tax: k.taxLevel, ov: k.provinces.map((pid) => s.provinces[pid].taxOverride) });
  const load = (x) => { k.taxLevel = x.tax; k.provinces.forEach((pid, i) => { s.provinces[pid].taxOverride = x.ov[i]; }); };
  const start = save();
  m.atWar = false; m.plan = { type: 'develop' }; m.threat = 0; m.exPeak = 0; k.warExhaustion = 0;
  const calm = taxesAfter(s, k, m);
  load(start); m.exPeak = 70;
  m.plan = { type: 'prepare', ex: 20 };
  const braced = taxesAfter(s, k, m);
  assert.ok(braced < calm, `braced ${braced} < calm ${calm}`);
  assert.ok(m.taxStress.E >= 70);
});

test('famine: a realm whose granary runs dry buys the shortfall before anything else', async () => {
  const { exchequer } = await import('../src/ai/exchequer.js');
  const { Rng } = await import('../src/core/rng.js');
  const s = smallGame(); for (let d = 0; d < 31; d++) tick(s);
  const k = s.kingdoms.find((x) => x.alive && !x.isPlayer);
  const m = ensureMind(s, k);
  k.stats.prod.food = (k.stats.foodUse || 0) * 0.5; k.res.food = 10; k.res.gold = 1e6; k.marketTrades = { buy: 0, sell: 0 };
  const before = k.res.food;
  exchequer(s, k, m, m.knobs, new Rng('famine'));
  assert.ok(k.res.food > before + 100, `food ${before} -> ${k.res.food}`);
});

test('1.4.6.6: war weariness up to 15 costs no happiness or stability; above it, the old rates', async () => {
  const { happinessBreakdown, stabilityBreakdown } = await import('../src/economy/economy.js');
  const s = smallGame(); const k = s.kingdoms[1]; const p = s.provinces[k.capital];
  const part = (rows) => rows.find(([l]) => l === 'War exhaustion')?.[1] ?? 0;
  k.warExhaustion = 15; assert.equal(part(happinessBreakdown(s, p, k)), 0); assert.equal(part(stabilityBreakdown(s, k)), 0);
  k.warExhaustion = 35; assert.equal(part(happinessBreakdown(s, p, k)), -5); assert.equal(part(stabilityBreakdown(s, k)), -7);
});
