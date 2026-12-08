// 1.4.5 Council (design section 10): six ministers drawn from the realm's existing court (persistence rule: never a
// new named character). An empty seat is held by an unnamed official of skill 4. A minister's skill changes the
// quality of his estimates, never the results: error = (20 - skill) x 1.5%, plus the difficulty's own error.
import { MINISTERS, MINISTER_IDS, COUNCIL } from '../data/ai.js';
import { courtOf, isAdult, canHold } from '../dynasty/characters.js';

const OFFICE = { treasurer: 'governor', steward: 'governor', marshal: 'command', chancellor: null, spymaster: null, priest: 'governor' };
const okFor = (state, k, c, office, men) => c && c.alive && c.kingdomId === k.id && isAdult(state, c) && !c.captive && c.id !== k.rulerId
  && (c.loyalty ?? 50) > COUNCIL.minLoyalty && (!office || canHold(state, c, office, k, men));

/** Fill empty or lost seats with the best free courtiers (each courtier holds at most one seat). */
export function appointCouncil(state, k, mind) {
  const seats = mind.council || (mind.council = {});
  const used = new Set();
  for (const m of MINISTER_IDS) { const c = seats[m] != null ? state.chars[seats[m]] : null; if (c && okFor(state, k, c, OFFICE[m], true) ) used.add(c.id); else seats[m] = null; }
  let court = null;
  for (const m of MINISTER_IDS) {
    if (seats[m] != null) continue;
    court = court || courtOf(state, k).filter((c) => isAdult(state, c));
    const men = court.some((c) => c.gender !== 'f');
    const skill = MINISTERS[m].skill;
    const best = court.filter((c) => !used.has(c.id) && okFor(state, k, c, OFFICE[m], men)).sort((a, b) => (b.skills?.[skill] || 0) - (a.skills?.[skill] || 0) || a.id - b.id)[0];
    if (best && (best.skills?.[skill] || 0) > COUNCIL.officialSkill) { seats[m] = best.id; used.add(best.id); }
  }
  return seats;
}
/** Skill of the minister in a seat (an unnamed official when empty). */
export function ministerSkill(state, mind, m) {
  const id = mind.council?.[m]; const c = id != null ? state.chars[id] : null;
  return c?.alive ? (c.skills?.[MINISTERS[m].skill] ?? COUNCIL.officialSkill) : COUNCIL.officialSkill;
}
export function ministerName(state, mind, m) {
  const id = mind.council?.[m]; const c = id != null ? state.chars[id] : null;
  return c?.alive ? c.name : null;
}
/** Judgment error of a minister: (20 - skill) x 1.5% plus the difficulty's error. */
export function ministerErr(state, mind, m, ad) {
  return Math.max(0, 20 - ministerSkill(state, mind, m)) * COUNCIL.errPerMissingSkill + (ad?.estErr || 0);
}
