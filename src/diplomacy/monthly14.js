import { gpSuspectMonthly } from './standing.js';
import { rivalsMonthly } from './rivals.js';
import { vassalsMonthly, federationsMonthly } from './subjects.js';
// 1.4 Diplomacy & Intrigue: the monthly and yearly order of the new systems (one place, called by the engine).
import { standingMonthly, greatPowersYearly } from './standing.js';
import { claimsMonthly } from './casusbelli.js';
import { gpTributeMonthly } from './greatpowers.js';
import { networksMonthly } from '../intel/networks.js';
import { privateWarsMonthly } from '../nobles/privatewars.js';

export function diplomacyMonthly(state, rng, yearly) {
  standingMonthly(state);
  rivalsMonthly(state); // 1.4.6: every realm keeps one rival
  gpSuspectMonthly(state); // 1.4.6: Great Powers' neighbours distrust them
  claimsMonthly(state);
  vassalsMonthly(state, rng);
  federationsMonthly(state, rng);
  if (yearly || !state.greatPowers) greatPowersYearly(state);
  gpTributeMonthly(state);
  networksMonthly(state, rng);
  privateWarsMonthly(state, rng);
  // 1.4.6: AI realms deal with tribes in the Reckoner's Exchequer (ai/diplomacy.js)
}
