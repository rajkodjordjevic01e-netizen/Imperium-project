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

import { coalitionThresholds } from '../src/diplomacy/standing.js';
test('coalition thresholds scale with real powers and stay capped', () => {
  const s = smallGame();
  const big = coalitionThresholds(s);
  assert.ok(big.withThreat >= 0.04 && big.withThreat <= 0.12 && big.alone >= 0.06 && big.alone <= 0.18);
  assert.ok(Math.abs(big.withThreat - Math.min(0.12, Math.max(0.04, 2 / big.n))) < 1e-9);
  // eliminate all but 3 realms: thresholds hit the caps instead of rising to 67%/100%
  const alive = s.kingdoms.filter((k) => k.alive);
  for (const k of alive.slice(3)) k.alive = false;
  s._power = null;
  const few = coalitionThresholds(s);
  assert.equal(few.withThreat, 0.12); assert.equal(few.alone, 0.18);
});

import { warPreparation, PLAN } from '../src/ai/warplan.js';
import { neighborsOf } from '../src/sim/newgame.js';
import { Rng } from '../src/core/rng.js';
import { agentsOn } from '../src/intel/networks.js';
function planWorld(myPower, theirPower) {
  const s = smallGame({ observer: true });
  const k = s.kingdoms.find((x) => x.alive && neighborsOf(s, x).length);
  const t = neighborsOf(s, k)[0];
  s.day = 400; s._cache = { day: s.day, power: { [k.id]: myPower, [t]: theirPower }, threats: {} };
  for (const x of s.kingdoms) if (s._cache.power[x.id] == null) s._cache.power[x.id] = 0;
  k.res.gold = 1e6; k.spies = 4;
  return { s, k, t, ctx: { mode: 'develop', soldiers: 5000 } };
}
test('war plan: claim stage puts agents on the target', () => {
  const { s, k, t, ctx } = planWorld(100000, 100);
  k.warPlan = { target: t, stage: 'claim', start: s.day, ratio: 5 };
  warPreparation(s, k, ctx, {}, new Rng('wp'));
  if (k.warPlan?.stage === 'claim') assert.ok(agentsOn(k, t) >= 1, 'agents assigned');
  else assert.equal(k.warPlan?.stage, 'prepare', 'already had a casus belli: moved on');
});
test('war plan: cancelled when the odds turn or the plan is stale', () => {
  const a = planWorld(100, 100000);
  a.k.warPlan = { target: a.t, stage: 'prepare', start: a.s.day, ratio: 3, day: a.s.day + 50 };
  warPreparation(a.s, a.k, a.ctx, {}, new Rng('wp'));
  assert.equal(a.k.warPlan, null, 'odds turned');
  const b = planWorld(100000, 100);
  b.k.warPlan = { target: b.t, stage: 'claim', start: b.s.day - PLAN.timeoutDays - 1, ratio: 3 };
  warPreparation(b.s, b.k, b.ctx, {}, new Rng('wp'));
  assert.equal(b.k.warPlan, null, 'timed out');
  assert.ok((b.s.stats.aiUse?.war_plan_cancelled?.n || 0) >= 1);
});

import { upkeepText, reqText } from '../src/ui/unitcard.js';
import { UNITS, UNIT_IDS } from '../src/data/units.js';
import { UNIT_DESC } from '../src/data/unitdesc.js';
test('unit cards: monthly upkeep with iron and piety, requirements, one description per unit', () => {
  assert.match(upkeepText(UNITS.swordsman), /a month, per 100: .*gold.*food.*iron/);
  assert.match(upkeepText(UNITS.trebuchet), /a month, each:/);
  assert.match(upkeepText(UNITS.holy_knight), /piety/);
  assert.match(reqText(UNITS.knight), /Stables 3/);
  for (const id of UNIT_IDS) { const d = UNIT_DESC[id]; assert.ok(d && d.role && d.pros && d.cons, `description for ${id}`); }
  assert.ok(!/armour-piercing/i.test(UNIT_DESC.crossbowman.role + UNIT_DESC.crossbowman.pros + UNITS.crossbowman.desc), 'crossbows have no pierce attribute');
});

test('1.4.2 recruiting draws manpower from the chosen provinces', async () => {
  const { createGame } = await import('../src/sim/newgame.js');
  const { recruit, drawPlan } = await import('../src/military/armies.js');
  const s = createGame({ seed: 'draw', numAI: 6, size: 'small', preset: 'balanced' });
  const k = s.kingdoms[0]; const cap = s.provinces[k.capital]; const other = s.provinces[k.provinces.find((id) => id !== k.capital)];
  k.res.gold = 1e6; k.res.iron = 1e5; k.res.wood = 1e5; k.res.food = 1e5;
  const p0 = cap.pop, p1 = other.pop;
  const plan = drawPlan(s, k, cap, 'militia', 100, [cap.id, other.id]);
  assert.ok(plan && Object.values(plan).reduce((a, b) => a + b, 0) === 100);
  const r = recruit(s, k, cap, 'militia', 50, 'army', [cap.id, other.id]);
  assert.ok(r.ok, r.reason);
  assert.equal((p0 - cap.pop) + (p1 - other.pop), r.popNeed);
  assert.ok(p1 - other.pop > 0, 'the other province gave men');
});

test('1.4.2 crown lands: slots, adjacency, price, house grievance, full control', async () => {
  const { createGame } = await import('../src/sim/newgame.js');
  const { canTakeCrown, takeCrown, crownSlots, isCrownLand, releaseCrown } = await import('../src/territory/crown.js');
  const { queueBuilding } = await import('../src/economy/construction.js');
  const s = createGame({ seed: 'crown', numAI: 6, size: 'small', preset: 'balanced' });
  const k = s.kingdoms[0]; k.res.gold = 1e7; k.res.wood = k.res.stone = k.res.iron = 1e5;
  assert.ok(crownSlots(s, k) >= 0);
  const next = k.provinces.map((id) => s.provinces[id]).find((p) => p.id !== k.capital && p.neighbors.some((n) => n.id === k.capital));
  if (!next || crownSlots(s, k) < 1) return;
  const c = canTakeCrown(s, k, next); assert.ok(c.ok, c.reason);
  const hh = s.houses[next.baron]; const gr = hh ? hh.grievances.length : 0;
  assert.ok(takeCrown(s, k, next).ok); assert.ok(isCrownLand(k, next));
  if (hh) assert.ok(hh.grievances.length > gr);
  assert.ok(queueBuilding(s, k, next, 'farm').ok, 'crown land is built by hand');
  assert.ok(releaseCrown(s, k, next, null).ok); assert.ok(!isCrownLand(k, next));
});

test('land never passes to a fallen realm; ledgers stay complete after investment', async () => {
  const { transferProvince } = await import('../src/diplomacy/wars.js');
  const { autonomyMonthly } = await import('../src/territory/autonomy.js');
  const s = smallGame();
  const [A, B] = s.kingdoms.filter((k) => k.alive && k.provinces.length > 1);
  B.alive = false;
  const p = s.provinces[A.provinces.find((id) => id !== A.capital)];
  transferProvince(s, p, B.id, 'reconquest');
  assert.equal(p.owner, A.id, 'province stays with the living owner');
  assert.ok(!B.provinces.includes(p.id));
  for (const k of s.kingdoms) delete k.ledger;
  autonomyMonthly(s);
  for (const k of s.kingdoms) if (k.ledger) for (const f of ['income', 'troops', 'buildings']) assert.ok(Number.isFinite(k.ledger[f]), `${f} finite`);
});
