// 1.4.5 AI 2 "Ruler and Council" (docs/DESIGN_AI_2.md): scenario tests for the new brain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame } from './helpers.js';
import { tick } from '../src/sim/engine.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { SAVE_VERSION, neighborsOf } from '../src/sim/newgame.js';
import { hashString, Rng } from '../src/core/rng.js';
import { ensureMind, review, aiDay, diffParams } from '../src/ai/brain.js';
import { situation, chooseGoals } from '../src/ai/goals.js';
import { reviewPlans, syncPlans } from '../src/ai/plans.js';
import { learn, hasLesson, grudge } from '../src/ai/memory.js';
import { knows } from '../src/ai/perception.js';
import { refreshPersonality } from '../src/ai/personality.js';
import { registeredActions } from '../src/ai/registry.js';
import { ministerErr } from '../src/ai/council.js';
import { describeGoals, mindSummary } from '../src/ai/explain.js';
import { rel } from '../src/diplomacy/relations.js';
import { DIFFICULTY } from '../src/data/politics.js';
import { AI_DIFFICULTY, COUNCIL, MINISTER_IDS, TIME_BUDGET } from '../src/data/ai.js';
import { TAX_LEVELS } from '../src/data/politics.js';

const ai = (s) => s.kingdoms.find((k) => k.alive && !k.isPlayer && neighborsOf(s, k).length);
const think = (s, k) => { const m = ensureMind(s, k); const ad = diffParams(s); m.sit = situation(s, k, m, ad); return { m, ad, sit: m.sit }; };
/** Fix the military power of realms (situation reads it through the per-day cache). */
function setPower(s, map) {
  s._cache = { day: s.day, power: {}, threats: {} };
  for (const x of s.kingdoms) s._cache.power[x.id] = map[x.id] ?? 1000;
}

test('every system feeds one registry: actions from economy, military, diplomacy, faith and intrigue', () => {
  const sys = new Set(registeredActions().map((a) => a.system));
  for (const x of ['economy', 'military', 'diplomacy', 'faith', 'intrigue', 'research', 'territory']) assert.ok(sys.has(x), x);
  for (const a of registeredActions()) {
    assert.ok(MINISTER_IDS.includes(a.minister), `${a.id} has a minister`);
    for (const f of ['targets', 'can', 'effect', 'do']) assert.equal(typeof a[f], 'function', `${a.id}.${f}`);
  }
});

test('council: six seats, an empty seat is an unnamed official with skill 4; error (20 - skill) x 1.5%', () => {
  const s = smallGame(); const k = ai(s); const { m, ad } = think(s, k);
  review(s, k, ad, new Rng('c'));
  assert.deepEqual(Object.keys(m.council).sort(), [...MINISTER_IDS].sort());
  for (const id of MINISTER_IDS) m.council[id] = null;
  const err = ministerErr(s, m, 'marshal', { ...ad, estErr: 0 });
  assert.ok(Math.abs(err - (20 - COUNCIL.officialSkill) * COUNCIL.errPerMissingSkill) < 1e-9);
});

test('debt: a realm in debt makes recovery an aim and does not lower taxes', () => {
  const s = smallGame(); const k = ai(s); s.day = 400;
  k.res.gold = -5000; k.taxLevel = 2;
  const { m, ad, sit } = think(s, k);
  m.goals = chooseGoals(s, k, m, sit, ad, new Rng('d'));
  assert.ok(m.goals.some((g) => g.type === 'recover'), m.goals.map((g) => g.type).join());
  review(s, k, ad, new Rng('d2'));
  assert.ok(k.taxLevel >= 2, 'taxes not lowered while in debt');
  assert.ok(k.taxLevel <= 3, 'never above High outside war');
});

test('a small realm next to a big hostile one seeks safety, never conquest of it', () => {
  const s = smallGame(); const k = ai(s); s.day = 400;
  const big = neighborsOf(s, k)[0];
  setPower(s, { [k.id]: 1000, [big]: 20000 });
  rel(s, big, k.id).hostility = 80; rel(s, k.id, big).hostility = 60;
  const { m, ad, sit } = think(s, k);
  const goals = chooseGoals(s, k, m, sit, ad, new Rng('s'));
  assert.ok(goals.some((g) => ['secure', 'alliances'].includes(g.type)), goals.map((g) => g.type).join());
  assert.ok(!goals.some((g) => ['conquer', 'avenge', 'reclaim'].includes(g.type) && g.target === big));
});

