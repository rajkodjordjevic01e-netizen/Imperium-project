import { aiUse } from '../dev/usage.js';
import { DAYS_PER_YEAR, aiControlled } from '../core/util.js';
// Festivals (1.2.1, approved gold sink): spend one month of gross gold income for +10 happiness in every province for a year.
import { chronicle, activity } from '../events/history.js';

export const FESTIVAL = { happiness: 10, days: DAYS_PER_YEAR, minCost: 500 };
/** One month of gross gold income (production and taxes, before upkeep). */
export const festivalCost = (k) => Math.max(FESTIVAL.minCost, Math.round((k.stats?.prod?.gold || 0) * 30));
export const festivalActive = (state, k) => (k.modifiers || []).some((m) => m.id === 'festival' && m.until > state.day);
export function canHoldFestival(state, k) {
  if (festivalActive(state, k)) return { ok: false, reason: 'A festival is already under way (one at a time, lasting a year).' };
  const c = festivalCost(k);
  if (k.res.gold < c) return { ok: false, reason: `Needs ${c} gold (one month of income).`, cost: c };
  return { ok: true, cost: c };
}
export function holdFestival(state, k) {
  const r = canHoldFestival(state, k); if (!r.ok) return r;
  k.res.gold -= r.cost;
  k.modifiers = (k.modifiers || []).filter((m) => m.id !== 'festival');
  k.modifiers.push({ id: 'festival', name: 'Royal festival', mods: { happiness: FESTIVAL.happiness }, until: state.day + FESTIVAL.days });
  k.modsDirty = true;
  chronicle(state, 'festival', `${k.name} proclaimed a year of royal festivals.`, [k.id], 1);
  return r;
}
/** AI: a realm with well over its reserve, or with unhappy subjects and the gold, throws a festival. */
export function aiFestival(state, k, reserve) {
  if (!aiControlled(k) || festivalActive(state, k)) return;
  const c = festivalCost(k), happy = k.stats?.happiness ?? 60;
  if (k.res.gold - c > reserve * 3 || (happy < 55 && k.res.gold - c > reserve)) {
    if (holdFestival(state, k).ok && (aiUse(state, k, 'festival'), true)) activity(state, k.id, 'Proclaimed a year of festivals.', happy < 55 ? 'The people are unhappy.' : 'The treasury is overflowing.');
  }
}
