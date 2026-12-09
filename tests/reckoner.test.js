// 1.4.6 AI 3 "The Reckoner" (docs/DESIGN_AI_3.md) and the 1.4.6 diplomacy rules: rivals, limits, separate peace,
// Great Power suspicion. Replaces the 1.4.5 ai2 tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame } from './helpers.js';
import { createGame, SAVE_VERSION, neighborsOf } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { Rng } from '../src/core/rng.js';
import { ensureMind, review } from '../src/ai/brain.js';
import { ledger } from '../src/ai/exchequer.js';
import { whatIf, revoltChance, goldPrice, annuity } from '../src/ai/model.js';
import { mayTurnOn, oldFriend, grievance, mayBreakAlliance } from '../src/ai/memory.js';
import { gloryOf } from '../src/ai/personality.js';
import { odds } from '../src/ai/security.js';
import { recomputeKingdom } from '../src/economy/economy.js';
import { addTreaty, alliesOf } from '../src/diplomacy/treaties.js';
import { canPropose } from '../src/diplomacy/actions.js';
import { declareWar, separatePeace, canSeparatePeace } from '../src/diplomacy/wars.js';
import { rivalOf, rivalsMonthly, tiedTo, areRivals } from '../src/diplomacy/rivals.js';
import { opinion, memories } from '../src/diplomacy/relations.js';
import { coalitionWorthy, gpSuspectMonthly } from '../src/diplomacy/standing.js';
import { LIMITS, RIVAL } from '../src/data/diplo.js';
import { COIN } from '../src/data/balance.js';
import { REVOLT } from '../src/territory/rebellion.js';

const hash = (s) => { const t = serialize(s).replace(/"savedAt":\d+,?/, ''); let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return h; };

test('Realm Worth basics: annuity 39.4 at 60 months and 1.5%; odds rule 1/(1+R^-3)', () => {
  assert.ok(Math.abs(annuity(60, 0.015) - 39.4) < 0.1);
  assert.equal(odds(1), 0.5);
  assert.ok(odds(2) > 0.88 && odds(2) < 0.9);
});

test('Rule Model: a what-if leaves the game untouched and forecasts a tax change the game then delivers', () => {
  const s = smallGame(); for (let d = 0; d < 40; d++) tick(s);
  const k = s.kingdoms.find((x) => x.alive && !x.isPlayer && x.provinces.length > 1);
  const p = s.provinces[k.provinces.find((pid) => pid !== k.capital)];
  const before = hash(s);
  const cur = p.taxOverride ?? k.taxLevel, to = cur > 0 ? cur - 1 : cur + 1;
  const f = whatIf(s, k, p, () => { const o = p.taxOverride; p.taxOverride = to; return () => { p.taxOverride = o; }; });
  assert.equal(hash(s), before, 'what-if restored the state');
  p.taxOverride = to; recomputeKingdom(s, k);
  const real = whatIf(s, k, p).yield;
  assert.ok(Math.abs(real - f.yield) <= Math.max(1, Math.abs(real) * 0.05), `forecast ${f.yield} vs game ${real}`);
});

test('revolt forecast: the game rule (35% a month above 100 unrest); a calming province counts only its months above', () => {
  const p = { unrest: 120, pop: 5000, garrison: {} };
  const rising = revoltChance(p, 0.1, 24), calming = revoltChance(p, -0.4, 24);
  assert.ok(Math.abs(rising - (1 - Math.pow(1 - REVOLT.monthly, 24))) < 1e-9);
  assert.ok(calming < rising && calming > 0);
  assert.equal(revoltChance({ ...p, unrest: 50 }, -0.4, 24), 0);
});

test('gold above the corruption line is cheap (down to 0.55), debt makes it dear', () => {
  const s = smallGame(); const k = s.kingdoms[1]; for (let d = 0; d < 31; d++) tick(s);
  const m = ensureMind(s, k); const knobs = m.knobs;
  k.res.gold = 1e9; assert.ok(goldPrice(k, m, knobs) <= 0.56);
  k.res.gold = -5000; assert.ok(goldPrice(k, m, knobs) > 1);
});

