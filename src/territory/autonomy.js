// @ts-check
// 1.4.2 autonomous provinces (Rajko 2026-12-07): only the capital is managed directly. Every other province is run by
// its baron (a noble house) or, where no house holds it, by a crown governor. The realm sets only a POLICY per
// province: focus (what to build and staff), investment (how much crown money its manager may spend) and the local tax
// band. The manager builds, staffs the jobs and appoints the governor itself. AI realms follow the same rule.
import { FOCUS } from '../data/nobles.js';

export const INVEST = {
  low: { name: 'Low', queue: 1, need: 0.6, desc: 'Builds only what is badly needed; at most one project at a time.' },
  normal: { name: 'Normal', queue: 2, need: 1, desc: 'Steady development; up to two projects at a time.' },
  high: { name: 'High', queue: 3, need: 1.4, desc: 'Builds eagerly with crown money; up to three projects at a time.' },
};
export const FOCUS_BUILD_BONUS = 1.3; // a building that fits the province focus is preferred by this much

export const isAutonomous = (k, p) => !!k && p.owner === k.id && p.id !== k.capital;
export const investOf = (p) => INVEST[p.invest] || INVEST.normal;
/** Multiplier on the build need of building b in province p under its policy (1 for the capital). */
export function policyNeed(k, p, b) {
  if (!isAutonomous(k, p)) return 1;
  const f = FOCUS[p.focus];
  return investOf(p).need * (f && f.builds.includes(b) ? FOCUS_BUILD_BONUS : 1);
}
export function setInvest(state, k, p, v) {
  if (!INVEST[v] || !isAutonomous(k, p)) return { ok: false, reason: 'Invalid investment policy.' };
  p.invest = v; return { ok: true };
}
export const managedReason = (state, p) => (p.baron && state.houses?.[p.baron] ? `${state.houses[p.baron].name} runs this province` : 'A crown governor runs this province') + '; set its policy (focus, investment, tax) instead.';
