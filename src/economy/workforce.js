import { silverMarginal } from './coin.js';
// 1.4.4 economy 2 "Land, Labour, Market" (docs/DESIGN_ECONOMY_2.md). 60% of the peasants of a province work; nobles
// never do. Sliders split the workforce between Food, Wood, Stone, Iron and Trade (the rest stay idle and form the
// recruitment pool). There are no job slots: every sector's output follows a smooth curve on the province's land,
//   out = rate x terrain yield x C x (1 - e^(-workers/C)) x (1 + 0.08 x building level) x modifiers,
// so the first hands on the land produce most and each further one a little less. Workers drift toward the sliders
// by 15% of the gap per day.
import { CULTURE_GROUPS, groupOf } from '../data/cultures.js';
import { peasants } from './strata.js';
import { clamp, aiControlled } from '../core/util.js';
import { FOCUS } from '../data/nobles.js';
import { ECO2 } from '../data/balance.js';

export const WORK = {
  share: ECO2.workShare,
  move: 0.15,          // share of the gap closed per day when sliders change
  quarryUnhappy: 1, ironUnhappy: 2, // happiness lost per 1,000 workers
  marketTradeCap: 10,  // market transport capacity per 100 market workers
};
export const SECTORS = ['farm', 'lumber_mill', 'quarry', 'iron_mine', 'market'];
export const SECTOR_NAME = { farm: 'Food', lumber_mill: 'Wood', quarry: 'Stone', iron_mine: 'Iron', market: 'Trade' };
export const SECTOR_GOOD = { farm: 'food', lumber_mill: 'wood', quarry: 'stone', iron_mine: 'iron', market: 'gold' };
export const SECTOR_BUILDING = { farm: 'farm', lumber_mill: 'lumber_mill', quarry: 'quarry', iron_mine: 'iron_mine', market: 'market' };

// terrain multipliers per sector (approved: farms plains/river x1.5, desert/tundra x0.5; lumber forest x1.75;
// quarry hills/mountains x1.75; iron mountains x1.75; market roads/river x1.25)
const FARM_T = { plains: 1.5, fertile: 1.6, steppe: 1.0, forest: 0.8, hills: 0.9, mountains: 0.6, taiga: 0.6, tundra: 0.5, desert: 0.5 };
const WOOD_T = { forest: 1.75, taiga: 1.5, plains: 0.9, fertile: 0.9, hills: 1.0, mountains: 0.9, steppe: 0.5, tundra: 0.5, desert: 0.25 };
const STONE_T = { hills: 1.75, mountains: 1.75, desert: 1.15, tundra: 1.0, plains: 0.9, fertile: 0.8, forest: 1.0, taiga: 1.0, steppe: 0.9 };
const IRON_T = { mountains: 1.75, hills: 1.25, tundra: 1.05, taiga: 1.0, forest: 0.9, desert: 0.9, steppe: 0.9, plains: 0.8, fertile: 0.7 };
export function sectorMult(p, s, k = null) {
  const t = p.terrain;
  if (s === 'farm') return Math.max(t === 'desert' && k ? CULTURE_GROUPS[groupOf(k.culture)]?.desertFarm || FARM_T[t] : FARM_T[t] ?? 1, p.river ? 1.5 : 0); // Southern: desert farms x0.75
  if (s === 'lumber_mill') return WOOD_T[t] ?? 1;
  if (s === 'quarry') return STONE_T[t] ?? 1;
  if (s === 'iron_mine') return IRON_T[t] ?? 1;
  if (s === 'market') return (p.river || (p.buildings.roads || 0) > 0) ? 1.25 : 1;
  return 1;
}
export const workforceOf = (p) => Math.floor(peasants(p) * WORK.share);
const size = (p) => Math.sqrt((p.cells || 44) / 44);
/** Crowding scale C (workers) of a sector in a province. */
export function crowdOf(p, s) {
  const b = p.buildings || {};
  if (s === 'market') return Math.max(50, p.pop * ECO2.marketCrowd * (1 + (b.roads || 0) * ECO2.roadsCrowd));
  let c = ECO2.crowd[s] * size(p);
  if (s === 'farm') c *= 1 + (b.farm || 0) * ECO2.farmCrowdPerLevel + (p.coastal ? (b.harbor || 0) * ECO2.harborCrowdPerLevel : 0);
  else c *= 1 + (b[SECTOR_BUILDING[s]] || 0) * ECO2.workCrowdPerLevel; // 1.4.5 (D-113): mills, quarries and mines make room
  return c;
}
/** Output per worker of the first worker (before modifiers other than terrain and building level). */
export function rateOf(p, s, k = null) {
  return ECO2.rate[s] * sectorMult(p, s, k) * (1 + ((p.buildings || {})[SECTOR_BUILDING[s]] || 0) * ECO2.levelBonus);
}
/** Base output of n workers (no realm modifiers): rate x C x (1 - e^(-n/C)). */
export function sectorOutput(p, s, n, k = null) {
  const C = crowdOf(p, s); return rateOf(p, s, k) * C * (1 - Math.exp(-Math.max(0, n) / C));
}
/** Output of the next worker. */
export function marginalOf(p, s, n, k = null) { return rateOf(p, s, k) * Math.exp(-Math.max(0, n) / crowdOf(p, s)); }

