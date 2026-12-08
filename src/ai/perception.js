// 1.4.5 Perception (design section 6): what a realm believes about the others, from its own vision, borders, spies,
// envoys and rumour. Beliefs can be wrong; nothing here reads a rival's true numbers except through a named source.
// Builds on the 1.1 intel model (fresh spy report 120 days, stale 360, rumour +-45%).
import { strength } from '../military/combat.js';
import { militaryPower } from '../diplomacy/actions.js';
import { alliesOf, overlordOf, vassalsOf, hasTreaty } from '../diplomacy/treaties.js';
import { visionOf } from '../intel/fog.js';
import { hashString } from '../core/rng.js';
import { falseIntelMult, netOf } from '../intel/networks.js';
import { PERCEPTION } from '../data/ai.js';

export const INTEL = { freshDays: 120, staleDays: 360, rumour: PERCEPTION.sourceErr.rumour };

/** Fresh military scouting report of obs on target, or null. Returns { age, accuracy, data }. */
export function militaryIntel(state, obs, target) {
  const r = state.intel?.[obs]?.[target]?.scout_military; if (!r) return null;
  const age = state.day - r.day; if (age > INTEL.staleDays) return null;
  return { age, accuracy: r.accuracy ?? 0.7, data: r.data };
}
export const hasFreshIntel = (state, obs, target) => { const i = militaryIntel(state, obs, target); return !!i && i.age <= INTEL.freshDays; };
/** Deterministic error in [-1, 1] for (salt, obs, target), changing every `period` days. */
export function noise(state, salt, obs, target, period = 90) {
  const h = hashString(`${state.seed}:${salt}:${obs}:${target}:${Math.floor(state.day / period)}`);
  return ((h % 2001) / 1000) - 1;
}
const rumour = (state, obs, target) => 1 + noise(state, 'rumour', obs, target) * INTEL.rumour;

/** Military power of `target` as kingdom `obs` believes it to be (no estimate error from ministers). */
export function perceivedPower(state, obs, target) {
  if (obs === target || obs == null) return militaryPower(state, target);
  const fi = falseIntelMult(state, obs, target); // 1.4 planted false intelligence
  return perceivedPowerTrue(state, obs, target) * fi;
}
function fieldPower(state, kid) {
  const K = state.kingdoms[kid]; let s = 0;
  for (const id in state.armies) { const a = state.armies[id]; if (a.owner === kid) s += strength(a.units, K.mods || {}); }
  return s;
}
function perceivedPowerTrue(state, obs, target) {
  if (alliesOf(state, obs).includes(target) || overlordOf(state, target) === obs || overlordOf(state, obs) === target) return militaryPower(state, target);
  const T = state.kingdoms[target]; if (!T?.alive) return 0;
  const garrisonPart = Math.max(0, militaryPower(state, target) - fieldPower(state, target)); // fortress garrisons are public knowledge
  const intel = militaryIntel(state, obs, target);
  if (intel && intel.data?.units) {
    const spied = strength(intel.data.units, T.mods || {});
    const w = intel.age <= INTEL.freshDays ? 1 : 1 - (intel.age - INTEL.freshDays) / (INTEL.staleDays - INTEL.freshDays);
    return spied * w + fieldPower(state, target) * rumour(state, obs, target) * (1 - w) + garrisonPart;
  }
  const vis = visionOf(state, obs); let seen = 0, unseen = 0;
  for (const id in state.armies) {
    const a = state.armies[id]; if (a.owner !== target) continue;
    const s = strength(a.units, T.mods || {});
    if (a.embarked == null && vis[a.loc]) seen += s; else unseen += s;
  }
  return seen + unseen * rumour(state, obs, target) + garrisonPart;
}
export function perceivedBloc(state, obs, kid, factor = 0.6) {
  let s = perceivedPower(state, obs, kid);
  for (const a of alliesOf(state, kid)) s += perceivedPower(state, obs, a) * factor;
  for (const v of vassalsOf(state, kid)) s += perceivedPower(state, obs, v) * 0.7;
  return s;
}

/** Best information source obs has on target (for the error table and the diplomacy screen). */
export function sourceOf(state, obs, target) {
  if (obs === target || alliesOf(state, obs).includes(target) || overlordOf(state, target) === obs || overlordOf(state, obs) === target) return 'own';
  if (hasFreshIntel(state, obs, target)) return 'spy';
  const vis = visionOf(state, obs); const T = state.kingdoms[target];
  if (T?.provinces.some((pid) => vis[pid])) return 'border';
  if (hasTreaty(state, 'trade', obs, target) || hasTreaty(state, 'marriage', obs, target)) return 'envoy';
  return 'rumour';
}
/** Spy network level 0-5 (every 20 points of network). */
export const netLevel = (k, t) => Math.floor(netOf(k, t) / 20);
/** Does obs know what target's ruler is aiming at? (ally, spy network level 2+, or an embassy partner by marriage) */
export function knowsGoals(state, obs, target) {
  if (obs == null || obs === target) return true;
  const O = state.kingdoms[obs]; if (!O) return false;
  return alliesOf(state, obs).includes(target) || overlordOf(state, target) === obs || netLevel(O, target) >= PERCEPTION.goalsNetLevel || hasTreaty(state, 'marriage', obs, target);
}
/** Is the realm known at all (fog)? Unknown realms are never targets. */
export function knows(state, k, t) {
  if (t === k.id) return true;
  if (k.knownKingdoms?.[t]) return true;
  const T = state.kingdoms[t]; if (!T?.alive) return false;
  const vis = visionOf(state, k.id);
  return T.provinces.some((pid) => vis[pid]);
}
/** Treasury band as obs believes it: poor (< 2 months of upkeep), fair, rich (> 12 months). Can be wrong. */
export function believedBand(state, obs, target) {
  const T = state.kingdoms[target]; if (!T) return 'fair';
  const monthly = ((T.stats?.armyUpkeep?.gold || 0) + (T.stats?.maintenance || 0)) * 30 + 1;
  const m = T.res.gold / monthly;
  const truth = m < 2 ? 'poor' : m > 12 ? 'rich' : 'fair';
  const src = sourceOf(state, obs, target);
  const wrong = src === 'own' ? 0 : PERCEPTION.bandWrong[src === 'border' ? 'rumour' : src] ?? 0.35;
  if ((noise(state, 'band', obs, target, 180) + 1) / 2 >= wrong) return truth;
  return truth === 'fair' ? (noise(state, 'band2', obs, target, 180) > 0 ? 'rich' : 'poor') : 'fair';
}
/**
 * The minister's estimate of a rival's power: perception plus the judgment error of the skill and difficulty
 * (design section 10: error = (20 - skill) x 1.5%, plus the difficulty's own error). Deterministic per month.
 */
export function estimatePower(state, k, target, err = 0) {
  const base = perceivedPower(state, k.id, target);
  return base * (1 + noise(state, 'est', k.id, target, 30) * err);
}
export function estimateBloc(state, k, target, err = 0, factor = 0.6) {
  return perceivedBloc(state, k.id, target, factor) * (1 + noise(state, 'estb', k.id, target, 30) * err);
}