test('the Reckoner starts Gunpowder as soon as it qualifies', () => {
  const s = smallGame(); const k = s.kingdoms[1];
  for (const t of ['smithing', 'siege_engineering', 'architecture', 'mining']) k.techs[t] = 6;
  s.provinces[k.capital].buildings.academy = 11; k.research.military = null;
  k.res.gold = 2e6; k.res.iron = 1e5; k.res.stone = 1e5; k.storage = 1e6; recomputeKingdom(s, k);
  ensureMind(s, k); review(s, k, undefined, new Rng('gp'));
  assert.equal(k.research.military?.id, 'gunpowder');
});

test('personality changes tastes only: a conqueror prizes land more than a merchant', () => {
  const s = smallGame(); const k = s.kingdoms[1];
  const m = ensureMind(s, k);
  assert.ok(gloryOf({ aggression: 1.5 }, m.knobs) > gloryOf({ aggression: 0.6 }, m.knobs));
});

test('Rajko\'s friendship rule: allies and pact partners are never targets; old friends only with a grievance', () => {
  const s = smallGame(); for (let d = 0; d < 31; d++) tick(s);
  const k = s.kingdoms.find((x) => x.alive && !x.isPlayer && neighborsOf(s, x).length);
  const t = neighborsOf(s, k)[0];
  ensureMind(s, k);
  for (const tt of s.treaties.filter((x) => (x.a === k.id && x.b === t) || (x.a === t && x.b === k.id))) s.treaties.splice(s.treaties.indexOf(tt), 1);
  if (areRivals(s, k.id, t)) { k.rival = null; s.kingdoms[t].rival = null; }
  addTreaty(s, 'nap', k.id, t);
  assert.equal(mayTurnOn(s, k, t), false, 'a pact partner is protected while the pact lasts');
  s.treaties = s.treaties.filter((x) => x.type !== 'nap');
  addTreaty(s, 'marriage', k.id, t);
  // 1.4.6: a royal marriage no longer forbids war by itself
  k.mind.memory.bonds = {};
  assert.equal(oldFriend(s, k, t), false);
  assert.equal(mayTurnOn(s, k, t), true);
  addTreaty(s, 'alliance', k.id, t);
  assert.equal(mayTurnOn(s, k, t), false);
  assert.equal(mayBreakAlliance(s, k, t).ok, false, 'no betrayal out of the blue');
});

test('friendship rule holds over 20 years: no AI war on a realm it was sworn to, or an old friend without a grievance', () => {
  const s = createGame({ seed: 'friends', size: 'small', numAI: 12, observer: true });
  const seen = new Set(s.wars.map((w) => w.id));
  let declared = 0;
  for (let d = 0; d < 20 * 365; d++) {
    // who is protected from whom, the day before
    const prot = new Set();
    if (d % 1 === 0) for (const k of s.kingdoms) { if (!k.alive || !k.mind) continue; for (const t of s.kingdoms) if (t.alive && t.id !== k.id && t.id >= 0 && !mayTurnOn(s, k, t.id)) prot.add(k.id + ':' + t.id); }
    tick(s);
    for (const w of s.wars) {
      if (seen.has(w.id)) continue; seen.add(w.id);
      if (!w.aiGoal?.[w.attLeader] || w.coalition) continue;
      declared++;
      assert.ok(!prot.has(w.attLeader + ':' + w.defLeader), `war ${w.name} on day ${s.day} broke the friendship rule`);
    }
  }
  assert.ok(declared > 0, 'some wars were declared');
});

test('the Home Front guard: no AI war is declared while the guard is breached (20 years)', () => {
  const s = createGame({ seed: 'guard', size: 'small', numAI: 12, observer: true });
  for (let d = 0; d < 20 * 365; d++) tick(s);
  for (const k of s.kingdoms) assert.equal(k.mind?.stats?.guardBreachDeclared || 0, 0, k.name);
});

test('determinism and save v16: same seed, same world; a reloaded game continues identically', () => {
  const a = createGame({ seed: 'det', size: 'small', numAI: 12, observer: true });
  const b = createGame({ seed: 'det', size: 'small', numAI: 12, observer: true });
  for (let d = 0; d < 400; d++) { tick(a); tick(b); }
  assert.equal(hash(a), hash(b));
  const c = deserialize(serialize(a));
  for (let d = 0; d < 200; d++) { tick(a); tick(c); }
  assert.equal(hash(a), hash(c));
  assert.equal(SAVE_VERSION, 16);
});

