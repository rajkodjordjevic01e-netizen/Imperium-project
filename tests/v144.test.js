import { coinWorld } from '../src/economy/coin.js';
// 1.4.4 economy 2 "Land, Labour, Market" plus the kept 1.4.3 checks (character index, gunpowder AI, garrisons, upkeep budget).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame } from './helpers.js';
import { housingOf, recomputeKingdom, populationTick, provinceEconomy } from '../src/economy/economy.js';
import { ECO2 } from '../src/data/balance.js';
import { TAX_LEVELS } from '../src/data/politics.js';
import { sectorOutput, marginalOf, crowdOf, rateOf, planFood, autoShares, SECTORS } from '../src/economy/workforce.js';
import { realmTradeMonthly, realmPrice, level } from '../src/economy/realmmarket.js';
import { courtOf, createChar } from '../src/dynasty/characters.js';
import { membersOf, housesOf } from '../src/nobles/houses.js';
import { tick } from '../src/sim/engine.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { SAVE_VERSION } from '../src/sim/newgame.js';
import { hashString } from '../src/core/rng.js';
import { ensureMind, review } from '../src/ai/brain.js';
import { actionSpec, scoreAction, valueWeights } from '../src/ai/registry.js';
import { Rng } from '../src/core/rng.js';
import { BUILDINGS } from '../src/data/buildings.js';

const owned = (s, k) => s.provinces.filter((p) => p.owner === k.id);

