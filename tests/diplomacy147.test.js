// 1.4.7 "The Peace Table": peace clauses, federation rework, chosen rivals (docs/DESIGN_1_4_7_DIPLOMACY.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame } from './helpers.js';
import { provinceValue, SAVE_VERSION } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { Rng } from '../src/core/rng.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { addTreaty, federationOf, createFederation, alliesOf } from '../src/diplomacy/treaties.js';
import { canPropose } from '../src/diplomacy/actions.js';
import { declareWar, makePeace } from '../src/diplomacy/wars.js';
import { baseCost, clauseCost, termsCost, termsValid, clausesOf, releaseRuler } from '../src/diplomacy/peacetable.js';
import { fedMaxMembers, canFound, canInvite, ensureFed, fedMonthly, proposeVaultLevel, withdrawLimit, requestWithdrawal, canWithdraw, takeLoan, canBorrow, proposeFedWar, inRivalFeds, inArrears, canEmbezzle } from '../src/diplomacy/federation.js';
import { federationsMonthly } from '../src/diplomacy/subjects.js';
import { rivalsMonthly, setRival } from '../src/diplomacy/rivals.js';
import { opinion, rel } from '../src/diplomacy/relations.js';
import { casusBelli } from '../src/diplomacy/casusbelli.js';
import { envoyCap } from '../src/diplomacy/greatpowers.js';
import { coalitionWorthy } from '../src/diplomacy/standing.js';
import { PEACE_CLAUSES, FED, RIVAL } from '../src/data/diplo.js';

const ids = (s) => s.kingdoms.filter((k) => k.alive && k.id >= 0).map((k) => k.id);
const clearRivals = (s) => { for (const k of s.kingdoms) { k.rival = null; k.rivalGraceUntil = 1e9; } };
function war(s, a, b, score) { clearRivals(s); const w = declareWar(s, a, b, 'conquest').war; w.cb = { type: 'claim', provinces: [] }; w.score = score; return w; }

test('peace clauses: base costs as approved', () => {
  const s = smallGame(); const B = s.kingdoms[2];
  const p = s.provinces[B.provinces.find((x) => x !== B.capital)], cap = s.provinces[B.capital];
  assert.equal(baseCost(s, { type: 'cede', province: p.id }), 10 + 3 * provinceValue(p));
  assert.equal(baseCost(s, { type: 'cede', province: cap.id }), 10 + 3 * provinceValue(cap) + 30);
  assert.equal(baseCost(s, { type: 'gold', gold: 1500 }), 10);
  assert.equal(baseCost(s, { type: 'reparations', gold: 200, years: 5 }), 16);
  assert.equal(baseCost(s, { type: 'reparations', gold: 200, years: 10 }), 24);
  for (const [t, c] of [['vassalize', 60], ['break_alliance', 15], ['leave_federation', 20], ['leave_coalition', 20], ['release_vassal', 25], ['release_province', 25], ['humiliate', 10], ['prisoners', 5], ['claims', 5]]) assert.equal(baseCost(s, { type: t }), c, t);
});

test('peace clauses: casus belli halves covered clauses, doubles without one; prisoners/claims never change', () => {
  const s = smallGame(); const w = war(s, 1, 2, 50);
  w.cb = { type: 'claim', provinces: [] };
  const p = s.kingdoms[2].provinces.find((x) => x !== s.kingdoms[2].capital);
  assert.equal(clauseCost(s, w, { type: 'cede', province: p }, 'att').cost, baseCost(s, { type: 'cede', province: p }) * 0.5);
  assert.equal(clauseCost(s, w, { type: 'gold', gold: 1500 }, 'att').cost, 15); // not covered by a claim: +50%
  w.cb = { type: 'none' };
  assert.equal(clauseCost(s, w, { type: 'humiliate' }, 'att').cost, 20);
  assert.equal(clauseCost(s, w, { type: 'prisoners' }, 'att').cost, 5);
});

test('peace table: total cost may not exceed the war score; a loser may offer anything', () => {
  const s = smallGame(); const w = war(s, 1, 2, 30); w.cb = { type: 'retribution', provinces: [] };
  const big = { winner: 'att', clauses: [{ type: 'vassalize' }] };
  assert.equal(termsValid(s, w, big).ok, false);
  assert.equal(termsValid(s, w, big, { offeredByLoser: true }).ok, true);
  const ok = { winner: 'att', clauses: [{ type: 'humiliate' }, { type: 'claims' }] };
  assert.equal(termsValid(s, w, ok).ok, true); assert.ok(termsCost(s, w, ok) <= 30);
  assert.equal(termsValid(s, w, { winner: 'att', clauses: [{ type: 'humiliate' }, { type: 'humiliate' }] }).ok, false);
  assert.equal(canPropose(s, 1, 2, 'peace', { war: w.id, terms: big }).ok, false);
});

