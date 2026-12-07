// AI uses its own intelligence (1.1): a realm judges rivals' armies from what it can see (its fog-of-war vision),
// from its spies' latest military scouting reports, and otherwise from rumour (a wide, stable error). Allies and
// vassals share exact figures. Without fresh intel the AI demands a bigger edge before starting a war.
import { strength, unitCount } from '../military/combat.js';
import { militaryPower } from '../diplomacy/actions.js';
import { alliesOf, overlordOf, vassalsOf } from '../diplomacy/treaties.js';
import { visionOf } from '../intel/fog.js';
import { hashString } from '../core/rng.js';
import { falseIntelMult } from './../intel/networks.js';

export const INTEL = { freshDays: 120, staleDays: 360, rumour: 0.45 };
/** Fresh military scouting report of obs on target, or null. Returns { age, accuracy, data }. */
export function militaryIntel(state, obs, target) {
  const r = state.intel?.[obs]?.[target]?.scout_military; if (!r) return null;
  const age = state.day - r.day; if (age > INTEL.staleDays) return null;
  return { age, accuracy: r.accuracy ?? 0.7, data: r.data };
}
const rumour = (state, obs, target) => { const h = hashString(`${state.seed}:${obs}:${target}:${Math.floor(state.day / 90)}`); return 1 + ((h % 1000) / 1000 - 0.5) * 2 * INTEL.rumour; };
/** Military power of `target` as kingdom `obs` believes it to be. */
export function perceivedPower(state, obs, target) {
  if (obs === target || obs == null) return militaryPower(state, target);
  const fi = falseIntelMult(state, obs, target); // 1.4 planted false intelligence
  if (fi !== 1) return perceivedPowerTrue(state, obs, target) * fi;
  return perceivedPowerTrue(state, obs, target);
}
function perceivedPowerTrue(state, obs, target) {
  if (alliesOf(state, obs).includes(target) || overlordOf(state, target) === obs || overlordOf(state, obs) === target) return militaryPower(state, target);
  const T = state.kingdoms[target]; if (!T?.alive) return 0;
  const garrisonPart = Math.max(0, militaryPower(state, target) - fieldPower(state, target)); // fortress garrisons are public knowledge
  const intel = militaryIntel(state, obs, target);
  if (intel && intel.data?.units) {
    const spied = strength(intel.data.units, T.mods || {});
    // a report fades: after freshDays it blends into rumour
    const w = intel.age <= INTEL.freshDays ? 1 : 1 - (intel.age - INTEL.freshDays) / (INTEL.staleDays - INTEL.freshDays);
    return spied * w + fieldPower(state, target) * rumour(state, obs, target) * (1 - w) + garrisonPart;
  }
  // what our eyes see exactly, the rest by rumour
  const vis = visionOf(state, obs); let seen = 0, unseen = 0;
  for (const id in state.armies) {
    const a = state.armies[id];
    if (a.owner !== target) continue;
    const s = strength(a.units, T.mods || {});
    if (a.embarked == null && vis[a.loc]) seen += s;
    else unseen += s;
  }
  return seen + unseen * rumour(state, obs, target) + garrisonPart;
}
function fieldPower(state, kid) {
  const K = state.kingdoms[kid];
  let s = 0;
  for (const id in state.armies) {
    const a = state.armies[id];
    if (a.owner === kid) s += strength(a.units, K.mods || {});
  }
  return s;
}
export function perceivedBloc(state, obs, kid, factor = 0.6) {
  let s = perceivedPower(state, obs, kid);
  for (const a of alliesOf(state, kid)) s += perceivedPower(state, obs, a) * factor;
  for (const v of vassalsOf(state, kid)) s += perceivedPower(state, obs, v) * 0.7;
  return s;
}
export const hasFreshIntel = (state, obs, target) => { const i = militaryIntel(state, obs, target); return !!i && i.age <= INTEL.freshDays; };
void unitCount;
