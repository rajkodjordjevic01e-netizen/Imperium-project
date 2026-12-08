// 1.4.5 Treasurer's budget (design section 11): keep a reserve of upkeep months, then split what is left between
// the ministers by the active goals. Also the shared reserve helpers other systems use (province managers).
import { BUDGET, GOALS, MINISTER_IDS } from '../data/ai.js';
import { monthlyUpkeep } from './registry.js';

/** Gold the realm keeps back: months of upkeep (3, or 6 at war) plus bills already due. */
export function goldReserve(k, atWar = false) {
  const months = atWar || k.mind?.atWar ? BUDGET.reserveMonthsWar : BUDGET.reserveMonths;
  return Math.max(BUDGET.minReserve, monthlyUpkeep(k) * months + (k.upkeepDue || 0));
}
/** Gold above six months of bills (province managers invest only out of this). */
export function goldSurplus(k) { return k.res.gold - Math.max(3000, monthlyUpkeep(k) * 6) - (k.upkeepDue || 0); }
export const UPKEEP_BUDGET = BUDGET.upkeepShare;
/** Would `levelGold` more of building value keep recurring costs within 70% of gross income? (2% of price monthly) */
export function upkeepRoom(k, levelGold) {
  const gross = (k.stats?.prod?.gold || 0) * 30 + (k.lastTradeIncome || 0);
  return monthlyUpkeep(k) + levelGold * 0.02 <= gross * UPKEEP_BUDGET;
}
/** Minister shares from the active goals (averaged by goal weight); no goals -> Prosper's split. */
export function budgetSplit(mind) {
  const split = {}; for (const m of MINISTER_IDS) split[m] = 0;
  let tot = 0;
  for (const g of mind.goals || []) { const G = GOALS[g.type]; if (!G) continue; const w = g.weight ?? 1; tot += w; for (const m of MINISTER_IDS) split[m] += (G.ministers[m] || 0) * w; }
  if (!tot) { for (const m of MINISTER_IDS) split[m] = GOALS.prosper.ministers[m] || 0; return split; }
  for (const m of MINISTER_IDS) split[m] = Math.round(split[m] / tot * 1000) / 1000;
  return split;
}
/** Monthly: pools = (treasury above reserve) x share. Unspent gold simply stays in the treasury for next month. */
export function setBudget(state, k, mind) {
  const reserve = goldReserve(k);
  const spendable = Math.max(0, k.res.gold - reserve);
  const split = budgetSplit(mind);
  const pools = {}; for (const m of MINISTER_IDS) pools[m] = spendable * split[m];
  mind.budget = { day: state.day, reserve: Math.round(reserve), spendable: Math.round(spendable), split, pools };
  return mind.budget;
}
/** Take gold from a minister's pool (false if it cannot pay). Small sums (< 2% of the treasury) always pass. */
export function spend(mind, minister, gold, council = false) {
  const b = mind.budget; if (!b || !(gold > 0)) return true;
  if ((b.pools[minister] || 0) >= gold) { b.pools[minister] -= gold; return true; }
  // a clearly worthwhile project too big for one minister's share: the council funds it from all unspent shares
  if (council) {
    const total = Object.values(b.pools).reduce((a, x) => a + Math.max(0, x), 0);
    if (total < gold) return false;
    let left = gold - Math.max(0, b.pools[minister] || 0); b.pools[minister] = 0;
    for (const m in b.pools) { if (left <= 0) break; const take = Math.min(left, Math.max(0, b.pools[m])); b.pools[m] -= take; left -= take; }
    return true;
  }
  return false;
}
export const poolOf = (mind, minister) => mind.budget?.pools?.[minister] || 0;