const MAX_FOOD = 0.75;
/** Food the realm aims to grow, as a multiple of what it eats: more when the stores are low. */
export function foodTarget(k) {
  const eat = (k?.stats?.foodUse || 0) + (k?.stats?.armyUpkeep?.food || 0);
  const days = eat > 0 ? (k.res?.food || 0) / eat : 90;
  // 1.4.5 (D-112): 1.10 normally; 1.20 when stores run low (<60 days), at war or by royal priority; 1.00 when full
  const F = ECO2.foodTarget;
  // granaries can be full long before 120 days of use in a big realm: full means 120 days OR 75% of storage (D-121)
  // and when grain is cheap at home (realm price under 70% of base) farmers grow only what is eaten: the rest of the
  // hands go where goods are dear (supply and demand, D-121)
  const full = days > 120 || (k?.storage > 0 && (k.res?.food || 0) >= k.storage * 0.75) || (k?.rp?.food != null && k.rp.food < BASE_PRICE.food * 0.7);
  if (k?.foodPriority || days < 30) return F.high;
  if (full) return F.full;
  if (k?.mind?.atWar && days < 90) return F.high;
  return F.normal;
}
/** Monthly realm-wide food plan: farmers go, 2.5% of a province's workforce at a time, wherever the next farmer grows
 *  the most food, until the realm's target is met (each province at most 75% on food). */
export function planFood(state, k) {
  const ps = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.controller === k.id);
  const need = ((k.stats?.foodUse || 0) + (k.stats?.armyUpkeep?.food || 0)) * foodTarget(k);
  const fm = 1 + (k.mods?.food || 0);
  const W = new Map(), share = new Map(); for (const p of ps) { W.set(p.id, Math.max(1, workforceOf(p))); share.set(p.id, 0); }
  let food = 0;
  for (let guard = 0; food < need && guard < 4000; guard++) {
    let best = null, bv = 0;
    for (const p of ps) { const sh = share.get(p.id); if (sh >= MAX_FOOD) continue; const v = marginalOf(p, 'farm', sh * W.get(p.id), k); if (v > bv) { bv = v; best = p; } }
    if (!best) break;
    const w = W.get(best.id), sh = share.get(best.id), add = Math.min(0.025, MAX_FOOD - sh);
    food += (sectorOutput(best, 'farm', (sh + add) * w, k) - sectorOutput(best, 'farm', sh * w, k)) * fm;
    share.set(best.id, sh + add);
  }
  k.farmPlan = Object.fromEntries([...share.entries()]);
}
/** Default sliders: enough food for the realm's target, then each further 2.5% to the sector whose next worker is
 *  worth most at realm prices (personality weights apply). */
