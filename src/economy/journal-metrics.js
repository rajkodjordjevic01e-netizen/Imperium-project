// 1.4.5.2 Run Journal: what the economy reports every year (see src/dev/journal/registry.js).
import { registerMetrics } from '../dev/journal/registry.js';
import { buildCost } from './construction.js';
import { realmPrice, GOODS } from './realmmarket.js';
import { MARKET } from './market.js';
import { worldCoin, expectedCoin, coinWorld } from './coin.js';

const income = (k) => (k.stats?.prod?.gold || 0); // gross gold per day
const goodValue = (k, cost) => Object.entries(cost).reduce((t, [r, n]) => t + (r === 'gold' ? n : n * realmPrice(k, r)), 0);
const foodUseDay = (k) => (k.stats?.foodUse || 0) + (k.stats?.armyUpkeep?.food || 0);

registerMetrics('economy', [
  { id: 'gold', kind: 'realm', label: 'Treasury (gold)', value: (s, k) => k.res.gold },
  { id: 'incomeMonth', kind: 'realm', label: 'Gross gold income per month', value: (s, k) => income(k) * 30 },
  { id: 'treasuryMonths', kind: 'realm', label: 'Treasury in months of income', value: (s, k) => k.res.gold / Math.max(1, income(k) * 30) },
  { id: 'debtShare', kind: 'world', label: 'Share of realms in debt (%)', value: (s, c) => 100 * c.alive.filter((k) => k.res.gold < 0).length / Math.max(1, c.alive.length) },
  { id: 'foodMonths', kind: 'realm', label: 'Food stock in months of use', value: (s, k) => k.res.food / Math.max(1, foodUseDay(k) * 30) },
  { id: 'famineProvShare', kind: 'world', label: 'Owned provinces in famine (%)', value: (s, c) => 100 * c.owned.filter((p) => (p.famine || 0) > 0).length / Math.max(1, c.owned.length) },
  { id: 'univ5Days', kind: 'realm', label: 'University 5 in days of gold income', value: (s, k) => goodValue(k, buildCost(k, 'university', 5)) / Math.max(1, income(k)) },
  { id: 'worldPrice', kind: 'world', label: 'World price per good', value: (s) => Object.fromEntries(GOODS.map((g) => [g, s.market?.goods?.[g]?.price ?? null])) },
  // where each world price sits between its floor (0) and its cap (1): the journal's cap/floor check reads this
  { id: 'priceBand', kind: 'world', label: 'World price position, 0 = floor, 1 = cap', value: (s) => Object.fromEntries(GOODS.map((g) => { const b = MARKET.basePrice[g], p = s.market?.goods?.[g]?.price; return [g, p == null ? null : (p - b * MARKET.minPrice) / (b * MARKET.maxPrice - b * MARKET.minPrice)]; })) },
  { id: 'realmPriceMedian', kind: 'world', label: 'Median realm price per good', value: (s, c) => Object.fromEntries(GOODS.map((g) => [g, c.median(c.alive.map((k) => realmPrice(k, g)))])) },
  { id: 'stockMedian', kind: 'world', label: 'Median realm stockpile per good', value: (s, c) => Object.fromEntries(['food', 'wood', 'stone', 'iron'].map((g) => [g, c.median(c.alive.map((k) => k.res[g] || 0))])) },
  { id: 'taxLevels', kind: 'world', label: 'Realms per tax level', value: (s, c) => c.alive.reduce((m, k) => { m[k.taxLevel] = (m[k.taxLevel] || 0) + 1; return m; }, {}) },
  // 1.4.5.3 "Money from silver": where the coin is and whether the books balance
  { id: 'corruptionShare', kind: 'realm', label: 'Corruption, % of last year\'s gross income', value: (s, k) => (k.lastYear?.income > 0 ? 100 * k.lastYear.corruption / k.lastYear.income : null) },
  { id: 'coinFactor', kind: 'realm', label: 'People\'s coin against a month of output value (1 = the 1.4.5.2 level)', value: (s, k) => k.coinFactor ?? null },
  { id: 'peopleCoin', kind: 'realm', label: 'Coin held by the people', value: (s, k) => k.coin ?? null },
  { id: 'purses', kind: 'realm', label: 'Coin in province funds', value: (s, k) => k.provinces.reduce((t, pid) => t + (s.provinces[pid].purse || 0), 0) },
  { id: 'worldCoin', kind: 'world', label: 'All coin in the world', value: (s) => worldCoin(s) },
  { id: 'coinFlows', kind: 'world', label: 'Coin since the start: minted, paid in from abroad, carried abroad, worn, created outside the books', value: (s) => { const w = coinWorld(s); return { minted: w.minted, abroadIn: w.abroadIn, abroadOut: w.abroadOut, worn: w.worn, created: w.created + w.voided, merchants: w.pool }; } },
  { id: 'coinBooksError', kind: 'world', label: 'Coin books: actual minus expected, % of world coin', value: (s) => { const a = worldCoin(s); return s.coin?.ready ? 100 * (a - expectedCoin(s)) / Math.max(1, Math.abs(a)) : null; } },
  { id: 'buildingsQueued', kind: 'realm', label: 'Buildings in construction', value: (s, k) => k.provinces.reduce((t, pid) => t + (s.provinces[pid].queue?.length || 0), 0) },
]);
