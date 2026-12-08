import { book, toPeople, toPool, fromPool, exportEagerness, merchantsCanPay, importsMonthly, coinWorld } from './coin.js';
// 1.4.4 economy 2 "Land, Labour, Market" (docs/DESIGN_ECONOMY_2.md): the realm market runs itself.
// Each realm measures what it uses of every good (people, armies, construction, recruiting), sets its own price from the
// world price and its local scarcity, and once a month sells what is above 150 days of use and buys when below 30 days.
// Sales pay the crown its tax share as export duty; purchases are paid in full. The world market (market.js) takes the
// other side: many sellers drive world prices down, little supply drives them up.
import { ECO2 } from '../data/balance.js';
import { TAX_LEVELS } from '../data/politics.js';
import { clamp } from '../core/util.js';
import { BASE_PRICE } from './workforce.js';

export const GOODS = ['food', 'wood', 'stone', 'iron'];
const lvlOf = (p, b) => p.buildings?.[b] || 0;
/** Current realm price of a good (world price before the realm has its own). */
export function realmPrice(k, g) { return k.rp?.[g] ?? BASE_PRICE[g]; }
/** Minimum daily use of a good (what the people alone use). */
export function baseUse(k, g) { const pop = k.stats?.pop || 0; return g === 'food' ? pop * ECO2.food : pop * (ECO2.needs[g] || 0); }
/** Daily: measure use, update realm prices (10% a day toward their target) and the realm's food ratio. */
export function realmMarketDaily(state, k, s, start) {
  const use = k.use || (k.use = {}); const rp = k.rp || (k.rp = {}); const end = k.resEnd || {};
  for (const g of GOODS) {
    const spent = end[g] != null ? Math.max(0, end[g] - start[g]) : 0; // taken by construction, recruiting, research... since yesterday
    const own = g === 'food' ? s.foodUse + s.armyUpkeep.food : s.pop * (ECO2.needs[g] || 0) + (g === 'iron' ? s.armyUpkeep.iron || 0 : 0);
    const u = own + spent;
    use[g] = use[g] == null || !Number.isFinite(use[g]) ? u : use[g] + (u - use[g]) / 60;
    const w = state.market?.goods?.[g]?.price ?? BASE_PRICE[g];
    const local = clamp(Math.pow(level(k, g, 'localDays', 'local') / Math.max(1, k.res[g]), ECO2.localElastic), ECO2.localMin, ECO2.localMax);
    const cur = Number.isFinite(rp[g]) ? rp[g] : w;
    rp[g] = cur + (w * local - cur) * ECO2.localMove;
  }
  // food ratio (monthly-ish average): production plus what the stores can give, against what is eaten
  const eat = Math.max(1, s.foodUse + s.armyUpkeep.food);
  const days = k.res.food / eat;
  const ratio = (s.prod.food + (k.lastFoodBought || 0) / 30) / eat * (days > 120 ? 1.05 : days < 15 ? 0.9 : 1);
  k.foodRatio = k.foodRatio == null || !Number.isFinite(k.foodRatio) ? ratio : k.foodRatio + (ratio - k.foodRatio) / 30;
  k.resEnd = { food: k.res.food, wood: k.res.wood, stone: k.res.stone, iron: k.res.iron };
}
/** A stock level: so many days of use, but never more than a share of storage. */
export function level(k, g, daysKey, shareKey) {
  const u = Math.max(k.use?.[g] || 0, baseUse(k, g), 1);
  return Math.min(u * ECO2[daysKey], (k.storage || 1e9) * ECO2.storeShare[shareKey]);
}
/** Fee of the realm's automatic trade: 8%, less 0.5% per level of the best Harbor and 0.3% per level of the best Roads. */
export function tradeFee(state, k) {
  let hb = 0, rd = 0; for (const pid of k.provinces) { const p = state.provinces[pid]; hb = Math.max(hb, lvlOf(p, 'harbor')); rd = Math.max(rd, lvlOf(p, 'roads')); }
  return Math.max(ECO2.feeMin, ECO2.fee - hb * ECO2.feeHarbor - rd * ECO2.feeRoads + (k.mods?.marketFee || 0));
}
const bestMarket = (state, k) => { let m = 0; for (const pid of k.provinces) m = Math.max(m, lvlOf(state.provinces[pid], 'market')); return m; };
/** Monthly: sell surplus above 150 days of use (down to 120), buy below 30 days (up to 60) while gold allows. */
export function realmTradeMonthly(state, k) {
  const mk = state.market; if (!mk || !k.use) return;
  const fee = tradeFee(state, k), sale = 1 + bestMarket(state, k) * ECO2.marketSale;
  const share = TAX_LEVELS[k.taxLevel]?.share ?? 0.16;
  const log = { sold: {}, bought: {}, duty: 0, paid: 0 };
  let foodBought = 0;
  for (const g of GOODS) {
    const d = mk.goods[g]; if (!d) continue;
    const stock = k.res[g];
    const eager = g === 'food' ? Math.max(0.7, exportEagerness(k)) : exportEagerness(k); // 1.4.5.3: coin-poor realms export sooner
    const unitSale = d.price * sale * (1 - fee), canPay = merchantsCanPay(state) / Math.max(0.001, unitSale);
    if (stock > level(k, g, 'sellAbove', 'sellAbove') * eager && canPay >= 1) {
      const q = Math.min(stock - level(k, g, 'sellTo', 'sellTo') * eager, canPay); // merchants buy only what they can pay for
      // 1.4.5.3: the merchants pay in coin; the crown takes its duty and the rest is the sellers' coin
      const paid = fromPool(state, q * unitSale), gold = paid * share;
      // goods bought with foreign coin leave for distant lands; the rest stays on the world market
      k.res[g] -= q; d.stock += q * (1 - (coinWorld(state).lastForeign || 0)); book(state, k, gold); toPeople(state, k, paid - gold); log.sold[g] = Math.round(q); log.duty += gold;
      if (k.ledger) k.ledger.trade = (k.ledger.trade || 0) + gold;
    } else if (stock < level(k, g, 'buyBelow', 'buyBelow')) {
      let q = Math.min(level(k, g, 'buyTo', 'buyTo') - stock, d.stock * 0.1);
      const unit = d.price * (1 + fee);
      const budget = Math.max(0, k.res.gold) * (g === 'food' ? 0.6 : 0.25);
      q = Math.min(q, budget / Math.max(0.01, unit), Math.max(0, k.storage - stock));
      if (q >= 1) {
        const cost = q * unit; book(state, k, -cost); toPool(state, cost); k.res[g] += q; d.stock -= q; log.bought[g] = Math.round(q); log.paid += cost;
        if (g === 'food') foodBought = q;
        if (k.ledger) k.ledger.imports = (k.ledger.imports || 0) + cost;
        if (k.resEnd) k.resEnd[g] = (k.resEnd[g] ?? stock) + q; // a purchase is not use
      }
    }
    if (k.resEnd && log.sold[g]) k.resEnd[g] = k.res[g]; // a sale is not use either
  }
  importsMonthly(state, k); // 1.4.5.3: coin-rich people buy foreign wares
  k.lastFoodBought = foodBought;
  k.lastTrade = { sold: log.sold, bought: log.bought, duty: Math.round(log.duty), paid: Math.round(log.paid), fee: Math.round(fee * 1000) / 1000 };
}
/** World material price index (wood, stone, iron against base, 0.5..2): building gold prices follow it. */
export function materialIndex(state) {
  const mk = state.market; if (!mk) return 1;
  let v = 0; for (const g of ['wood', 'stone', 'iron']) v += (mk.goods[g]?.price ?? BASE_PRICE[g]) / BASE_PRICE[g];
  return clamp(v / 3, ECO2.matIndexMin, ECO2.matIndexMax);
}
