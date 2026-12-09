// 1.4: a realm's standing in the world. Honour (0-100), threat (0-100), the Great Power score and status.
// Prestige, threat, honour and loyalty are the only "currencies" of diplomacy (no new resources).
import { clamp, DAYS_PER_YEAR } from '../core/util.js';
import { HONOR, THREAT, COALITION, GREAT_POWER, FED } from '../data/diplo.js';
import { militaryPower } from './actions.js';
import { vassalsOf, overlordOf } from './treaties.js';
import { warsOf } from './wars.js';
import { chronicle } from '../events/history.js';
import { neighborsOf } from '../sim/newgame.js';

export function addHonor(state, k, delta, why) {
  if (!k || k.id < 0) return;
  k.honor = clamp((k.honor ?? HONOR.start) + delta, HONOR.min, HONOR.max);
  if (state.stats) { const t = (state.stats.honorWhy = state.stats.honorWhy || {}); const w = why || (delta > 0 ? 'regain/other gain' : 'pillage/other'); t[w] = Math.round(((t[w] || 0) + delta) * 10) / 10; } // dev: honour sources
  if (delta <= -5 && why) (k.honorLog = k.honorLog || []).push({ day: state.day, v: delta, why });
  if (k.honorLog?.length > 12) k.honorLog.shift();
}
export function addThreat(state, k, delta, why) {
  if (!k || k.id < 0) return;
  k.threat = clamp((k.threat || 0) + delta, 0, THREAT.max);
  if (delta >= 2 && why) (k.threatLog = k.threatLog || []).push({ day: state.day, v: delta, why });
  if (k.threatLog?.length > 12) k.threatLog.shift();
}
/** Proposal acceptance from honour: +0.3 per point above 50, -0.5 per point below. */
export const honorAcceptance = (k) => { const h = k.honor ?? HONOR.start; return h >= 50 ? (h - 50) * HONOR.accUp : (h - 50) * HONOR.accDown; };
export const honorRefuses = (k) => (k.honor ?? HONOR.start) < HONOR.refuseBelow;

/** The six Great Power markers for one realm (raw values; the score divides by the world average). */
function markers(state, k) {
  let mil = militaryPower(state, k.id); for (const v of vassalsOf(state, k.id)) mil += militaryPower(state, v) * GREAT_POWER.vassalMilitary;
  let pop = 0, land = 0;
  for (const pid of k.provinces) { const p = state.provinces[pid]; pop += (p.pop || 0) + (p.nobles || 0) * (GREAT_POWER.nobleWeight - 1); land += p.coreOf?.includes(k.id) ? 1 : GREAT_POWER.nonCoreLand; }
  const tech = Object.values(k.techs || {}).reduce((a, b) => a + b, 0);
  return { military: mil, economy: Math.max(0, (k.stats?.prod?.gold || 0) * 30), population: pop, land, tech, prestige: Math.max(0, k.prestige || 0) };
}
/** Power score of every living realm (1.0 = world average), cached per month. */
export function powerScores(state) {
  const key = Math.floor(state.day / 30);
  if (state._power?.key === key) return state._power.scores;
  const alive = state.kingdoms.filter((k) => k.alive && k.id >= 0);
  const M = new Map(alive.map((k) => [k.id, markers(state, k)])), avg = {};
  for (const m in GREAT_POWER.weights) avg[m] = Math.max(1e-6, [...M.values()].reduce((a, x) => a + x[m], 0) / Math.max(1, alive.length));
  const scores = {};
  for (const [id, x] of M) { let s = 0; for (const m in GREAT_POWER.weights) s += GREAT_POWER.weights[m] * x[m] / avg[m]; scores[id] = Math.round(s * 100) / 100; }
  state._power = { key, scores };
  return scores;
}
export const powerScore = (state, kid) => powerScores(state)[kid] || 0;
/** Share of world power (0-1). */
export function powerShare(state, kid) { const s = powerScores(state); const tot = Object.values(s).reduce((a, b) => a + b, 0) || 1; return (s[kid] || 0) / tot; }
export function markersOf(state, k) { return markers(state, k); }

