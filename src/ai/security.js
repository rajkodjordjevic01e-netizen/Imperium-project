// 1.4.6 Reckoner: security priced in crowns (design sections 4 and 6). A realm's danger is the expected loss from the
// wars others may bring it over the horizon: for each neighbour or threat, the chance it attacks (its hostility, its
// casus belli on us) times the chance it wins (the bloc odds rule used for every war) times what we would lose.
// Alliances, pacts, armies and forts are all worth the danger they remove.
import { DAYS_PER_YEAR, clamp } from '../core/util.js';
import { opinion } from '../diplomacy/relations.js';
import { threatsOf } from '../diplomacy/actions.js';
import { casusBelli } from '../diplomacy/casusbelli.js';
import { neighborsOf } from '../sim/newgame.js';
import { COALITION, GREAT_POWER } from '../data/diplo.js';
import { powerShare, coalitionThresholds } from '../diplomacy/standing.js';
import { perceivedBloc, perceivedPower, perceivedFieldBloc } from './perception.js';
import { strength } from '../military/combat.js';
import { provinceYield } from './model.js';
import { mayTurnOn } from './memory.js';

/** Chance the stronger side wins, from the ratio of blocs (design section 6.3: odds = 1 / (1 + R^-3)). */
export const odds = (R) => 1 / (1 + Math.pow(Math.max(1e-3, R), -3));

/**
 * The world's learned base rate of attack: wars of choice declared over the last 5 years per neighbour pair per year,
 * starting from a prior of 4% a year (one year's weight). A quiet world makes alliances worth less, a warlike one more.
 */
export function worldHazard(state) {
  const day = Math.floor(state.day / 30) * 30; // a pure function of the month, so a reloaded game agrees
  const c = state._aiHz; if (c && c.day === day) return c.v;
  const Y = 5, since = day - Y * DAYS_PER_YEAR;
  let wars = 0;
  for (const w of state.wars) if (w.start >= since && w.start < day && w.goal !== 'civil_war' && w.goal !== 'rebellion' && !w.civil && state.kingdoms[w.attLeader] && w.attLeader >= 0) wars++;
  let pairs = 0;
  for (const k of state.kingdoms) if (k.alive && k.id >= 0) pairs += neighborsOf(state, k).length;
  pairs = Math.max(1, pairs / 2);
  const yrs = Math.min(Y, day / DAYS_PER_YEAR);
  const v = clamp((wars + 0.04 * pairs) / (pairs * (yrs + 1)), 0.01, 0.12);
  state._aiHz = { day, v };
  return v;
}
/**
 * Learned calibration of the odds: across all realms, conquest aims met against the odds they were declared on
 * (prior: 4 wars met as foreseen). The war sums multiply their odds by it, so a world where sieges and allies make
 * wars harder than the power sums say teaches every realm to ask for better odds. Cached per month like worldHazard.
 */
export function oddsCalibration(state) {
  const day = Math.floor(state.day / 30) * 30;
  const c = state._aiCal; if (c && c.day === day) return c.v;
  let met = 0, expected = 0;
  for (const k of state.kingdoms) for (const [b, [n, y]] of Object.entries(k.mind?.stats?.calib || {})) { met += y; expected += n * (+b + 0.5) / 10; }
  const v = clamp((met + 4) / (expected + 4), 0.4, 1.1);
  state._aiCal = { day, v };
  return v;
}
/**
 * 1.4.6.6: what wars really cost at home, learned from every AI war that has ended (all realms pool their record, as
 * with the odds): the war weariness each war actually added against what its plan expected. Prior: 4 wars as planned.
 */
export function exhaustionCalibration(state) {
  const day = Math.floor(state.day / 30) * 30;
  const c = state._aiExCal; if (c && c.day === day) return c.v;
  let plan = 0, real = 0;
  for (const k of state.kingdoms) { const e = k.mind?.stats?.exCal; if (e) { plan += e[0]; real += e[1]; } }
  const v = clamp((real + 40) / (plan + 40), 1, 8);
  state._aiExCal = { day, v };
  return v;
}
/**
 * 1.4.6.6: the share of provinces taken in AI wars that rose against their new lord within 5 years (learned, all realms;
 * prior 1 in 4). Entries are watched monthly: a province now held by a rising of the taker's own counts as risen.
 */
