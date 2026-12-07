import { aiUse } from '../dev/usage.js';
// Culture (1.2): province culture, accepted cultures, assimilation and geography-based placement.
// Numbers in src/data/cultures.js (CULTURE_RULES). Group bonuses are applied as kingdom modifiers.
import { CULTURES, CULTURE_GROUPS, CULTURE_RULES as R, groupOf, LEGACY_CULTURE } from '../data/cultures.js';
import { chronicle } from '../events/history.js';

export const cultureName = (c) => CULTURES[c]?.name || c;
/** Cultures a realm treats as its own: its primary culture plus accepted ones. */
export function isAccepted(k, c) { return !!k && (c === k.culture || (k.acceptedCultures || []).includes(c)); }
export function acceptedSlots(state, k) { const cap = state.provinces[k.capital]; return R.acceptedBase + Math.floor((cap?.buildings?.palace || 0) * R.acceptedPerPalace); }
export function canAcceptCulture(state, k, c) {
  if (!CULTURES[c]) return { ok: false, reason: 'Unknown culture.' };
  if (isAccepted(k, c)) return { ok: false, reason: 'Already accepted.' };
  if ((k.acceptedCultures || []).length >= acceptedSlots(state, k)) return { ok: false, reason: `All ${acceptedSlots(state, k)} accepted-culture slots are used (1 + 1 per 3 Palace levels).` };
  if (!k.provinces.some((pid) => state.provinces[pid].culture === c)) return { ok: false, reason: 'None of your provinces has this culture.' };
  return { ok: true };
}
export function acceptCulture(state, k, c) {
  const r = canAcceptCulture(state, k, c); if (!r.ok) return r;
  (k.acceptedCultures = k.acceptedCultures || []).push(c); k.modsDirty = true;
  return { ok: true };
}
export function revokeCulture(state, k, c) { k.acceptedCultures = (k.acceptedCultures || []).filter((x) => x !== c); return { ok: true }; }
/** Province penalty factors when its culture is foreign to the owner (and not accepted). */
export function foreignCulture(state, p) { const k = p.owner != null ? state.kingdoms[p.owner] : null; return !!k && !!p.culture && !isAccepted(k, p.culture); }
/** Yearly assimilation rate toward the owner's culture. */
export function assimilationRate(state, p, k) {
  if (!k || !p.culture || p.culture === k.culture) return 0;
  let r = R.assimilationPerYear * (groupOf(p.culture) === groupOf(k.culture) ? R.sameGroupMult : 1);
  r *= 1 + (p.buildings.temple || 0) * R.templeMult + (p.buildings.town_hall || 0) * R.townHallMult + (p.nobles > 0 && p.pop > 0 && p.nobles / p.pop >= 0.03 ? R.nobleMult : 0);
  return r;
}
/** Monthly: provinces drift toward their owner's culture; when progress reaches 100% the culture changes. */
export function cultureMonthly(state) {
  for (const p of state.provinces) {
    const k = p.owner != null ? state.kingdoms[p.owner] : null;
    if (!k || p.culture === k.culture) { p.assim = 0; continue; }
    if (p.assimTo !== k.culture) { p.assimTo = k.culture; p.assim = 0; } // a new owner starts over
    p.assim = (p.assim || 0) + assimilationRate(state, p, k) / 12;
    if (p.assim >= 1) {
      const old = p.culture; p.culture = k.culture; p.assim = 0;
      chronicle(state, 'culture', `The people of ${p.name} now count themselves ${cultureName(k.culture)} (were ${cultureName(old)}).`, [k.id], 0);
    }
  }
}
/** Relations flavour (approved): same group +5, opposite groups -5, otherwise 0. */
export function cultureOpinion(ka, kb) {
  if (!ka?.culture || !kb?.culture) return 0;
  const a = groupOf(ka.culture), b = groupOf(kb.culture);
  if (a === b) return R.relationsSameGroup;
  return R.opposite[a] === b ? R.relationsOpposite : 0;
}
/** AI: accept the largest foreign culture by population when a slot is free (checked yearly). */
export function aiAcceptCultures(state, k) {
  if ((k.acceptedCultures || []).length >= acceptedSlots(state, k)) return;
  const pop = {}; for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.culture && !isAccepted(k, p.culture)) pop[p.culture] = (pop[p.culture] || 0) + p.pop; }
  const best = Object.entries(pop).sort((a, b) => b[1] - a[1])[0];
  if (best && best[1] > 3000 && acceptCulture(state, k, best[0]).ok) aiUse(state, k, 'culture_accepted');
}

// ---------------------------------------------------------------- world generation
/**
 * Geography first (approved): Northern in the cold north, Southern in the hot or desert south, Highland in hills and
 * mountains, Maritime on coasts and islands, Imperial on the central plains. A smoothing pass makes regions coherent.
 * Then each province gets a named culture of its group by position.
 */
export function placeCultures(provinces, W, H) {
  const raw = (p) => {
    if (p.climate === 'arctic' || p.climate === 'cold') return 'northern';
    if (p.climate === 'hot' || (p.climate === 'warm' && (p.terrain === 'desert' || p.terrain === 'steppe'))) return 'southern';
    if (p.terrain === 'hills' || p.terrain === 'mountains') return 'highland';
    if (p.island || p.coastal) return 'maritime';
    return 'imperial';
  };
  let g = provinces.map(raw);
  for (let it = 0; it < 2; it++) { // majority filter over land neighbours, keeping climate-bound groups where the climate is decisive
    g = provinces.map((p, i) => {
      if (g[i] === 'northern' || (g[i] === 'southern' && p.climate === 'hot')) return g[i];
      const c = {}; c[g[i]] = 1.5; for (const n of p.neighbors || []) if (!n.sea && provinces[n.id]) c[g[n.id]] = (c[g[n.id]] || 0) + 1;
      return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
    });
  }
  return provinces.map((p, i) => named(g[i], p, W, H));
}
function named(group, p, W, H) {
  const nx = p.cx / W, ny = p.cy / H;
  switch (group) {
    case 'imperial': return nx < 0.5 ? 'aldmeric' : 'velikan';
    case 'highland': return nx < 0.5 ? 'cairnish' : 'gorvan';
    case 'maritime': return ny < 0.45 ? 'skerrish' : ny > 0.62 ? 'corsani' : 'tidewater';
    case 'northern': return nx < 0.5 ? 'nordmark' : 'taigan';
    default: return p.terrain === 'desert' || p.terrain === 'steppe' ? 'qaradi' : 'solari';
  }
}
/** Save migration: old name-set cultures become the named culture of their region. */
export function migrateCulture(c) { return CULTURES[c] ? c : LEGACY_CULTURE[c] || 'aldmeric'; }
export { CULTURE_GROUPS, groupOf };