export function autoShares(p, k, opts = {}) {
  const W = Math.max(1, workforceOf(p));
  const idle = opts.idle ?? 0.08;
  const weights = opts.weights || {};
  const shares = {}; for (const s of SECTORS) shares[s] = 0;
  let left = 1 - idle;
  // food: the realm-wide plan (farmers where the land gives most food first), else this province's own need
  let farm = k?.farmPlan?.[p.id];
  if (farm == null) {
    const armyPerHead = k?.stats?.pop > 0 ? (k.stats.armyUpkeep?.food || 0) / k.stats.pop : 0;
    const need = p.pop * (ECO2.food + armyPerHead) * foodTarget(k);
    const A = rateOf(p, 'farm', k) * crowdOf(p, 'farm') * (1 + (k?.mods?.food || 0)), C = crowdOf(p, 'farm');
    farm = need >= A * 0.98 ? MAX_FOOD : -C * Math.log(1 - need / A) / W;
  }
  shares.farm = Math.min(left, MAX_FOOD, Math.max(0, farm)); left -= shares.farm;
  const price = (g) => g === 'gold' ? 1 : (k?.rp?.[g] ?? BASE_PRICE[g]);
  const step = 0.025;
  for (let guard = 0; left > 1e-6 && guard < 60; guard++) {
    let best = null, bv = -1;
    for (const s of SECTORS) {
      if (s === 'farm' && k?.farmPlan) continue; // food follows the realm plan
      const v = (marginalOf(p, s, shares[s] * W, k) * price(SECTOR_GOOD[s]) + (s === 'iron_mine' ? silverMarginal(p, shares[s] * W) : 0)) * (weights[s] ?? 1); // 1.4.5.3: silver veins pay the miners too
      if (v > bv) { bv = v; best = s; }
    }
    const add = Math.min(left, step); shares[best] += add; left -= add;
  }
  for (const s of SECTORS) shares[s] = Math.round(shares[s] * 1000) / 1000;
  return shares;
}
export const BASE_PRICE = { food: 0.5, wood: 0.7, stone: 0.9, iron: 1.4 };
/** Personality-driven AI allocation: soldiers' realms keep more idle hands for recruits, merchants staff markets. */
export const AI_WORK = {
  conqueror: { idle: 0.18 }, expansionist: { idle: 0.14 }, defender: { idle: 0.12, weights: { quarry: 1.4 } },
  merchant: { idle: 0.06, weights: { market: 1.8 } }, diplomat: { idle: 0.08, weights: { market: 1.3 } }, manipulator: { idle: 0.1 },
};
export function ensureWork(p, k) {
  if (!p.work || p.work.harbor != null || p.work.construction != null) { p.work = autoShares(p, k); p.workAuto = true; } // 1.4.4: old slider sets are re-planned
  if (!p.workers || p.workers.harbor != null || p.workers.construction != null) { const W = workforceOf(p); p.workers = {}; for (const s of SECTORS) p.workers[s] = (p.work[s] || 0) * W; }
}
/** Set one slider (player). Other sliders are scaled down if the total would exceed 100%. */
export function setShare(p, sector, value) {
  if (!p.direct) return { ok: false, reason: 'Only the capital is managed directly; this province\'s manager staffs the jobs by its focus.' }; // 1.4.2
  ensureWork(p, null);
  p.workAuto = false;
  value = clamp(value, 0, 1);
  p.work[sector] = value;
  const others = SECTORS.filter((s) => s !== sector);
  const sum = others.reduce((a, s) => a + (p.work[s] || 0), 0);
  if (sum + value > 1 && sum > 0) for (const s of others) p.work[s] = (p.work[s] || 0) * (1 - value) / sum;
  return { ok: true };
}
/** Daily: workers move 15% of the way toward the targets (capped by the workforce). */
export function workforceTick(p, k) {
  ensureWork(p, k);
  const W = workforceOf(p);
  let total = 0;
  for (const s of SECTORS) {
    const target = (p.work[s] || 0) * W;
    const cur = p.workers[s] || 0;
    p.workers[s] = cur + (target - cur) * WORK.move;
    total += p.workers[s];
  }
  if (total > W && total > 0) for (const s of SECTORS) p.workers[s] *= W / total; // recruits and deaths thin the crews
}
/** Monthly: provinces on Auto (and every AI province) re-plan their sliders. */
export function autoWorkMonthly(state, k) {
  planFood(state, k); // 1.4.4: realm-wide food plan first
  const pref = !aiControlled(k) ? {} : (AI_WORK[k.personality] || {});
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    const managed = !p.direct; // 1.4.2: every province but the capital (and crown lands) staffs itself by its focus
    if (managed) { p.work = autoShares(p, k, { ...pref, ...(FOCUS[p.focus] || FOCUS.economy).work }); p.workAuto = true; continue; }
    if (!p.work || p.workAuto || !k.isPlayer) { p.work = autoShares(p, k, pref); p.workAuto = k.isPlayer ? true : p.workAuto; }
  }
}
/** 1.4.4: construction crews are no longer a slider (kept for callers; no bonus). */
export const constructionBonus = () => 0;