export function conquestRiseRate(state) {
  const day = Math.floor(state.day / 30) * 30;
  const c = state._aiConqRate; if (c && c.day === day) return c.v;
  const L = state.aiConquests || (state.aiConquests = { open: [], rose: 0, held: 0 });
  const still = [];
  for (const e of L.open) {
    const p = state.provinces[e.pid], O = state.kingdoms[p?.owner];
    if (O && O.rebelOf === e.kid) L.rose++;
    else if (state.day - e.day > 5 * DAYS_PER_YEAR || p?.owner !== e.kid) { if (p?.owner === e.kid) L.held++; }
    else still.push(e);
  }
  L.open = still;
  const v = clamp((L.rose + 1) / (L.rose + L.held + 4), 0.02, 0.9);
  state._aiConqRate = { day, v };
  return v;
}
/** Yearly chance that t attacks k: the world's base rate, hostility, a casus belli in hand; friends almost never. */
export function hazardOf(state, k, t) {
  const T = state.kingdoms[t]; if (!T?.alive) return 0;
  const tk = T.mind ? T : null;
  if (tk && !mayTurnOn(state, T, k.id)) return 0.005;
  const op = opinion(state, t, k.id);
  const cb = casusBelli(state, t, k.id).some((c) => c.type !== 'none' && c.type !== 'subjugation');
  let base = worldHazard(state);
  if (state.gpSuspect?.[k.id + ':' + t]) base *= GREAT_POWER.suspicion.hazardMult; // 1.4.6: a Great Power next door
  return clamp(base * (1 + 0.075 * Math.max(0, -op)) + (cb ? base * 2 : 0), 0, 0.5);
}
/** What k loses if t wins a war on it: its two richest provinces on t's border (or the richest two), and the war. */
export function exposure(state, k, t, L) {
  // what they could take: border provinces (coastal ones over the sea) whose walls their field armies could storm
  // (the same rule the realm uses for its own war aims: a garrison above half the army brought holds)
  const tf = perceivedFieldBloc(state, k.id, t, 0.6);
  const open = (p) => p.stats && strength(p.garrison || {}, k.mods || {}) < tf * 0.5;
  const border = k.provinces.map((pid) => state.provinces[pid]).filter((p) => open(p) && p.neighbors.some((n) => state.provinces[n.id].owner === t));
  const list = (border.length ? border : k.provinces.map((pid) => state.provinces[pid]).filter((p) => open(p) && p.coastal)).map((p) => provinceYield(state, k, p)).sort((a, b) => b - a);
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
  // threat decays 2 a year at peace, so a point near the coalition line is risk for about half a year; a coalition
  // needs threat 12 and a large share of world power, so a small realm's threat costs only its relations
  const near = Math.max(0, t1 - (COALITION.threat - 3)) - Math.max(0, t0 - (COALITION.threat - 3));
  const share = state ? clamp(powerShare(state, k.id) / Math.max(0.01, coalitionThresholds(state).withThreat), 0, 1) : 1;
  return near * L.inc * 0.6 * share * share + add * L.inc * 0.1;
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
  // the fewer neighbours are still open to us, the dearer the last road to growth: a realm sworn to every neighbour
  // can only grow by colonies (2 open = 1x, 1 open = 2x)
  const open = ys.length ? neighborsOf(state, k).filter((x) => x !== t && state.kingdoms[x]?.alive && mayTurnOn(state, k, x)).length : 0;
  const scarcity = 2 / (1 + Math.min(open, 3) * 0.5);
  const option = ((ys[0] || 0) + (ys[1] || 0)) * L.A * 0.6 * (0.25 + glory) * scarcity;
  return Math.max(0, seen || 0) * 0.5 + option;
}
