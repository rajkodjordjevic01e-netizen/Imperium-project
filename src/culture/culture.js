import { aiUse } from '../dev/usage.js';
// Culture (1.2): province culture, accepted cultures, assimilation and geography-based placement.
// Numbers in src/data/cultures.js (CULTURE_RULES). Group bonuses are applied as kingdom modifiers.
import { CULTURES, CULTURE_GROUPS, CULTURE_RULES as R, groupOf, LEGACY_CULTURE, cultureTitle, rankBySize } from '../data/cultures.js';
import { chronicle } from '../events/history.js';

export const cultureName = (c) => CULTURES[c]?.name || CULTURES[LEGACY_CULTURE[c]]?.name || c;
/** 1.4.2 mixed populations: a province holds culture shares summing to 1 (p.cultures); p.culture is the largest. */
export const sharesOf = (p) => (p.cultures && Object.keys(p.cultures).length ? p.cultures : p.culture ? { [p.culture]: 1 } : {});
/** Share of a province's people whose culture the owner has not accepted (0-1). */
export function foreignShare(state, p) {
  const k = p.owner != null ? state.kingdoms[p.owner] : null; if (!k) return 0;
  let f = 0; for (const [c, v] of Object.entries(sharesOf(p))) if (!isAccepted(k, c)) f += v;
  return f;
}
/** Share of the owner's own primary culture (0-1). */
export const ownShare = (p, k) => (k ? sharesOf(p)[k.culture] || 0 : 0);
/** The ruler's title: by culture and realm size. */
export function rulerTitle(state, k) { return cultureTitle(k.culture, k.rank ?? rankBySize(k.culture, k.provinces?.length || 0)); }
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
/** True when most of the province's people have a culture the owner has not accepted. */
export function foreignCulture(state, p) { return foreignShare(state, p) > 0.5; }
/** Yearly assimilation rate (share of the province's people) for one culture toward the owner's culture. */
export function assimilationRate(state, p, k, from = p.culture) {
  if (!k || !from || from === k.culture) return 0;
  let r = R.assimilationPerYear * (groupOf(from) === groupOf(k.culture) ? R.sameGroupMult : 1);
  r *= 1 + (p.buildings.temple || 0) * R.templeMult + (p.buildings.town_hall || 0) * R.townHallMult + (p.nobles > 0 && p.pop > 0 && p.nobles / p.pop >= 0.03 ? R.nobleMult : 0);
  return r;
}
/** Monthly: a small part of each foreign share adopts the owner's culture (1.4.2: extremely slow, approved
 *  0.25% of the people a year, 0.5% within the same group). Shares under 0.5% fold into the owner's culture. */
export function cultureMonthly(state) {
  for (const p of state.provinces) {
    const k = p.owner != null ? state.kingdoms[p.owner] : null;
    if (!p.cultures) p.cultures = p.culture ? { [p.culture]: 1 } : {};
    if (!k || !k.culture) continue;
    const sh = p.cultures; let moved = 0;
    for (const c of Object.keys(sh)) {
      if (c === k.culture) continue;
      const m = Math.min(sh[c], assimilationRate(state, p, k, c) / 12);
      sh[c] -= m; moved += m;
      if (sh[c] < R.minShare) { moved += sh[c]; delete sh[c]; }
    }
    if (moved > 0) sh[k.culture] = (sh[k.culture] || 0) + moved;
    p.assim = sh[k.culture] || 0; // the owner's share, shown as assimilation progress
    const top = Object.entries(sh).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
    if (top && top !== p.culture) {
      const old = p.culture; p.culture = top;
      chronicle(state, 'culture', `Most people of ${p.name} now count themselves ${cultureName(top)} (were mostly ${cultureName(old)}).`, [k.id], 0);
    }
  }
}
/** Realm population by culture (from province shares). */
export function realmCultures(state, k) {
  const out = {}; for (const pid of k.provinces) { const p = state.provinces[pid]; for (const [c, v] of Object.entries(sharesOf(p))) out[c] = (out[c] || 0) + v * p.pop; }
  return out;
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
    // 1.4.2 Drevan: the cool, forested river plains and hills between the heartland and the north
    if (p.climate === 'temperate' && (p.temp ?? 0.5) < R.drevanTempMax && !p.island && (p.terrain === 'forest' || p.terrain === 'hills' || p.river)) return 'drevan';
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
    case 'imperial': return nx < 0.5 ? 'aurelian' : 'vasilean';
    case 'highland': return nx < 0.5 ? 'eadmark' : 'dunvaric';
    case 'maritime': return ny < 0.45 ? 'skerrish' : ny > 0.62 ? 'corsani' : 'serenese';
    case 'northern': return nx < 0.5 ? 'hrodmark' : 'kalevan';
    case 'drevan': return nx < 0.36 ? 'lechan' : nx < 0.68 ? 'rasan' : 'volodan';
    default: return p.terrain === 'desert' || p.terrain === 'steppe' ? 'farsani' : 'zahiri';
  }
}
/** Save migration: old name-set cultures become the named culture of their region. */
export function migrateCulture(c) { return CULTURES[c] ? c : LEGACY_CULTURE[c] || 'aurelian'; }
export { CULTURE_GROUPS, groupOf };
