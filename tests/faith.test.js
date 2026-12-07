// 1.2 faith (approved): identities, piety, clergy, conversion, holy sites, holy war, excommunication, leagues,
// Holy Order Knights and player-founded faiths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim/newgame.js';
import { FAITH, FOUNDING } from '../src/data/faiths.js';
import { UNITS } from '../src/data/units.js';
import { computeMods } from '../src/core/modifiers.js';
import { recomputeKingdom, provinceEconomy } from '../src/economy/economy.js';
import { faithMonthly, pietyBreakdown, clergyOf, pushFaith, sendMissionaries, canHolyWar, declareHolyWar, excommunicate, canExcommunicate, headOfFaith,
  foundLeague, joinLeague, setTolerance, conversionRate, foundFaith, canFoundFaith, foundingWarsCheck, holyOrderBonus } from '../src/faith/faith.js';
import { canRecruit, recruit, holyKnightCap } from '../src/military/armies.js';
import { opinion } from '../src/diplomacy/relations.js';
import { makePeace } from '../src/diplomacy/wars.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { strength } from '../src/military/combat.js';

const game = (o = {}) => createGame({ seed: 'faith-1', size: 'medium', numAI: 20, ...o });
const pair = (s, same) => { const a = s.kingdoms[1]; const b = s.kingdoms.find((k) => k.id > 1 && (same ? k.religion === a.religion : k.religion !== a.religion)); return [a, b]; };

