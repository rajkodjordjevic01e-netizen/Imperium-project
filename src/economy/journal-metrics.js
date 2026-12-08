// 1.4.5.2 Run Journal: what the economy reports every year (see src/dev/journal/registry.js).
import { registerMetrics } from '../dev/journal/registry.js';
import { buildCost } from './construction.js';
import { realmPrice, GOODS } from './realmmarket.js';
import { MARKET } from './market.js';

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
  { id: 'buildingsQueued', kind: 'realm', label: 'Buildings in construction', value: (s, k) => k.provinces.reduce((t, pid) => t + (s.provinces[pid].queue?.length || 0), 0) },
]);
