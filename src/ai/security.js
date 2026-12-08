// 1.4.6 Reckoner: security priced in crowns (design sections 4 and 6). A realm's danger is the expected loss from the
// wars others may bring it over the horizon: for each neighbour or threat, the chance it attacks (its hostility, its
// casus belli on us) times the chance it wins (the bloc odds rule used for every war) times what we would lose.
// Alliances, pacts, armies and forts are all worth the danger they remove.
import { DAYS_PER_YEAR, clamp } from '../core/util.js';
import { opinion } from '../diplomacy/relations.js';
import { threatsOf } from '../diplomacy/actions.js';
import { casusBelli } from '../diplomacy/casusbelli.js';
import { neighborsOf } from '../sim/newgame.js';
import { COALITION } from '../data/diplo.js';
import { powerShare, coalitionThresholds } from '../diplomacy/standing.js';
import { perceivedBloc, perceivedPower } from './perception.js';
import { provinceYield } from './model.js';
import { mayTurnOn } from './memory.js';

/** Chance the stronger side wins, from the ratio of blocs (design section 6.3: odds = 1 / (1 + R^-3)). */
export const odds = (R) => 1 / (1 + Math.pow(Math.max(1e-3, R), -3));

/** Yearly chance that t attacks k: base, hostility, a casus belli in hand; friends almost never. */
export function hazardOf(state, k, t) {
  const T = state.kingdoms[t]; if (!T?.alive) return 0;
  const tk = T.mind ? T : null;
  if (tk && !mayTurnOn(state, T, k.id)) return 0.005;
  const op = opinion(state, t, k.id);
  const cb = casusBelli(state, t, k.id).some((c) => c.type !== 'none' && c.type !== 'subjugation');
  return clamp(0.04 + 0.003 * Math.max(0, -op) + (cb ? 0.08 : 0), 0, 0.5);
}
/** What k loses if t wins a war on it: its two richest provinces on t's border (or the richest two), and the war. */
export function exposure(state, k, t, L) {
  const border = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.stats && p.neighbors.some((n) => state.provinces[n.id].owner === t));
  const list = (border.length ? border : k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.stats)).map((p) => provinceYield(state, k, p)).sort((a, b) => b - a);
  return (list[0] || 0) * L.A * 0.6 + (list[1] || 0) * L.A * 0.6 + L.inc * 2;
}
/**
 * The realm's danger (crowns), as a function of extra defensive power: dangerOf(state, k, L)(extra, without).
 * Cached per call site: the neighbours' blocs are read once.
 */
export function dangerOf(state, k, L) {
  const ids = new Set(neighborsOf(state, k)); for (const t of threatsOf(state, k.id)) ids.add(t);
  const mine = perceivedBloc(state, k.id, k.id);
  const years = L.H / 12;
  const rows = [];
  for (const t of ids) {
    const T = state.kingdoms[t]; if (!T?.alive || t < 0) continue;
    const h = hazardOf(state, k, t); if (h <= 0.006) continue;
    rows.push({ t, bloc: perceivedBloc(state, k.id, t), hz: 1 - Math.pow(1 - h, years), loss: exposure(state, k, t, L) });
  }
  const fn = (extra = 0, without = null, hzMult = null) => {
    let s = 0;
    for (const r of rows) { if (r.t === without) continue; s += r.hz * (hzMult?.[r.t] ?? 1) * odds(r.bloc / Math.max(1, mine + extra)) * r.loss; }
    return s;
  };
  fn.rows = rows; fn.mine = mine;
  return fn;
}
/** Danger with the realm's armies at `power` instead of today's (for the army target). */
export function dangerAtPower(state, k, L, D, power) {
  const now = perceivedPower(state, k.id, k.id);
  return D(power - now);
}
/**
 * Crowns lost to coalition risk for `add` more threat. A coalition needs threat 12 AND a share of world power near the
 * scaled threshold (standing.js coalitionWorthy), so a small realm's threat costs only its relations.
 */
export function threatCost(k, add, L, state = null) {
  if (add <= 0) return 0;
  const t0 = k.threat || 0, t1 = t0 + add;
  const near = Math.max(0, t1 - (COALITION.threat - 6)) - Math.max(0, t0 - (COALITION.threat - 6));
  const share = state ? clamp(powerShare(state, k.id) / Math.max(0.01, coalitionThresholds(state).withThreat), 0, 1) : 1;
  return near * L.inc * 1.5 * share * share + add * L.inc * 0.1;
}
export const yearsSince = (state, day) => (state.day - day) / DAYS_PER_YEAR;
/**
 * What a sworn treaty with t gives up (Rajko's rule forbids turning on sworn friends for the treaty and ten years after):
 * the best conquest of t priced at the last strategy review, or before one, t's two richest border provinces at the
 * chance that we would ever want them (a quarter, plus the ruler's glory).
 */
export function conquestOption(state, k, t, L, glory = 0.15) {
  const seen = k.mind?.prospects?.[t];
  const T = state.kingdoms[t]; if (!T?.alive) return 0;
  const near = new Set(); for (const pid of k.provinces) for (const n of state.provinces[pid].neighbors) near.add(n.id);
  const ys = T.provinces.filter((pid) => near.has(pid) && pid !== T.capital).map((pid) => state.provinces[pid]).filter((p) => p.stats).map((p) => provinceYield(state, k, p)).sort((a, b) => b - a);
  const option = ((ys[0] || 0) + (ys[1] || 0)) * L.A * 0.6 * (0.25 + glory);
  return Math.max(0, seen || 0) * 0.5 + option;
}
