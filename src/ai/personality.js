// 1.4.6 Reckoner: personality from the ruler (design section 10). Six weights from the ruler's traits plus a small
// realm tradition; they change only the ruler's tastes and nerve: glory on land, weight of gold, horizon, risk limits.
import { PERSONALITY_KEYS, WEIGHT_RANGE, TRAIT_WEIGHTS, TRADITION, ARCHETYPE_SIGNATURE, HORIZON, PERSONALITY_EFFECT } from '../data/ai.js';
import { clamp } from '../core/util.js';

export function weightsFor(state, k) {
  const w = {}; for (const key of PERSONALITY_KEYS) w[key] = 1;
  const ruler = k.rulerId != null ? state.chars[k.rulerId] : null;
  for (const t of ruler?.traits || []) for (const key in TRAIT_WEIGHTS[t] || {}) w[key] += TRAIT_WEIGHTS[t][key];
  const trad = TRADITION[k.tradition || k.personality] || {};
  for (const key in trad) w[key] += trad[key];
  for (const key of PERSONALITY_KEYS) w[key] = Math.round(clamp(w[key], WEIGHT_RANGE[0], WEIGHT_RANGE[1]) * 100) / 100;
  return w;
}
/** The archetype whose signature best matches the weights (ties: tradition, then fixed order). */
export function labelFor(w, tradition) {
  let best = tradition || 'diplomat', bv = -Infinity;
  for (const a in ARCHETYPE_SIGNATURE) {
    let v = 0; for (const key in ARCHETYPE_SIGNATURE[a]) v += ARCHETYPE_SIGNATURE[a][key] * (w[key] - 1);
    if (a === tradition) v += 0.05;
    if (v > bv + 1e-9) { bv = v; best = a; }
  }
  return best;
}
/** Recompute when the ruler changed. Returns true if it changed. */
export function refreshPersonality(state, k, mind) {
  if (mind.rulerId === k.rulerId && mind.pers) return false;
  if (!k.tradition) k.tradition = k.personality || 'diplomat';
  mind.pers = weightsFor(state, k);
  mind.rulerId = k.rulerId;
  const label = labelFor(mind.pers, k.tradition);
  if (label !== k.personality) k.personality = label;
  return true;
}
const lerp = (a, b, t) => a + (b - a) * t;
const t01 = (w) => (clamp(w, WEIGHT_RANGE[0], WEIGHT_RANGE[1]) - WEIGHT_RANGE[0]) / (WEIGHT_RANGE[1] - WEIGHT_RANGE[0]);
/** Horizon in months: 36 (impatient) .. 60 (patience 1) .. 84 (patient). */
export function horizonOf(pers) {
  const p = pers?.patience ?? 1;
  return Math.round(p <= 1 ? lerp(HORIZON.min, HORIZON.base, (p - WEIGHT_RANGE[0]) / (1 - WEIGHT_RANGE[0])) : lerp(HORIZON.base, HORIZON.max, (p - 1) / (WEIGHT_RANGE[1] - 1)));
}
/** Glory: land worth more than its money (0..+50% with aggression, on top of the glory knob). */
export const gloryOf = (pers, knobs) => Math.max(0, knobs.glory + PERSONALITY_EFFECT.glory.aggression * ((pers?.aggression ?? 1) - 1));
/** Weight of gold: greedy rulers count income a little more. */
export const greedOf = (pers) => 1 + PERSONALITY_EFFECT.wealth.greed * clamp((pers?.greed ?? 1) - 1, -1, 1);
/** Home Front revolt limit: 2% (craven) .. 10% (reckless); the knob is the value at risk appetite 1. */
export function revoltLimitOf(pers, knobs) {
  const [lo, hi] = PERSONALITY_EFFECT.revolt; const r = pers?.risk ?? 1;
  return r <= 1 ? lerp(lo, knobs.revoltLimit, (r - WEIGHT_RANGE[0]) / (1 - WEIGHT_RANGE[0])) : lerp(knobs.revoltLimit, hi, (r - 1) / (WEIGHT_RANGE[1] - 1));
}
/** Minimum war odds: 65% (craven) .. knob .. 40% (reckless). */
export function minOddsOf(pers, knobs) {
  const [hi, lo] = PERSONALITY_EFFECT.odds; const r = pers?.risk ?? 1;
  return r <= 1 ? lerp(hi, knobs.minOdds, (r - WEIGHT_RANGE[0]) / (1 - WEIGHT_RANGE[0])) : lerp(knobs.minOdds, lo, (r - 1) / (WEIGHT_RANGE[1] - 1));
}
/** Price multiplier for honour and piety tastes. */
export const tasteOf = (w) => clamp(0.5 + 0.75 * ((w ?? 1) - 0.4), 0.5, 2);
void t01;
