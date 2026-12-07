// @ts-check
// 1.4.2 realm ranks (Rajko 2026-12-07): every culture has three native ranks (title + realm name, e.g. Župan / Župa,
// Knez / Kneževina, Car / Carstvo). Rising is earned: the province threshold plus stability and legitimacy, then a
// coronation (prestige + gold, +10 legitimacy; AI realms crown themselves). Falling happens only after 2 years below
// 2/3 of the current rank's threshold, or when the capital is lost. A new dynasty keeps the rank but must be crowned
// within 5 years or it drops one rank. Title and realm name always change together and the chronicle records it.
import { ranksOf, cultureTitle, rankRealm, rankBySize, RANK_RULES as RR } from '../data/cultures.js';
import { DAYS_PER_YEAR, aiControlled } from '../core/util.js';
import { chronicle } from '../events/history.js';
import { aiUse } from '../dev/usage.js';

/** @typedef {{ id:number, name:string, short?:string, culture:string, provinces:number[], rank?:number, alive?:boolean,
 *   stability:number, legitimacy?:number, prestige?:number, res:{gold:number}, stats?:any, nameFixed?:boolean,
 *   rankDynasty?:string, dynasty?:string, crownDue?:number|null, rankLowSince?:number|null, capitalLost?:boolean,
 *   rulerId?:number, lastCoronation?:number }} RankRealm */

/** Current rank (old saves without one get the rank their size allows). @param {RankRealm} k */
export const rankOf = (k) => k.rank ?? rankBySize(k.culture, k.provinces?.length || 0);
/** @param {any} state @param {RankRealm} k */
export function rulerTitleOf(state, k) { return cultureTitle(k.culture, rankOf(k)); }
/** Realm name for a rank: "<Rank realm> of <place>". @param {RankRealm} k */
export function rankedName(k, rank = rankOf(k)) { return `${rankRealm(k.culture, rank)} of ${k.short}`; }

/** Starting rank: the size rank, no requirements. Generated names follow it; a name the player typed is kept. */
export function initRank(state, k) {
  k.rank = rankBySize(k.culture, k.provinces?.length || 0);
  k.rankDynasty = k.dynasty; k.crownDue = null; k.rankLowSince = null;
  if (!k.nameFixed && k.short) k.name = rankedName(k);
}

const monthlyGold = (k) => Math.max(0, (k.stats?.prod?.gold || 0) * 30);
export const crownGold = (k, target) => target <= 0 ? 0 : Math.max(RR.crownGoldMin, Math.round(monthlyGold(k) * RR.crownGoldMonths[target]));

/** Which coronation is open to the realm now: a rise, a confirmation for a new dynasty, or none. */
export function pendingCrown(state, k) {
  const R = ranksOf(k.culture), r = rankOf(k);
  if (k.crownDue != null && r > 0) return { kind: 'confirm', target: r };
  const next = R[r + 1];
  if (next && (k.provinces?.length || 0) >= next.min) return { kind: 'rise', target: r + 1 };
  return null;
}
/** @returns {{ok:boolean, reason?:string, kind?:string, target?:number, prestige?:number, gold?:number}} */
export function canCrown(state, k) {
  const pc = pendingCrown(state, k); if (!pc) return { ok: false, reason: 'No new rank is within reach.' };
  const prestige = RR.crownPrestige[pc.target], gold = crownGold(k, pc.target), base = { ...pc, prestige, gold };
  if (pc.kind === 'rise') {
    if (k.stability < RR.stability) return { ok: false, ...base, reason: `Needs stability ${RR.stability} (now ${Math.round(k.stability)}).` };
    if ((k.legitimacy ?? 100) < RR.legitimacy) return { ok: false, ...base, reason: `Needs legitimacy ${RR.legitimacy} (now ${Math.round(k.legitimacy ?? 0)}).` };
  }
  if ((k.prestige || 0) < prestige) return { ok: false, ...base, reason: `Needs ${prestige} prestige.` };
  if (k.res.gold < gold) return { ok: false, ...base, reason: `Needs ${gold} gold.` };
  return { ok: true, ...base };
}
function setRank(state, k, rank, text, imp) {
  k.rank = rank;
  if (!k.nameFixed && k.short) k.name = rankedName(k, rank);
  chronicle(state, 'title', text, [k.id], imp);
}
/** Hold the rank coronation (rise or confirmation). */
export function crown(state, k) {
  const c = canCrown(state, k); if (!c.ok) return c;
  k.prestige = (k.prestige || 0) - (c.prestige || 0); k.res.gold -= c.gold || 0;
  k.legitimacy = Math.min(100, (k.legitimacy ?? 50) + RR.coronationLegit); k.lastCoronation = state.day;
  const ruler = state.chars?.[k.rulerId]?.name || 'The ruler', oldName = k.name;
  if (c.kind === 'rise') {
    setRank(state, k, c.target, `${ruler} was crowned ${cultureTitle(k.culture, c.target)}; ${oldName} is now the ${rankRealm(k.culture, c.target)} of ${k.short}.`, 1);
  } else {
    k.crownDue = null; k.rankDynasty = k.dynasty;
    chronicle(state, 'title', `${ruler} of the new line was crowned ${cultureTitle(k.culture, rankOf(k))} of ${k.short}.`, [k.id], 2);
  }
  return { ok: true, msg: `Crowned ${cultureTitle(k.culture, rankOf(k))}: +${RR.coronationLegit} legitimacy.` };
}
function fall(state, k, why) {
  const r = rankOf(k); if (r <= 0) return;
  k.legitimacy = Math.max(0, (k.legitimacy ?? 50) - RR.fallLegit);
  k.rankLowSince = null; k.crownDue = null; k.rankDynasty = k.dynasty;
  setRank(state, k, r - 1, `${k.name} fell to the rank of ${rankRealm(k.culture, r - 1)} (${why}); its ruler is now ${cultureTitle(k.culture, r - 1)}.`, 1);
}

/** Monthly: falls, new-dynasty deadlines, AI coronations. */
export function ranksMonthly(state) {
  for (const k of state.kingdoms) {
    if (!k.alive || !k.provinces?.length) continue;
    if (k.rank == null) initRank(state, k);
    const R = ranksOf(k.culture), r = rankOf(k);
    // capital lost: one rank down at once
    if (k.capitalLost) { k.capitalLost = false; if (r > 0) { fall(state, k, 'its capital was lost'); continue; } }
    // too small for too long
    if (r > 0 && k.provinces.length < R[r].min * RR.fallShare) {
      if (k.rankLowSince == null) k.rankLowSince = state.day;
      else if (state.day - k.rankLowSince >= RR.fallYears * DAYS_PER_YEAR) { fall(state, k, 'too small to hold its crown'); continue; }
    } else k.rankLowSince = null;
    // a new dynasty keeps the rank but must be crowned in time
    if (k.rankDynasty !== k.dynasty) {
      k.rankDynasty = k.dynasty;
      if (r > 0) k.crownDue = state.day + RR.usurperYears * DAYS_PER_YEAR;
    }
    if (k.crownDue != null && state.day > k.crownDue) { fall(state, k, 'the new dynasty was never crowned'); continue; }
    if (aiControlled(k) && canCrown(state, k).ok && crown(state, k).ok) aiUse(state, k, 'rank_coronation');
  }
}