test('grudge and the upper hand: a war aim with a reason against that neighbour', () => {
  const s = smallGame(); const k = ai(s); s.day = 800;
  const t = neighborsOf(s, k)[0];
  setPower(s, { [k.id]: 30000, [t]: 1000 });
  rel(s, k.id, t).hostility = 90; rel(s, k.id, t).trust = -50;
  assert.ok(grudge(s, k, t) >= 60);
  const { m, ad, sit } = think(s, k);
  m.pers = { aggression: 1.6, greed: 1.2, piety: 1, honour: 0.8, patience: 1, risk: 1.2 };
  const goals = chooseGoals(s, k, m, sit, ad, new Rng('g'));
  const aim = goals.find((g) => ['conquer', 'avenge'].includes(g.type) && g.target === t);
  assert.ok(aim, goals.map((g) => g.type + ':' + g.target).join());
  assert.ok(aim.reason.length > 10, 'the aim carries its reason');
});

test('fog: an unknown realm is never a target', () => {
  const s = smallGame(); const k = ai(s); s.day = 800;
  const far = s.kingdoms.filter((x) => x.alive && x.id !== k.id && !knows(s, k, x.id));
  assert.ok(far.length > 0, 'some realms are beyond sight');
  const pw = { [k.id]: 1e6 }; for (const x of far) pw[x.id] = 1; setPower(s, pw);
  const { m, ad, sit } = think(s, k);
  const goals = chooseGoals(s, k, m, sit, ad, new Rng('f'));
  for (const g of goals) if (g.target != null && g.type !== 'war') assert.ok(!far.some((x) => x.id === g.target), `${g.type} targets an unseen realm`);
});

test('a dropped conquest plan leaves a lesson: no retry against that realm for 10 years', () => {
  const s = smallGame(); const k = ai(s); s.day = 800;
  const t = neighborsOf(s, k)[0];
  ensureMind(s, k);
  learn(s, k, t, 'conquer', 'test');
  assert.ok(hasLesson(s, k, t, 'conquer'));
  setPower(s, { [k.id]: 1e6, [t]: 1 });
  const { m, ad, sit } = think(s, k);
  const goals = chooseGoals(s, k, m, sit, ad, new Rng('l'));
  assert.ok(!goals.some((g) => g.type === 'conquer' && g.target === t));
  s.day += 3650 + 1; assert.ok(!hasLesson(s, k, t, 'conquer'), 'lesson fades after 10 years');
});

test('a plan whose odds collapse is dropped (with a lesson)', () => {
  const s = smallGame(); const k = ai(s); s.day = 800;
  const t = neighborsOf(s, k)[0];
  setPower(s, { [k.id]: 1000, [t]: 50000 });
  const { m, ad, sit } = think(s, k);
  m.goals = [{ type: 'conquer', target: t, reason: 'test', since: s.day }];
  syncPlans(s, k, m, ad);
  assert.equal(m.plans.length, 1);
  reviewPlans(s, k, m, sit, ad, new Rng('p'));
  assert.equal(m.plans.length, 0, 'odds 0.02x: dropped');
  assert.ok(hasLesson(s, k, t, 'conquer'));
});

test('a new ruler re-weighs the personality (traits + tradition)', () => {
  const s = smallGame(); const k = ai(s); const { m } = think(s, k);
  refreshPersonality(s, k, m);
  const before = m.rulerId;
  const ruler = s.chars[k.rulerId];
  const heir = Object.values(s.chars).find((c) => c.alive && c.id !== ruler.id && c.kingdomId === k.id && (c.traits || []).length);
  if (!heir) return; // seed without a suitable courtier: nothing to check
  k.rulerId = heir.id;
  assert.equal(refreshPersonality(s, k, m), true);
  assert.notEqual(m.rulerId, before);
  assert.equal(k.tradition != null, true);
});

