// 1.4.6 rivals (Rajko 2026-12-09), chosen since 1.4.7: every realm names one rival. The rivalry sours relations both ways, rules out
// alliances, pacts and marriages between them, and war score taken from your rival counts more. Nobody is given one:
// a realm without a rival after its grace pays legitimacy and prestige each month (rivalsMonthly).
import { RIVAL, LIMITS } from '../data/diplo.js';
import { DAYS_PER_YEAR } from '../core/util.js';
import { neighborsOf } from '../sim/newgame.js';
import { hasTreaty, alliesOf, federationOf, overlordOf } from './treaties.js';
import { militaryPower } from './actions.js';
import { chronicle, notify } from '../events/history.js';
import { aiControlled } from '../core/util.js';
import { legitimacyEvent } from '../nobles/houses.js';
import { aiRivalMonthly } from '../ai/rival.js';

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
  k.rival = t; k.rivalSince = state.day; k.rivalWarned = false; k.rivalPenaltyWarned = false;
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
/**
 * 1.4.7 (Rajko 2026-12-09): rivals are CHOSEN, never assigned. Grace: 12 months from the start of the game, 1 month after
 * the rival falls or becomes tied to us. After the grace a realm without a rival loses 0.5 legitimacy and 1 prestige a
 * month until it names one. AI realms choose by their own reckoning (ai/rival.js); the player is warned.
 */
export const rivalGraceLeft = (state, k) => Math.max(0, (k.rivalGraceUntil ?? 0) - state.day);
export function rivalsMonthly(state) {
  for (const k of state.kingdoms) {
    if (!k.alive || k.id < 0) continue;
    if (k.rivalGraceUntil == null) k.rivalGraceUntil = state.day + RIVAL.graceStartDays; // old saves: a fresh grace
    let r = rivalOf(state, k.id);
    if (k.rival != null && (r == null || tiedTo(state, k.id, r))) {
      const was = state.kingdoms[k.rival];
      k.rival = null; r = null; k.rivalGraceUntil = Math.max(k.rivalGraceUntil, state.day + RIVAL.graceLostDays);
      if (k.isPlayer) notify(state, `Our rivalry with ${was?.name || 'a fallen realm'} has ended. Name a new rival within ${RIVAL.graceLostDays} days, or lose legitimacy and prestige every month.`, 'diplomacy', 'realm');
    }
    if (aiControlled(k)) aiRivalMonthly(state, k);
    if (rivalOf(state, k.id) != null) continue;
    const left = rivalGraceLeft(state, k);
    if (left > 0) {
      if (k.isPlayer && !k.autoManage && left <= 31 && left > 0 && !k.rivalWarned) { k.rivalWarned = true; notify(state, `Name a rival within ${left} days (right-click a realm), or the crown loses ${RIVAL.noRivalLegit} legitimacy and ${RIVAL.noRivalPrestige} prestige every month.`, 'bad', 'realm'); }
      continue;
    }
    k.rivalLessMonths = (k.rivalLessMonths || 0) + 1;
    if (k.isPlayer && !k.autoManage && !k.rivalPenaltyWarned) { k.rivalPenaltyWarned = true; notify(state, `We have named no rival: the crown loses ${RIVAL.noRivalLegit} legitimacy and ${RIVAL.noRivalPrestige} prestige every month until we do (right-click a realm).`, 'bad', 'realm'); }
    legitimacyEvent(state, k, -RIVAL.noRivalLegit, 'no rival named');
    k.prestige = (k.prestige || 0) - RIVAL.noRivalPrestige;
  }
}
export { LIMITS };
