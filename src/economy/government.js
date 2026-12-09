// Government reform rules (moved out of the 1.4.4 AI in 1.4.5; the AI and the realm screen both call these).
import { GOVERNMENTS, GOV_CHANGE } from '../data/politics.js';
import { commonwealthReady } from '../nobles/houses.js';
import { lvl } from './economy.js';
import { DAYS_PER_YEAR } from '../core/util.js';
import { chronicle } from '../events/history.js';

export function govRequirementsMet(state, k, g) {
  if (GOVERNMENTS[g].tribesOnly && !k.tribal) return false; // 1.2: only settled tribes and hordes (roadmap 1.4/1.7)
  const req = GOVERNMENTS[g].req; if (!req) return true;
  for (const t in req.techs || {}) if ((k.techs[t] || 0) < req.techs[t]) return false;
  for (const b in req.buildings || {}) if (lvl(state.provinces[k.capital], b) < req.buildings[b]) return false;
  if (req.loyalHouses && !commonwealthReady(state, k)) return false; // 1.3
  return true;
}
export function canChangeGovernment(state, k, g) {
  if (!GOVERNMENTS[g] || g === k.government) return { ok: false, reason: 'Already in place.' };
  if (!govRequirementsMet(state, k, g)) return { ok: false, reason: 'Requirements not met.' };
  if (state.day - k.govChanged < GOV_CHANGE.cooldownDays) return { ok: false, reason: `Reforms are possible once every ${Math.round(GOV_CHANGE.cooldownDays / DAYS_PER_YEAR)} years.` };
  if (k.res.gold < GOV_CHANGE.cost.gold) return { ok: false, reason: `Requires ${GOV_CHANGE.cost.gold} gold.` };
  return { ok: true, cost: { gold: GOV_CHANGE.cost.gold } };
}
export function changeGovernment(state, k, g) {
  const c = canChangeGovernment(state, k, g); if (!c.ok) return c;
  k.res.gold -= GOV_CHANGE.cost.gold; k.government = g; k.modsDirty = true; k.govChanged = state.day; k.stability = Math.max(0, k.stability - GOV_CHANGE.stabilityHit);
  chronicle(state, 'government', `${k.name} became a ${GOVERNMENTS[g].name}.`, [k.id], 3);
  return { ok: true };
}
