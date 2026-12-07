// 1.4 Diplomacy & Intrigue: the monthly and yearly order of the new systems (one place, called by the engine).
import { standingMonthly, greatPowersYearly } from './standing.js';
import { claimsMonthly } from './casusbelli.js';

export function diplomacyMonthly(state, rng, yearly) {
  standingMonthly(state);
  claimsMonthly(state);
  if (yearly || !state.greatPowers) greatPowersYearly(state);
}
