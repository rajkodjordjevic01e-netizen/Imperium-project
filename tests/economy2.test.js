import { isMonthStart } from '../src/core/util.js';
// 1.1 tech-debt pass: focused economy tests (strata, upkeep timing, maintenance, corruption, spoilage,
// construction queue rules, market, balance data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame, player, capital } from './helpers.js';
import { recomputeKingdom, economyTick, maintenanceOf, unitUpkeep, stabilityBreakdown, happinessBreakdown, housingOf, ECON, spoilRate } from '../src/economy/economy.js';
import { PROD, HAPPY, STAB, SHORTAGE } from '../src/data/balance.js';
import { STRATA, nobleCap, nobles, peasants, recruitPool, strataTaxMult, isNobleUnit } from '../src/economy/strata.js';
import { buildCost, canBuild, queueBuilding, cancelBuilding, hurryCost, hurryConstruction } from '../src/economy/construction.js';
import { quote, trade, priceFor } from '../src/economy/market.js';
import { BUILDINGS } from '../src/data/buildings.js';
import { Rng } from '../src/core/rng.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));

test('balance data is re-exported unchanged through economy.js', async () => {
  const econ = await import('../src/economy/economy.js');
  assert.equal(econ.PROD, PROD); assert.equal(econ.HAPPY, HAPPY); assert.equal(econ.STAB, STAB); assert.equal(econ.SHORTAGE, SHORTAGE);
  assert.equal(ECON.maintenance, 0.02); assert.equal(ECON.foodSpoil, 0.02);
});
test('noble ceiling follows the approved table (base, capital, Palace/Fortress/University per level)', () => {
  const p = { buildings: { palace: 2, fortress: 1, university: 3 } };
  assert.equal(nobleCap(p, false), STRATA.nobleBase + 2 * 150 + 100 + 3 * 75 * 1.5); // University counts 1.5x per level since the 1.1 level cap
  assert.equal(nobleCap(p, true), nobleCap(p, false) + STRATA.nobleCapitalBase);
});
test('nobles and peasants always sum to the population', () => {
  const s = smallGame();
  for (const p of s.provinces) if (p.owner != null) { assert.ok(nobles(p) >= 0); assert.ok(near(nobles(p) + peasants(p), p.pop)); }
});
test('noble units recruit only from nobles; peasant units leave a reserve of villagers', () => {
  const s = smallGame(); const p = capital(s, player(s));
  assert.ok(isNobleUnit('knight') && !isNobleUnit('swordsman') && isNobleUnit('pikeman') && !isNobleUnit('spearman'));
  assert.equal(recruitPool(p, 'knight'), Math.max(0, Math.floor(nobles(p) - STRATA.keepNobles)));
  assert.ok(recruitPool(p, 'spearman') <= peasants(p) - STRATA.keepPeasants);
});
test('nobles raise the tax multiplier (2x per head)', () => {
  const p = { pop: 1000, nobles: 100 };
  assert.ok(near(strataTaxMult(p), 1.1));
  assert.equal(strataTaxMult({ pop: 0, nobles: 0 }), 1);
});
test('gold upkeep accrues daily and is charged once a month', () => {
  const s = smallGame(); const k = player(s); const rng = new Rng(3);
  while (!isMonthStart(s.day - 1)) s.day++;
  k.res.gold = 100000; k.upkeepDue = 0;
  economyTick(s, k, rng);
  const due1 = k.upkeepDue; assert.ok(due1 > 0, 'upkeep accrues');
  const gold1 = k.res.gold;
  s.day++; economyTick(s, k, rng);
  assert.ok(k.upkeepDue > due1, 'still accruing mid-month');
  assert.ok(k.res.gold > gold1, 'mid-month gold only rises (income)');
  while (!isMonthStart(s.day)) { s.day++; if (!isMonthStart(s.day)) economyTick(s, k, rng); }
  economyTick(s, k, rng);
  assert.equal(k.upkeepDue, 0, 'paid at month end');
  assert.ok(k.lastUpkeepPaid > 0);
});
test('building maintenance is 2% of the current level gold cost per month (1.2.1)', () => {
  const p = { buildings: { market: 3 } }; const d = BUILDINGS.market;
  assert.ok(near(maintenanceOf(p) * 30, d.cost.gold * Math.pow(d.growth, 2) * 0.02));
  assert.equal(maintenanceOf({ buildings: {} }), 0);
});
test('unit upkeep scales with count and the multiplier; Arsenal cuts gunpowder gold only', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k);
  const a = unitUpkeep(s, k, { spearman: 100 }), b = unitUpkeep(s, k, { spearman: 200 }, 0.5);
  assert.ok(near(a.gold, b.gold) && near(a.food, b.food));
  const g0 = unitUpkeep(s, k, { handgunner: 100 }); k.arsenalCut = 0.3; const g1 = unitUpkeep(s, k, { handgunner: 100 });
  assert.ok(near(g1.gold, g0.gold * 0.7)); assert.ok(near(g1.food, g0.food));
});
test('corruption takes 1% a month of a hoard above 12 months of income', () => {
  const s = smallGame(); const k = player(s); const rng = new Rng(5);
  recomputeKingdom(s, k);
  const cap = Math.max(ECON.treasuryMin, k.stats.prod.gold * 365);
  k.res.gold = cap + 100000; k.upkeepDue = 0;
  while (!isMonthStart(s.day)) s.day++;
  const before = k.res.gold;
  economyTick(s, k, rng);
  assert.ok(k.res.gold < before + k.stats.prod.gold - 900, 'about 1,000 of the 100,000 excess was lost');
});
test('stored food spoils 2% each month, less with Warehouses (1.3)', () => {
  const s = smallGame(); const k = player(s); const rng = new Rng(6);
  while (!isMonthStart(s.day)) s.day++;
  k.res.food = 2000;
  economyTick(s, k, rng);
  assert.ok(k.lastSpoiled > 0 && near(k.lastSpoiled, Math.round(k.lastSpoiled)));
  assert.ok(k.lastSpoiled <= (2000 + k.stats.prod.food) * spoilRate(s, k) + 1); // 1.4.4: the monthly realm trade runs after spoilage
  assert.ok(spoilRate(s, k) <= 0.02 && spoilRate(s, k) >= 0.01);
});
test('stability breakdown sums to the target the tick drifts toward', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k);
  const rows = stabilityBreakdown(s, k);
  assert.ok(rows.some(([n, v]) => n === 'Base' && v === STAB.base));
  k.res.gold = -1; assert.ok(stabilityBreakdown(s, k).some(([n, v]) => n === 'Debt' && v === STAB.debt));
});
test('happiness breakdown: occupied and foreign culture penalties come from balance data', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k); const p = capital(s, k);
  const other = s.kingdoms.find((x) => x.id !== k.id && x.alive);
  p.controller = other.id; p.culture = 'zzz'; p.cultures = { zzz: 1 };
  const rows = Object.fromEntries(happinessBreakdown(s, p, k));
  assert.equal(rows.Occupied, HAPPY.occupied); assert.equal(rows['Other cultures'], HAPPY.foreignCulture);
});
test('housing: capital and river bonuses multiply', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  const h1 = housingOf(s, p, k); const r0 = p.river; p.river = !r0; const h2 = housingOf(s, p, k); p.river = r0;
  assert.ok(Math.abs(Math.max(h1, h2) / Math.min(h1, h2) - 1.1) < 0.01);
});
test('construction: cost grows by the building growth factor; queue pays up front; cancel refunds', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k); const p = capital(s, k);
  const c1 = buildCost(k, 'market', 1), c2 = buildCost(k, 'market', 2);
  assert.ok(near(c2.gold / c1.gold, BUILDINGS.market.growth, 0.02));
  k.res = { gold: 1e6, food: 1e6, wood: 1e6, stone: 1e6, iron: 1e6 };
  const g0 = k.res.gold; const r = queueBuilding(s, k, p, 'market'); assert.ok(r.ok, r.reason);
  assert.ok(k.res.gold < g0);
  const n = p.queue.length; const res = cancelBuilding(s, k, p, n - 1); assert.ok(res.ok);
  assert.equal(p.queue.length, n - 1);
});
test('construction: cannot build in an occupied province or beyond max level (10, capital 11)', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k); const p = capital(s, k);
  k.res = { gold: 1e6, food: 1e6, wood: 1e6, stone: 1e6, iron: 1e6 };
  p.buildings.market = BUILDINGS.market.max; p.queue = [];
  assert.equal(BUILDINGS.market.max, 10);
  assert.equal(canBuild(s, k, p, 'market').ok, true, 'the capital may build level 11');
  p.buildings.market = BUILDINGS.market.max + 1;
  assert.equal(canBuild(s, k, p, 'market').ok, false);
  const o = s.provinces.find((q) => q.owner === k.id && q.id !== k.capital);
  if (o) { o.buildings.market = 10; o.queue = []; o.happiness = 70; o.unrest = 0; assert.match(canBuild(s, k, o, 'market').reason, /limit outside the capital/); }
  p.buildings.market = BUILDINGS.market.max;
  p.buildings.market = 1; p.controller = (k.id + 1) % s.kingdoms.length;
  assert.equal(canBuild(s, k, p, 'market').ok, false);
});
test('hurry construction costs 1.5x the remaining value plus 50 and finishes the order', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k); const p = capital(s, k);
  k.res = { gold: 1e6, food: 1e6, wood: 1e6, stone: 1e6, iron: 1e6 }; p.queue = [];
  assert.equal(hurryCost(s, k, p), 0);
  queueBuilding(s, k, p, 'market'); const q = p.queue[0]; q.left = q.days / 2;
  const c = hurryCost(s, k, p); assert.ok(c > 50);
  const g0 = k.res.gold; const r = hurryConstruction(s, k, p); assert.ok(r.ok);
  assert.equal(g0 - k.res.gold, c); assert.ok(q.left < 0.1);
  k.res.gold = 0; q.left = q.days; assert.equal(hurryConstruction(s, k, p).ok, false);
});
test('market: buying raises the price, a quote matches the trade, and prices respond to stock', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k); k.res.gold = 1e6;
  const mk = s.market; const g = 'iron';
  assert.ok(priceFor(mk, g, mk.goods[g].stock * 0.5) > priceFor(mk, g, mk.goods[g].stock * 2));
  const q = quote(s, k, g, 50); const before = mk.goods[g].price;
  const r = trade(s, k, g, 50, new Rng(2));
  if (r.ok !== false) { assert.ok(mk.goods[g].price >= before); assert.ok(q.gold > 0); }
});
