import { DAYS_PER_YEAR } from '../core/util.js';
// Monthly economic and social events (patch 1.1): Arsenal powder explosions, restless nobles in a long peace.
import { ARSENAL } from '../data/units.js';
import { chronicle, notify } from '../events/history.js';

const lv = (p, b) => p.buildings?.[b] || 0;
export const PEACE = { restlessAfterYears: 8, maxPenalty: 10 };

export function economyMonthly(state, rng) {
  for (const k of state.kingdoms) {
    if (!k.alive) continue;
    // long peace: track the last day the realm was at war (restless nobles, see happinessBreakdown)
    if (state.wars.some((w) => w.active && (w.att.includes(k.id) || w.def.includes(k.id)))) k.lastWarDay = state.day;
    if (k.lastWarDay == null) k.lastWarDay = state.day;
    // Arsenal explosions: ~0.5% a month per level, halved by a Fortress in the province
    for (const pid of k.provinces) {
      const p = state.provinces[pid]; const L = lv(p, 'arsenal'); if (!L) continue;
      const chance = ARSENAL.explodeChance * L * (lv(p, 'fortress') ? 0.5 : 1);
      if (!rng.chance(chance)) continue;
      p.buildings.arsenal = L - 1; if (!p.buildings.arsenal) delete p.buildings.arsenal;
      const dead = Math.round(Math.min(p.pop * 0.02, 150 + 60 * L));
      p.pop = Math.max(50, p.pop - dead);
      if (p.nobles > p.pop) p.nobles = p.pop;
      p.happiness = Math.max(0, p.happiness - 5);
      const msg = `The powder magazine of the Arsenal in ${p.name} exploded: ${dead} people died and the Arsenal fell to level ${L - 1}.`;
      if (k.isPlayer) notify(state, msg, 'bad', 'construction', { pid });
      chronicle(state, 'disaster', msg, [k.id], 1);
    }
  }
}
/** Happiness malus from a long peace: idle nobles and veterans grow restless (approved fix plan). */
export function restlessness(state, k) {
  const years = (state.day - (k.lastWarDay ?? state.day)) / DAYS_PER_YEAR;
  return Math.min(PEACE.maxPenalty, Math.max(0, years - PEACE.restlessAfterYears) * 1.5);
}
