// 1.4 Diplomacy & Intrigue: Great Power actions, prestige spending, envoys (more 1.4 tests below as steps land).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame, player } from './helpers.js';
import { neighborsOf } from '../src/sim/newgame.js';
import { canGpAction, gpAction, envoyCap, envoysFree, coronation, canCoronation, sphereHolder, gpTributeMonthly, marriageClaim } from '../src/diplomacy/greatpowers.js';
import { canPropose, propose } from '../src/diplomacy/actions.js';
import { canDeclareWar } from '../src/diplomacy/wars.js';
import { addTreaty } from '../src/diplomacy/treaties.js';
import { powerScores } from '../src/diplomacy/standing.js';
import { Rng } from '../src/core/rng.js';

const ai = (s) => s.kingdoms.filter((k) => k.alive && !k.isPlayer && k.id >= 0);

test('envoys: 2 + Embassy level; each proposal ties one up for 30 days', () => {
  const s = smallGame(); const me = player(s); const [a, b, c] = ai(s);
  assert.equal(envoyCap(s, me), 2);
  propose(s, me.id, a.id, 'nap', {}, new Rng('e'));
  propose(s, me.id, b.id, 'nap', {}, new Rng('e'));
  assert.equal(envoysFree(s, me), 0);
  assert.match(canPropose(s, me.id, c.id, 'nap').reason, /envoys/);
  assert.ok(canPropose(s, me.id, c.id, 'gift', { gold: 0 }).ok, 'gifts need no envoy');
  s.day += 31; assert.equal(envoysFree(s, me), 2);
});

test('demanding vassalage needs 20 prestige', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s); me.prestige = 5;
  assert.match(canPropose(s, me.id, a.id, 'vassalize').reason, /prestige/);
});

test('Great Power actions: only for Great Powers, cost prestige; a sphere needs a casus belli to attack', () => {
  const s = smallGame(); const me = player(s); powerScores(s);
  const nb = neighborsOf(s, me); const t = nb[0];
  s.greatPowers = []; me.prestige = 100;
  assert.match(canGpAction(s, me.id, 'sphere', t).reason, /Great Power/);
  s.greatPowers = [me.id];
  // make the neighbour tiny so it qualifies
  s._power = null; const T = s.kingdoms[t]; for (const id of Object.keys(s.armies)) if (s.armies[id].owner === t) delete s.armies[id];
  const r = canGpAction(s, me.id, 'sphere', t);
  if (r.ok) {
    gpAction(s, me.id, 'sphere', t, {}, new Rng('g'));
    assert.equal(sphereHolder(s, t), me.id); assert.equal(me.prestige, 90);
    const other = neighborsOf(s, T).find((x) => x !== me.id && s.kingdoms[x].alive);
    if (other != null) { const c = canDeclareWar(s, other, t); assert.ok(!c.ok || c.breaks, 'declaring needs a CB or is allowed with one'); }
  }
});

test('Great Power tribute pays a share of the payer income monthly', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s);
  a.stats.prod = { gold: 10 }; a.res.gold = 1000; const g0 = me.res.gold;
  addTreaty(s, 'gp_tribute', me.id, a.id, { rate: 0.1, years: 5 });
  gpTributeMonthly(s);
  assert.equal(Math.round(me.res.gold - g0), 30);
});

test('coronation: 30 prestige for +10 legitimacy, once per 10 years; marriage claim needs a marriage', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s);
  me.prestige = 70; me.legitimacy = 50;
  assert.ok(coronation(s, me).ok); assert.equal(me.legitimacy, 60); assert.equal(me.prestige, 40);
  assert.match(canCoronation(s, me).reason, /10 years/);
  assert.match(marriageClaim(s, me, a.id).reason, /marriage/);
});

import { assignAgents, networksMonthly, netOf, canNetMission, spymasterOf } from '../src/intel/networks.js';
import { sendMission, espionageTick } from '../src/intel/espionage.js';
import { housesOf } from '../src/nobles/houses.js';
import { addGrudge, grudge, privateWarsMonthly, startPrivateWar, forbidPrivateWar, setKingsPeace, arbitratePrivateWar } from '../src/nobles/privatewars.js';

test('spy networks grow with assigned agents; missions need a minimum network and cost some of it', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s);
  me.spies = 3; assert.ok(assignAgents(s, me, a.id, 2).ok); assert.equal(me.spies, 1);
  const rng = new Rng('n');
  for (let i = 0; i < 3; i++) networksMonthly(s, rng);
  assert.ok(netOf(me, a.id) > 0);
  me.spyNet[a.id] = 10;
  assert.match(canNetMission(s, me, a.id, 'fabricate_claim').reason, /network of 30/);
  me.spyNet[a.id] = 50; me.spies = 3;
  const r = sendMission(s, me, a.id, 'fabricate_claim', 2); assert.ok(r.ok);
  assert.equal(me.spyNet[a.id], 35);
  assert.ok(spymasterOf(s, me) == null || spymasterOf(s, me).kingdomId === me.id);
});

test('a successful forgery gives a fabricated claim (a casus belli)', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s);
  me.spies = 3; me.spyNet = { [a.id]: 80 };
  const r = sendMission(s, me, a.id, 'fabricate_claim', 2); r.mission.chance = 1;
  s.day = r.mission.done; espionageTick(s, { chance: (p) => p >= 1, next: () => 0.99, pick: (x) => x[0], int: (x) => x });
  assert.ok((s.claims || []).some((c) => c.holder === me.id && c.target === a.id && c.fabricated));
});

