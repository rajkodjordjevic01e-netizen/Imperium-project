// 1.4.6 Reckoner: explainability. Every decision is logged with its worth in crowns; the realm's current plan can be
// read on the diplomacy screen when the viewer has the intelligence for it, and in developer mode.
import { MIND } from '../data/ai.js';
import { activity } from '../events/history.js';
import { devLog } from '../dev/log.js';
import { knowsGoals } from './perception.js';

export const PLAN_NAMES = { develop: 'Develop the realm', conquest: 'Conquer', prepare: 'Prepare a war on', war: 'Win the war', coalition: 'Contain', freedom: 'Break free from', defend: 'Defend the realm' };
export function planLabel(state, plan) {
  if (!plan) return PLAN_NAMES.develop;
  const T = plan.target != null ? state.kingdoms[plan.target] : null;
  const n = PLAN_NAMES[plan.type] || plan.type;
  return T ? `${n} ${T.short || T.name}` : n;
}
/** Log a decision on the mind (last 30) and in the realm's activity. `worth` in crowns, when there is one. */
export function decide(state, k, mind, area, text, why = '', extra = null) {
  const entry = { d: state.day, m: area, t: text, w: why, g: planLabel(state, mind.plan) };
  if (extra?.worth != null) entry.s = Math.round(extra.worth);
  (mind.log || (mind.log = [])).push(entry);
  if (mind.log.length > MIND.logSize) mind.log.splice(0, mind.log.length - MIND.logSize);
  if (!extra?.quiet) activity(state, k.id, text, why);
  else if (state._dev) devLog(state, { k: k.id, kind: area, choice: text, why, alternatives: extra?.alts });
}
/** One line for the diplomacy screen; "Unknown intentions" without an ally, a spy network level 2+ or a marriage. */
export function describeGoals(state, viewer, k) {
  if (!k?.mind) return k?.isPlayer ? [] : ['Unknown intentions'];
  if (!knowsGoals(state, viewer, k.id)) return ['Unknown intentions'];
  const p = k.mind.plan;
  return [`${planLabel(state, p)}${p?.why ? ': ' + p.why : ''}`];
}
/** Developer-mode summary of a realm's mind. */
export function mindSummary(state, k) {
  const m = k.mind; if (!m) return null;
  return {
    personality: { label: k.personality, tradition: k.tradition, weights: m.pers },
    plan: m.plan ? { ...m.plan, label: planLabel(state, m.plan) } : null,
    candidates: m.candidates || [], knobs: m.knobs, horizon: m.horizon,
    money: { goldPrice: m.goldPrice, rho: m.rho, warChest: m.warChest, armyTarget: m.armyTarget, lastSpend: m.lastSpend },
    homeFront: m.home, stats: m.stats, log: (m.log || []).slice(-30),
  };
}