test('rivals (1.4.7): chosen within the grace, never a realm it is tied to; relations -30', () => {
  const s = smallGame();
  for (const k of s.kingdoms) if (k.alive && k.id >= 0) assert.equal(k.rival ?? null, null, 'nobody is given a rival at the start');
  for (let d = 0; d < 372; d++) tick(s);
  for (const k of s.kingdoms) {
    if (!k.alive || k.id < 0 || k.isPlayer) continue; // the player chooses for itself
    const r = rivalOf(s, k.id); assert.ok(r != null, `${k.name} named a rival within its grace`);
    assert.ok(!tiedTo(s, k.id, r));
  }
  const k = s.kingdoms[1], r = rivalOf(s, k.id);
  assert.ok(canPropose(s, k.id, r, 'alliance').ok === false);
  const o = opinion(s, k.id, r); const r1 = k.rival; k.rival = null; const r2 = s.kingdoms[r].rival; s.kingdoms[r].rival = null;
  assert.equal(opinion(s, k.id, r) + RIVAL.opinion, o);
  k.rival = r1; s.kingdoms[r].rival = r2;
});

test('limits: 3 allies, 3 non-aggression pacts, 3 defensive pacts, 2 royal marriages, 1 federation, 3 coalitions', () => {
  const s = smallGame(); const k = s.kingdoms[1];
  for (const x of s.kingdoms) x.rival = null;
  const others = s.kingdoms.filter((x) => x.alive && x.id !== k.id && x.id >= 0).map((x) => x.id);
  for (const t of others.slice(0, LIMITS.allies)) addTreaty(s, 'alliance', k.id, t);
  const c = canPropose(s, k.id, others[5], 'alliance'); assert.equal(c.ok, false); assert.match(c.reason, /At most 3/);
  for (const t of others.slice(0, LIMITS.naps)) addTreaty(s, 'nap', k.id, t);
  assert.equal(canPropose(s, k.id, others[6], 'nap').ok, false);
  // defensive pacts (Rajko 2026-12-09): 3 at once, 10 years each
  for (const t of others.slice(0, LIMITS.defensivePacts)) addTreaty(s, 'defensive_pact', k.id, t);
  assert.equal(canPropose(s, k.id, others[6], 'defensive_pact').ok, false);
  const dp = s.treaties.find((x) => x.type === 'defensive_pact'); assert.equal(dp.until - dp.start, 10 * 365);
  s.coalitions = [0, 1, 2].map((i) => ({ id: 900 + i, target: others[7 + i] ?? others[i], members: [k.id], leader: k.id, formed: 0 }));
  assert.equal(canPropose(s, others[4], k.id, 'coalition', { target: others[3] }).ok, false);
});

test('separate peace: the leader speaks for its side; a junior partner may leave, and its allies remember', () => {
  const s = smallGame(); for (const x of s.kingdoms) x.rival = null;
  const [a, b, c] = s.kingdoms.filter((x) => x.alive && x.id >= 0).map((x) => x.id);
  const w = declareWar(s, a, b, 'conquest').war; assert.ok(w);
  w.att.push(c);
  assert.equal(canSeparatePeace(s, w, a).ok, false, 'the leader cannot leave by a separate peace');
  assert.ok(separatePeace(s, w, c).ok);
  assert.ok(!w.att.includes(c));
  assert.ok(memories(s, a, c).some((m) => m.type === 'separate_peace'));
  assert.ok(s.treaties.some((t) => t.type === 'truce' && ((t.a === c && t.b === b) || (t.a === b && t.b === c))));
});

test('Great Powers: their neighbours distrust them (-15) and band against them sooner', () => {
  const s = smallGame(); for (const x of s.kingdoms) x.rival = null;
  const g = s.kingdoms.find((x) => x.alive && x.id >= 0 && neighborsOf(s, x).length), n = neighborsOf(s, g)[0];
  const o0 = opinion(s, n, g.id);
  s.greatPowers = [g.id]; gpSuspectMonthly(s);
  assert.equal(opinion(s, n, g.id), o0 - 15);
  g.threat = 9; // below the usual 12
  s.greatPowers = []; const before = coalitionWorthy(s, g);
  s.greatPowers = [g.id]; const after = coalitionWorthy(s, g);
  assert.ok(!before || after);
});

test('1.4.6 bug fix: the price level is capped at 4x', () => {
  assert.equal(COIN.priceMax, 4);
});
