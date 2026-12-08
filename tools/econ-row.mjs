// Economy row for one moment of a campaign (used by econ-audit.mjs and simulate.js --audit).
import { buildCost } from '../src/economy/construction.js';
import { techCost, researchRates } from '../src/economy/research.js';
import { storageCap } from '../src/economy/economy.js';
import { UNITS } from '../src/data/units.js';
import { TECH_IDS, TECHS } from '../src/data/techs.js';
const R = ['food', 'wood', 'stone', 'iron', 'gold'];
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
export function econRow(s, y, lastMs) {
  const al = s.kingdoms.filter((k) => k.alive && k.provinces.length);
  const row = { year: y, realms: al.length };
  const per = (f) => Math.round(med(al.map(f)) * 10) / 10;
  row.provinces = per((k) => k.provinces.length); row.pop = per((k) => k.stats.pop); row.popPerProv = per((k) => k.stats.pop / k.provinces.length);
  row.workers = per((k) => k.stats.employed);
  for (const r of R) row['prod_' + r] = per((k) => k.stats.prod[r] || 0);
  row.tax = per((k) => k.stats.tax); row.marketGold = per((k) => (k.stats.prod.gold || 0) - (k.stats.tax || 0));
  row.upkeepGold = per((k) => k.stats.armyUpkeep.gold); row.upkeepFood = per((k) => k.stats.armyUpkeep.food); row.maint = per((k) => k.stats.maintenance);
  row.foodEaten = per((k) => k.stats.foodUse);
  for (const r of R) row['stock_' + r] = per((k) => k.res[r]);
  row.storage = per((k) => storageCap(s, k));
  row.soldiers = per((k) => k.stats.soldiers || 0); row.soldiersPerK = per((k) => 1000 * (k.stats.soldiers || 0) / Math.max(1, k.stats.pop));
  // purchasing power: days of the realm's own daily gold / wood income
  const houseLvl = (k) => { const p = s.provinces[k.capital]; return Math.min(10, (p.buildings?.houses || 0) + 1); };
  row.days_house_wood = per((k) => (buildCost(k, 'houses', houseLvl(k)).wood || 0) / Math.max(1, k.stats.prod.wood));
  row.days_houseL10_wood = per((k) => (buildCost(k, 'houses', 10).wood || 0) / Math.max(1, k.stats.prod.wood));
  row.days_uniL5_gold = per((k) => (buildCost(k, 'university', 5).gold || 0) / Math.max(1, k.stats.prod.gold));
  row.days_1000swords_gold = per((k) => 1000 * UNITS.swordsman.cost.gold / Math.max(1, k.stats.prod.gold));
  row.days_1000swords_iron = per((k) => 1000 * UNITS.swordsman.cost.iron / Math.max(1, k.stats.prod.iron));
  row.days_tech_gold = per((k) => { const t = TECH_IDS.filter((x) => !TECHS[x].gp); const L = Math.min(10, Math.round(t.reduce((a, x) => a + (k.techs[x] || 0), 0) / t.length) + 1); return (techCost('agriculture', L).gold || 0) / Math.max(1, k.stats.prod.gold); });
  row.techAvgLevel = per((k) => { const t = TECH_IDS.filter((x) => !TECHS[x].gp); return t.reduce((a, x) => a + (k.techs[x] || 0), 0) / t.length; });
  row.civilRate = per((k) => researchRates(s, k).civil); row.milRate = per((k) => researchRates(s, k).military);
  row.goldIncomeMonths = per((k) => k.res.gold / Math.max(1, k.stats.prod.gold * 30));
  row.buildingLevelsPerProv = per((k) => k.provinces.reduce((a, pid) => a + Object.values(s.provinces[pid].buildings || {}).reduce((x, v) => x + v, 0), 0) / k.provinces.length);
  row.prices = Object.fromEntries(Object.entries(s.market.goods).map(([g, x]) => [g, Math.round(x.price * 100) / 100]));
  row.msPerDay = lastMs;
  // 1.4.4: stock as share of storage, realm prices, solvency, wars, rebellions, gunpowder
  for (const g of ['food', 'wood', 'stone', 'iron']) { row['fill_' + g] = Math.round(med(al.map((k) => k.res[g] / Math.max(1, storageCap(s, k)))) * 100) / 100; row['rp_' + g] = Math.round(med(al.map((k) => k.rp?.[g] ?? 0)) * 100) / 100; }
  row.debtRealms = al.filter((k) => k.res.gold < 0).length; row.alive = al.length;
  row.happy = per((k) => k.provinces.reduce((a, pid) => a + s.provinces[pid].happiness, 0) / k.provinces.length);
  row.taxLevel = per((k) => k.taxLevel); row.foodRatio = Math.round(med(al.map((k) => k.foodRatio || 0)) * 100) / 100;
  row.worldPop = al.reduce((a, k) => a + k.stats.pop, 0);
  row.activeWars = s.wars.filter((w) => w.active).length;
  row.counts = { ...(s.stats?.counts || {}) };
  row.gunpowderRealms = al.filter((k) => (k.techs.gunpowder || 0) > 0).length;
  row.gunpowderStarted = al.filter((k) => k.research?.military?.id === 'gunpowder').length; row.gunpowderBestPct = Math.round(100 * Math.max(0, ...al.map((k) => k.research?.military?.id === 'gunpowder' ? k.research.military.progress / k.research.military.need : 0)));
  row.gunpowderQualified = al.filter((k) => ['smithing', 'siege_engineering', 'architecture', 'mining'].every((t) => (k.techs[t] || 0) >= 6)).length;
  row.foodShortRealms = al.filter((k) => k.foodShortageDays > 0).length;
  return row;
}
