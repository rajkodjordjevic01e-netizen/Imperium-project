// 1.4.5 Explainability (design section 17): every decision is logged with its minister, goal and score; the realm's
// goals can be read on the diplomacy screen when the viewer has the intelligence for it, and in developer mode.
import { GOALS, MINISTERS, MINISTER_IDS, MIND } from '../data/ai.js';
import { activity } from '../events/history.js';
import { devLog } from '../dev/log.js';
import { knowsGoals } from './perception.js';
import { ministerName, ministerSkill } from './council.js';

const goalLabel = (state, g) => {
  const G = GOALS[g.type]; if (!G) return g.type;
  const X = g.target != null ? (G.target === 'war' ? state.wars.find((w) => w.id === g.target)?.name : state.kingdoms[g.target]?.short) : null;
  return X ? `${G.name}: ${X}` : G.name;
};
/** Log a decision on the mind (last 30) and in the realm's activity, naming the goal it serves. */
export function decide(state, k, mind, minister, text, why = '', extra = null) {
  const goal = extra?.goal ?? mind.goals?.[0];
  const g = goal ? goalLabel(state, goal) : null;
  const entry = { d: state.day, m: minister, t: text, w: why, g };
  if (extra?.score != null) entry.s = Math.round(extra.score * 100) / 100;
  if (extra?.alts) entry.a = extra.alts;
  (mind.log || (mind.log = [])).push(entry);
  if (mind.log.length > MIND.logSize) mind.log.splice(0, mind.log.length - MIND.logSize);
  if (!extra?.quiet) activity(state, k.id, text, g ? `${g}. ${why}`.trim() : why);
  else if (state._dev) devLog(state, { k: k.id, kind: minister, choice: text, why, alternatives: extra?.alts });
}
/** One line per goal for the diplomacy screen; "Unknown intentions" without an ally, spy network level 2+ or marriage. */
export function describeGoals(state, viewer, k) {
  if (!k?.mind?.goals?.length) return k?.isPlayer ? [] : ['Unknown intentions'];
  if (!knowsGoals(state, viewer, k.id)) return ['Unknown intentions'];
  return k.mind.goals.map((g) => `${goalLabel(state, g)}: ${g.reason}`);
}
/** Developer-mode summary of a realm's mind. */
export function mindSummary(state, k) {
  const m = k.mind; if (!m) return null;
  return {
    personality: { label: k.personality, tradition: k.tradition, weights: m.pers },
    goals: (m.goals || []).map((g) => ({ goal: goalLabel(state, g), reason: g.reason, score: g.score, weight: g.weight, since: g.since })),
    plans: (m.plans || []).map((p) => ({ type: p.type, goal: p.goal, target: state.kingdoms[p.target]?.short ?? p.target, step: p.stage === 'war' ? 'war' : p.steps[p.i], steps: p.steps, ratio: p.ratio, misses: p.misses, deadline: p.deadline })),
    council: Object.fromEntries(MINISTER_IDS.map((x) => [MINISTERS[x].name, { name: ministerName(state, m, x) || 'unnamed official', skill: ministerSkill(state, m, x) }])),
    budget: m.budget, memory: { lessons: m.memory?.lessons, promises: m.memory?.promises, lost: Object.keys(m.memory?.lost || {}).length },
    stats: m.stats, log: (m.log || []).slice(-30), workUnits: m.work,
  };
}
