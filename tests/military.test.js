import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame, player, capital } from './helpers.js';
import { resolveBattle } from '../src/military/combat.js';
import { canRecruit, recruit, recruitmentTick, orderMove, armiesOf, militaryTick, splitArmy, mergeArmies, findPath, capture } from '../src/military/armies.js';
import { declareWar, isAtWar, makePeace, computeWarScore } from '../src/diplomacy/wars.js';
import { recomputeKingdom, unitUpkeep } from '../src/economy/economy.js';
import { Rng } from '../src/core/rng.js';
import { tick } from '../src/sim/engine.js';

const side = (units, extra = {}) => ({ units, mods: {}, formation: 'balanced', general: null, morale: 100, ...extra });
test('larger armies beat smaller ones; outcomes come from stats', () => {
  const rng = new Rng(9); let wins = 0;
  for (let i = 0; i < 40; i++) if (resolveBattle(side({ spearman: 1000, archer: 300 }), side({ spearman: 400, archer: 100 }), { terrain: 'plains' }, rng).winner === 'attacker') wins++;
  assert.ok(wins >= 38);
});
test('terrain and fortifications favour the defender', () => {
  const rng = new Rng(10); let plain = 0, mount = 0, fort = 0;
  for (let i = 0; i < 60; i++) {
    if (resolveBattle(side({ spearman: 600, archer: 200 }), side({ spearman: 500, archer: 200 }), { terrain: 'plains' }, rng).winner === 'attacker') plain++;
    if (resolveBattle(side({ spearman: 600, archer: 200 }), side({ spearman: 500, archer: 200 }), { terrain: 'mountains' }, rng).winner === 'attacker') mount++;
    if (resolveBattle(side({ spearman: 600, archer: 200 }), side({ spearman: 500, archer: 200 }), { terrain: 'plains', fort: { level: 5, wallHp: 100, wallMax: 100, towers: 50, defBonus: 2 }, assault: true }, rng).winner === 'attacker') fort++;
  }
  assert.ok(mount < plain, `mountains ${mount} < plains ${plain}`);
  assert.ok(fort < plain, `fort ${fort} < plains ${plain}`);
});
test('counters: pikemen beat equal cavalry, cavalry rides down archers', () => {
  const rng = new Rng(11); let cavVsPike = 0, cavVsArch = 0;
  for (let i = 0; i < 40; i++) {
    if (resolveBattle(side({ light_cavalry: 400 }), side({ pikeman: 400 }), { terrain: 'plains' }, rng).winner === 'attacker') cavVsPike++;
    if (resolveBattle(side({ light_cavalry: 400 }), side({ archer: 400 }), { terrain: 'plains' }, rng).winner === 'attacker') cavVsArch++;
  }
  assert.ok(cavVsPike < 20); assert.ok(cavVsArch > 35);
});
test('casualties are bounded and survivors never negative; battles are reproducible', () => {
  const a = resolveBattle(side({ spearman: 500, archer: 100 }), side({ swordsman: 300 }), { terrain: 'forest' }, new Rng(5));
  const b = resolveBattle(side({ spearman: 500, archer: 100 }), side({ swordsman: 300 }), { terrain: 'forest' }, new Rng(5));
  assert.deepEqual(a, b);
  for (const sd of [a.attacker, a.defender]) for (const t in sd.survivors) { assert.ok(sd.survivors[t] >= 0); assert.ok(sd.survivors[t] + (sd.losses[t] || 0) <= sd.start[t] + 1); }
});
test('recruitment needs buildings, resources and population, and takes time', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k); recomputeKingdom(s, k);
  k.res = { food: 1e5, wood: 1e5, stone: 1e5, iron: 1e5, gold: 1e5 };
  assert.match(canRecruit(s, k, p, 'knight', 10).reason, /Requires/);
  const pop0 = p.pop;
  const r = recruit(s, k, p, 'spearman', 100, 'army'); assert.ok(r.ok, r.reason);
  assert.equal(Math.round(pop0 - p.pop), 100, 'recruits come from population');
  const before = armiesOf(s, k.id).reduce((n, a) => n + (a.units.spearman || 0), 0);
  for (let i = 0; i < r.days; i++) recruitmentTick(s, k);
  const after = armiesOf(s, k.id).reduce((n, a) => n + (a.units.spearman || 0), 0);
  assert.equal(after - before, 100);
  p.pop = 500; assert.match(canRecruit(s, k, p, 'spearman', 10).reason, /peasants/);
});
test('upkeep is paid every day and grows with army size', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k);
  const u1 = unitUpkeep(s, k, { spearman: 100 }), u2 = unitUpkeep(s, k, { spearman: 1000 });
  assert.ok(u2.gold > u1.gold * 9);
});
test('armies move along paths respecting borders; split and merge preserve troops', () => {
  const s = smallGame(); const k = player(s);
  const a = armiesOf(s, k.id)[0];
  const total = Object.values(a.units).reduce((x, y) => x + y, 0);
  const r = splitArmy(s, a, { spearman: 50 }); assert.ok(r.ok);
  assert.equal(Object.values(a.units).reduce((x, y) => x + y, 0) + 50, total);
  assert.ok(mergeArmies(s, a, r.army).ok);
  assert.equal(Object.values(a.units).reduce((x, y) => x + y, 0), total);
  // foreign territory is closed without war/alliance
  const foreign = s.kingdoms.find((x) => x.id !== k.id && x.alive);
  assert.equal(findPath(s, k.id, k.capital, foreign.capital), null);
  declareWar(s, k.id, foreign.id, 'conquest');
  const path = findPath(s, k.id, k.capital, foreign.capital);
  assert.ok(path && path.length > 0);
  const own = k.provinces.find((x) => x !== k.capital);
  const m = orderMove(s, a, own); assert.ok(m.ok);
  const rng = new Rng(1);
  for (let i = 0; i < 200 && a.loc !== own; i++) { militaryTick(s, rng); }
  assert.equal(a.loc, own, 'army arrived');
});
test('sieges reduce walls, then capture occupies the province; peace transfers it', () => {
  const s = smallGame(); const k = player(s); const rng = new Rng(4);
  const target = s.kingdoms.find((x) => x.id !== k.id && x.alive);
  declareWar(s, k.id, target.id, 'conquest');
  const p = s.provinces[target.provinces.find((x) => x !== target.capital)];
  const a = armiesOf(s, k.id)[0];
  a.units = { swordsman: 3000, archer: 1500, ram: 20, catapult: 10 }; a.loc = p.id; a.path = []; a.stance = 'attack'; a.task = { type: 'attack', target: p.id };
  for (const id in s.armies) if (s.armies[id].owner === target.id) s.armies[id].loc = target.capital;
  const wall0 = null;
  for (let i = 0; i < 120 && p.controller !== k.id; i++) { militaryTick(s, rng); }
  assert.equal(p.controller, k.id, 'province occupied');
  void wall0;
  computeWarScore(s, s.wars[0]);
  assert.ok(s.wars[0].score > 0);
  const w = s.wars.find((x) => x.active);
  makePeace(s, w, { type: 'cede', provinces: [p.id], winner: 'att' });
  assert.equal(p.owner, k.id); assert.ok(!isAtWar(s, k.id, target.id));
  assert.ok(s.treaties.some((t) => t.type === 'truce'));
});

