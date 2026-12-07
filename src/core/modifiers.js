// Central modifier aggregation. Every kingdom-wide bonus/malus is summed here from techs, government, special
// resources, ruler traits/skills, temporary event modifiers and explicit difficulty bonuses.
// Multiplicative keys are stored as additive fractions (0.1 = +10%); flat keys (adminCap, stability, morale,
// happiness, spyAtt, spyDef, colonies, vassals, acceptance, relations*) are plain numbers.
import { TECHS, techTotal, MOD_CAPS } from '../data/techs.js';
import { GOVERNMENTS, SPECIAL_RESOURCES, DIFFICULTY } from '../data/politics.js';
import { TRAITS } from '../data/characters.js';

const LINEAR_KEYS = new Set(['adminCap', 'colonies', 'vassals', 'spyAtt', 'spyDef', 'fleeThreshold']);
export function computeMods(state, k) {
  const m = Object.create(null);
  const add = (src, mult = 1) => { for (const key in src) m[key] = (m[key] || 0) + src[key] * mult; };
  // research: diminishing returns per level (1.1); all bonuses are summed, then applied to the base once
  // counts (admin capacity, colonies, vassal slots, spy levels) stay linear
  for (const t in k.techs) {
    const lvl = k.techs[t];
    if (!lvl || !TECHS[t]) continue;
    for (const key in TECHS[t].per) m[key] = (m[key] || 0) + TECHS[t].per[key] * (LINEAR_KEYS.has(key) ? lvl : techTotal(lvl));
  }
  const gov = GOVERNMENTS[k.government]; if (gov) add(gov.mods);
  // special resources (non-stacking per type)
  const specials = new Set();
  for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.special && p.controller === k.id) specials.add(p.special); }
  for (const s of specials) add(SPECIAL_RESOURCES[s].mods);
  // ruler
  const ruler = state.chars[k.rulerId];
  if (ruler && ruler.alive) {
    for (const t of ruler.traits) if (TRAITS[t]?.ruler) add(TRAITS[t].ruler);
    m.adminCap = (m.adminCap || 0) + Math.floor(ruler.skills.admin / 5);
    m.relations = (m.relations || 0) + ruler.skills.diplomacy * 0.4;
    m.morale = (m.morale || 0) + Math.floor(ruler.skills.martial / 4);
    m.spyAtt = (m.spyAtt || 0) + Math.floor(ruler.skills.intrigue / 6);
    m.stability = (m.stability || 0) + Math.floor(ruler.skills.admin / 6);
  }
  for (const mod of k.modifiers) add(mod.mods);
  // 1.1 (approved): AI conquerors raise troops more cheaply
  if (!k.isPlayer && k.personality === 'conqueror') m.recruitCost = (m.recruitCost || 0) - 0.15;
  if (!k.isPlayer) {
    const d = DIFFICULTY[state.settings.difficulty] || DIFFICULTY.normal;
    const b = state.settings.aiBonus || d.resourceBonus || 0;
    if (b) {
      m.food = (m.food || 0) + b;
      m.wood = (m.wood || 0) + b;
      m.stone = (m.stone || 0) + b;
      m.iron = (m.iron || 0) + b;
      m.tax = (m.tax || 0) + b;
    }
  }
  // gunpowder corps get cheaper to keep with Arsenal levels (handled in unit upkeep); research caps (approved)
  for (const key in MOD_CAPS) if (m[key] != null) m[key] = Math.min(MOD_CAPS[key][1], Math.max(MOD_CAPS[key][0], m[key]));
  if (m.adminCap != null) m.adminCap = Math.round(m.adminCap);
  if (m.morale != null) m.morale = Math.round(m.morale);
  // derived limits
  m.adminCapTotal = 4 + (m.adminCap || 0) + palaceAndHalls(state, k);
  return m;
}
function palaceAndHalls(state, k) {
  let v = 0; for (const pid of k.provinces) { const b = state.provinces[pid].buildings; v += (b.palace || 0) + 0.5 * (b.town_hall || 0); } return Math.floor(v);
}
export const mod = (k, key) => k.mods[key] || 0;
