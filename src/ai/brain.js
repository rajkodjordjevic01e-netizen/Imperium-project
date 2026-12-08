// 1.4.5 AI 2 "Ruler and Council" (docs/DESIGN_AI_2.md). One brain for every AI realm (and the player's realm on
// auto-manage):  Perception -> Memory -> Goals (ruler) -> Plans (council) -> Execution (daily).
// It uses exactly the same rule checks and actions as the player; difficulty changes only the quality of thinking.
//
// Daily (cheap): shocks are noticed, armies follow orders, fleets ferry troops.
// Monthly per realm, staggered, under a deterministic work cap: perception, memory, goals (every 12-24 months or at a
// shock), budget, plans, and each minister spends his share on the best-scoring registered actions.
import { DIFFICULTY, TAX_LEVELS } from '../data/politics.js';
import { AI_DIFFICULTY, MINISTER_IDS, MIND, TIME_BUDGET, BUDGET } from '../data/ai.js';
import { DAYS_PER_YEAR, aiControlled } from '../core/util.js';
import { warsOf } from '../diplomacy/wars.js';
import { registeredActions, scoreAction, valueWeights } from './registry.js';
import { refreshPersonality } from './personality.js';
import { emptyMemory, memoryMonthly } from './memory.js';
import { situation, chooseGoals, goalStatus, goalName, goalTally as tally } from './goals.js';
import { appointCouncil, ministerErr } from './council.js';
import { setBudget, spend } from './budget.js';
import { syncPlans, reviewPlans } from './plans.js';
import { campaign, peace, organiseArmies, defendHome, transportTick } from './execution.js';
import { decide } from './explain.js';
import { noise } from './perception.js';
import { governorsAI } from '../territory/governors.js';
import { taxCeiling } from '../economy/ai-actions.js';
import './actions.js'; // registers every system's actions

export function diffParams(state) {
  const d = state.settings?.difficulty || 'normal';
  return { ...(DIFFICULTY[d] || DIFFICULTY.normal), ...(AI_DIFFICULTY[d] || AI_DIFFICULTY.normal) };
}
export { goldReserve, goldSurplus, upkeepRoom, UPKEEP_BUDGET } from './budget.js';

/** Create (or repair) the realm's mind. Old saves and newly risen realms start here. */
export function ensureMind(state, k) {
  if (k.mind?.v === 1) return k.mind;
  const ad = diffParams(state);
  k.tradition = k.tradition || k.personality || 'diplomat';
  k.mind = { v: 1, pers: null, rulerId: null, goals: [], plans: [], council: {}, memory: emptyMemory(), log: [], stats: { goalsDone: 0, goalsFailed: 0 },
    nextReview: state.day + ((k.id * 7) % Math.max(1, ad.reviewDays)), goalDay: state.day, sig: null, shock: 'first thought', work: { last: 0, total: 0 } };
  return k.mind;
}

/** Cheap daily signature: a change means a shock (goal review at once). */
function shockCheck(state, k, mind) {
  const wars = warsOf(state, k.id);
  const sig = `${k.rulerId}|${wars.map((w) => w.id).join(',')}|${k.res.gold < 0 ? 1 : 0}|${k.capital}|${k.provinces.length > 0 ? 1 : 0}|${(k.famine || 0) > 0 ? 1 : 0}`;
  if (mind.sig != null && sig !== mind.sig) {
    const [r0, w0] = mind.sig.split('|');
    mind.shock = mind.shock || (String(k.rulerId) !== r0 ? 'new ruler' : wars.map((w) => w.id).join(',') !== w0 ? 'war' : k.res.gold < 0 ? 'debt' : 'capital or famine');
  }
  mind.sig = sig;
  if (mind.atWar && !wars.length) mind.peaceSince = state.day; // a war just ended: the realm needs years to recover
  mind.atWar = wars.length > 0;
  return wars;
}

/** Daily for one realm: shocks and execution. */
export function aiTick(state, k, rng) {
  if (!k.alive || !aiControlled(k)) return;
  const mind = ensureMind(state, k);
  const ad = state.diffParams || diffParams(state);
  shockCheck(state, k, mind);
  if (mind.atWar && (state.day + k.id) % 3 === 0 && mind.sit) campaign(state, k, mind, ad, rng);
  if (mind.atWar && (state.day + k.id) % 15 === 0 && mind.sit) peace(state, k, mind, ad, rng);
  if ((state.day + k.id) % 10 === 0) organiseArmies(state, k, mind, ad, rng);
  if (!mind.atWar && (state.day + k.id) % 5 === 0) defendHome(state, k);
  transportTick(state, k);
}

