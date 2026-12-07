import { subjectMods } from '../diplomacy/subjects.js';
// Central modifier aggregation. Every kingdom-wide bonus/malus is summed here from techs, government, special
// resources, ruler traits/skills, temporary event modifiers and explicit difficulty bonuses.
// Multiplicative keys are stored as additive fractions (0.1 = +10%); flat keys (adminCap, stability, morale,
// happiness, spyAtt, spyDef, colonies, vassals, acceptance, relations*) are plain numbers.
import { nobleMods } from '../nobles/houses.js';
import { CULTURE_GROUPS, groupOf } from '../data/cultures.js';
import { FAITH_IDENTITY, FAITH } from '../data/faiths.js';
import { TECHS, techTotal, MOD_CAPS } from '../data/techs.js';
import { GOVERNMENTS, SPECIAL_RESOURCES, DIFFICULTY } from '../data/politics.js';
import { TRAITS } from '../data/characters.js';

const LINEAR_KEYS = new Set(['adminCap', 'colonies', 'vassals', 'spyAtt', 'spyDef', 'fleeThreshold']);
/** trace (optional, developer mode): array that receives { source, key, value } for every contribution. */
export function computeMods(state, k, trace = null) {
  const m = Object.create(null);
  const put = (source, key, v) => { m[key] = (m[key] || 0) + v; if (trace && v) trace.push({ source, key, value: v }); };
  const add = (src, mult = 1, source = '?') => { for (const key in src) put(source, key, src[key] * mult); };
  // research: diminishing returns per level (1.1); all bonuses are summed, then applied to the base once
  // counts (admin capacity, colonies, vassal slots, spy levels) stay linear
  for (const t in k.techs) {
    const lvl = k.techs[t];
    if (!lvl || !TECHS[t]) continue;
    for (const key in TECHS[t].per) put(`tech ${t} ${lvl}`, key, TECHS[t].per[key] * (LINEAR_KEYS.has(key) ? lvl : techTotal(lvl)));
  }
  const gov = GOVERNMENTS[k.government]; if (gov) add(gov.mods, 1, `government ${k.government}`);
  // special resources (non-stacking per type)
  const specials = new Set();
  for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.special && p.controller === k.id) specials.add(p.special); }
  for (const s of specials) add(SPECIAL_RESOURCES[s].mods, 1, `special ${s}`);
  // ruler
  const ruler = state.chars[k.rulerId];
  if (ruler && ruler.alive) {
    for (const t of ruler.traits) if (TRAITS[t]?.ruler) add(TRAITS[t].ruler, 1, `ruler trait ${t}`);
    put('ruler admin skill', 'adminCap', Math.floor(ruler.skills.admin / 5));
    put('ruler diplomacy skill', 'relations', ruler.skills.diplomacy * 0.4);
    put('ruler martial skill', 'morale', Math.floor(ruler.skills.martial / 4));
    put('ruler intrigue skill', 'spyAtt', Math.floor(ruler.skills.intrigue / 6));
    put('ruler admin skill', 'stability', Math.floor(ruler.skills.admin / 6));
  }
  const cg = CULTURE_GROUPS[groupOf(k.culture)]; if (cg) add(cg.mods, 1, `culture group ${groupOf(k.culture)}`); // 1.2 culture groups
  // 1.2 faith: identity bonuses, holy war (morale, attack), excommunication
  const fid = FAITH_IDENTITY[k.religion] || state.customFaiths?.[k.religion]?.identity; if (fid) add(fid.mods, 1, `faith ${k.religion}`);
  if (state.wars?.some((w) => w.active && w.holy && (w.att.includes(k.id) || w.def.includes(k.id)))) { put('holy war', 'morale', FAITH.holyWarMorale); for (const key of ['infAtt', 'rangedAtt', 'cavAtt']) put('holy war', key, FAITH.holyWarAtt); }
  if ((k.excommunicated || 0) > state.day) put('excommunicated', 'stability', -3);
  if (k.holyOrder) { put('faith bonus (Holy Order)', 'holyOrder', k.holyOrder.att); put('holy sites (Holy Order)', 'holyOrderMorale', k.holyOrder.morale); }
  subjectMods(state, k, put); // 1.4 March vassals, federation common market
  nobleMods(state, k, put); // 1.3 council specialties, legitimacy 80+ tax
  for (const mod of k.modifiers) add(mod.mods, 1, `modifier ${mod.id || mod.name || '?'}`);
  // 1.1 (approved): AI conquerors raise troops more cheaply
  if (!k.isPlayer && k.personality === 'conqueror') put('AI conqueror', 'recruitCost', -0.15);
  if (!k.isPlayer) {
    const d = DIFFICULTY[state.settings.difficulty] || DIFFICULTY.normal;
    const b = state.settings.aiBonus || d.resourceBonus || 0;
    if (b) {
      for (const key of ['food', 'wood', 'stone', 'iron', 'tax']) put('AI difficulty bonus', key, b);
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
