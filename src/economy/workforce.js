// Workforce sliders (patch 1.1, approved by Rajko). 60% of the peasants of a province work; nobles never do.
// Each province has target shares per sector (sliders). Jobs are limited by building slots. Workers drift toward
// the targets by 15% of the gap per day. Idle workers pay half tax and form the recruitment pool.
// See DECISION_LOG D-036.
import { CULTURE_GROUPS, groupOf } from '../data/cultures.js';
import { BUILDINGS } from '../data/buildings.js';
import { peasants } from './strata.js';
import { clamp, aiControlled } from '../core/util.js';
import { FOCUS } from '../data/nobles.js';
import { TIERS, PRICES } from '../data/balance.js';

export const WORK = {
  share: 0.6,          // share of peasants able to work
  move: 0.15,          // share of the gap closed per day when sliders change
  idleTax: 0.5,        // idle workers pay half tax
  constructionSlots: 1000, constructionPer100: 0.05, constructionCap: 0.5,
  quarryUnhappy: 1, ironUnhappy: 2, // happiness lost per 1,000 workers
  marketTradeCap: 10,  // market transport capacity per 100 market workers
  // per worker per day
  out: { farm: { food: 0.042 }, harbor: { food: 0.035, gold: 0.005 }, lumber_mill: { wood: 0.025 }, quarry: { stone: 0.02 }, iron_mine: { iron: 0.015 }, market: { gold: 0.035 } },
};
export const SECTORS = ['farm', 'harbor', 'lumber_mill', 'quarry', 'iron_mine', 'market', 'construction'];
export const SECTOR_NAME = { farm: 'Farms', harbor: 'Harbor', lumber_mill: 'Lumber', quarry: 'Quarry', iron_mine: 'Iron mine', market: 'Market', construction: 'Construction' };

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
export function slotsOf(p) {
  const out = {};
  for (const s of SECTORS) {
    if (s === 'construction') { out[s] = p.queue?.length ? WORK.constructionSlots : 0; continue; }
    out[s] = (p.buildings[s] || 0) * (BUILDINGS[s].jobs || 0);
  }
  return out;
}
/** Default slider shares: food first (enough for the province and a realm deficit), then the rest by job slots. */
export function autoShares(p, k, opts = {}) {
  const W = Math.max(1, workforceOf(p)), slots = slotsOf(p);
  const idle = opts.idle ?? 0.08;
  const weights = opts.weights || {};
  const shares = {}; let left = 1 - idle;
  // food: own consumption x1.15, or everything if the realm is starving
  const needFood = k?.foodPriority ? Infinity : p.pop * 0.01 * 1.15;
  let food = 0;
  for (const s of ['farm', 'harbor']) {
    const perWorker = WORK.out[s].food * sectorMult(p, s);
    const want = Math.min(slots[s], Math.max(0, (needFood - food) / perWorker));
    const sh = Math.min(left, want / W); shares[s] = sh; left -= sh; food += sh * W * perWorker;
  }
  if (slots.construction) { const sh = Math.min(left, 0.06, slots.construction / W); shares.construction = sh; left -= sh; }
  // 1.4.3: the rest goes in small chunks to the sector whose next worker is worth most (job tier x realm price x weight)
  const rest = ['lumber_mill', 'quarry', 'iron_mine', 'market', 'farm', 'harbor'];
  const land = p.stats?.land ?? Infinity, size = Math.sqrt((p.cells || 44) / 44);
  const good = (s) => s === 'farm' ? land * TIERS.farmLandShare : s === 'market' ? p.pop * TIERS.marketPopShare : (TIERS.perSize[s] || Infinity) * size;
  const rate = (n, g) => (n < g ? TIERS.rates[0] : n < 2 * g ? TIERS.rates[1] : TIERS.rates[2]);
  const price = (g) => (PRICES.value[g] || 1) * (k?.prices?.[g] ?? 1);
  const unitValue = (s) => {
    const o = WORK.out[s]; let v = 0;
    for (const g in o) v += o[g] * (g === 'gold' ? (k?.tradeValue ?? 1) : price(g)) * (g === 'food' || s === 'market' ? 1 : sectorMult(p, s));
    if (s === 'farm') v = o.food * sectorMult(p, 'farm', k) * price('food');
    if (s === 'market') v *= sectorMult(p, 'market');
    return v * (weights[s] ?? 1);
  };
  const uv = Object.fromEntries(rest.map((s) => [s, unitValue(s)]));
  const chunk = Math.max(0.01, 0.025);
  for (let guard = 0; left > 1e-6 && guard < 200; guard++) {
    let best = null, bv = 0;
    for (const s of rest) {
      const cur = (shares[s] || 0) * W; if (cur >= slots[s] - 1) continue;
      const v = uv[s] * rate(cur, good(s)); if (v > bv) { bv = v; best = s; }
    }
    if (!best) break;
    const add = Math.min(left, chunk, Math.max(0, slots[best] / W - (shares[best] || 0)));
    shares[best] = (shares[best] || 0) + add; left -= add;
  }
  for (const s of SECTORS) shares[s] = Math.round((shares[s] || 0) * 1000) / 1000;
  return shares;
}
/** Personality-driven AI allocation: soldiers' realms keep more idle hands for recruits, merchants staff markets. */
export const AI_WORK = {
  conqueror: { idle: 0.18 }, expansionist: { idle: 0.14 }, defender: { idle: 0.12, weights: { quarry: 1.4 } },
  merchant: { idle: 0.06, weights: { market: 1.8 } }, diplomat: { idle: 0.08, weights: { market: 1.3 } }, manipulator: { idle: 0.1 },
};
export function ensureWork(p, k) {
  if (!p.work) { p.work = autoShares(p, k); p.workAuto = true; }
  if (!p.workers) { const W = workforceOf(p), sl = slotsOf(p); p.workers = {}; for (const s of SECTORS) p.workers[s] = Math.min(sl[s], (p.work[s] || 0) * W); }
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
/** Daily: workers move 15% of the way toward the targets (capped by job slots and by the workforce). */
export function workforceTick(p, k) {
  ensureWork(p, k);
  const W = workforceOf(p), sl = slotsOf(p);
  let total = 0;
  for (const s of SECTORS) {
    const target = Math.min(sl[s], (p.work[s] || 0) * W);
    const cur = Math.min(p.workers[s] || 0, sl[s]);
    p.workers[s] = cur + (target - cur) * WORK.move;
    total += p.workers[s];
  }
  if (total > W && total > 0) for (const s of SECTORS) p.workers[s] *= W / total; // recruits and deaths thin the crews
}
/** Monthly: provinces on Auto (and every AI province) re-plan their sliders. */
export function autoWorkMonthly(state, k) {
  const pref = !aiControlled(k) ? {} : (AI_WORK[k.personality] || {});
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    // 1.3: provinces run by a baron staff their own jobs by the baron's focus; sliders only in the capital and direct rule
    const managed = !p.direct; // 1.4.2 (crown lands and the capital keep their sliders): every province but the capital staffs itself by its focus
    if (managed) { p.work = autoShares(p, k, { ...pref, ...(FOCUS[p.focus] || FOCUS.economy).work }); p.workAuto = true; continue; }
    if (!p.work || p.workAuto || !k.isPlayer) { p.work = autoShares(p, k, pref); p.workAuto = k.isPlayer ? true : p.workAuto; }
  }
}
export const constructionBonus = (p) => Math.min(WORK.constructionCap, ((p.workers?.construction) || 0) / 100 * WORK.constructionPer100);
