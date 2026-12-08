// Economy audit: every 5 years, a median realm's flows and purchasing power (days of income per purchase).
import fs from 'node:fs';
import { createGame } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { buildCost } from '../src/economy/construction.js';
import { techCost, techPoints, researchRates } from '../src/economy/research.js';
import { storageCap } from '../src/economy/economy.js';
import { UNITS } from '../src/data/units.js';
import { TECH_IDS, TECHS } from '../src/data/techs.js';
const OUT = process.argv[2] || '/tmp/econ50.json', YEARS = +(process.argv[3] || 50);
const s = createGame({ seed: 'r12', numAI: 40, size: 'large', preset: 'balanced', observer: true });
const R = ['food', 'wood', 'stone', 'iron', 'gold'];
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
const prev = {}; const out = [];
const sample = (y) => {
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
  row.msPerDay = lastMs; row.landPerProv = per((k) => k.provinces.reduce((a, pid) => a + (s.provinces[pid].stats?.land || 0), 0) / k.provinces.length);
  row.foodShortRealms = al.filter((k) => k.foodShortageDays > 0).length;
  out.push(row); console.log(JSON.stringify(row));
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
};
let lastMs = 0;
tick(s); sample(0);
for (let y = 1; y <= YEARS; y++) { const t0 = Date.now(); for (let d = 0; d < 365; d++) tick(s); lastMs = Math.round((Date.now() - t0) / 365 * 10) / 10; if (y <= 5 || y % 5 === 0) sample(y); }
