import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame, player, capital } from './helpers.js';
import { provinceEconomy, economyTick, populationTick, recomputeKingdom, happinessTarget, ECON } from '../src/economy/economy.js';
import { autoShares, workforceTick, workforceOf, ensureWork, setShare, SECTORS } from '../src/economy/workforce.js';
import { trade, quote, priceFor } from '../src/economy/market.js';
import { Rng } from '../src/core/rng.js';

test('production scales with employed workers and buildings', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  recomputeKingdom(s, k);
  const before = provinceEconomy(s, p, k).prod.wood;
  p.buildings.lumber_mill += 3; p.pop += 3000;
  // 1.1 workforce sliders: crews move toward the new job slots over a few weeks
  p.work = autoShares(p, k);
  for (let i = 0; i < 40; i++) workforceTick(p, k);
  const after = provinceEconomy(s, p, k).prod.wood;
  assert.ok(after > before, `${after} > ${before}`);
});
test('workforce sliders: 60% of peasants work, no job slots (1.4.4), workers move 15% of the gap a day', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  recomputeKingdom(s, k);
  const W = workforceOf(p);
  assert.ok(Math.abs(W - Math.floor((p.pop - p.nobles) * 0.6)) <= 1);
  ensureWork(p, k);
  setShare(p, 'farm', 1);
  const before = p.workers.farm; const target = W;
  workforceTick(p, k);
  assert.ok(Math.abs(p.workers.farm - (before + (target - before) * 0.15)) < 1);
  for (let i = 0; i < 200; i++) workforceTick(p, k);
  assert.ok(p.workers.farm > W * 0.99, 'everyone can farm; only returns diminish');
  for (const sct of SECTORS) setShare(p, sct, 0);
  for (let i = 0; i < 200; i++) workforceTick(p, k);
  const e = provinceEconomy(s, p, k);
  assert.ok(e.unemployed > W * 0.9, 'idle when sliders are at zero');
});
test('food is consumed by population and armies; shortages cause starvation', () => {
  const s = smallGame(); const k = player(s); const rng = new Rng(1);
  recomputeKingdom(s, k);
  for (const pid of k.provinces) { const p = s.provinces[pid]; p.buildings.farm = 0; p.work = { farm: 0, lumber_mill: 0.5 }; p.workers = { farm: 0, lumber_mill: 0 }; } // 1.4.4: nobody farms
  k.res.food = 0;
  const pop0 = k.provinces.reduce((a, pid) => a + s.provinces[pid].pop, 0);
  for (let i = 0; i < 30; i++) { economyTick(s, k, rng); for (const pid of k.provinces) populationTick(s, s.provinces[pid], k, rng); }
  const pop1 = k.provinces.reduce((a, pid) => a + s.provinces[pid].pop, 0);
  assert.ok(k.foodShortageDays > 20);
  assert.ok(pop1 < pop0, 'population falls during famine');
  assert.ok(s.provinces[k.capital].famine > 0);
});
test('higher taxes raise gold but lower happiness target', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  k.taxLevel = 1; recomputeKingdom(s, k); const g1 = provinceEconomy(s, p, k).tax; const h1 = happinessTarget(s, p, k);
  k.taxLevel = 5; recomputeKingdom(s, k); const g5 = provinceEconomy(s, p, k).tax; const h5 = happinessTarget(s, p, k);
  assert.ok(g5 > g1 * 2); assert.ok(h5 < h1 - 20);
});
test('idle hands appear only when the sliders leave people unassigned', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  recomputeKingdom(s, k); ensureWork(p, k);
  for (const sct of SECTORS) setShare(p, sct, 0); setShare(p, 'farm', 0.5);
  for (let i = 0; i < 200; i++) workforceTick(p, k);
  const e = provinceEconomy(s, p, k);
  assert.ok(e.unemployed > e.labor * 0.45 && e.unemployed < e.labor * 0.55); assert.ok(e.employed <= e.jobs);
});
test('population grows with housing and food, overcrowding pushes it down', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k); const rng = new Rng(2);
  recomputeKingdom(s, k); k.res.food = 1e5;
  p.happiness = 80; const pop0 = p.pop;
  for (let i = 0; i < 360; i++) { recomputeKingdom(s, k); populationTick(s, p, k, rng); }
  assert.ok(p.pop > pop0, 'grows');
  // 1.4.4: shelter is not a cap; above it births slow (and happiness falls), so growth is slower than below it
  p.pop = Math.round(p.stats.housing * 0.5); recomputeKingdom(s, k); let a = p.pop;
  for (let i = 0; i < 30; i++) populationTick(s, p, k, rng); const gLow = p.pop / a;
  p.pop = Math.round(p.stats.housing * 1.5); recomputeKingdom(s, k); a = p.pop;
  for (let i = 0; i < 30; i++) populationTick(s, p, k, rng); const gHigh = p.pop / a;
  assert.ok(gHigh < gLow, 'crowding slows growth');
});
test('market prices rise when bought and fall when sold; fees and limits apply', () => {
  const s = smallGame(); const k = player(s); const rng = new Rng(3);
  recomputeKingdom(s, k);
  const p0 = s.market.goods.iron.price;
  k.res.gold = 1e6; k.storage = 1e6;
  const r = trade(s, k, 'iron', 1000, rng); assert.ok(r.ok, r.msg);
  assert.ok(s.market.goods.iron.price > p0);
  const sell = quote(s, k, 'iron', -1000);
  assert.ok(sell.gold < r.gold, 'round trip loses money (no exploit)');
  const big = trade(s, k, 'iron', 1e6, rng); assert.equal(big.ok, false, 'cannot exceed transport/stock');
});
test('trade round-trips cannot generate gold (exploit check)', () => {
  const s = smallGame(); const k = player(s); const rng = new Rng(4);
  recomputeKingdom(s, k); k.res.gold = 10000; k.storage = 1e6;
  const g0 = k.res.gold;
  for (let i = 0; i < 3; i++) { trade(s, k, 'wood', 500, rng); trade(s, k, 'wood', -500, rng); }
  assert.ok(k.res.gold < g0);
});
