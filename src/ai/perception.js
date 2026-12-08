// 1.4.6 Reckoner: perception. What a realm believes about others, from its own vision, borders, spies, envoys and
// rumour. A belief can be wrong; nothing here reads a rival's true army except through a named source.
import { strength } from '../military/combat.js';
import { militaryPower } from '../diplomacy/actions.js';
import { alliesOf, overlordOf, vassalsOf, hasTreaty } from '../diplomacy/treaties.js';
import { visionOf } from '../intel/fog.js';
import { hashString } from '../core/rng.js';
import { falseIntelMult, netOf } from '../intel/networks.js';
import { PERCEPTION } from '../data/ai.js';

export const INTEL = { freshDays: PERCEPTION.freshDays, staleDays: PERCEPTION.staleDays, rumour: PERCEPTION.sourceErr.rumour };

/** Military scouting report of obs on target, or null. */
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
/** Strength of a realm's field armies (no garrisons), cached per day. */
export const fieldPower = (state, kid) => {
  const c = state._fcache && state._fcache.day === state.day ? state._fcache : (state._fcache = { day: state.day, f: {} });
  if (c.f[kid] !== undefined) return c.f[kid];
  const K = state.kingdoms[kid]; let s = 0; for (const id in state.armies) { const a = state.armies[id]; if (a.owner === kid) s += strength(a.units, K?.mods || {}); }
  return (c.f[kid] = s);
};
/** Military power of `target` as `obs` believes it to be. */
export function perceivedPower(state, obs, target) {
  if (obs === target || obs == null) return militaryPower(state, target);
  if (alliesOf(state, obs).includes(target) || overlordOf(state, target) === obs || overlordOf(state, obs) === target) return militaryPower(state, target);
  const T = state.kingdoms[target]; if (!T?.alive) return 0;
  const field = fieldPower(state, target);
  const garrisonPart = Math.max(0, militaryPower(state, target) - field); // fortress garrisons are public knowledge
  const rumour = 1 + noise(state, 'rumour', obs, target) * INTEL.rumour;
  const intel = militaryIntel(state, obs, target);
  let seen;
  if (intel?.data?.units) {
    const w = intel.age <= INTEL.freshDays ? 1 : 1 - (intel.age - INTEL.freshDays) / (INTEL.staleDays - INTEL.freshDays);
    seen = strength(intel.data.units, T.mods || {}) * w + field * rumour * (1 - w);
  } else {
    const vis = visionOf(state, obs); let a1 = 0, a2 = 0;
    for (const id in state.armies) { const a = state.armies[id]; if (a.owner !== target) continue; const s = strength(a.units, T.mods || {}); if (a.embarked == null && vis[a.loc]) a1 += s; else a2 += s; }
    seen = a1 + a2 * rumour;
  }
  return (seen + garrisonPart) * falseIntelMult(state, obs, target);
}
/** A realm's bloc (itself, its allies at `factor`, its vassals at 0.7) as obs sees it. */
export function perceivedBloc(state, obs, kid, factor = 0.6) {
  let s = perceivedPower(state, obs, kid);
  for (const a of alliesOf(state, kid)) if (a !== obs) s += perceivedPower(state, obs, a) * factor;
  for (const v of vassalsOf(state, kid)) if (v !== obs) s += perceivedPower(state, obs, v) * 0.7;
  return s;
}
/** The realm's own estimate with the difficulty's judgement error (deterministic per month). */
export const estimatePower = (state, k, target, err = 0) => perceivedPower(state, k.id, target) * (1 + noise(state, 'est', k.id, target, 30) * err);
export const estimateBloc = (state, k, target, err = 0, factor = 0.6) => perceivedBloc(state, k.id, target, factor) * (1 + noise(state, 'estb', k.id, target, 30) * err);

/** Best information source obs has on target. */
export function sourceOf(state, obs, target) {
  if (obs === target || alliesOf(state, obs).includes(target) || overlordOf(state, target) === obs || overlordOf(state, obs) === target) return 'own';
  if (hasFreshIntel(state, obs, target)) return 'spy';
  const vis = visionOf(state, obs); const T = state.kingdoms[target];
  if (T?.provinces.some((pid) => vis[pid])) return 'border';
  if (hasTreaty(state, 'trade', obs, target) || hasTreaty(state, 'marriage', obs, target)) return 'envoy';
  return 'rumour';
}
export const netLevel = (k, t) => Math.floor(netOf(k, t) / 20);
/** Does obs know what target's ruler is planning? (ally, spy network level 2+, marriage) */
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

/** Field armies only, as obs believes them (what can march and besiege: garrisons stay home). */
export function perceivedField(state, obs, kid) {
  const garrison = Math.max(0, militaryPower(state, kid) - fieldPower(state, kid));
  return Math.max(0, perceivedPower(state, obs, kid) - garrison * falseIntelMult(state, obs, kid));
}
/** Field armies of a realm and its allies (at `factor`) and vassals (0.7), as obs believes them. */
export function perceivedFieldBloc(state, obs, kid, factor = 0.6) {
  let s = perceivedField(state, obs, kid);
  for (const a of alliesOf(state, kid)) if (a !== obs) s += perceivedField(state, obs, a) * factor;
  for (const v of vassalsOf(state, kid)) if (v !== obs) s += perceivedField(state, obs, v) * 0.7;
  return s;
}
