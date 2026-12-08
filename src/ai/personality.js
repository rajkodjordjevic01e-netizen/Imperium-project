// 1.4.5 personality from the ruler (design section 9): six weights from the ruler's traits plus a small realm
// tradition. The strongest pattern is shown with the old archetype names (k.personality stays the label, so every
// system that reads it keeps working). A new ruler means new weights and an immediate goal review.
import { PERSONALITY_KEYS, WEIGHT_RANGE, TRAIT_WEIGHTS, TRADITION, ARCHETYPE_SIGNATURE, VALUE_PERSONALITY } from '../data/ai.js';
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
/** Multiplier of a value from the personality (1 = neutral, never below 0.3). */
export function valueFactor(w, value) {
  let f = 1; const m = VALUE_PERSONALITY[value] || {};
  for (const key in m) f += m[key] * ((w[key] ?? 1) - 1);
  return Math.max(0.3, f);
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