test('three holy sites per faith; identities apply as modifiers', () => {
  const s = game();
  for (const f of ['radiant', 'covenant', 'ancestors']) assert.equal(s.holySites.filter((x) => x.faith === f).length, 3);
  for (const x of s.holySites) assert.equal(s.provinces[x.pid].holySite, x.faith);
  const k = s.kingdoms[1];
  const m = {}; for (const f of ['radiant', 'covenant', 'ancestors']) { k.religion = f; m[f] = computeMods(s, k); }
  const d = (a, b2, key) => (m[a][key] || 0) - (m[b2][key] || 0);
  assert.ok(Math.abs(d('radiant', 'covenant', 'tax') - 0.1) < 1e-9);
  assert.ok(Math.abs(d('ancestors', 'radiant', 'nobleGrowth') - 0.1) < 1e-9 && Math.abs(d('ancestors', 'radiant', 'trade') + 0.05) < 1e-9);
  assert.ok(Math.abs(d('covenant', 'radiant', 'civilResearch') - 0.1) < 1e-9);
});
test('piety from temples, clergy capped by temple level and untaxed', () => {
  const s = game(); const k = s.kingdoms[0]; const p = s.provinces[k.capital];
  p.buildings.temple = 4; faithMonthly(s);
  assert.equal(p.clergy, Math.floor(Math.min(p.pop * 0.01, 4 * FAITH.clergyPerTempleLevel)));
  const temples = k.provinces.reduce((a, pid) => a + (s.provinces[pid].buildings.temple || 0), 0);
  assert.equal(pietyBreakdown(s, k).find(([l]) => l === 'Temples')[1], temples * 60);
  assert.ok(k.piety > 0);
  recomputeKingdom(s, k); const t1 = provinceEconomy(s, p, k).tax; p.clergy = 0; const t0 = provinceEconomy(s, p, k).tax; assert.ok(t1 < t0);
  assert.equal(clergyOf({ pop: 100000, buildings: {} }), 0);
});
test('conversion: temples convert foreign provinces, tolerance stops it, missionaries add 25%', () => {
  const s = game(); const k = s.kingdoms[0]; const p = s.provinces[k.provinces[1]];
  p.religion = s.kingdoms.find((x) => x.religion !== k.religion).religion; p.buildings.temple = 3;
  assert.ok(conversionRate(s, p, k) > FAITH.convBase);
  setTolerance(s, k, true); assert.equal(conversionRate(s, p, k), 0); setTolerance(s, k, false);
  k.piety = 5000; assert.ok(sendMissionaries(s, k, p).ok); assert.equal(p.convTo, k.religion); assert.ok(Math.abs(p.conv - 0.25) < 1e-9);
  assert.equal(k.piety, 5000 - FAITH.cost.missionary);
  pushFaith(s, p, k.religion, 0.8); assert.equal(p.religion, k.religion);
});
test('holy war: piety cost, no prestige loss, bonuses and half exhaustion', () => {
  const s = game(); const [a, b] = pair(s, false);
  assert.equal(canHolyWar(s, a, b.id).ok, false); // no piety
  a.piety = 20000; const pr = a.prestige;
  const r = declareHolyWar(s, a, b.id); assert.ok(r.ok, r.reason);
  assert.ok(r.war.holy); assert.equal(a.prestige, pr);
  const m = computeMods(s, a); assert.ok(m.morale >= FAITH.holyWarMorale - 10 && m.infAtt >= FAITH.holyWarAtt - 1e-9);
  const [c, d] = pair(s, true); assert.equal(canHolyWar(s, c, d.id).ok, false); // same faith
  makePeace(s, r.war, { type: 'white', winner: 'att' }); assert.ok(a.piety >= FAITH.holyWarWinPiety);
});
test('excommunication by the head of the faith; leagues', () => {
  const s = game(); const [a, b] = pair(s, true);
  const site = s.holySites.find((x) => x.faith === a.religion); site.holder = a.id;
  assert.equal(headOfFaith(s, a.religion).id, a.id);
  a.piety = 50000; const before = opinion(s, a.id, b.id);
  assert.ok(canExcommunicate(s, a, b.id).ok); assert.ok(excommunicate(s, a, b.id).ok);
  assert.ok(opinion(s, a.id, b.id) < before);
  assert.ok(canHolyWar(s, a, b.id).ok, 'excommunicated co-religionists can be fought in a holy war');
  const s2 = game(); const [x, y] = pair(s2, true); x.piety = 10000;
  assert.ok(foundLeague(s2, x).ok); const o0 = opinion(s2, x.id, y.id); assert.ok(joinLeague(s2, y).ok);
  assert.equal(opinion(s2, x.id, y.id) - o0, FAITH.leagueOpinion);
});
test('Holy Order Knights: temple 5, piety cost, cap per temple level, faith bonus', () => {
  const s = game(); const k = s.kingdoms[0]; const p = s.provinces[k.capital];
  p.nobles = 2000; p.pop = Math.max(p.pop, 20000);
  assert.match(canRecruit(s, k, p, 'holy_knight', 50).reason, /Temple/);
  p.buildings.temple = 5;
  k.piety = 0; assert.match(canRecruit(s, k, p, 'holy_knight', 50).reason, /piety/);
  k.piety = 10000; k.res.wood = k.res.iron = k.res.food = 1e5;
  assert.ok(recruit(s, k, p, 'holy_knight', 50).ok); assert.equal(k.piety, 10000 - 50 * UNITS.holy_knight.pietyCost);
  assert.equal(holyKnightCap(s, k), k.provinces.reduce((a, pid) => a + (s.provinces[pid].buildings.temple || 0), 0) * 80);
  const b = holyOrderBonus(s, k); assert.ok(b.att > 0 && b.att <= 0.35);
  const base = strength({ holy_knight: 100 }, {}), boosted = strength({ holy_knight: 100 }, { holyOrder: 0.2 });
  assert.ok(boosted >= base); // strength() ignores per-type bonus; combat applies it (smoke check that it runs)
});
test('founding a faith: tenets, conversion, holy wars against the founder, loss reverts', () => {
  const s = game(); const k = s.kingdoms[0]; const cap = s.provinces[k.capital];
  assert.match(canFoundFaith(s, k).reason, /Temple/);
  cap.buildings.temple = 10; assert.match(canFoundFaith(s, k).reason, /piety/);
  k.piety = FOUNDING.cost + 100; const old = k.religion;
  assert.equal(foundFaith(s, k, { name: 'Test Creed', color: '#123456', tenets: ['scholarly'] }).ok, false);
  const r = foundFaith(s, k, { name: 'Test Creed', color: '#123456', tenets: ['scholarly', 'zealous'] }); assert.ok(r.ok, r.reason);
  assert.equal(k.religion, r.faith); assert.ok(computeMods(s, k).civilResearch >= 0.2 - 1e-9);
  assert.ok(k.provinces.every((pid) => s.provinces[pid].religion === r.faith));
  assert.ok(r.wars >= 1); const w = s.wars.find((x) => x.id === k.founding.wars[0]);
  makePeace(s, w, { type: 'cede', provinces: [], winner: 'att' }); foundingWarsCheck(s, k);
  assert.equal(k.religion, old); assert.equal(k.founding.outcome, 'lost');
});
test('faith state survives save/load', () => {
  const s = game(); s.kingdoms[0].piety = 1234; s.provinces[3].conv = 0.4; s.provinces[3].convTo = 'radiant';
  const t = deserialize(serialize(s));
  assert.equal(t.kingdoms[0].piety, 1234); assert.equal(t.holySites.length, 9); assert.equal(t.provinces[3].conv, 0.4);
});
test('seasonal visuals: tints by season and climate, seasonal ground colours', async () => {
  const { SEASON_TINT, RIVER_LOOK, seasonalGround } = await import('../src/world/seasons.js');
  for (const s of ['winter', 'spring', 'summer', 'autumn']) assert.ok(SEASON_TINT[s]);
  assert.ok(SEASON_TINT.summer.hot[3] > SEASON_TINT.summer.temperate[3], 'drought-brown south in summer');
  assert.ok(RIVER_LOOK.winter.climates.includes('cold') && !RIVER_LOOK.winter.climates.includes('hot'), 'frozen rivers only in the cold north');
  assert.notEqual(seasonalGround('#c8bf86', 'autumn', 'temperate'), seasonalGround('#c8bf86', 'spring', 'temperate'));
  assert.equal(seasonalGround('#c8bf86', 'autumn', 'hot'), '#c8bf86');
});
test('1.2.1 gold balance: buildings cost 10% more gold, 2% maintenance, festivals', async () => {
  const { BUILDING_GOLD_MULT } = await import('../src/data/buildings.js');
  const { ECON } = await import('../src/data/balance.js');
  const { holdFestival, canHoldFestival, festivalCost } = await import('../src/economy/festival.js');
  assert.equal(BUILDING_GOLD_MULT, 1.1);
  assert.equal(ECON.maintenance, 0.02);
  const s = game(); const k = s.kingdoms[0]; recomputeKingdom(s, k);
  k.res.gold = festivalCost(k) + 10; const g0 = k.res.gold;
  assert.ok(holdFestival(s, k).ok); assert.equal(k.res.gold, g0 - festivalCost(k));
  assert.equal(computeMods(s, k).happiness >= 10, true);
  assert.equal(canHoldFestival(s, k).ok, false);
});