/** Daily for the world: every realm's execution, then due reviews up to the work cap (shocks first, then by id). */
export function aiDay(state, rng) {
  const ad = state.diffParams || diffParams(state);
  const due = [];
  let alive = 0;
  for (const k of state.kingdoms) {
    if (!k.alive) continue; alive++;
    if (!aiControlled(k)) continue;
    aiTick(state, k, rng);
    const m = k.mind; if (m && (m.shock || m.nextReview <= state.day)) due.push(k);
  }
  const cap = Math.max(TIME_BUDGET.reviewsPerDayMin, Math.ceil(alive * TIME_BUDGET.reviewsSpread / Math.max(1, ad.reviewDays)));
  due.sort((a, b) => (b.mind.shock ? 1 : 0) - (a.mind.shock ? 1 : 0) || a.mind.nextReview - b.mind.nextReview || a.id - b.id);
  const st = state.stats || (state.stats = { yearly: [] });
  st.aiReviews = (st.aiReviews || 0) + Math.min(cap, due.length);
  st.aiDeferred = (st.aiDeferred || 0) + Math.max(0, due.length - cap);
  for (const k of due.slice(0, cap)) review(state, k, ad, rng);
}

/** The monthly thinking of one realm. */
export function review(state, k, ad = diffParams(state), rng = null) {
  const mind = ensureMind(state, k);
  const shock = mind.shock; mind.shock = null;
  if (refreshPersonality(state, k, mind) && mind.rulerId != null && mind.goals.length) decide(state, k, mind, 'ruler', 'A new ruler weighs the realm\'s aims.', `${k.personality} temperament.`, { quiet: true });
  appointCouncil(state, k, mind);
  const s = situation(state, k, mind, ad);
  mind.sit = s;
  memoryMonthly(state, k);
  // goals: met or lost ones go; review every 12-24 months, at a shock, or when a war started or ended
  for (const g of mind.goals.slice()) {
    const st = goalStatus(state, k, g, s);
    if (st === true) { if (g.type !== 'war') { mind.stats.goalsDone++; tally(mind, g.type, 0); decide(state, k, mind, 'goal', `Goal achieved: ${goalName(g)}.`, g.reason, { quiet: g.type === 'prosper' || g.type === 'learning', goal: g }); } mind.goals = mind.goals.filter((x) => x !== g); }
    else if (st === 'drop') { mind.stats.goalsFailed++; tally(mind, g.type, 1); mind.goals = mind.goals.filter((x) => x !== g); }
  }
  const warsNow = s.wars.map((w) => w.id).sort().join(','), warsGoal = mind.goals.filter((g) => g.type === 'war').map((g) => g.target).sort().join(',');
  if (shock || state.day >= mind.goalDay || mind.goals.length < MIND.minGoals || warsNow !== warsGoal) {
    const before = mind.goals.map((g) => g.type + ':' + g.target).join();
    const old = mind.goals;
    mind.goals = chooseGoals(state, k, mind, s, ad, rng);
    for (const g of old) if (g.type !== 'war' && !mind.plans.some((p) => p.stage === 'war' && p.goal === g.type && p.target === g.target) && !mind.goals.some((x) => x.type === g.type && x.target === g.target)) { mind.stats.goalsDropped = (mind.stats.goalsDropped || 0) + 1; tally(mind, g.type, 2); } // set aside unmet
    const months = MIND.goalMonths[0] + Math.round((noise(state, 'goalday', k.id, 0, 30) + 1) / 2 * (MIND.goalMonths[1] - MIND.goalMonths[0]));
    mind.goalDay = state.day + months * 30;
    const after = mind.goals.map((g) => g.type + ':' + g.target).join();
    if (after !== before) decide(state, k, mind, 'ruler', `New aims: ${mind.goals.map(goalName).join(', ')}.`, (shock ? `${shock[0].toUpperCase()}${shock.slice(1)}. ` : '') + (mind.goals[0]?.reason || ''), { quiet: !shock && state.day > DAYS_PER_YEAR && mind.goals.every((g) => ['prosper', 'learning', 'order'].includes(g.type)) });
  }
  mind.armyNeed = 0;
  syncPlans(state, k, mind, ad);
  setBudget(state, k, mind);
  reviewPlans(state, k, mind, s, ad, rng);
  let work = 0;
  for (const m of MINISTER_IDS) work += ministerActs(state, k, mind, m, ad, rng);
  governorsAI(state, k);
  // the treasurer's ceiling is a rule, not a choice: war taxes end with the war (one step per review)
  if (k.taxLevel > taxCeiling(k, mind)) { k.taxLevel--; decide(state, k, mind, 'treasurer', `Set taxes to ${TAX_LEVELS[k.taxLevel].name}.`, 'The emergency that justified higher taxes is over.'); }
  // ...and so is relief when provinces near revolt (not below Low, not while in debt)
  else if (k.taxLevel > 1 && k.res.gold > 0 && (s.hot > 0 || (k.stats?.happiness ?? 60) < 40)) { k.taxLevel--; decide(state, k, mind, 'treasurer', `Set taxes to ${TAX_LEVELS[k.taxLevel].name}.`, s.hot ? `${s.hot} provinces are close to revolt.` : 'The people are unhappy.'); }
  // tax relief for rebellious provinces (and back when calm)
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    if (p.unrest > 60 && p.taxOverride == null) p.taxOverride = 0;
    else if (p.unrest < 10 && p.taxOverride === 0 && p.happiness > 60) p.taxOverride = null;
  }
  mind.work = { last: work, total: (mind.work?.total || 0) + work };
  mind.nextReview = state.day + ad.reviewDays;
  mind.lastReview = state.day;
}