test('output follows rate x crowd x (1 - e^(-n/crowd)): smooth, always rising, never capped', () => {
  const s = smallGame(); const k = s.kingdoms[1]; const p = s.provinces[k.capital];
  for (const sec of SECTORS) {
    const C = crowdOf(p, sec), r = rateOf(p, sec, k);
    let prev = 0;
    for (const n of [0, 100, 1000, C, 3 * C, 10 * C].sort((a, b) => a - b)) {
      const o = sectorOutput(p, sec, n, k);
      assert.ok(Math.abs(o - r * C * (1 - Math.exp(-n / C))) < 1e-6 * Math.max(1, o), sec + ' formula');
      assert.ok(o >= prev, sec + ' rises'); prev = o;
    }
    assert.ok(marginalOf(p, sec, 2 * C, k) < marginalOf(p, sec, 0, k) * 0.2, sec + ' diminishing');
    assert.ok(marginalOf(p, sec, 10 * C, k) > 0, sec + ' never zero');
  }
});
test('Farms add 8% output per level and push crowding back 10% per level', () => {
  const s = smallGame(); const k = s.kingdoms[1]; const p = s.provinces[k.capital];
  p.buildings.harbor = 0; p.buildings.farm = 0; const r0 = rateOf(p, 'farm', k), c0 = crowdOf(p, 'farm');
  p.buildings.farm = 5; const r5 = rateOf(p, 'farm', k), c5 = crowdOf(p, 'farm');
  assert.ok(Math.abs(r5 / r0 - 1.4) < 1e-9); assert.ok(Math.abs(c5 / c0 - 1.5) < 1e-9);
});
test('Houses give shelter (no cap): population can grow past it, only births slow', () => {
  const s = smallGame(); const k = s.kingdoms[1]; const p = s.provinces[k.capital];
  recomputeKingdom(s, k); const shelter = housingOf(s, p, k);
  p.pop = Math.round(shelter * 1.3); p.nobles = 50; k.foodRatio = 1.3; k.res.food = 1e6; recomputeKingdom(s, k);
  const before = p.pop; for (let d = 0; d < 360; d++) populationTick(s, p, k, null);
  assert.ok(p.pop > before, 'still grows with food surplus above shelter');
});
test('food surplus speeds growth, deficit slows it (famine, when stores run out, shrinks it: economy.test.js)', () => {
  const run = (fr) => { const s = smallGame(); const k = s.kingdoms[1]; const p = s.provinces[k.capital]; recomputeKingdom(s, k);
    const a = p.pop; for (let d = 0; d < 360; d++) { k.foodRatio = fr; populationTick(s, p, k, null); } return p.pop / a; };
  assert.ok(run(1.3) > run(1.0)); assert.ok(run(1.0) > run(0.5));
});
test('realm food plan feeds the realm at about its target', () => {
  const s = smallGame(); const k = s.kingdoms[1]; recomputeKingdom(s, k); planFood(s, k);
  let food = 0, eat = 0;
  for (const p of owned(s, k)) { const w = provinceEconomy(s, p, k); eat += w.consumption?.food || p.pop * ECO2.food; }
  for (const p of owned(s, k)) { p.work = autoShares(p, k); }
  recomputeKingdom(s, k); food = k.stats.prod.food;
  assert.ok(food >= eat * 0.95, `food ${food.toFixed(0)} vs eat ${eat.toFixed(0)}`);
  assert.ok(owned(s, k).every((p) => (p.work.farm || 0) <= 0.75 + 1e-9));
});
test('tax is a share of output value at realm prices', () => {
  const s = smallGame(); const k = s.kingdoms[1]; const p = s.provinces[k.capital]; recomputeKingdom(s, k);
  const a = provinceEconomy(s, p, k);
  k.rp = { food: realmPrice(k, 'food') * 2, wood: realmPrice(k, 'wood') * 2, stone: realmPrice(k, 'stone') * 2, iron: realmPrice(k, 'iron') * 2 };
  const b = provinceEconomy(s, p, k);
  assert.ok(b.value > a.value, 'value follows prices'); assert.ok(b.prod.gold > a.prod.gold, 'tax follows value');
  assert.deepEqual(TAX_LEVELS.map((t) => t.share), [0.08, 0.12, 0.16, 0.2, 0.25, 0.32]);
});
test('the realm sells gluts and buys shortages on its own', () => {
  const s = smallGame(); const k = s.kingdoms[1]; recomputeKingdom(s, k); k.storage = 1e6;
  k.res.wood = level(k, 'wood', 'sellAbove', 'sellAbove') * 2; for (const g of ['food', 'stone', 'iron']) k.res[g] = level(k, g, 'buyTo', 'buyTo'); const g0 = k.res.gold; const w0 = k.res.wood;
  coinWorld(s).pool = 1e6; // 1.4.5.3: the foreign merchants pay out of the coin they hold
  realmTradeMonthly(s, k);
  assert.ok(k.res.wood < w0, 'glut sold'); assert.ok(k.res.gold > g0, 'crown earns duty');
  k.res.food = 0; k.res.gold = 1e6; realmTradeMonthly(s, k);
  assert.ok(k.res.food > 0, 'shortage bought');
});
test('Land Works no longer exist', () => { assert.equal(BUILDINGS.landworks, undefined); });
test('version 11 saves migrate to 12 (and on to the current version): Land Works refunded, old prices dropped', () => {
  const s = smallGame(); const w = JSON.parse(serialize(s)); const body = JSON.parse(w.body);
  body.version = 11; const k = body.kingdoms[1]; const p = body.provinces[k.capital];
  p.buildings.landworks = 2; p.work = { farm: 0.5, harbor: 0.1, construction: 0.1 };
  for (const x of body.kingdoms) { x.prices = { food: 1, wood: 1, stone: 1, iron: 1 }; x.tradeValue = 1; delete x.rp; delete x.use; }
  const wood0 = k.res.wood;
  w.body = JSON.stringify(body); w.checksum = hashString(w.body);
  const m = deserialize(JSON.stringify(w));
  assert.equal(m.version, SAVE_VERSION); assert.ok(SAVE_VERSION >= 12);
  const mk = m.kingdoms[1];
  assert.equal(m.provinces[mk.capital].buildings.landworks, undefined);
  assert.equal(mk.res.wood, wood0 + 300 + 480);
  assert.ok(m.kingdoms.every((x) => x.prices === undefined && x.tradeValue === undefined && x.rp));
  for (let d = 0; d < 40; d++) tick(m);
  assert.ok(!('harbor' in m.provinces[mk.capital].work));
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
  // 1.4.5: a rule of the Steward (not a scored choice): qualified -> Gunpowder starts at the next review
  ensureMind(s, k); review(s, k, undefined, new Rng('gp'));
  assert.equal(k.research.military?.id, 'gunpowder');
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
  const { upkeepRoom, UPKEEP_BUDGET } = await import('../src/ai/budget.js');
  const k = { stats: { prod: { gold: 1000 }, maintenance: 600, armyUpkeep: { gold: 50 } } };
  assert.equal(UPKEEP_BUDGET, 0.7);
  assert.ok(upkeepRoom(k, 30000)); // +20/day -> 670 <= 700
  assert.ok(!upkeepRoom(k, 120000)); // +80/day -> 730 > 700
});
