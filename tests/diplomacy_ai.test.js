import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame, player } from './helpers.js';
import { createGame } from '../src/sim/newgame.js';
import { declareWar, isAtWar, makePeace, evaluatePeace, computeWarScore } from '../src/diplomacy/wars.js';
import { addTreaty, hasTreaty, treatyTick, breakTreaty, findTreaty } from '../src/diplomacy/treaties.js';
import { propose, evaluateProposal, applyProposal } from '../src/diplomacy/actions.js';
import { opinion, remember, memories, dims } from '../src/diplomacy/relations.js';
import { tick } from '../src/sim/engine.js';
import { Rng } from '../src/core/rng.js';

test('treaties are created, expire, and breaking them has consequences', () => {
  const s = smallGame(); const [a, b, c] = s.kingdoms;
  const t = addTreaty(s, 'nap', a.id, b.id, { years: 1 });
  assert.ok(hasTreaty(s, 'nap', a.id, b.id));
  s.day += 361; treatyTick(s, false);
  assert.ok(!hasTreaty(s, 'nap', a.id, b.id), 'expired');
  const al = addTreaty(s, 'alliance', a.id, b.id);
  const trust0 = dims(s, b.id, a.id).trust; const honor0 = a.honor;
  breakTreaty(s, al, a.id);
  assert.ok(dims(s, b.id, a.id).trust < trust0); assert.ok(a.honor < honor0);
  assert.ok(memories(s, b.id, a.id).some((m) => m.type === 'broke_treaty'));
  void t; void c;
});
test('war declaration calls defensive allies; peace ends the war with a truce', () => {
  const s = smallGame(); const [a, b, c] = s.kingdoms.slice(1);
  addTreaty(s, 'defensive_pact', b.id, c.id);
  c.personality = 'defender';
  const r = declareWar(s, a.id, b.id, 'conquest'); assert.ok(r.ok);
  assert.ok(isAtWar(s, a.id, b.id));
  const w = r.war;
  assert.ok(w.def.includes(c.id) || !hasTreaty(s, 'defensive_pact', b.id, c.id), 'ally joined or the pact was voided');
  makePeace(s, w, { type: 'white' });
  assert.ok(!isAtWar(s, a.id, b.id)); assert.ok(hasTreaty(s, 'truce', a.id, b.id));
});
test('AI acceptance is explainable and depends on relations', () => {
  const s = smallGame(); const [, a, b] = s.kingdoms;
  const e1 = evaluateProposal(s, a.id, b.id, 'alliance');
  assert.ok(Array.isArray(e1.reasons) && e1.reasons.length > 2);
  remember(s, b.id, a.id, 'helped_in_war'); remember(s, b.id, a.id, 'royal_marriage'); remember(s, b.id, a.id, 'gift'); remember(s, b.id, a.id, 'gift');
  const e2 = evaluateProposal(s, a.id, b.id, 'alliance');
  assert.ok(e2.score > e1.score);
});
test('vassals pay tribute monthly', () => {
  const s = smallGame(); const [, a, b] = s.kingdoms;
  b.stats.prod = { gold: 100 }; b.res.gold = 10000; const g0 = a.res.gold;
  applyProposal(s, a.id, b.id, 'vassalize');
  treatyTick(s, true);
  assert.ok(a.res.gold > g0);
});
test('peace evaluation follows war score and exhaustion', () => {
  const s = smallGame(); const [, a, b] = s.kingdoms;
  const w = declareWar(s, a.id, b.id).war;
  w.score = 80; b.warExhaustion = 60;
  const lose = evaluatePeace(s, w, b.id, { type: 'cede', provinces: [b.provinces[1]], winner: 'att' });
  w.score = -50; b.warExhaustion = 0;
  const lose2 = evaluatePeace(s, w, b.id, { type: 'cede', provinces: [b.provinces[1]], winner: 'att' });
  assert.ok(lose > lose2);
});
test('AI kingdoms develop independently: they build, research, recruit and conduct diplomacy', () => {
  const s = createGame({ seed: 'ai-dev', size: 'small', numAI: 12, observer: true });
  const b0 = s.kingdoms.map((k) => k.provinces.reduce((n, pid) => n + Object.values(s.provinces[pid].buildings).reduce((x, y) => x + y, 0), 0));
  const t0 = s.kingdoms.map((k) => Object.values(k.techs).reduce((x, y) => x + y, 0));
  for (let i = 0; i < 720; i++) tick(s);
  let built = 0, researched = 0, diplo = 0;
  s.kingdoms.forEach((k, i) => {
    if (!k.alive) return;
    if (k.provinces.reduce((n, pid) => n + Object.values(s.provinces[pid].buildings).reduce((x, y) => x + y, 0), 0) > b0[i]) built++;
    if (Object.values(k.techs).reduce((x, y) => x + y, 0) > t0[i]) researched++;
  });
  // diplomatic acts over the period (treaties signed, marriages, federations, coalitions, vassalage, peace deals)
  diplo = s.history.filter((e) => ['treaty', 'royal_marriage', 'federation', 'coalition', 'vassal', 'peace'].includes(e.type)).length;
  const alive = s.kingdoms.filter((k) => k.alive).length;
  assert.ok(built >= alive * 0.9, `built ${built}/${alive}`);
  assert.ok(researched >= alive * 0.9, `researched ${researched}/${alive}`);
  assert.ok(diplo > 3, `diplomatic acts ${diplo}`);
  assert.ok(s.kingdoms.every((k) => !k.alive || k.activity.length > 0), 'every AI reports its activity');
});
test('personalities lead to different behaviour', () => {
  const s = createGame({ seed: 'pers', size: 'small', numAI: 12, observer: true });
  for (const k of s.kingdoms) k.personality = k.id % 2 ? 'conqueror' : 'merchant';
  for (let i = 0; i < 1080; i++) tick(s);
  const avg = (pers, f) => { const ks = s.kingdoms.filter((k) => k.personality === pers && k.alive); return ks.reduce((a, k) => a + f(k), 0) / Math.max(1, ks.length); };
  const mil = (k) => k.provinces.reduce((n, pid) => n + (s.provinces[pid].buildings.barracks || 0) + (s.provinces[pid].buildings.stables || 0), 0);
  const mkt = (k) => k.provinces.reduce((n, pid) => n + (s.provinces[pid].buildings.market || 0), 0);
  assert.ok(avg('conqueror', mil) > avg('merchant', mil), 'conquerors build more military buildings');
  assert.ok(avg('merchant', mkt) > avg('conqueror', mkt), 'merchants build more markets');
  const wars = (pers) => s.wars.filter((w) => s.kingdoms[w.attLeader].personality === pers).length;
  assert.ok(wars('conqueror') >= wars('merchant'), 'conquerors start more wars');
});
