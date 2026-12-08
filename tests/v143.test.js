// 1.4.3 structural economy rework: land ceiling, Land Works, job tiers, realm prices, character index, gunpowder AI, save v11
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame } from './helpers.js';
import { landCapOf, ceilingOf, housingOf, tiered, goodJobs, realmPricesMonthly, tradeValue, recomputeKingdom, populationTick } from '../src/economy/economy.js';
import { LAND, TIERS } from '../src/data/balance.js';
import { courtOf, createChar } from '../src/dynasty/characters.js';
import { membersOf, housesOf } from '../src/nobles/houses.js';
import { tick } from '../src/sim/engine.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { SAVE_VERSION } from '../src/sim/newgame.js';
import { hashString } from '../src/core/rng.js';
import { chooseTech, diffParams } from '../src/ai/ai.js';
import { Rng } from '../src/core/rng.js';

const ownedProv = (s, k) => s.provinces[k.provinces.find((pid) => pid !== k.capital) ?? k.capital];

test('land ceiling follows the formula; Land Works add 10% each, Agriculture 3% each', () => {
  const s = smallGame(); const k = s.kingdoms[1]; const p = ownedProv(s, k);
  const cap = s.kingdoms[p.owner].capital === p.id;
  const want = LAND.base * LAND.fertility[p.terrain] * Math.sqrt(p.cells / 44) * (p.river ? LAND.river : 1) * (p.coastal ? LAND.coast : 1) * (cap ? LAND.capital : 1) * (1 + (k.techs.agriculture || 0) * LAND.agriculture);
  p.buildings.landworks = 0; assert.ok(Math.abs(landCapOf(s, p, k) - want) <= 1);
  p.buildings.landworks = 3; assert.ok(Math.abs(landCapOf(s, p, k) - want * 1.3) <= 1);
  k.techs.agriculture = (k.techs.agriculture || 0) + 2; assert.ok(landCapOf(s, p, k) > want * 1.3);
  assert.equal(ceilingOf(s, p, k), Math.min(housingOf(s, p, k), landCapOf(s, p, k)));
});
test('every starting province is below its land ceiling (no realm starts in decline)', () => {
  const s = smallGame();
  for (const k of s.kingdoms) for (const pid of k.provinces) { const p = s.provinces[pid]; assert.ok(p.pop <= landCapOf(s, p, k) * 1.05, `${p.name} ${p.terrain} ${p.pop} > ${landCapOf(s, p, k)}`); }
});
test('job tiers: good jobs at full output, the next block at 60%, the rest at 25%', () => {
  assert.equal(tiered(500, 1000), 500);
  assert.equal(tiered(1500, 1000), 1000 + 500 * 0.6);
  assert.equal(tiered(3000, 1000), 1000 + 1000 * 0.6 + 1000 * 0.25);
  const s = smallGame(); const p = ownedProv(s, s.kingdoms[1]);
  assert.equal(goodJobs(p, 'farm', 10000), 10000 * TIERS.farmLandShare);
  assert.equal(goodJobs(p, 'market', 0), p.pop * TIERS.marketPopShare);
});
test('full stores lower realm prices and merchant gold; empty stores raise them', () => {
  const s = smallGame(); const k = s.kingdoms[1];
  recomputeKingdom(s, k);
  for (const g of ['food', 'wood', 'stone', 'iron']) k.res[g] = k.storage;
  for (let i = 0; i < 24; i++) realmPricesMonthly(k);
  for (const g of ['food', 'wood', 'stone', 'iron']) assert.ok(k.prices[g] < 0.45, g);
  assert.ok(k.tradeValue >= 0.4 && k.tradeValue < 0.5);
  const p = s.provinces[k.capital]; p.workers.market = 300; const low = (recomputeKingdom(s, k), p.stats.prod.gold - p.stats.tax);
  for (const g of ['food', 'wood', 'stone', 'iron']) k.res[g] = 0;
  for (let i = 0; i < 24; i++) realmPricesMonthly(k);
  assert.ok(k.tradeValue > 1.4 && tradeValue(k) <= 1.5);
  const high = (recomputeKingdom(s, k), p.stats.prod.gold - p.stats.tax);
  assert.ok(high > low * 2.5, `${high} vs ${low}`);
});
test('people above the land ceiling drift away slowly, not all at once', () => {
  const s = smallGame(); const k = s.kingdoms[1]; const p = ownedProv(s, k);
  p.buildings.houses = 10; recomputeKingdom(s, k);
  const land = p.stats.land; p.pop = Math.round(Math.min(p.stats.shelter, land * 2)); p.nobles = 50; recomputeKingdom(s, k);
  const before = p.pop; for (let d = 0; d < 30; d++) populationTick(s, p, k, null);
  assert.ok(p.pop < before, 'declines'); assert.ok(p.pop > before * 0.9, 'gently');
});
test('character index matches a full scan, also for characters born today', () => {
  const s = smallGame(); for (let i = 0; i < 60; i++) tick(s);
  for (const k of s.kingdoms) {
    const scan = Object.values(s.chars).filter((c) => c.alive && c.kingdomId === k.id).map((c) => c.id);
    assert.deepEqual(courtOf(s, k).map((c) => c.id), scan);
    for (const h of housesOf(s, k)) assert.deepEqual(membersOf(s, h).map((c) => c.id), Object.values(s.chars).filter((c) => c.alive && c.house === h.id).map((c) => c.id));
  }
  const k = s.kingdoms[1]; courtOf(s, k);
  const r = s.chars[k.rulerId]; const c = createChar(s, new Rng('t'), { culture: k.culture, gender: 'm', dynasty: k.dynasty, kingdomId: k.id, born: s.day, father: r.id });
  assert.ok(courtOf(s, k).some((x) => x.id === c.id));
  c.alive = false; assert.ok(!courtOf(s, k).some((x) => x.id === c.id));
});
test('AI starts Gunpowder as soon as it qualifies', () => {
  const s = smallGame(); const k = s.kingdoms[1];
  for (const t of ['smithing', 'siege_engineering', 'architecture', 'mining']) k.techs[t] = 6;
  s.provinces[k.capital].buildings.academy = 11; k.research.military = null;
  k.res.gold = 2e6; k.res.iron = 1e5; k.res.stone = 1e5; k.storage = 1e6; recomputeKingdom(s, k);
  const t = chooseTech(s, k, { mode: 'develop', foodNet: 1, grossGold: 500, threat: 0 }, 'military', diffParams(s), new Rng('gp'));
  assert.equal(t, 'gunpowder');
});
test('version 10 saves migrate to 11 with neutral realm prices', () => {
  const s = smallGame(); const w = JSON.parse(serialize(s)); const body = JSON.parse(w.body);
  body.version = 10; for (const k of body.kingdoms) { delete k.prices; delete k.tradeValue; }
  w.body = JSON.stringify(body); w.checksum = hashString(w.body);
  const m = deserialize(JSON.stringify(w));
  assert.equal(m.version, SAVE_VERSION); assert.equal(SAVE_VERSION, 11);
  assert.ok(m.kingdoms.every((k) => k.prices && k.prices.wood === 1 && k.tradeValue === 1));
});
test('unpaid or hungry paid garrisons desert; free building garrisons stay', async () => {
  const { economyTick } = await import('../src/economy/economy.js');
  const { freeGarrisonOf } = await import('../src/military/freegarrison.js');
  const s = smallGame(); const k = s.kingdoms[1]; const p = s.provinces[k.capital];
  const free = freeGarrisonOf(k, p); const t = Object.keys(free)[0] || 'spearman';
  p.garrison = { ...p.garrison, [t]: (free[t] || 0) + 5000 };
  k.res.gold = -100000; k.debtDays = 30;
  for (let d = 0; d < 60; d++) economyTick(s, k, new Rng('d' + d));
  assert.ok(p.garrison[t] < (free[t] || 0) + 5000 * 0.8, 'paid part shrinks');
  assert.ok(p.garrison[t] >= (free[t] || 0), 'free part kept');
});
test('AI builds within an upkeep budget (70% of gold income)', async () => {
  const { upkeepRoom, UPKEEP_BUDGET } = await import('../src/ai/ai.js');
  const k = { stats: { prod: { gold: 1000 }, maintenance: 600, armyUpkeep: { gold: 50 } } };
  assert.equal(UPKEEP_BUDGET, 0.7);
  assert.ok(upkeepRoom(k, 30000)); // +20/day -> 670 <= 700
  assert.ok(!upkeepRoom(k, 120000)); // +80/day -> 730 > 700
});