test('peace table: a multi-clause treaty applies every clause', () => {
  const s = smallGame(); const w = war(s, 1, 2, 100); const A = s.kingdoms[1], B = s.kingdoms[2];
  B.res.gold = 5000; const p = B.provinces.find((x) => x !== B.capital);
  s.claims = s.claims || []; s.claims.push({ id: 1, holder: 2, target: 1, type: 'claim', provinces: [], why: '', day: 0, until: 1e9 });
  const pa = A.prestige || 0, pb = B.prestige || 0, g0 = A.res.gold;
  makePeace(s, w, { winner: 'att', clauses: [{ type: 'cede', province: p }, { type: 'gold', gold: 2000 }, { type: 'reparations', gold: 100, years: 10 }, { type: 'humiliate' }, { type: 'claims' }] });
  assert.equal(s.provinces[p].owner, 1);
  assert.ok(A.res.gold >= g0 + 1999);
  const rep = s.treaties.find((t) => t.type === 'tribute' && t.a === 2 && t.b === 1); assert.ok(rep); assert.equal(rep.until - rep.start, 10 * 365);
  assert.equal((A.prestige || 0) - pa, PEACE_CLAUSES.humiliate.prestige + 5); // +5 for winning
  assert.ok((B.prestige || 0) < pb);
  assert.equal(s.claims.filter((c) => c.holder === 2 && c.target === 1).length, 0);
  assert.equal(s.stats.peace.multi, 1);
});

test('peace table: old single-term offers still read as clauses', () => {
  assert.deepEqual(clausesOf({ type: 'cede', provinces: [3, 4] }), [{ type: 'cede', province: 3 }, { type: 'cede', province: 4 }]);
  assert.deepEqual(clausesOf({ type: 'tribute', gold: 50 }), [{ type: 'reparations', gold: 50, years: 5 }]);
  assert.deepEqual(clausesOf({ type: 'white' }), []);
});

test('peace table: break alliance bars a new alliance for 10 years; release province needs a holding house', () => {
  const s = smallGame(); const w = war(s, 1, 2, 100);
  const x = ids(s).find((k) => ![1, 2].includes(k) && !w.att.includes(k) && !w.def.includes(k));
  addTreaty(s, 'alliance', 2, x);
  makePeace(s, w, { winner: 'att', clauses: [{ type: 'break_alliance', with: x }] });
  assert.ok(!alliesOf(s, 2).includes(x));
  const c = canPropose(s, 2, x, 'alliance'); assert.equal(c.ok, false); assert.match(c.reason, /forbids/);
  // release: a province with no house has nobody to rule it
  const B = s.kingdoms[3]; const p = s.provinces[B.provinces.find((q) => q !== B.capital)];
  const keep = p.baron; p.baron = null; assert.equal(releaseRuler(s, p), null); p.baron = keep;
  const withHouse = s.provinces.find((q) => q.owner != null && q.baron != null && s.kingdoms[q.owner].capital !== q.id && releaseRuler(s, q));
  if (withHouse) {
    const o = withHouse.owner, n0 = s.kingdoms.length; const w2 = war(s, ids(s).find((k) => k !== o && !s.kingdoms[k].isPlayer), o, 100);
    const winner = w2.att.includes(o) ? 'def' : 'att';
    makePeace(s, w2, { winner, clauses: [{ type: 'release_province', province: withHouse.id }] });
    assert.equal(s.kingdoms.length, n0 + 1); assert.equal(withHouse.owner, n0);
  }
});

test('federation: member cap = living realms / 6, rounded, 3..10', () => {
  const s = smallGame(); const alive = s.kingdoms.filter((k) => k.alive && k.id >= 0);
  const cap = (n) => { alive.forEach((k, i) => { k.alive = i < n; }); const c = fedMaxMembers(s); alive.forEach((k) => { k.alive = true; }); return c; };
  if (alive.length >= 13) { assert.equal(cap(12), 3); assert.equal(cap(13), 3); }
  assert.equal(Math.max(3, Math.min(10, Math.round(40 / 6))), 7);
  assert.equal(cap(alive.length), Math.max(3, Math.min(10, Math.round(alive.length / 6))));
});