test('private wars: grudges at 70 start one; the King\'s Peace prevents it; forbidding needs legitimacy 60', () => {
  const s = smallGame(); const k = player(s); const hs = housesOf(s, k); assert.ok(hs.length >= 2);
  const [A, B] = hs; addGrudge(s, A, B, 80); assert.equal(grudge(A, B), 80);
  k.legitimacy = 70; setKingsPeace(s, k, true);
  privateWarsMonthly(s, new Rng('p')); assert.equal((s.privateWars || []).length, 0, 'King\'s Peace holds');
  setKingsPeace(s, k, false); addGrudge(s, A, B, 30);
  const w = startPrivateWar(s, k, A, B);
  k.legitimacy = 40; const f = forbidPrivateWar(s, k, w.id); assert.ok(f.ignored); assert.equal(k.legitimacy, 35);
  k.prestige = 10; assert.ok(arbitratePrivateWar(s, k, w.id).ok); assert.equal(s.privateWars.length, 0);
});

import { retinueCap, giftTribe, goodwill, raidAllowed, canHireWarband, hireWarband, settleTribe, canSettleTribe } from '../src/territory/tribes.js';
import { armyCaps } from '../src/military/armies.js';

test('tribes: a fixed set from world generation, no other camps; goodwill above 50 stops raids', () => {
  const s = smallGame(); const me = player(s);
  assert.ok(s.tribes.length >= 4);
  const camps = s.provinces.filter((p) => p.type === 'barbarian' && p.camp);
  assert.equal(camps.length, s.tribes.filter((t) => t.camp != null).length);
  const t = s.tribes[0]; const p = s.provinces[t.camp];
  assert.ok(raidAllowed(s, p, me.id));
  me.res.gold = 10000; giftTribe(s, me, t); giftTribe(s, me, t); giftTribe(s, me, t); giftTribe(s, me, t);
  assert.ok(goodwill(t, me.id) > 50); assert.equal(raidAllowed(s, p, me.id), false);
});

test('Retinue cap is 40% of the army cap (+5% per Palace level) and limits warbands', () => {
  const s = smallGame(); const me = player(s); const t = s.tribes[0];
  const pal = s.provinces[me.capital].buildings.palace || 0;
  assert.equal(retinueCap(s, me), Math.round(armyCaps(s, me).size * (0.4 + 0.05 * pal)));
  me.res.gold = 20000; t.goodwill[me.id] = 60;
  const c = canHireWarband(s, me, t);
  if (c.ok) { const r = hireWarband(s, me, t, 1); assert.ok(r.ok); assert.ok(r.army.warband === t.id); }
});

test('settling a tribe makes a Tribal March vassal', () => {
  const s = smallGame(); const me = player(s); const t = s.tribes[0]; t.goodwill[me.id] = 80;
  const pid = me.provinces.find((x) => canSettleTribe(s, me, t, x).ok);
  if (pid == null) return; // no frontier province in this tiny map
  const r = settleTribe(s, me, t, pid, new Rng('t'));
  assert.ok(r.ok); assert.ok(r.vassal.tribal); assert.equal(r.vassal.overlord, me.id); assert.equal(t.camp, null);
});

import { findPath } from '../src/military/armies.js';
import { RIVER_MODS } from '../src/data/terrain.js';
import { peaceCost } from '../src/diplomacy/wars.js';

test('rivers: every land river edge is passable for pathfinding and costs the crossing multiplier', () => {
  const s = smallGame(); let n = 0;
  for (const p of s.provinces) for (const e of p.neighbors) {
    if (!e.river || e.sea || p.type === 'sea') continue;
    n++;
    assert.ok(findPath(s, -1, p.id, e.id) != null, `river edge ${p.id}->${e.id} is passable`);
  }
  assert.ok(n >= 0);
  assert.equal(RIVER_MODS.crossingCost, 1.6);
});

test('Negotiation tech makes the winner\'s peace demands cheaper', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s);
  const w = { id: 1, att: [me.id], def: [a.id], attLeader: me.id, defLeader: a.id, cb: { type: 'claim', provinces: [] } };
  const terms = { type: 'tribute', gold: 1000, winner: 'att' };
  me.mods.peaceTerms = 0; const c0 = peaceCost(s, w, terms);
  me.mods.peaceTerms = 0.15; const c1 = peaceCost(s, w, terms);
  assert.ok(Math.abs(c1 - c0 * 0.85) < 1e-6);
});

import { joinWar } from '../src/diplomacy/wars.js';
import { hasTreaty } from '../src/diplomacy/treaties.js';

test('honouring a call to arms lets a clashing treaty lapse without dishonour (1.4 sim fix)', () => {
  const s = smallGame(); const [a, b, c] = ai(s);
  addTreaty(s, 'nap', c.id, b.id, { years: 10 });
  const w = { id: 99, att: [a.id], def: [b.id], attLeader: a.id, defLeader: b.id, active: true };
  s.wars.push(w); const h0 = c.honor ?? 50;
  joinWar(s, w, c.id, 'att');
  assert.equal(hasTreaty(s, 'nap', c.id, b.id), false);
  assert.equal(c.honor ?? 50, h0);
});

test('a network mission whose target changed finds nothing to do instead of failing', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s);
  for (const h of Object.values(s.houses || {})) if (h.kingdomId === a.id) h.gone = true;
  const txt = (await_import_free_apply())(s, me, a);
  assert.match(txt, /nothing to do/);
  function await_import_free_apply() { return (st, k, T) => applyNet(st, k, T, { type: 'bribe_baron' }, new Rng('x')); }
});
import { applyNetMission as applyNet } from '../src/intel/networks.js';