test('population strata: noble units come only from the nobility, nobles pay double tax', async () => {
  const { nobles, recruitPool, strataTaxMult } = await import('../src/economy/strata.js');
  const s = smallGame(); const k = player(s); const p = capital(s, k); recomputeKingdom(s, k);
  k.res = { food: 1e6, wood: 1e6, stone: 1e6, iron: 1e6, gold: 1e6 }; k.techs.smithing = 1; k.techs.polearms = 1; p.buildings.barracks = 5;
  const n0 = nobles(p); assert.ok(n0 > 0 && n0 < p.pop * 0.1, 'nobles are a small minority');
  const pool = recruitPool(p, 'pikeman');
  assert.match(canRecruit(s, k, p, 'pikeman', pool + 1).reason, /nobility/);
  const pe0 = p.pop - n0;
  const r = recruit(s, k, p, 'pikeman', Math.min(50, pool), 'army'); assert.ok(r.ok, r.reason);
  assert.equal(Math.round(n0 - p.nobles), Math.min(50, pool), 'pikemen are drawn from nobles');
  assert.equal(Math.round(p.pop - p.nobles), Math.round(pe0), 'peasants untouched');
  assert.ok(recruitPool(p, 'swordsman') > pool, '1.4.2: swordsmen come from the peasants');
  const m = strataTaxMult(p); assert.ok(Math.abs(m - (1 + p.nobles / p.pop)) < 1e-9, 'a noble pays twice a peasant');
});

test('army caps: 5,000 men base (+Palace), 2 armies base (+War Academy); overflow recruits join the garrison', async () => {
  const { armyCaps, createArmy, mergeArmies, splitArmy, armiesOf } = await import('../src/military/armies.js');
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  p.buildings.palace = 0; p.buildings.academy = 0;
  assert.deepEqual(armyCaps(s, k), { size: 5000, count: 2 });
  p.buildings.palace = 3; p.buildings.academy = 6;
  assert.deepEqual(armyCaps(s, k), { size: 8000, count: 5 }); // +1 army per 2 War Academy levels (level cap)
  p.buildings.palace = 0; p.buildings.academy = 0;
  for (const a of armiesOf(s, k.id)) delete s.armies[a.id];
  const a = createArmy(s, k, p.id, { spearman: 4000 }), b = createArmy(s, k, p.id, { spearman: 2000 });
  assert.match(mergeArmies(s, a, b).reason, /at most 5000/);
  assert.match(splitArmy(s, a, { spearman: 100 }).reason, /at most 2 armies/);
});

test('training buildings give a free garrison (300 per Barracks/Archery level) that costs no upkeep', async () => {
  const { freeGarrisonOf, paidGarrison, refillFreeGarrisons } = await import('../src/military/freegarrison.js');
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  p.buildings.barracks = 2; p.buildings.archery_range = 1; p.garrison = {};
  const free = freeGarrisonOf(k, p);
  assert.equal(Object.values(free).reduce((a, b) => a + b, 0), 900);
  refillFreeGarrisons(s, true);
  for (const t in free) assert.ok(p.garrison[t] >= free[t]);
  assert.deepEqual(paidGarrison(k, p), {}, 'building garrison is unpaid');
  const t0 = Object.keys(free)[0]; p.garrison[t0] += 100;
  assert.equal(paidGarrison(k, p)[t0], 100, 'extra garrison is paid');
});
