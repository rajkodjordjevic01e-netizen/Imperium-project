// 1.4.6 Reckoner: what a realm remembers in its own mind. Relation memories (diplomacy/relations.js) stay the shared
// record; the mind adds land it has lost (worth retaking) and the history of its friendships, which carries
// Rajko's rule: the AI respects long-standing good relations and never betrays an ally out of the blue.
import { memories, opinion } from '../diplomacy/relations.js';
import { alliesOf, hasTreaty, federationOf } from '../diplomacy/treaties.js';
import { FRIENDS, MIND } from '../data/ai.js';
import { areRivals } from '../diplomacy/rivals.js';
import { DAYS_PER_YEAR } from '../core/util.js';

export const emptyMemory = () => ({ lost: {}, bonds: {} });

/** Hook from transferProvince: remember provinces we lost to others (50 years). */
export function rememberLoss(state, kid, pid) {
  const mem = state.kingdoms[kid]?.mind?.memory; if (!mem) return;
  mem.lost[pid] = state.day;
}
/** Provinces we lost that someone else holds now (still remembered). */
export function lostLand(state, k) {
  const mem = k.mind?.memory; if (!mem) return [];
  const out = [];
  for (const pid in mem.lost) {
    const p = state.provinces[pid];
    if (!p || state.day - mem.lost[pid] > MIND.lostLandYears * DAYS_PER_YEAR || p.owner === k.id) { delete mem.lost[pid]; continue; }
    if (p.owner != null) out.push(p);
  }
  return out;
}
// 1.4.6 (Rajko): allies, federation fellows and pact partners (defensive or non-aggression, until the pact expires) are
// sworn; a royal marriage improves relations but no longer forbids war by itself
const sworn = (state, a, b) => alliesOf(state, a).includes(b) || hasTreaty(state, 'defensive_pact', a, b) || hasTreaty(state, 'nap', a, b) || (federationOf(state, a) && federationOf(state, a) === federationOf(state, b));
const allied = (state, a, b) => alliesOf(state, a).includes(b) || (federationOf(state, a) && federationOf(state, a) === federationOf(state, b));
/** Monthly: friendship history with every realm we know. */
export function bondsMonthly(state, k) {
  const mem = k.mind?.memory; if (!mem) return;
  const B = mem.bonds || (mem.bonds = {});
  for (const t of state.kingdoms) {
    if (!t.alive || t.id === k.id || t.id < 0) continue;
    const o = opinion(state, k.id, t.id), b = B[t.id] || (B[t.id] = {});
    b.good = o >= FRIENDS.goodOpinion ? (b.good ?? state.day) : null;
    b.bad = o <= FRIENDS.collapseOpinion ? (b.bad ?? state.day) : null;
    if (sworn(state, k.id, t.id)) { b.swornSince = b.swornSince ?? state.day; } else b.swornSince = null;
    if (allied(state, k.id, t.id)) b.sworn = state.day; // the ten-year memory is of alliances (pacts protect while they last)
    if (b.good == null && b.bad == null && b.sworn == null) delete B[t.id];
  }
  for (const id in B) if (!state.kingdoms[id]?.alive) delete B[id];
}
/** A grievance of ours against t in the last 10 years (they took land, broke faith, attacked us...). */
export function grievance(state, k, t, years = FRIENDS.grievanceYears) {
  return memories(state, k.id, t).find((m) => FRIENDS.grievances.includes(m.type) && state.day - m.day <= years * DAYS_PER_YEAR) || null;
}
/** Old friend: 10+ years of good relations, or a sworn treaty (alliance, pact, marriage, federation) in the last 10 years. */
export function oldFriend(state, k, t) {
  const b = k.mind?.memory?.bonds?.[t]; const Y = FRIENDS.oldFriendYears * DAYS_PER_YEAR;
  if (sworn(state, k.id, t)) return true;
  if (areRivals(state, k.id, t)) return false; // a rival is never an old friend
  if (!b) return false;
  return (b.good != null && state.day - b.good >= Y) || (b.sworn != null && state.day - b.sworn <= Y);
}
/** Rajko's rule: may this realm turn on t at all (war, truce break)? Never an ally; never an old friend without a grievance. */
export function mayTurnOn(state, k, t) {
  if (sworn(state, k.id, t)) return false;
  if (oldFriend(state, k, t) && !grievance(state, k, t)) return false;
  return true;
}
/** May an alliance with t be ended? Only when relations collapsed for a year, or the ally broke faith first. */
export function mayBreakAlliance(state, k, t) {
  const b = k.mind?.memory?.bonds?.[t];
  if (b?.bad != null && state.day - b.bad >= FRIENDS.collapseMonths * 30) return { ok: true, why: 'Relations have been broken for a year.' };
  const g = memories(state, k.id, t).find((m) => ['refused_call', 'broke_treaty', 'betrayed_ally', 'attacked_friend', 'declared_war'].includes(m.type) && state.day - m.day <= 2 * DAYS_PER_YEAR);
  if (g) return { ok: true, why: `They broke faith first (${g.name.toLowerCase()}).` };
  return { ok: false };
}
