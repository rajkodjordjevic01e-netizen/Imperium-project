// 1.4.6 rivals (Rajko 2026-12-09): every realm has exactly one rival. The rivalry sours relations both ways, rules out
// alliances, pacts and marriages between them, and war score taken from your rival counts more. A realm without a rival
// (world start, the rival fell) is given one at once: the neighbour closest to its own power that it is not tied to.
import { RIVAL, LIMITS } from '../data/diplo.js';
import { DAYS_PER_YEAR } from '../core/util.js';
import { neighborsOf } from '../sim/newgame.js';
import { hasTreaty, alliesOf, federationOf, overlordOf } from './treaties.js';
import { militaryPower } from './actions.js';
import { chronicle } from '../events/history.js';

export const rivalOf = (state, kid) => { const k = state.kingdoms[kid]; const r = k?.rival; return r != null && state.kingdoms[r]?.alive ? r : null; };
export const areRivals = (state, a, b) => rivalOf(state, a) === b || rivalOf(state, b) === a;
/** Opinion term (relations.js): -30 when either names the other its rival. */
export const rivalOpinion = (state, a, b) => (areRivals(state, a, b) ? RIVAL.opinion : 0);

/** Ties that rule a realm out as a rival: alliance, pacts, marriage, federation, vassalage. */
export function tiedTo(state, a, b) {
  return alliesOf(state, a).includes(b) || hasTreaty(state, 'defensive_pact', a, b) || hasTreaty(state, 'nap', a, b) || hasTreaty(state, 'marriage', a, b)
    || (federationOf(state, a) && federationOf(state, a) === federationOf(state, b)) || overlordOf(state, a) === b || overlordOf(state, b) === a;
}
export function canChooseRival(state, k, t) {
  const T = state.kingdoms[t];
  if (!T?.alive || t === k.id || t < 0) return { ok: false, reason: 'Invalid realm.' };
  if (tiedTo(state, k.id, t)) return { ok: false, reason: 'You cannot name an ally, pact partner, spouse\'s house, federation fellow or vassal your rival.' };
  if (k.rival === t && rivalOf(state, k.id) === t) return { ok: false, reason: 'Already your rival.' };
  if (rivalOf(state, k.id) != null && state.day - (k.rivalSince ?? -1e9) < RIVAL.changeYears * DAYS_PER_YEAR) return { ok: false, reason: `A rival can be changed once in ${RIVAL.changeYears} years.` };
  return { ok: true };
}
export function setRival(state, k, t, why = '') {
  k.rival = t; k.rivalSince = state.day;
  chronicle(state, 'rivalry', `${k.name} named ${state.kingdoms[t].name} its rival${why ? ' ' + why : ''}.`, [k.id, t], 2);
}
/** The default choice: a neighbour (else the nearest realm) not tied to us, closest to our power, disliked first. */
export function pickRival(state, k, score = null) {
  let pool = neighborsOf(state, k).filter((t) => state.kingdoms[t]?.alive && t >= 0 && !tiedTo(state, k.id, t));
  if (!pool.length) {
    const c = state.provinces[k.capital];
    pool = state.kingdoms.filter((x) => x.alive && x.id >= 0 && x.id !== k.id && !tiedTo(state, k.id, x.id) && state.provinces[x.capital])
      .map((x) => ({ id: x.id, d: Math.hypot(state.provinces[x.capital].cx - c.cx, state.provinces[x.capital].cy - c.cy) }))
      .sort((a, b) => a.d - b.d || a.id - b.id).slice(0, 4).map((x) => x.id);
  }
  if (!pool.length) return null;
  const mine = Math.max(1, militaryPower(state, k.id));
  const f = score || ((t) => -Math.abs(Math.log(Math.max(1, militaryPower(state, t)) / mine)));
  return pool.map((t) => ({ t, s: f(t) })).sort((a, b) => b.s - a.s || a.t - b.t)[0].t;
}
/** Monthly: every realm keeps exactly one rival. A rival that fell or became tied to us is replaced. */
export function rivalsMonthly(state) {
  for (const k of state.kingdoms) {
    if (!k.alive || k.id < 0) continue;
    const r = rivalOf(state, k.id);
    if (r != null && !tiedTo(state, k.id, r)) continue;
    const t = pickRival(state, k);
    if (t != null) setRival(state, k, t, r == null ? '' : '(the old rivalry ended)');
    else k.rival = null;
  }
}
export { LIMITS };
