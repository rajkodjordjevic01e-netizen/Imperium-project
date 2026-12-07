import { vassalsMonthly, federationsMonthly } from './subjects.js';
// 1.4 Diplomacy & Intrigue: the monthly and yearly order of the new systems (one place, called by the engine).
import { standingMonthly, greatPowersYearly } from './standing.js';
import { claimsMonthly } from './casusbelli.js';
import { gpTributeMonthly, greatPowerAI } from './greatpowers.js';
import { networksMonthly } from '../intel/networks.js';
import { privateWarsMonthly } from '../nobles/privatewars.js';
import { tribesAI } from '../territory/tribes.js';

export function diplomacyMonthly(state, rng, yearly) {
  standingMonthly(state);
  claimsMonthly(state);
  vassalsMonthly(state, rng);
  federationsMonthly(state, rng);
  if (yearly || !state.greatPowers) greatPowersYearly(state);
  gpTributeMonthly(state);
  greatPowerAI(state, rng);
  networksMonthly(state, rng);
  privateWarsMonthly(state, rng);
  for (const k of state.kingdoms) if (k.alive && k.id >= 0 && !k.tribal && (!k.isPlayer || k.autoManage)) tribesAI(state, k, rng);
}
