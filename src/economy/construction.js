import { toPeople, priceLevel } from './coin.js';
import { CROWN } from '../data/nobles.js';
import { isAutonomous, managedReason } from '../territory/autonomy.js';
// Construction queues (per province) and building prerequisites. Resources are paid when an order is queued;
// cancelling refunds 100% of waiting orders and 60% of the order under construction.
import { CULTURE_GROUPS, groupOf } from '../data/cultures.js';
import { constructionBonus } from './workforce.js';
import { BUILDINGS, maxLevelOf, CAP_PRESTIGE } from '../data/buildings.js';
import { hasRes, payRes, addRes, scaleRes } from '../core/util.js';
import { lvl, isCapital, governorOf } from './economy.js';
import { TRAITS } from '../data/characters.js';

export const MAX_QUEUE = 4;
/** Highest level of b in this province: 10, or 11 in the capital (1.1 level cap). */
export function maxLevel(state, p, b) { return maxLevelOf(b, isCapital(state, p)); }
export function plannedLevel(p, b) { return lvl(p, b) + p.queue.filter((q) => q.b === b).length; }
export function buildCost(k, b, level) {
  const d = BUILDINGS[b]; const cg = CULTURE_GROUPS[groupOf(k.culture)]?.buildCost?.[b] || 0; // 1.2 culture discounts (e.g. Imperial Palace -15%)
  const c = scaleRes(d.cost, Math.pow(d.growth, level - 1) * Math.max(0.5, 1 + (k.mods.buildCost || 0) + cg));
  if (c.gold) c.gold = Math.round(c.gold * (k.matIndex ?? 1) * priceLevel(k)); // 1.4.4: builders' pay follows the world price of materials; 1.4.5.3 and the realm's price level
  return c;
}
/** 1.4.4: missing materials are bought automatically at the realm price (+10%). Returns { ok, buy, gold } or { ok: false }. */
export function purchasePlan(k, cost) {
  const buy = {}; let gold = 0;
  for (const r in cost) { if (r === 'gold') continue; const miss = (cost[r] || 0) - (k.res[r] || 0); if (miss > 0) { buy[r] = Math.ceil(miss); gold += Math.ceil(miss) * (k.rp?.[r] ?? { food: 0.5, wood: 0.7, stone: 0.9, iron: 1.4 }[r] ?? 1) * 1.1; } }
  gold = Math.ceil(gold);
  return k.res.gold >= (cost.gold || 0) + gold ? { ok: true, buy, gold } : { ok: false, buy, gold };
}
export function buildDays(state, k, p, b, level) {
  const d = BUILDINGS[b]; const gov = governorOf(state, p);
  let gm = 0; if (gov) for (const t of gov.traits) gm += TRAITS[t]?.governor?.buildTime || 0;
  return Math.max(2, Math.round(d.days * Math.pow(d.timeGrowth || 1.12, level - 1) * Math.max(0.3, 1 + (k.mods.buildTime || 0) + gm)));
}
/** Check whether kingdom k can queue building b in province p. Returns {ok, reason, cost, days, level} */
export function canBuild(state, k, p, b) {
  const d = BUILDINGS[b];
  if (!d) return { ok: false, reason: 'Unknown building.' };
  const level = plannedLevel(p, b) + 1;
  const cost = buildCost(k, b, level), days = buildDays(state, k, p, b, level);
  const r = (reason) => ({ ok: false, reason, cost, days, level });
  if (p.owner !== k.id) return r('You do not own this province.');
  if (p.controller !== k.id) return r('The province is occupied by an enemy.');
  if (level > maxLevel(state, p, b)) return r(level > d.max && !isCapital(state, p) ? `Level ${d.max} is the limit outside the capital.` : `Maximum level (${maxLevel(state, p, b)}) reached.`);
  if (d.capitalOnly && !isCapital(state, p)) return r('Can only be built in the capital.');
  if (d.coastal && !p.coastal) return r('Requires a coastal province.');
  { const g = CROWN.govs[k.government]; if (g?.maxBuilding && p.direct && p.id !== k.capital && level > g.maxBuilding) return r(`${g.name}: no building above level ${g.maxBuilding}.`); }
  if (p.queue.length >= MAX_QUEUE) return r(`Construction queue is full (${MAX_QUEUE}).`);
  if (d.req) for (const rb in d.req) if (plannedLevel(p, rb) < d.req[rb]) return r(`Requires ${BUILDINGS[rb].name} level ${d.req[rb]}.`);
  if (d.reqTech) for (const t in d.reqTech) if ((k.techs[t] || 0) < d.reqTech[t]) return r(`Requires the ${t} technology level ${d.reqTech[t]}.`);
  if (p.happiness < 10 && p.unrest > 50) return r('The province is in open rebellion.');
  if (k.res.gold < 0) return r('The treasury is in debt: construction is suspended.');
  if (!hasRes(k.res, cost)) { const pl = purchasePlan(k, cost); if (!pl.ok) return r('Not enough resources.'); return { ok: true, cost, days, level, buy: pl }; } // 1.4.4: buys what is missing
  return { ok: true, cost, days, level };
}
export function queueBuilding(state, k, p, b, opts = {}) {
  // 1.4.2: the player orders buildings only in the capital; elsewhere the province's manager builds by its policy
  if (!opts.steward && k.isPlayer && !k.autoManage && isAutonomous(k, p)) return { ok: false, reason: managedReason(state, p) };
  const c = canBuild(state, k, p, b);
  if (!c.ok) return c;
  if (c.buy) { for (const r in c.buy.buy) k.res[r] += c.buy.buy[r]; k.res.gold -= c.buy.gold; if (k.ledger) k.ledger.imports = (k.ledger.imports || 0) + c.buy.gold; }
  payRes(k.res, c.cost);
  p.queue.push({ b, level: c.level, days: c.days, left: c.days, cost: c.cost });
  return c;
}
export function cancelBuilding(state, k, p, index) {
  if (k.isPlayer && !k.autoManage && isAutonomous(k, p)) return { ok: false, reason: managedReason(state, p) };
  const q = p.queue[index]; if (!q || p.owner !== k.id) return { ok: false, reason: 'Nothing to cancel.' };
  // cancelling an earlier level of the same building also removes later levels of it (they depend on it)
  const removed = p.queue.filter((x, i) => i === index || (i > index && x.b === q.b));
  for (const x of removed) { const f = x === p.queue[0] && x.left < x.days ? 0.6 : 1; addRes(k.res, x.cost, f); if (x.baron) { p.purse = (p.purse || 0) + x.baron * f; toPeople(state, k, -x.baron * f); } } // 1.3: baron orders refund the baron's purse
  p.queue = p.queue.filter((x) => !removed.includes(x));
  return { ok: true, removed: removed.length };
}
/** 1.1: pay gold to finish the order under construction now: 1.5x the value of the remaining share of its cost. */
const VALUE = { gold: 1, wood: 0.7, stone: 0.9, iron: 1.4, food: 0.5 };
export function hurryCost(state, k, p) {
  const q = p.queue[0]; if (!q) return 0;
  let v = 0; for (const r in q.cost) v += (q.cost[r] || 0) * (VALUE[r] || 1);
  return Math.ceil(v * 1.5 * Math.max(0, q.left) / Math.max(1, q.days)) + 50;
}
export function hurryConstruction(state, k, p) {
  if (k.isPlayer && !k.autoManage && isAutonomous(k, p)) return { ok: false, reason: managedReason(state, p) };
  const q = p.queue[0]; if (!q || p.owner !== k.id || p.controller !== k.id) return { ok: false, reason: 'Nothing is being built.' };
  const c = hurryCost(state, k, p);
  if (k.res.gold < c) return { ok: false, reason: `Hurrying costs ${c} gold.` };
  k.res.gold -= c; q.left = 0.01;
  return { ok: true, gold: c };
}
/** Daily: advance the first order of each province queue. Returns completed {pid, b, level} list */
export function constructionTick(state, k) {
  const done = [];
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    if (!p.queue.length || p.controller !== k.id) continue;
    if (p.happiness < 10 && p.unrest > 50) continue; // rebellion halts construction
    const q = p.queue[0];
    q.left -= 1 + constructionBonus(p); // 1.1: construction workers speed up building (+5% per 100, max +50%)
    if (q.left <= 0) {
      p.queue.shift();
      p.buildings[q.b] = q.level;
      if (q.level > BUILDINGS[q.b].max) k.prestige = (k.prestige || 0) + CAP_PRESTIGE; // capital-only level 11
      if (q.b === 'fortress') p.wallHp = 0; // walls recalculated by military module (full HP on new level)
      done.push({ pid, b: q.b, level: q.level });
    }
  }
  return done;
}
