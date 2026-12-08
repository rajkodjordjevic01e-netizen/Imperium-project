// 1.1 tech-debt pass: focused military tests (army caps, split/merge/disband, free garrisons, prisoners, strength).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame, player, capital } from './helpers.js';
import { ARMY_CAPS, armyCaps, createArmy, armiesOf, mergeArmies, splitArmy, disband, toGarrison, fromGarrison, canRecruit } from '../src/military/armies.js';
import { FREE_PER_LEVEL, freeGarrisonOf, paidGarrison, refillFreeGarrisons } from '../src/military/freegarrison.js';
import { PRISONERS, takePrisoners, resolvePrisoners } from '../src/military/prisoners.js';
import { prisonerChoice } from '../src/ai/reactions.js';
// 1.4.5: the choice follows the ruler's personality weights (traits + realm tradition)
const W = (o) => ({ aggression: 1, greed: 1, piety: 1, honour: 1, patience: 1, risk: 1, ...o });
const PERS = { diplomat: W({ honour: 1.3 }), conqueror: W({ aggression: 1.6, honour: 0.8 }), merchant: W({ greed: 1.3 }) };
const aiPrisonerChoice = (s, k, pr) => prisonerChoice(s, { mind: { pers: PERS[k.personality] } }, pr);
import { strength, unitCount } from '../src/military/combat.js';
import { nobles } from '../src/economy/strata.js';
import { recomputeKingdom } from '../src/economy/economy.js';
import { UNITS } from '../src/data/units.js';
import { Rng } from '../src/core/rng.js';

const clearArmies = (s, k) => { for (const a of armiesOf(s, k.id)) delete s.armies[a.id]; };