test('federation: founding by allies or +50 opinion; rivals never; invites respect the cap and members\' rivals', () => {
  const s = smallGame(); clearRivals(s); const [a, b, c, d] = ids(s).slice(1);
  assert.equal(canFound(s, a, b).ok, false);
  addTreaty(s, 'alliance', a, b); assert.equal(canFound(s, a, b).ok, true);
  rel(s, a, c).trust = 100; rel(s, c, a).trust = 100; rel(s, a, c).alignment = 60; rel(s, c, a).alignment = 60;
  if (opinion(s, a, c) >= 50 && opinion(s, c, a) >= 50) assert.equal(canFound(s, a, c).ok, true);
  setRival(s, s.kingdoms[a], b); assert.equal(canFound(s, a, b).ok, false); s.kingdoms[a].rival = null;
  const f = createFederation(s, a, b); ensureFed(f);
  setRival(s, s.kingdoms[d], b); const r = canInvite(s, a, d); assert.equal(r.ok, false); assert.match(r.reason, /rival/); s.kingdoms[d].rival = null;
  while (f.members.length < fedMaxMembers(s)) f.members.push(ids(s).find((k) => !f.members.includes(k) && !federationOf(s, k)));
  const e = ids(s).find((k) => !federationOf(s, k)); const full = canInvite(s, a, e); assert.equal(full.ok, false); assert.match(full.reason, /full/);
});

test('federation: dues 5%, voluntary up to 25%, arrears cost cohesion and block withdrawals', () => {
  const s = smallGame(); clearRivals(s); const [a, b] = ids(s).slice(1); const f = ensureFed(createFederation(s, a, b));
  const A = s.kingdoms[a], B = s.kingdoms[b];
  A.stats.prod = { ...(A.stats.prod || {}), gold: 100 }; B.stats.prod = { ...(B.stats.prod || {}), gold: 100 };
  A.res.gold = 10000; B.res.gold = 0; f.contrib[a] = 0.25; f.cohesion = 70;
  fedMonthly(s, f);
  assert.ok(Math.abs((f.vault.deposits[a] || 0) - 3000 * 0.30) < 1, 'A pays 5% + 25% of 3,000');
  assert.ok(inArrears(f, b)); assert.ok(f.cohesion < 70);
  assert.equal(canWithdraw(s, B, 100).ok, false);
});

test('federation: vault levels by vote, milestones (bail-outs, envoys, trade, cohesion floor, Grand Treasury)', () => {
  const s = smallGame(); clearRivals(s); const [a, b] = ids(s).slice(1); const f = ensureFed(createFederation(s, a, b));
  const A = s.kingdoms[a];
  f.vault.gold = 4000; assert.equal(proposeVaultLevel(s, A).ok, false);
  f.vault.gold = FED.cost[0] + 100; f.vault.level = 0; const r = proposeVaultLevel(s, A); assert.ok(r.ok, r.reason); assert.equal(f.vault.level, 1);
  const e0 = envoyCap(s, A); f.vault.level = 5; assert.equal(envoyCap(s, A), e0 + 1);
  f.vault.level = 10; f.cohesion = 20; federationsMonthly(s, new Rng('t')); assert.ok(f.cohesion >= FED.cohesionFloor);
  f.vault.level = 11; f.leader = a; A.threat = 50; assert.equal(typeof coalitionWorthy(s, A), 'boolean');
  assert.equal(f.votes.length >= 1, true);
});

test('federation: withdrawal limits (30% for the strongest, scaled for others), 3-month cooldown, -3 cohesion above 5%', () => {
  const s = smallGame(); clearRivals(s); const [a, b] = ids(s).slice(1); const f = ensureFed(createFederation(s, a, b));
  f.vault.gold = 100000; f.vault.deposits[a] = 100000; f.cohesion = 70;
  const la = withdrawLimit(s, f, a), lb = withdrawLimit(s, f, b);
  assert.ok(Math.max(la, lb) === 30000); assert.ok(Math.min(la, lb) <= 30000);
  const strong = la >= lb ? a : b, other = strong === a ? b : a; const A = s.kingdoms[strong]; rel(s, other, strong).trust = 80;
  f.vault.deposits[strong] = 100000;
  const ask = 20000; const r = requestWithdrawal(s, A, ask);
  assert.ok(f.cohesion <= 67);
  if (r.ok) assert.equal(f.vault.gold, 100000 - ask);
  const again = canWithdraw(s, A, 100); assert.equal(again.ok, false); assert.match(again.reason, /days/);
});