const MAX_ACTS = { treasurer: 3, steward: 5, marshal: 3, chancellor: 3, spymaster: 3, priest: 3 };
/** One minister: score every registered action of his, then take the best value per gold while his pool allows. */
function ministerActs(state, k, mind, minister, ad, rng) {
  const W = valueWeights(mind);
  const err = ministerErr(state, mind, minister, ad);
  const cands = [];
  let work = 0;
  for (const spec of registeredActions()) {
    if (spec.minister !== minister) continue;
    const cd = mind.cool?.[spec.id]; if (cd && state.day < cd) continue;
    let targets; try { targets = spec.targets(state, k, mind) || []; } catch (e) { throw new Error(`AI action ${spec.id} targets: ${e.message}`); }
    for (const t of targets) {
      work++;
      const jitter = noise(state, 'act:' + spec.id, k.id, typeof t === 'number' ? t : String(t), 30);
      const r = scoreAction(state, k, mind, spec, t, W, err, jitter);
      if (r && r.score > (spec.minScore ?? 0)) cands.push(r);
    }
  }
  // a spec that picks one best target (research: one project per track) keeps only that, ranked by its own measure
  const best = {};
  for (const r of cands) if (r.spec.picksBest) { const key = r.spec.rankBy === 'score' ? 'score' : 'ratio'; const b = best[r.spec.id]; if (!b || r[key] > b[key]) best[r.spec.id] = r; }
  for (let i = cands.length - 1; i >= 0; i--) if (cands[i].spec.picksBest && best[cands[i].spec.id] !== cands[i]) cands.splice(i, 1);
  cands.sort((a, b) => (b.spec.rule ? 1 : 0) - (a.spec.rule ? 1 : 0) || b.ratio - a.ratio || (a.spec.id < b.spec.id ? -1 : a.spec.id > b.spec.id ? 1 : 0));
  const done = {}; let acts = 0;
  for (const r of cands) {
    if (acts >= MAX_ACTS[minister]) break;
    const id = r.spec.id; if ((done[id] || 0) >= (r.spec.maxPerReview || 1)) continue;
    const c = r.spec.can(state, k, r.t); if (!c?.ok) continue; // something earlier changed the picture
    const gold = r.cost?.gold || 0;
    if (id !== 'recruit' && !r.spec.rule && gold > 0 && !spend(mind, minister, gold, r.score >= BUDGET.councilScore)) continue;
    const res = r.spec.do(state, k, r.t, c, rng);
    if (!res?.ok) continue;
    if (id === 'recruit' && res.gold) spend(mind, 'marshal', res.gold);
    done[id] = (done[id] || 0) + 1; acts++;
    if (r.spec.cooldownDays) (mind.cool || (mind.cool = {}))[id] = state.day + r.spec.cooldownDays;
    const alts = state._dev ? cands.filter((x) => x !== r).slice(0, 3).map((x) => [x.spec.id, x.t, Math.round(x.score * 100) / 100]) : null;
    const quiet = ['recruit', 'hurry_build', 'spy_network', 'recruit_spy'].includes(id) || id.startsWith('research_') || (id.startsWith('build_') && r.score < 2);
    decide(state, k, mind, minister, r.spec.explain ? r.spec.explain(state, k, r.t, c) : r.spec.label, `Worth ${r.gain.toFixed(1)} vs cost ${r.costM.toFixed(1)} months of income.`, { score: r.score, alts, quiet });
  }
  return work;
}
