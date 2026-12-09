// 1.4.6 Reckoner: the Rule Model (design section 5). Forecasts that CALL THE GAME'S OWN FORMULAS with "what if" inputs:
// provinceEconomy (output, tax), happinessTarget, growthOf, unrestStep, revoltOdds, stabilityBreakdown. Nothing here
// restates a game rule, so when a rule changes the AI's sums change with it.
// Also the yardstick (design section 4): crowns, the annuity, province yield and the price of gold.
import { PEACE_STATS } from '../economy/economy.js';
import { provinceEconomy, happinessTarget, growthOf, unrestStep, stabilityBreakdown, isCapital } from '../economy/economy.js';
import { revoltOdds, REVOLT } from '../territory/rebellion.js';
import { realmPrice } from '../economy/realmmarket.js';
import { marginalOf, SECTORS, SECTOR_GOOD } from '../economy/workforce.js';
import { COIN } from '../data/balance.js';
import { ECON } from '../data/balance.js';
import { clamp, DAYS_PER_YEAR } from '../core/util.js';

// ---------------------------------------------------------------- the yardstick
/** Gross gold income per month (never below 30, so tiny realms still compare sanely). */
export const income = (k) => Math.max(30, (k.stats?.prod?.gold || 0) * 30 + (k.lastTradeIncome || 0));
/** Recurring gold per month: troops, fleets and building upkeep. */
export const upkeepMonth = (k) => ((k.stats?.armyUpkeep?.gold || 0) + (k.stats?.maintenance || 0)) * 30;
/** Worth now of +1 crown a month for H months at discount r (design: 39.4 at 60 months and 1.5%). */
export const annuity = (H, r) => (1 - Math.pow(1 + r, -H)) / r;
/** Worth now of a yield that grows by 1 a month every year (t/12 at month t), H months at discount r. */
export function growthAnnuity(H, r) { let s = 0; for (let t = 1; t <= H; t++) s += (t / 12) / Math.pow(1 + r, t); return s; }

/** Monthly worth of a province to its crown: tax gold, goods at the realm's own prices (half when the stores are
 *  full: the surplus only sells cheap), and the crown's royalty on silver. */
export function provinceYield(state, k, p, e = p.stats) {
  if (!e) return 0;
  let v = e.prod?.gold || 0;
  for (const g of ['food', 'wood', 'stone', 'iron']) {
    const full = k.storage > 0 && (k.res[g] || 0) >= k.storage * 0.9;
    v += (e.prod?.[g] || 0) * realmPrice(k, g) * (full ? 0.5 : 1);
  }
  v += (e.silver || 0) * COIN.royalty * (e.crownShare ?? 1);
  return v * 30;
}
/** How much more yield one more person brings, as a share of the average (land saturates; trade does not). */
export function elasticity(k, p) {
  const e = p.stats; if (!e?.out) return 0.5;
  let tot = 0, marg = 0;
  for (const s of SECTORS) {
    const n = p.workers?.[s] || 0, price = SECTOR_GOOD[s] === 'gold' ? 1 : realmPrice(k, SECTOR_GOOD[s]);
    tot += (e.out[s] || 0) * price; marg += (s === 'market' ? (e.out[s] || 0) : marginalOf(p, s, n, k) * n) * price;
  }
  return tot > 0 ? clamp(marg / tot, 0.1, 1) : 0.5;
}

// ---------------------------------------------------------------- what if
/**
 * Steady state of a province after `mutate` (a function that changes p or k and returns an undo function): runs the
 * game's provinceEconomy and happinessTarget twice (once to find the new happiness, once at it), then undoes.
 * Returns { e, happy, yield, growth (share per year), unrestRate (per day at the current unrest) }.
 */
export function whatIf(state, k, p, mutate = null) {
  const saved = { stats: p.stats, happiness: p.happiness };
  const undo = mutate ? mutate() : null;
  try {
    let e = provinceEconomy(state, p, k); p.stats = e;
    let h = happinessTarget(state, p, k);
    p.happiness = h; e = provinceEconomy(state, p, k); p.stats = e;
    h = happinessTarget(state, p, k);
    const g = growthOf(p, k, h);
    const ur = unrestStep(state, p, k, p.unrest || 0, h, k.stability) - (p.unrest || 0);
    return { e, happy: h, yield: provinceYield(state, k, p, e), growth: p.pop > 0 ? g.delta * DAYS_PER_YEAR / p.pop : 0, unrestRate: ur };
  } finally { p.stats = saved.stats; p.happiness = saved.happiness; if (undo) undo(); }
}
/** Chance the province revolts within `months`, from the game's unrest rule (at `rate` a day) and revolt odds. */
export function revoltChance(p, rate, months = 24, unrest = p.unrest || 0) {
  let days = 0, m = months;
  if (unrest < REVOLT.unrest) { if (rate <= 0) return 0; days = (REVOLT.unrest - unrest) / rate; m = months - days / 30; }
  else if (rate < 0) m = Math.min(months, (unrest - REVOLT.unrest) / -rate / 30 + 0.5); // calming: only the months still above the line
  if (m <= 0) return 0;
  return 1 - Math.pow(1 - revoltOdds(p), m);
}
/** Realm stability target now, or with some realm fields changed for a moment (e.g. warExhaustion). */
export function stabilityTarget(state, k, over = null) {
  const saved = {}; if (over) for (const f in over) { saved[f] = k[f]; k[f] = over[f]; }
  try { return clamp(stabilityBreakdown(state, k).reduce((s, [, v]) => s + v, 0), 0, 100); }
  finally { if (over) for (const f in saved) k[f] = saved[f]; }
}
/**
 * Home Front forecast (design section 7): the realm under a change of war exhaustion and/or tax. For each province:
 * happiness, yield and chance of revolt within 24 months. Calls the game's own happiness, stability and unrest rules.
 */