/** 1.4.2: coalition share thresholds scaled to the number of real powers (realms holding >= 1% of world power). */
export function coalitionThresholds(state) {
  const s = powerScores(state); const tot = Object.values(s).reduce((a, b) => a + b, 0) || 1;
  const n = Math.max(1, Object.values(s).filter((v) => v / tot >= COALITION.realPowerMin).length);
  const at = (r) => clamp(r.mult / n, r.min, r.max);
  return { n, withThreat: at(COALITION.withThreat), alone: at(COALITION.alone) };
}
/** Coalition trigger: threat >= 12 with the scaled share, or the larger scaled share alone. */
/** 1.4.7 vault level 11 (Grand Treasury): the federation whose president D is counts as one Great Power. */
export const grandFederationOf = (state, kid) => (state.federations || []).find((f) => f.leader === kid && (f.vault?.level || 0) >= FED.at.grand) || null;
export function coalitionWorthy(state, D) {
  const G = grandFederationOf(state, D.id);
  const sh = G ? G.members.reduce((a, m) => a + powerShare(state, m), 0) : powerShare(state, D.id), T = coalitionThresholds(state);
  // 1.4.6: a Great Power is watched more closely
  const gp = isGreatPower(state, D.id) || !!G, S = GREAT_POWER.suspicion;
  const th = COALITION.threat - (gp ? S.threatEase : 0), m = gp ? S.shareMult : 1;
  return ((D.threat || 0) >= th && sh >= T.withThreat * m) || sh >= T.alone * m;
}
export const coalitionCanEnd = (state, D) => (D.threat || 0) < COALITION.leaveBelow && powerShare(state, D.id) < coalitionThresholds(state).alone;

/** Great Power gates and yearly ranking. */
export function gpEligible(state, k) {
  if (!k.alive || overlordOf(state, k.id) !== null) return false;
  if (k.regent != null || warsOf(state, k.id).some((w) => w.goal === 'civil_war')) return false;
  return k.provinces.length >= GREAT_POWER.minProvinces && k.stability > GREAT_POWER.minStability;
}
export const gpCount = (state) => (['large', 'extreme'].includes(state.settings?.size) ? GREAT_POWER.countLarge : GREAT_POWER.count);
export const isGreatPower = (state, kid) => (state.greatPowers || []).includes(kid);
export function greatPowersYearly(state) {
  const sc = powerScores(state);
  const ranked = state.kingdoms.filter((k) => gpEligible(state, k)).sort((a, b) => (sc[b.id] || 0) - (sc[a.id] || 0) || a.id - b.id).slice(0, gpCount(state)).map((k) => k.id);
  const old = state.greatPowers || [];
  const next = [];
  for (const k of state.kingdoms) {
    if (!k.alive) { k.gpChecks = 0; continue; }
    const inTop = ranked.includes(k.id);
    k.gpChecks = inTop ? (k.gpChecks || 0) + 1 : 0;
    if (old.includes(k.id)) {
      if (inTop) { next.push(k.id); k.gpGrace = 0; }
      else if (k.alive && (k.gpGrace || 0) < GREAT_POWER.graceYears && gpEligible(state, k)) { k.gpGrace = (k.gpGrace || 0) + 1; next.push(k.id); }
      else { k.gpGrace = 0; dropGreatPower(state, k); }
    } else if (inTop && k.gpChecks >= GREAT_POWER.needChecks) { next.push(k.id); chronicle(state, 'great_power', `${k.name} is now counted among the Great Powers.`, [k.id], 3); }
  }
  state.greatPowers = next;
}
function dropGreatPower(state, k) {
  chronicle(state, 'great_power', `${k.name} is no longer a Great Power.`, [k.id], 2);
  // leaving the top group cancels active demands and spheres
  state.treaties = state.treaties.filter((t) => !(t.a === k.id && (t.type === 'gp_tribute' || t.type === 'sphere')));
}

/** Monthly drift: honour regained by keeping faith, threat fading with time and peace; Great Power prestige. */
export function standingMonthly(state) {
  for (const k of state.kingdoms) {
    if (!k.alive || k.id < 0) continue;
    if (k.honor == null) k.honor = HONOR.start;
    if (state.day - (k.lastTreatyBreak ?? -1e9) > HONOR.goodYears * DAYS_PER_YEAR) addHonor(state, k, 1 / (HONOR.goodYears * 12));
    const peace = !warsOf(state, k.id).length;
    addThreat(state, k, -(THREAT.decayYear + (peace ? THREAT.peaceDecayYear : 0)) / 12);
    if (isGreatPower(state, k.id)) k.prestige = (k.prestige || 0) + GREAT_POWER.prestigePerMonth;
  }
}

/** 1.4.6: which realms border a Great Power (they distrust it). Kept in the state, rebuilt monthly, so a reloaded game agrees. */
export function gpSuspectMonthly(state) {
  const out = {};
  for (const g of state.greatPowers || []) {
    const G = state.kingdoms[g]; if (!G?.alive) continue;
    for (const n of neighborsOf(state, G)) if (state.kingdoms[n]?.alive && n !== g) out[n + ':' + g] = 1;
  }
  state.gpSuspect = out;
}