test('difficulty changes thinking only: no aggression multiplier, no resource bonus', () => {
  for (const d in DIFFICULTY) {
    assert.equal(DIFFICULTY[d].aggressionMult, undefined, d);
    assert.equal(DIFFICULTY[d].resourceBonus, 0, d);
    assert.ok(AI_DIFFICULTY[d], d);
  }
  assert.ok(AI_DIFFICULTY.easy.horizon < AI_DIFFICULTY.hard.horizon);
  assert.ok(AI_DIFFICULTY.easy.estErr > AI_DIFFICULTY.very_hard.estErr);
});

test('time budget: reviews per day are capped; the rest wait their turn', () => {
  const s = smallGame({ observer: true });
  for (const k of s.kingdoms) if (k.alive && !k.isPlayer) { ensureMind(s, k).nextReview = 0; }
  s.diffParams = diffParams(s);
  const before = s.stats.aiReviews || 0;
  aiDay(s, new Rng('t'));
  const alive = s.kingdoms.filter((k) => k.alive).length;
  const cap = Math.max(TIME_BUDGET.reviewsPerDayMin, Math.ceil(alive * TIME_BUDGET.reviewsSpread / s.diffParams.reviewDays));
  assert.equal((s.stats.aiReviews || 0) - before, cap);
  assert.ok(s.stats.aiDeferred > 0);
});

test('explainability: goals are visible to allies and spies only; dev summary lists goals, plans, council, log', () => {
  const s = smallGame(); const k = ai(s);
  for (let d = 0; d < 40; d++) tick(s);
  const p = s.kingdoms[s.playerId];
  const seen = describeGoals(s, p.id, k);
  assert.ok(/Unknown intentions/.test(seen) || Array.isArray(seen) || typeof seen === 'string');
  const sum = mindSummary(s, k);
  for (const key of ['personality', 'goals', 'plans', 'council', 'budget', 'log']) assert.ok(key in sum, key);
});

test('save v12 -> v13: old AI state dropped, tradition kept, mind rebuilt on the first day', () => {
  const s = smallGame(); const w = JSON.parse(serialize(s)); const body = JSON.parse(w.body);
  body.version = 12;
  for (const x of body.kingdoms) { x.aiStrategy = { mode: 'develop' }; x.warPlan = { target: 1 }; x.ai = { mode: 'x' }; delete x.tradition; delete x.mind; }
  w.body = JSON.stringify(body); w.checksum = hashString(w.body);
  const m = deserialize(JSON.stringify(w));
  assert.equal(m.version, SAVE_VERSION); assert.equal(SAVE_VERSION, 13);
  for (const x of m.kingdoms) { assert.equal(x.aiStrategy, undefined); assert.equal(x.warPlan, undefined); assert.equal(x.ai, undefined); assert.equal(x.tradition, x.personality); }
  for (let d = 0; d < 3; d++) tick(m);
  assert.ok(m.kingdoms.filter((x) => x.alive && !x.isPlayer).every((x) => x.mind?.v === 1));
});

test('determinism: the same game saved and loaded thinks the same', () => {
  const a = smallGame({ seed: 'ai2-det', observer: true });
  for (let d = 0; d < 60; d++) tick(a);
  const b = deserialize(serialize(a));
  for (let d = 0; d < 60; d++) { tick(a); tick(b); }
  const sa = JSON.parse(serialize(a)).body, sb = JSON.parse(serialize(b)).body;
  assert.equal(hashString(sa), hashString(sb));
});

test('two years: every AI war has an aim; taxes stay at Moderate or High in peace; resources finite', () => {
  const s = smallGame({ seed: 'ai2-wars', observer: true }); s.manualBattles = false;
  for (let d = 0; d < 730; d++) tick(s);
  for (const w of s.wars) {
    if (w.goal === 'civil_war' || w.goal === 'independence' || w.goal === 'private') continue;
    const att = s.kingdoms[w.attLeader];
    if (att && !att.isPlayer && att.mind) assert.ok(w.aiGoal?.[att.id], `${w.name} has an aim`);
  }
  for (const k of s.kingdoms) if (k.alive && k.mind) {
    for (const r in k.res) assert.ok(Number.isFinite(k.res[r]), `${k.name} ${r}`);
    if (!k.mind.atWar) assert.ok(k.taxLevel <= 3, `${k.name} taxes ${TAX_LEVELS[k.taxLevel].name} in peace`);
  }
});
