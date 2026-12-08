import { book, toPool, fromPool, poolDaily } from './coin.js';
// Global market with finite liquidity. Each good has a merchant stock; prices rise as stock is bought out and fall as
// it is flooded. Stock relaxes toward an equilibrium that follows world production. Fees and monthly transport
// capacity prevent unlimited arbitrage. Wars put caravans at risk.
import { TRADE_GOODS, clamp, isMonthStart } from '../core/util.js';
import { lvl, effLvl } from './economy.js';
import { ECO2 } from '../data/balance.js';
import { materialIndex } from './realmmarket.js';

export const MARKET = { basePrice: { food: 0.5, wood: 0.7, stone: 0.9, iron: 1.4 }, elasticity: 0.8, regen: 0.01, baseFee: 0.08, minPrice: 0.1, maxPrice: 4.0, transportBase: 3000, transportPerMarket: 1200,
  demand: { food: 0.015, wood: 0.004, stone: 0.003, iron: 0.004 } }; // daily share of merchant stock consumed per 20M world population (1.1)

export function initMarket(state) {
  const goods = {};
  for (const g of TRADE_GOODS) goods[g] = { price: MARKET.basePrice[g], stock: 0, eq: 0, hist: [] };
  const mk = { goods, volume: 0 };
  // equilibrium stock ≈ 20 days of world production of the good (computed once kingdoms exist; fallback constant)
  for (const g of TRADE_GOODS) { goods[g].eq = 60000; goods[g].stock = 60000; }
  return mk;
}
export function priceFor(mk, g, stock = mk.goods[g].stock) {
  const d = mk.goods[g];
  return clamp(MARKET.basePrice[g] * Math.pow(d.eq / Math.max(1, stock), MARKET.elasticity), MARKET.basePrice[g] * MARKET.minPrice, MARKET.basePrice[g] * MARKET.maxPrice);
}
export function fee(state, k) {
  let best = 0; for (const pid of k.provinces) best = Math.max(best, effLvl(state.provinces[pid], 'market'));
  return clamp(MARKET.baseFee - best * 0.003 + (k.mods.marketFee || 0), 0.02, 0.2);
}
export function transportCap(state, k) {
  let m = 0, w = 0; for (const pid of k.provinces) { const p = state.provinces[pid]; m += effLvl(p, 'market'); w += p.workers?.market || 0; }
  return Math.round((MARKET.transportBase + m * MARKET.transportPerMarket + w / 100 * 10) * (1 + (k.mods.transport || 0)));
}
/** Quote: total gold for buying (qty>0) or selling (qty<0) qty units, walking the price curve. */
export function quote(state, k, g, qty) {
  const mk = state.market; let stock = mk.goods[g].stock; let total = 0;
  const steps = 20, chunk = qty / steps;
  for (let i = 0; i < steps; i++) { const p = priceFor(mk, g, stock - chunk / 2); total += p * chunk; stock -= chunk; }
  const f = fee(state, k);
  return qty > 0 ? { gold: Math.ceil(total * (1 + f)), fee: f, avg: total / qty } : { gold: Math.floor(-total * (1 - f)), fee: f, avg: total / qty };
}
export function trade(state, k, g, qty, rng) {
  if (!TRADE_GOODS.includes(g) || !qty) return { ok: false, msg: 'Invalid trade.' };
  qty = Math.round(qty);
  const mk = state.market, d = mk.goods[g];
  const used = (k.marketTrades.buy || 0) + (k.marketTrades.sell || 0);
  const cap = transportCap(state, k);
  if (used + Math.abs(qty) > cap) return { ok: false, msg: `Transport capacity exceeded (${Math.round(cap - used)} of ${cap} left this month). Build markets or research Transportation.` };
  if (qty > 0) {
    if (qty > d.stock * 0.5) return { ok: false, msg: 'The market does not have that much stock.' };
    const q = quote(state, k, g, qty);
    if (k.res.gold < q.gold) return { ok: false, msg: `Not enough gold (need ${q.gold}).` };
    if (k.res[g] + qty > k.storage) return { ok: false, msg: 'Not enough storage space.' };
    book(state, k, -q.gold); toPool(state, q.gold); d.stock -= qty;
    let got = qty; let lost = 0;
    if (atWar(state, k.id) && rng && rng.chance(0.15)) { lost = Math.round(qty * rng.float(0.2, 0.5)); got -= lost; }
    k.res[g] += got; k.marketTrades.buy += qty; mk.volume += q.gold;
    d.price = priceFor(mk, g);
    return { ok: true, gold: q.gold, qty: got, lost, msg: lost ? `Bought ${qty} ${g} for ${q.gold} gold, but raiders seized ${lost} on the road.` : `Bought ${qty} ${g} for ${q.gold} gold.` };
  } else {
    const n = -qty;
    if (k.res[g] < n) return { ok: false, msg: `Not enough ${g}.` };
    const q = quote(state, k, g, qty);
    k.res[g] -= n; d.stock += n; book(state, k, fromPool(state, q.gold, true)); d.stock -= n * (state.coin?.lastForeign || 0); k.marketTrades.sell += n; mk.volume += q.gold;
    d.price = priceFor(mk, g);
    return { ok: true, gold: q.gold, qty: n, msg: `Sold ${n} ${g} for ${q.gold} gold.` };
  }
}
function atWar(state, kid) { return state.wars.some((w) => w.active && (w.att.includes(kid) || w.def.includes(kid))); }