test('army caps: 5,000 men +1,000 per Palace level; 2 armies +1 per 2 War Academy levels', () => {
  const s = smallGame(); const k = player(s); const c = capital(s, k);
  c.buildings.palace = 4; c.buildings.academy = 7;
  assert.deepEqual(armyCaps(s, k), { size: ARMY_CAPS.baseSize + 4 * ARMY_CAPS.perPalace, count: ARMY_CAPS.baseCount + 3 });
});
test('merging is refused above the army size cap', () => {
  const s = smallGame(); const k = player(s); const c = capital(s, k); c.buildings.palace = 0;
  clearArmies(s, k);
  const a = createArmy(s, k, c.id, { spearman: 3000 }), b = createArmy(s, k, c.id, { spearman: 2500 });
  assert.equal(mergeArmies(s, a, b).ok, false);
  b.units.spearman = 2000; assert.notEqual(mergeArmies(s, a, b).ok, false); assert.equal(a.units.spearman, 5000);
});
test('a split refused by the field-army cap keeps every soldier (integration fix)', () => {
  const s = smallGame(); const k = player(s); const c = capital(s, k); c.buildings.academy = 0;
  clearArmies(s, k);
  const a = createArmy(s, k, c.id, { spearman: 600 }); createArmy(s, k, c.id, { spearman: 100 });
  const r = splitArmy(s, a, { spearman: 300 });
  assert.equal(r.ok, false); assert.equal(a.units.spearman, 600);
});
test('a permitted split moves exactly the chosen troops and keeps morale', () => {
  const s = smallGame(); const k = player(s); const c = capital(s, k);
  clearArmies(s, k);
  const a = createArmy(s, k, c.id, { spearman: 600, archer: 200 }); a.morale = 77;
  const r = splitArmy(s, a, { spearman: 250 }); assert.notEqual(r.ok, false);
  const b = armiesOf(s, k.id).find((x) => x.id !== a.id);
  assert.equal(a.units.spearman, 350); assert.equal(b.units.spearman, 250); assert.equal(b.morale, 77);
});
test('disbanding at home returns 100% of the men to their stratum', () => {
  const s = smallGame(); const k = player(s); const c = capital(s, k);
  const a = createArmy(s, k, c.id, { spearman: 200, knight: 40 });
  const pop0 = c.pop, n0 = nobles(c);
  disband(s, a);
  const back = 200 * UNITS.spearman.pop + 40 * UNITS.knight.pop;
  assert.ok(Math.abs(c.pop - (pop0 + back)) < 1e-6);
  assert.ok(Math.abs(nobles(c) - (n0 + 40 * UNITS.knight.pop)) < 1e-6);
  assert.equal(s.armies[a.id], undefined);
});
test('disbanding abroad returns nobody to the population', () => {
  const s = smallGame(); const k = player(s);
  const foreign = s.provinces.find((p) => p.owner != null && p.owner !== k.id);
  const pop0 = foreign.pop; const a = createArmy(s, k, foreign.id, { spearman: 100 });
  disband(s, a); assert.equal(foreign.pop, pop0);
});
test('free garrison: 150 men per effect level (Barracks level = 2), paid only above that', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  p.buildings.barracks = 2; p.buildings.archery_range = 0; p.buildings.stables = 0; p.buildings.siege_workshop = 0; p.buildings.arsenal = 0;
  const free = freeGarrisonOf(k, p); const [t] = Object.keys(free);
  assert.equal(free[t], 4 * FREE_PER_LEVEL);
  p.garrison = { [t]: 4 * FREE_PER_LEVEL + 50 };
  assert.deepEqual(paidGarrison(k, p), { [t]: 50 });
  p.garrison = { [t]: 100 }; assert.deepEqual(paidGarrison(k, p), {});
});
test('free garrisons refill fully on request and are not paid upkeep', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  p.garrison = {}; refillFreeGarrisons(s, true);
  const free = freeGarrisonOf(k, p);
  for (const t in free) assert.ok((p.garrison[t] || 0) >= free[t]);
  assert.equal(Object.keys(paidGarrison(k, p)).length, 0);
});
test('garrison round trip: troops move between army and garrison without loss', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k); p.buildings.fortress = Math.max(3, p.buildings.fortress || 0);
  p.garrison = {}; const a = createArmy(s, k, p.id, { archer: 120 });
  assert.notEqual(toGarrison(s, a, { archer: 120 }).ok, false);
  assert.equal(p.garrison.archer, 120); assert.equal(s.armies[a.id], undefined, 'empty army removed');
  const r = fromGarrison(s, k, p, { archer: 120 }); assert.notEqual(r.ok, false);
  assert.equal(p.garrison.archer || 0, 0);
});
test('recruiting: needs control of the province and a positive count', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k);
  assert.equal(canRecruit(s, k, p, 'spearman', 0).ok, false);
  const foreign = s.provinces.find((q) => q.owner != null && q.owner !== k.id);
  assert.equal(canRecruit(s, k, foreign, 'spearman', 10).ok, false);
  assert.equal(canRecruit(s, k, p, 'no_such_unit', 10).ok, false);
});
test('prisoners: 10-25% of losses captured (more with cavalry pursuit); siege engines never', () => {
  const s = smallGame(); const k = player(s); const e = s.kingdoms.find((x) => x.id !== k.id && x.alive);
  for (let i = 0; i < 20; i++) {
    const res = { winner: 'attacker', attacker: { survivors: { spearman: 500 } }, defender: { losses: { spearman: 1000, catapult: 4 } } };
    const pr = takePrisoners(s, res, [], [], k.id, e.id, new Rng(i));
    assert.ok(pr.units.spearman >= 100 && pr.units.spearman <= 250, String(pr.units.spearman));
    assert.equal(pr.units.catapult, undefined);
  }
  const res = { winner: 'attacker', attacker: { survivors: { light_cavalry: 400 } }, defender: { losses: { spearman: 1000 } } };
  const pr = takePrisoners(s, res, [], [], k.id, e.id, new Rng(1));
  assert.ok(pr.units.spearman <= (PRISONERS.maxShare + PRISONERS.pursuitBonus) * 1000);
});
test('prisoners: AI choice follows personality', () => {
  const pr = { total: 500, general: 3 };
  assert.equal(aiPrisonerChoice(null, { personality: 'diplomat' }, pr).soldiers, 'release');
  assert.equal(aiPrisonerChoice(null, { personality: 'conqueror' }, pr).soldiers, 'execute');
  assert.equal(aiPrisonerChoice(null, { personality: 'conqueror' }, { total: 100 }).soldiers, 'recruit');
  assert.equal(aiPrisonerChoice(null, { personality: 'merchant' }, pr).general, 'ransom');
});
test('prisoners: releasing raises honour and schedules the men to return home', () => {
  const s = smallGame(); const k = player(s); const e = s.kingdoms.find((x) => x.id !== k.id && x.alive);
  const h0 = k.honor; const pr = { units: { spearman: 100 }, total: 100, from: e.id, by: k.id };
  resolvePrisoners(s, pr, { soldiers: 'release' }, new Rng(1));
  assert.ok(k.honor > h0);
  assert.ok(s.prisonerReturns.some((r) => r.k === e.id && r.units.spearman === 100 && r.day === s.day + PRISONERS.returnDays));
});
test('strength: grows with numbers, attack research raises the right class, siege engines count only in sieges', () => {
  assert.ok(strength({ spearman: 200 }) > strength({ spearman: 100 }));
  assert.ok(strength({ knight: 100 }, { cavAtt: 0.2 }) > strength({ knight: 100 }));
  assert.equal(strength({ spearman: 100 }, { cavAtt: 0.5 }), strength({ spearman: 100 }));
  assert.ok(strength({ catapult: 5 }, {}, { siege: true }) > strength({ catapult: 5 }));
  assert.equal(unitCount({ a: 3, b: 4 }), 7);
});
