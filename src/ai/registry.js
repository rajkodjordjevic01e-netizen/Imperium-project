// 1.4.5 Action Registry (design section 4). Every game system registers its actions in one format; the council
// scores them against the realm's goals and spends its budget on the best value per gold. A new system adds a file
// src/<system>/ai-actions.js and is used at once, with no change to the brain.
//
// Spec fields: id, system, minister, label,
//   targets(state, k, mind)        -> candidate targets (array; [null] for realm-wide actions)
//   can(state, k, t)               -> { ok, cost?, reason? }   (the existing rule check, unchanged)
//   cost(state, k, t, can)         -> { gold, wood, stone, iron, food, piety, prestige, upkeep (gold/month) }
//   effect(state, k, t, mind, can) -> expected change in the value vector (perm % or one-off points, see data/ai.js)
//   risk(state, k, t, mind)        -> { p: 0..1, loss: value vector } (optional)
//   do(state, k, t, can)           -> { ok }  (the existing action function, unchanged)
//   explain(state, k, t)           -> short reason line
//   maxPerReview (default 1), cooldownDays (default 0), minScore (default 0)
import { VALUES, VALUE_WORTH, BASE_WEIGHTS, GOALS } from '../data/ai.js';
import { valueFactor } from './personality.js';
import { clamp } from '../core/util.js';

const REG = new Map();
export function registerActions(list) { for (const a of list) { if (!a.id || !a.minister || !a.do) throw new Error(`bad AI action ${a.id}`); REG.set(a.id, a); } }
export const registeredActions = () => [...REG.values()];
export const actionSpec = (id) => REG.get(id);

/** Gross gold income per month (never below 30, so tiny realms still compare costs sanely). */
export const monthlyIncome = (k) => Math.max(30, (k.stats?.prod?.gold || 0) * 30 + (k.lastTradeIncome || 0));
/** Monthly recurring gold: army + building upkeep. */
export const monthlyUpkeep = (k) => ((k.stats?.armyUpkeep?.gold || 0) + (k.stats?.maintenance || 0)) * 30; // fleets are in armyUpkeep

/** Value weights of the realm now: background + active goals (each goal's weights x its strength). */
export function valueWeights(mind) {
  const W = {}; for (const v of VALUES) W[v] = BASE_WEIGHTS[v] || 0;
  for (const g of mind.goals || []) { const G = GOALS[g.type]; if (!G) continue; for (const v in G.weights) W[v] += G.weights[v] * (g.weight ?? 1); }
  // a realm near revolt values calm whatever its aims (provinces at 70+ unrest, low stability, unhappy people)
  const s = mind.sit; if (s) W.stability += Math.min(2, (s.hot || 0) * 0.5 + (s.stability < 40 ? (40 - s.stability) / 20 : 0) + (s.happy < 50 ? (50 - s.happy) / 25 : 0));
  return W;
}
/** Price of gold: cheap with 12+ months of upkeep in the treasury, dear under 3 (design section 5). */
export function goldPrice(k) {
  const m = k.res.gold / Math.max(1, monthlyUpkeep(k) + 30);
  if (k.res.gold < 0) return 3;
  if (m >= 12) return 0.6;
  if (m <= 3) return 2 - m * 0.2;
  return 1.4 - (m - 3) * (0.8 / 9);
}
const MAT_BASE = { food: 0.5, wood: 0.7, stone: 0.9, iron: 1.4 };
/** Worth of a cost in months of income. */
export function costMonths(k, c, mind) {
  if (!c) return 0;
  const inc = monthlyIncome(k);
  let g = (c.gold || 0) * goldPrice(k);
  for (const r in MAT_BASE) if (c[r]) {
    const have = k.res[r] || 0, need = c[r];
    const scarce = have < need * 2 ? 2 : have < need * 5 ? 1.3 : 1;
    g += need * (k.rp?.[r] ?? MAT_BASE[r]) * scarce;
  }
  if (c.piety) g += c.piety * 0.3 / Math.max(0.5, (mind?.pers?.piety ?? 1));
  if (c.prestige) g += c.prestige * 3;
  let m = g / inc;
  if (c.upkeep) m += c.upkeep / inc * horizon(mind) * 0.6; // recurring cost over the horizon (discounted)
  if (c.stability) m += c.stability * VALUE_WORTH.once.stability;
  if (c.honour) m += c.honour * 0.08 * (mind?.pers?.honour ?? 1);
  return m;
}
export const horizon = (mind) => VALUE_WORTH.horizonMonths * (mind?.pers?.patience ?? 1);
/** Worth of an effect vector in months of income. */
export function effectMonths(eff, W, mind) {
  if (!eff) return 0;
  let s = 0; const H = horizon(mind);
  for (const v in eff) {
    const x = eff[v]; if (!x) continue;
    const pf = valueFactor(mind.pers || {}, v) * (W[v] || 0);
    if (VALUE_WORTH.perm[v] != null && !(v === 'faith' && eff._faithOnce)) s += x / 100 * H * VALUE_WORTH.perm[v] * pf;
    else s += x * (VALUE_WORTH.once[v] ?? 0.02) * pf;
  }
  return s;
}
/**
 * Score one candidate: gain - cost - risk, in months of income. Returns null when not possible.
 * err: minister's judgment error (deterministic +-err on the gain).
 */
export function scoreAction(state, k, mind, spec, t, W, err, jitter) {
  const c = spec.can(state, k, t); if (!c || !c.ok) return null;
  const cost = spec.cost ? spec.cost(state, k, t, c) : (c.cost || {});
  const eff = spec.effect(state, k, t, mind, c); if (!eff) return null;
  let gain = effectMonths(eff, W, mind) * (1 + jitter * err);
  let risk = 0;
  if (spec.risk) { const r = spec.risk(state, k, t, mind); if (r?.p) risk = r.p * effectMonths(r.loss, W, mind) * (2 - clamp(mind.pers?.risk ?? 1, 0.4, 2)); }
  const cm = costMonths(k, cost, mind);
  const score = gain - cm - risk;
  return { spec, t, c, cost, eff, gain, costM: cm, risk, score, ratio: score / (cm + 0.15) };
}