/** Daily (1.4.4 economy 2): the world target stock is 10 days of what all realms use; stocks drain 1% a day as goods
 *  are used up abroad. Prices follow stock against target (many sellers: cheap; little supply: dear). Monthly transport reset. */
export function marketTick(state) {
  const mk = state.market;
  if (isMonthStart(state.day)) {
    const use = { food: 0, wood: 0, stone: 0, iron: 0 };
    for (const k of state.kingdoms) if (k.alive && k.use) for (const g of TRADE_GOODS) use[g] += k.use[g] || 0;
    for (const g of TRADE_GOODS) { const d = mk.goods[g]; d.eq = Math.max(2000, use[g] * ECO2.worldDays); /* 1.4.5 (D-122): no upper cap; the 5M cap made food ever cheaper once the world outgrew it */ if (!mk.eco2) d.stock = d.eq; }
    mk.eco2 = true; // 1.4.4: first month (or a migrated save) starts at the target, prices at base
    for (const k of state.kingdoms) k.marketTrades = { buy: 0, sell: 0 };
    mk.worldPop = state.kingdoms.reduce((t, k) => t + (k.alive ? (k.stats?.pop || 0) : 0), 0);
    for (const g of TRADE_GOODS) { const d = mk.goods[g]; d.hist.push(Math.round(d.price * 1000) / 1000); if (d.hist.length > 60) d.hist.shift(); }
    const mi = materialIndex(state); for (const k of state.kingdoms) k.matIndex = mi; // building gold prices follow materials
  }
  let abroad = 0; for (const g of TRADE_GOODS) { const d = mk.goods[g]; abroad += d.stock * ECO2.worldDrain * d.price; }
  const paid = poolDaily(state, abroad, isMonthStart(state.day)); // 1.4.5.3: foreign buyers take what their purse pays for (D-130);
  // stock beyond what the world market can hold is dumped abroad for nothing or spoils, up to the full drain at twice the norm (D-140)
  for (const g of TRADE_GOODS) { const d = mk.goods[g]; d.stock = Math.max(1, d.stock * (1 - ECO2.worldDrain * Math.max(paid, clamp(d.stock / Math.max(1, d.eq) - 1, 0, 1)))); d.price += (priceFor(mk, g) - d.price) * ECO2.worldMove; } // 1.4.4: prices move 5% a day toward their level
}