export function homeFront(state, k, { exhaustion = 0, months = 24, provinces = null } = {}) {
  const we = clamp((k.warExhaustion || 0) + exhaustion, 0, 100);
  const st0 = k.stability, ex0 = k.warExhaustion;
  // stability settles toward its target; with more exhaustion the target falls
  const stab = exhaustion ? stabilityTarget(state, k, { warExhaustion: we }) : k.stability;
  const out = []; let worst = 0, worstP = null, lostYield = 0;
  k.warExhaustion = we; k.stability = Math.min(st0, stab);
  try {
    for (const pid of provinces || k.provinces) {
      const p = state.provinces[pid]; if (!p?.stats) continue;
      if (p.controller !== k.id) {
        // occupied by an enemy: it cannot rise yet, but it comes back with the unrest it gathered (calming at 0.4 a day)
        if ((p.unrest || 0) < REVOLT.unrest) continue;
        const P = revoltChance(p, -0.4, months);
        out.push({ pid, happy: 0, P, occupied: true });
        if (P > worst) { worst = P; worstP = p; }
        continue;
      }
      const h = happinessTarget(state, p, k);
      const rate = unrestStep(state, p, k, p.unrest || 0, h, k.stability) - (p.unrest || 0);
      const P = revoltChance(p, rate, months);
      out.push({ pid, happy: h, P });
      if (P > worst) { worst = P; worstP = p; }
      lostYield += P * provinceYield(state, k, p);
    }
  } finally { k.warExhaustion = ex0; k.stability = st0; }
  return { provinces: out, worst, worstP, stability: stab, lostYield };
}

/** Months of income held above the corruption line (read from the economy's own figure). */
export function corruptionLine(k) { return Math.max(ECON.treasuryMin, k.stats?.treasuryCap ?? 0); }
/**
 * Price of gold (design section 4 and 8): 1 normally; more when a debt is likely within 6 months; less above the
 * corruption line, where idle gold loses ECON.corruption a month.
 */
export function goldPrice(k, mind, knobs) {
  const inc = income(k), net = inc - upkeepMonth(k) - (mind?.committed || 0);
  const six = k.res.gold + 6 * net;
  let price = 1;
  if (k.res.gold < 0) price = 1 + knobs.debtFear;
  else if (six < 0) price = 1 + knobs.debtFear * clamp(-six / Math.max(1, inc * 6), 0, 1);
  const chest = mind?.warChest || 0;
  if (chest > 0 && k.res.gold < chest) price += 0.5 * (chest - Math.max(0, k.res.gold)) / chest;
  const line = corruptionLine(k);
  // a crown held above the line leaks 1% a month: over five years unspent it keeps (0.99)^60 = 0.55 of its worth
  if (k.res.gold > line && price <= 1) price = Math.max(0.55, 1 - (1 - Math.pow(1 - ECON.corruption, 60)) * Math.min(1, (k.res.gold - line) / Math.max(1, line)));
  return price;
}
export const capitalOf = (state, k) => state.provinces[k.capital];
export { isCapital };
/**
 * Worth of provinces to k. Land taken from others keeps the unrest it gathered under occupation (the game does not
 * reset it), so a province near the revolt line is worth less: the chance it rises in two years, and the civil war.
 */
export const landWorth = (state, k, L, pids, extraUnrest = 0) => pids.reduce((s, pid) => {
  const p = state.provinces[pid]; const e = p && p.controller !== p.owner ? PEACE_STATS.get(p) || p.stats : p?.stats; // 1.4.7: occupied land by its peacetime yield (it produces nothing under occupation)
  const v = (e ? provinceYield(state, k, p, e) : 30) * L.A * 0.6;
  if (!p || (p.owner === k.id && p.controller === k.id)) return s + v; // our own occupied land comes back restless too
  const P = revoltChance(p, -0.4, 24, Math.min(150, (p.unrest || 0) + extraUnrest));
  return s + v * (1 - P) - P * L.inc * 2;
}, 0);