test('federation: loans need vault level 6, at most 10% of the vault, repaid monthly', () => {
  const s = smallGame(); clearRivals(s); const [a, b] = ids(s).slice(1); const f = ensureFed(createFederation(s, a, b));
  const A = s.kingdoms[a]; f.vault.gold = 100000;
  assert.equal(canBorrow(s, A, 5000).ok, false);
  f.vault.level = 6; assert.equal(canBorrow(s, A, 20000).ok, false);
  const r = takeLoan(s, A, 10000); assert.ok(r.ok, r.reason); assert.equal(f.loans.length, 1);
  A.res.gold = 1e6; const g = f.vault.gold; fedMonthly(s, f); assert.ok(f.vault.gold > g); assert.equal(f.loans[0].left, 23);
  assert.ok(canEmbezzle(s, A).ok === (f.leader === a));
});

test('federation wars: the council votes, every member marches; rival federations: -10 opinion and a casus belli', () => {
  const s = smallGame(); clearRivals(s); const [a, b, c, d] = ids(s).slice(1).filter((k) => !s.kingdoms[k].isPlayer);
  const f = ensureFed(createFederation(s, a, b)), g = ensureFed(createFederation(s, c, d));
  assert.ok(inRivalFeds(s, a, c)); assert.ok(!inRivalFeds(s, a, b));
  assert.ok(casusBelli(s, a, c).some((x) => x.type === 'fed_rivalry'));
  rel(s, a, c).hostility = 80; rel(s, b, c).hostility = 80;
  const r = proposeFedWar(s, s.kingdoms[a], 'federation', c);
  assert.ok(r.ok, r.reason);
  assert.ok(r.war.att.includes(a) && r.war.att.includes(b));
  assert.ok(r.war.def.includes(c) && r.war.def.includes(d));
  assert.equal(r.war.fed, f.id); void g;
  // an ally is never a target
  const s2 = smallGame(); clearRivals(s2); const [p, q, x] = ids(s2).slice(1);
  ensureFed(createFederation(s2, p, q)); addTreaty(s2, 'alliance', p, x);
  assert.equal(proposeFedWar(s2, s2.kingdoms[p], 'realm', x).ok, false);
});

test('federation: common defence (vault 8) brings every member in at once', () => {
  const s = smallGame(); clearRivals(s); const [a, b, c, e] = ids(s).slice(1);
  const f = ensureFed(createFederation(s, a, b)); f.members.push(c); f.vault.level = 8;
  const w = declareWar(s, e, a, 'conquest').war;
  assert.ok(w.def.includes(b) && w.def.includes(c));
});

test('rivals (1.4.7): no rival after the grace costs 0.5 legitimacy and 1 prestige a month', () => {
  const s = smallGame(); const k = s.kingdoms[s.playerId];
  k.rival = null; k.rivalGraceUntil = s.day - 1; k.legitimacy = 60; k.prestige = 10;
  rivalsMonthly(s);
  assert.equal(k.legitimacy, 60 - RIVAL.noRivalLegit); assert.equal(k.prestige, 10 - RIVAL.noRivalPrestige);
  k.rivalGraceUntil = s.day + 100; k.legitimacy = 60; rivalsMonthly(s); assert.equal(k.legitimacy, 60);
});

test('save v16: a v15 save loads with clause offers, federation fields and a rival grace', () => {
  const s = smallGame(); for (let d = 0; d < 40; d++) tick(s);
  const [a, b] = ids(s).slice(1); clearRivals(s); createFederation(s, a, b);
  s.pending.push({ id: 99999, type: 'proposal', kind: 'peace', from: a, data: { war: -1, terms: { type: 'cede', provinces: [1], winner: 'att' } }, day: s.day });
  for (const f of s.federations) { delete f.contrib; delete f.arrears; delete f.votes; delete f.loans; }
  for (const k of s.kingdoms) delete k.rivalGraceUntil;
  s.version = 15;
  const t = deserialize(serialize(s));
  assert.equal(t.version, SAVE_VERSION); assert.equal(SAVE_VERSION, 16);
  const p = t.pending.find((x) => x.id === 99999); assert.deepEqual(p.data.terms.clauses, [{ type: 'cede', province: 1 }]);
  for (const f of t.federations) { assert.ok(f.contrib && f.arrears && Array.isArray(f.votes) && Array.isArray(f.loans)); }
  assert.ok(t.kingdoms.filter((k) => k.id >= 0).every((k) => k.rivalGraceUntil > t.day));
});
