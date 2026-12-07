// Free garrisons (patch 1.1, Rajko): every level of a training building (Barracks, Archery Range, Stables,
// Siege Workshop) keeps 150 men of the best unit that building can train in its province, at no upkeep.
// They refill by 10% of the allotment each month when lost. Anything else in a garrison is paid as usual.
// Siege workshops provide engines worth 150 men of population (e.g. a few rams), not 150 machines.
import { UNITS, UNIT_IDS, trainBuildingOf } from '../data/units.js';
import { levelScale } from '../data/buildings.js';

export const FREE_PER_LEVEL = 150;
const lv = (p, b) => p.buildings?.[b] || 0;
function bestFor(k, p, bld) {
  let best = null;
  for (const u of UNIT_IDS) {
    const d = UNITS[u]; if (d.noRecruit || trainBuildingOf(u) !== bld) continue;
    if (Object.entries(d.req?.b || {}).some(([b, L]) => lv(p, b) < L)) continue;
    if (Object.entries(d.req?.t || {}).some(([t, L]) => (k?.techs?.[t] || 0) < L)) continue;
    if (!best || d.tier > UNITS[best].tier || (d.tier === UNITS[best].tier && d.att + d.def > UNITS[best].att + UNITS[best].def)) best = u;
  }
  return best;
}
/** { unitType: count } a province's buildings provide for free. */
export function freeGarrisonOf(k, p) {
  const out = {};
  for (const bld of ['barracks', 'archery_range', 'stables', 'siege_workshop', 'arsenal']) {
    const L = lv(p, bld) * levelScale(bld); if (!L) continue; // effect levels: 300 per Barracks level since the level cap
    const u = bld === 'arsenal' ? 'handgunner' : bestFor(k, p, bld); if (!u) continue;
    const n = bld === 'siege_workshop' ? Math.floor(FREE_PER_LEVEL * L / Math.max(1, UNITS[u].pop)) : FREE_PER_LEVEL * L;
    out[u] = (out[u] || 0) + n;
  }
  return out;
}
/** The part of a garrison that costs upkeep. */
export function paidGarrison(k, p) {
  const free = freeGarrisonOf(k, p), out = {};
  for (const t in p.garrison) { const n = (p.garrison[t] || 0) - (free[t] || 0); if (n > 0) out[t] = n; }
  return out;
}
/** Monthly refill (full = fill completely, used at game start and when migrating old saves). */
export function refillFreeGarrisons(state, full = false) {
  for (const p of state.provinces) {
    if (p.owner === null || p.controller !== p.owner || p.siege) continue;
    const k = state.kingdoms[p.owner]; const free = freeGarrisonOf(k, p);
    for (const t in free) {
      const have = p.garrison[t] || 0; if (have >= free[t]) continue;
      p.garrison[t] = have + (full ? free[t] - have : Math.min(free[t] - have, Math.ceil(free[t] * 0.1)));
    }
  }
}
