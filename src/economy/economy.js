import { settleCoin, coinDaily, collectTaxes, mintSilver, book, toPeople, toPool, coinFactor, silverBase, priceLevel } from './coin.js';
import { crownYield, crownAdmin } from '../territory/crown.js';
import { arsenalUpkeepCut } from '../military/armies.js';
// Economy: production, employment, taxation, consumption, upkeep, population, happiness and stability.
// All economic formulas live in this file + data tables. ECON holds the tunable constants.
import { crownShare, legitimacyEffects } from '../nobles/houses.js';
import { BARONS } from '../data/nobles.js';
import { foreignShare, ownShare } from '../culture/culture.js';
import { CULTURE_RULES } from '../data/cultures.js';
import { FAITH } from '../data/faiths.js';
import { foodSeason } from '../world/seasons.js';
import { fleetUpkeepDaily } from '../naval/fleets.js';
import { TERRAIN, RIVER_MODS, COAST_MODS } from '../data/terrain.js';
import { BUILDINGS, levelScale } from '../data/buildings.js';
import { chronicle } from '../events/history.js';
import { UNITS } from '../data/units.js';
import { TAX_LEVELS, GOVERNMENTS } from '../data/politics.js';
import { paidGarrison } from '../military/freegarrison.js';
import { strataTaxMult, nobleTick, nobles, peasants } from './strata.js';
import { TRAITS } from '../data/characters.js';
import { computeMods } from '../core/modifiers.js';
import { restlessness } from './monthly.js';
import { WORK, SECTORS, workforceOf, ensureWork, workforceTick, sectorOutput } from './workforce.js';
import { clamp, DAYS_PER_YEAR, isMonthStart } from '../core/util.js';
import { ECON, PROD, HAPPY, STAB, SHORTAGE, ROLES, ECO2 } from '../data/balance.js';
import { realmMarketDaily, realmTradeMonthly, realmPrice } from './realmmarket.js';

/** 1.4.6.6: war weariness above the free threshold (HAPPY.warExhaustionFree) is what hurts happiness and stability. */
export const weariness = (k) => Math.max(0, (k.warExhaustion || 0) - HAPPY.warExhaustionFree);
export { ECON, PROD, HAPPY, STAB, SHORTAGE } from '../data/balance.js';

export function lvl(p, b) { return p.buildings[b] || 0; }
/** Level times the building's per-level effect scale (1.1 level cap: old 20-level buildings count double). */
export function effLvl(p, b) { return (p.buildings[b] || 0) * levelScale(b); }
export function isCapital(state, p) { return p.owner !== null && state.kingdoms[p.owner]?.capital === p.id; }
export function governorOf(state, p) { const c = p.governor != null ? state.chars[p.governor] : null; return c && c.alive ? c : null; }

function governorBonus(c) {
  const g = { prod: 0, tax: 0, happiness: 0, rebellion: 0, buildTime: 0, research: 0, stability: 0 };
  if (!c) return g;
  g.prod += c.skills.admin * 0.008; g.tax += c.skills.admin * 0.008; g.happiness += Math.floor(c.skills.diplomacy / 5); g.stability += c.skills.admin / 8;
  for (const t of c.traits) { const e = TRAITS[t]?.governor; if (e) for (const k in e) g[k] = (g[k] || 0) + e[k]; }
  if (c.loyalty < 30) g.tax -= 0.1; // embezzlement
  return g;
}

export function housingOf(state, p, k) {
  const t = TERRAIN[p.terrain];
  return Math.round((ECON.baseHousing * t.housing * Math.sqrt(p.cells / 44) + lvl(p, 'houses') * ECO2.shelterPerHouse + (p.extraShelter || 0)) * (1 + (k?.mods.housing || 0)) * (isCapital(state, p) ? 1.25 : 1) * (p.river ? 1.1 : 1));
}

export function overextension(state, k) {
  return Math.max(0, adminUsed(state, k) - k.mods.adminCapTotal);
}
/** 1.3 admin budget (approved): each province 1, direct rule +1 (2 in all, the capital excepted), a province annexed in
 *  the last 5 years 3, each accepted culture 1. Palace, Town Hall, techs and the ruler raise the capacity. */
export function adminUsed(state, k) { return adminBreakdown(state, k).reduce((a, [, v]) => a + v, 0); }
export function adminBreakdown(state, k) {
  let direct = crownAdmin(state, k), annexed = 0;
  for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.annexedDay != null && state.day - p.annexedDay < 1800) annexed++; }
  return [['Provinces', k.provinces.length], ['Crown lands', direct], ['Recent annexations', annexed * 2], ['Accepted cultures', (k.acceptedCultures || []).length]].filter(([, v]) => v);
}

/** 1.4.7: each province's last economy while not occupied (not saved; the AI's land worth reads it, ai/model.js). */
export const PEACE_STATS = new WeakMap();
/** Compute a province's economy for the day. Pure (no state change), result cached on p.stats. */
export function provinceEconomy(state, p, k) {
  const t = TERRAIN[p.terrain];
  const m = k.mods;
  const gov = governorBonus(governorOf(state, p));
  const occupied = p.controller !== p.owner;
  // 1.1 workforce sliders (economy/workforce.js): 60% of peasants work; nobles never do
  ensureWork(p, k);
  const labor = workforceOf(p);
  const workers = p.workers;
  const employed = Math.min(labor, SECTORS.reduce((a, s2) => a + (workers[s2] || 0), 0));
  const unemployed = Math.max(0, labor - employed);
  const happyEff = p.happiness >= PROD.happyFull ? 1 : p.happiness >= PROD.happyRiot ? 0.75 + (p.happiness - PROD.happyRiot) / 100 : 0.5;
  const riot = p.happiness < PROD.happyRiot, rebellion = p.happiness < PROD.rebellionHappy && p.unrest > PROD.rebellionUnrest;
  const ox = overextension(state, k) * ECON.overextensionProd * (1 + (m.overextension || 0));
  const colonyEff = p.colony ? clamp(ECON.colonyBaseEff + (m.colonyEff || 0), 0.3, 1) : 1;
  const general = (1 + lvl(p, 'guildhall') * PROD.guildhall + lvl(p, 'fortress') * PROD.fortress + gov.prod + (isCapital(state, p) ? PROD.capital : 0)) * happyEff * (1 - p.devastation * 0.7) * Math.max(0.3, 1 - ox) * colonyEff * (state.preset.resourceMult || 1) * (rebellion || occupied ? 0 : 1);
  const prod = { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 };
  // 1.4.4 economy 2: smooth diminishing returns on the province's land (workforce.js), realm prices, tax on value
  const out = {}; for (const s2 of SECTORS) out[s2] = sectorOutput(p, s2, workers[s2] || 0, k);
  prod.food = out.farm * foodSeason(state, p) * (1 + (m.food || 0)) * general; // 1.1 seasons: harvests by climate
  prod.wood = out.lumber_mill * (1 + (m.wood || 0)) * general;
  prod.stone = out.quarry * (1 + (m.stone || 0)) * general;
  prod.iron = out.iron_mine * (1 + (m.iron || 0)) * general;
  const tradeMult = (1 + (m.trade || 0) + lvl(p, 'roads') * PROD.roadsTrade + lvl(p, 'harbor') * PROD.harborTrade) * (p.coastal ? COAST_MODS.trade : 1);
  let merchant = out.market * tradeMult * general;
  // 1.3 Guildhall: a specialised guild boosts one product
  const guild = guildOf(p); if (guild) { const g = ROLES.guilds[guild]; if (g.res === 'gold') merchant *= 1 + lvl(p, 'guildhall') * g.per; else prod[g.res] *= 1 + lvl(p, 'guildhall') * g.per; }
  const value = prod.food * realmPrice(k, 'food') + prod.wood * realmPrice(k, 'wood') + prod.stone * realmPrice(k, 'stone') + prod.iron * realmPrice(k, 'iron') + merchant;
  const valueBase = prod.food * 0.5 + prod.wood * 0.7 + prod.stone * 0.9 + prod.iron * 1.4 + merchant; // 1.4.5.3: real output (base prices) for the price level
  const taxLevel = p.taxOverride ?? k.taxLevel;
  const tax = riot || occupied ? 0 : value * TAX_LEVELS[taxLevel].share * (1 + (m.tax || 0) + lvl(p, 'town_hall') * ECO2.townHall + gov.tax) * strataTaxMult(p) * (1 + CULTURE_RULES.foreignTax * foreignShare(state, p)) * (p.pop > 0 ? 1 - (p.clergy || 0) / p.pop : 1) * coinFactor(k); // 1.2: clergy pay no tax; 1.4.5.3: only coin the people hold can be taxed
  prod.gold = tax;
  // 1.3 barons: the crown gets 90% of a baron province (less what a disloyal baron skims); the baron invests 10% there
  const cy = crownYield(state, k, p); if (cy) { prod.gold = (prod.gold - tax) * cy.gold + tax * cy.tax; for (const r in prod) prod[r] *= cy.all; } // 1.4.2 crown lands by government
  const share = crownShare(state, p); let baronGold = 0;
  if (share < 1) { baronGold = prod.gold * BARONS.withheld; for (const r in prod) prod[r] *= share; }
  const consumption = { food: p.pop * ECO2.food };
  const silver = rebellion || occupied ? 0 : silverBase(state, p, workers.iron_mine || 0) * (1 + (m.iron || 0)) * general; // 1.4.5.3 silver mines
  const shelter = housingOf(state, p, k);
  return { labor, jobs: labor, employed, unemployed, workers, out, value, valueBase, silver, merchant, prod, tax, consumption, crownShare: share, baronGold, housing: shelter, shelter, riot, rebellion, gov, happyEff, taxLevel, ox };
}

/** Daily equivalent of a province's building maintenance (charged monthly). */
export function maintenanceOf(p) {
  let g = 0;
  for (const b in p.buildings) { const L = p.buildings[b]; const d = BUILDINGS[b]; if (!L || !d?.cost.gold) continue; g += d.cost.gold * Math.pow(d.growth, L - 1) * ECON.maintenance / 30; }
  return g;
}
export function storageCap(state, k) {
  let w = 0; for (const pid of k.provinces) w += lvl(state.provinces[pid], 'warehouse');
  return Math.round((ECON.baseStorage + w * BUILDINGS.warehouse.storage) * (1 + (k.mods.storage || 0)) * (1 + k.provinces.length * 0.05));
}

export function unitUpkeep(state, k, units, mult = 1) {
  const u = { gold: 0, food: 0, iron: 0 }; const um = (1 + (k.mods.upkeep || 0)) * mult;
  for (const t in units) {
    const d = UNITS[t];
    if (!d || !units[t]) continue;
    u.gold += d.upkeep.gold * units[t] * um * (d.gunpowder ? 1 - (k.arsenalCut || 0) : 1) * priceLevel(k); // 1.4.5.3: soldiers' pay follows the price level
    u.food += d.upkeep.food * units[t] * um * ECO2.armyFoodMult; // 1.4.4: soldiers eat like everyone else (0.02)
    u.iron += (d.upkeep.iron || 0) * units[t] * um;
  }
  return u;
}

/** Re-derive cached kingdom values (mods, storage, aggregate stats). Called daily. */
export function recomputeKingdom(state, k) {
  // modifiers are recomputed every 5 days, or immediately when something marked them dirty
  if (k.modsDirty || !k.mods || k.mods.adminCapTotal === undefined || (state.day + k.id) % 5 === 0) { k.mods = computeMods(state, k); k.modsDirty = false; }
  k.storage = storageCap(state, k);
  k.arsenalCut = arsenalUpkeepCut(state, k); // Arsenal: -3% gunpowder gold upkeep per level (max 30%)
  const s = { pop: 0, value: 0, valueBase: 0, prod: { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 }, tax: 0, foodUse: 0, armyUpkeep: { gold: 0, food: 0, iron: 0 }, maintenance: 0, employed: 0, unemployed: 0, labor: 0, happiness: 0, soldiers: 0, garrison: 0, provinces: k.provinces.length };
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    const e = provinceEconomy(state, p, k); p.stats = e; if (p.controller === p.owner) PEACE_STATS.set(p, e); // 1.4.7: the AI values occupied land by its peacetime yield
    s.pop += p.pop; s.value += e.value; s.valueBase += e.valueBase; s.employed += e.employed; s.unemployed += e.unemployed; s.labor += e.labor; s.tax += e.tax; s.foodUse += e.consumption.food;
    for (const r in e.prod) s.prod[r] += e.prod[r];
    s.happiness += p.happiness * p.pop;
    // building-provided garrison is free (1.1); only the paid part costs upkeep
    s.maintenance += maintenanceOf(p) * priceLevel(k); // 1.4.5.3: repairs are paid at the realm's price level
    const gu = unitUpkeep(state, k, paidGarrison(k, p), ECON.garrisonUpkeepMult);
    s.armyUpkeep.gold += gu.gold;
    s.garrisonGold = (s.garrisonGold || 0) + gu.gold;
    s.armyUpkeep.food += gu.food;
    s.armyUpkeep.iron += gu.iron;
    for (const t in p.garrison) s.garrison += p.garrison[t] || 0;
  }
  for (const id in state.armies) {
    const a = state.armies[id]; if (a.owner !== k.id) continue;
    if (a.warband != null) { for (const t in a.units) s.soldiers += a.units[t]; continue; } // 1.4: warbands are paid upfront
    const away = state.provinces[a.loc].owner !== k.id;
    const au = unitUpkeep(state, k, a.units, away ? ECON.campaignUpkeepMult : 1);
    s.armyUpkeep.gold += au.gold;
    s.fieldGold = (s.fieldGold || 0) + au.gold;
    s.armyUpkeep.food += au.food;
    s.armyUpkeep.iron += au.iron;
    for (const t in a.units) s.soldiers += a.units[t];
  }
  s.fleetUpkeep = fleetUpkeepDaily(state, k) * priceLevel(k); s.armyUpkeep.gold += s.fleetUpkeep; // ships: monthly gold upkeep (1.1)
  s.happiness = s.pop > 0 ? s.happiness / s.pop : 0;
  s.overextension = overextension(state, k);
  k.stats = s;
  return s;
}

/** Daily economic tick for one kingdom: produce, consume, pay upkeep, handle shortages. */
export function economyTick(state, k, rng) {
  for (const pid of k.provinces) workforceTick(state.provinces[pid], k);
  const start = { food: k.res.food, wood: k.res.wood, stone: k.res.stone, iron: k.res.iron }; // 1.4.4: to measure what other systems used since yesterday
  settleCoin(state, k); // 1.4.5.3: yesterday's spending at home is paid to the people
  const s = recomputeKingdom(state, k);
  coinDaily(state, k, s); // 1.4.5.3: wear, and the coin factor for tomorrow's taxes
  const cap = k.storage;
  for (const r of ['wood', 'stone', 'iron']) k.res[r] = Math.min(cap, k.res[r] + s.prod[r]);
  // 1.4.4 everyday needs: firewood, repairs, tools (automatic); a realm out of firewood is unhappy
  k.lack = k.lack || {};
  for (const r in ECO2.needs) { const want = s.pop * ECO2.needs[r]; k.lack[r] = k.res[r] < want; k.res[r] = Math.max(0, k.res[r] - want); }
  // 1.1 (approved): income arrives daily, but every expense except food is charged once a month.
  collectTaxes(state, k, s); // 1.4.5.3: taxes come out of the people's coin (and the baron's tenth into his fund)
  mintSilver(state, k, s); // 1.4.5.3: new coin from silver mines
  // 1.4.2 telemetry: a running gold ledger per realm (income, troop upkeep, building upkeep, corruption); the sim report
  // derives "other spending" (construction, recruiting, diplomacy) as income minus the change in the treasury.
  const led = k.ledger || (k.ledger = { income: 0, troops: 0, buildings: 0, corruption: 0, ironBuy: 0 });
  for (const f of ['income', 'troops', 'buildings', 'corruption', 'ironBuy']) if (!Number.isFinite(led[f])) led[f] = 0; // 1.4.2: older/partial ledgers
  led.income += s.prod.gold; led.troops += s.armyUpkeep.gold; led.buildings += s.maintenance;
  k.upkeepDue = (k.upkeepDue || 0) + s.armyUpkeep.gold + s.maintenance; k.maintDue = (k.maintDue || 0) + s.maintenance;
  k.ironDue = (k.ironDue || 0) + s.armyUpkeep.iron;
  // Corruption: a treasury above 12 months of income loses 1% of the excess each month (charged with upkeep).
  const softCap = Math.max(ECON.treasuryMin, s.prod.gold * DAYS_PER_YEAR);
  s.treasuryCap = softCap;
  s.treasuryLoss = k.res.gold > softCap ? (k.res.gold - softCap) * ECON.corruption / 30 : 0; // daily equivalent, for display and AI
  if (isMonthStart(state.day)) {
    // 1.3 fix (50-year run: a ruined realm sank to -22M gold): a realm in debt cannot pay its builders. Maintenance goes
    // unpaid and the costliest building falls one level instead, so debt only grows from troops (who then desert).
    if (k.res.gold < 0 && (k.debtDays || 0) > SHORTAGE.debtGraceDays) {
      k.upkeepDue = Math.max(0, k.upkeepDue - (k.maintDue || 0));
      let worst = null, wv = 0;
      for (const pid of k.provinces) { const p = state.provinces[pid]; for (const b in p.buildings) { const L = p.buildings[b], d = BUILDINGS[b]; if (!L || !d?.cost.gold) continue; const v = d.cost.gold * Math.pow(d.growth, L - 1); if (v > wv) { wv = v; worst = [p, b]; } } }
      if (worst) { worst[0].buildings[worst[1]]--; k.modsDirty = true; chronicle(state, 'economy', `Unpaid builders let the ${BUILDINGS[worst[1]].name} of ${worst[0].name} fall into disrepair.`, [k.id], 1); }
    }
    k.maintDue = 0;
    const corr = k.res.gold > softCap ? (k.res.gold - softCap) * ECON.corruption : 0;
    if (k.ledger) k.ledger.corruption += corr;
    k.res.gold -= k.upkeepDue + corr; // 1.4.5.3: wages, repairs and what officials skim reach the people at tomorrow's settlement, as far as the crown had coin
    k.lastUpkeepPaid = Math.round(k.upkeepDue); k.upkeepDue = 0;
    // iron for repairs and shot; any shortfall is bought by the smiths at 1.5x the market price
    const ironPaid = Math.min(k.res.iron, k.ironDue || 0), short = (k.ironDue || 0) - ironPaid;
    k.res.iron -= ironPaid; if (short > 0) { const g = short * (state.market?.goods.iron.price || 1.4) * 1.5; book(state, k, -g); toPool(state, g); if (k.ledger) k.ledger.ironBuy += g; }
    k.lastIronUpkeep = Math.round(k.ironDue || 0); k.ironDue = 0;
  }
  const foodNet = s.prod.food - s.foodUse - s.armyUpkeep.food;
  k.res.food = Math.min(cap, k.res.food + foodNet);
  if (isMonthStart(state.day) && k.res.food > 0) { s.foodSpoiled = k.res.food * spoilRate(state, k); k.res.food -= s.foodSpoiled; k.lastSpoiled = Math.round(s.foodSpoiled); }
  k.foodPriority = k.res.food < (s.foodUse + s.armyUpkeep.food) * 30;
  realmMarketDaily(state, k, s, start); // 1.4.4: use estimates, realm prices, food ratio
  if (isMonthStart(state.day)) realmTradeMonthly(state, k); // 1.4.4: automatic sales of surplus and purchases of shortfall
  k.lastNet = { food: foodNet, gold: s.prod.gold - s.armyUpkeep.gold - s.maintenance - s.treasuryLoss, wood: s.prod.wood, stone: s.prod.stone, iron: s.prod.iron };
  // food shortage: progressive consequences
  if (k.res.food < 0) {
    const deficit = -k.res.food; k.res.food = 0; k.foodShortageDays++;
    const severity = clamp(deficit / Math.max(1, s.foodUse), 0, 1);
    for (const pid of k.provinces) {
      const p = state.provinces[pid];
      p.pop -= p.pop * SHORTAGE.starvation * severity * Math.min(3, 1 + k.foodShortageDays / 60); // starvation deaths
      p.famine = Math.min(1, (p.famine || 0) + 0.02 * severity + 0.005);
    }
    // armies short of food lose men to desertion
    for (const id in state.armies) { const a = state.armies[id]; if (a.owner === k.id) a.supply = Math.max(0, a.supply - SHORTAGE.armySupply * severity); }
    thinPaidGarrisons(k, state, 1 - (1 - SHORTAGE.debtDesertKeep) * severity); // 1.4.3 fix: hungry garrisons drift away too
  } else {
    k.foodShortageDays = Math.max(0, k.foodShortageDays - 2);
    for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.famine) p.famine = Math.max(0, p.famine - 0.01); }
  }
  // bankruptcy: unpaid troops desert
  if (k.res.gold < 0) {
    k.debtDays = (k.debtDays || 0) + 1;
    if (k.debtDays > SHORTAGE.debtGraceDays) {
      for (const id in state.armies) { const a = state.armies[id]; if (a.owner === k.id) for (const t in a.units) a.units[t] = Math.floor(a.units[t] * SHORTAGE.debtDesertKeep); }
      thinPaidGarrisons(k, state, SHORTAGE.debtDesertKeep); // 1.4.3 fix: unpaid garrisons desert like field armies (zombie realms paid 20,000-man garrisons for decades)
    }
  } else k.debtDays = 0;
}

/** Paid (non-free) garrison troops keep only `keep` of their number (free building garrisons stay). */
function thinPaidGarrisons(k, state, keep) {
  for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (!p.garrison) continue;
    const paid = paidGarrison(k, p);
    for (const t in paid) { const lose = Math.ceil(paid[t] * (1 - keep)); if (lose > 0) p.garrison[t] = Math.max(0, (p.garrison[t] || 0) - lose); }
  }
}
/**
 * 1.4.6: the province's daily population change at a given happiness (the rule populationTick applies; the AI calls
 * it with "what if" happiness). Returns { natural, delta, births, deaths } in people per day.
 */
export function growthOf(p, k, happiness) {
  const e = p.stats; const m = k ? k.mods : {};
  const shelter = e.shelter ?? e.housing;
  const crowd = p.pop / Math.max(1, shelter);
  const famine = p.famine || 0;
  const health = famine > 0 ? 0 : clamp((happiness - 35) / 35, -0.5, 1.15);     // content people raise families
  const local = e.consumption.food > 0 ? e.prod.food / e.consumption.food : 1;
  const F = 0.6 * (k?.foodRatio ?? 1) + 0.4 * Math.min(local, 1.5);
  const G = ECO2.growth;
  const births = p.pop * (ECON.birthRate / DAYS_PER_YEAR) * (1 + (m.popGrowth || 0)) * (1 - famine * 0.8) * (crowd > 1 ? G.crowdBirths : 1);
  const deaths = p.pop * (ECON.deathRate / DAYS_PER_YEAR) * (1 + (m.mortality || 0)) * (1 + famine * 2) * (p.plague ? 3 : 1);
  let natural = births - deaths;
  natural = natural > 0 ? natural * Math.max(0, health) : natural;
  natural += p.pop * (G.foodWeight * clamp(F - 1, G.foodLo, G.foodHi) + (health > 0 ? G.perHouse * lvl(p, 'houses') : 0)) / DAYS_PER_YEAR;
  let delta = natural;
  if (happiness < 40) delta -= p.pop * ECON.emigrationRate / 30 * (40 - happiness) / 40;
  return { natural, delta, births, deaths };
}
/**
 * 1.4.6: one day of a province's unrest (the rule populationTick applies; the AI calls it to forecast revolts).
 * Unrest grows when happiness is under 30, with overextension and with a weak crown; Town Halls damp and decay it.
 */
export function unrestStep(state, p, k, unrest, happiness, stability) {
  const e = p.stats; const m = k ? k.mods : {};
  const th = lvl(p, 'town_hall'), damp = 1 - Math.min(ROLES.townHallDampMax, th * ROLES.townHallDamp); // 1.3 Town Hall counters unrest
  const u0 = unrest; let u = unrest;
  if (happiness < 30) u = Math.min(150, u + (30 - happiness) * 0.04 * (1 + (m.rebellion || 0) + (e.gov.rebellion || 0)));
  else u = Math.max(0, u - 0.4 - th * ROLES.townHallDecay);
  // 1.1: provinces beyond administrative capacity slowly build unrest (non-core lands twice as fast)
  if (e.ox > 0) u = Math.min(150, u + overextension(state, k) * 0.015 * (p.coreOf.includes(k.id) ? 1 : 2));
  // a weak crown lets local grievances grow even in content provinces (non-core and foreign lands first)
  if (stability < 35) u = Math.min(150, u + (35 - stability) * 0.012 * (p.coreOf.includes(k.id) ? 1 : 2) * (p.culture !== k.culture ? 1.5 : 1));
  if (u > u0) u = u0 + (u - u0) * damp;
  return u;
}
/** Daily population and happiness update for one province */
export function populationTick(state, p, k, rng) {
  const e = p.stats; if (!e) return;
  const m = k ? k.mods : {};
  // 1.4.4 economy 2: no ceiling. Food decides: the realm's and the province's food ratio push growth up or down;
  // Houses speed growth and give shelter (crowding above shelter costs births, happiness and health, but is no cap).
  const shelter = e.shelter ?? e.housing;
  const crowd = p.pop / Math.max(1, shelter);
  let { natural, delta, births, deaths } = growthOf(p, k, p.happiness); // eslint-disable-line prefer-const
  if (crowd > 0.95 && !p.plague && rng && rng.chance(0.0003)) p.plague = state.day + 60; // crowding breeds disease
  if (p.pop > 0) { // strata: nobles and peasants grow separately; p.pop stays their sum
    const n0 = nobles(p), pe0 = p.pop - n0, other = delta - natural;
    const bonus = nobleTick(p, births / p.pop, deaths / p.pop, other, isCapital(state, p), m.nobleGrowth || 0);
    let pd = natural * pe0 / p.pop + other * (1 - 0.5 * n0 / p.pop);
    void bonus; // 1.4.4: Houses growth is in the formula above
    delta = pd + (p.nobles - n0);
  }
  p.pop = Math.max(50, p.pop + delta);
  // happiness target
  p.happyTarget = happinessTarget(state, p, k);
  const diff = p.happyTarget - p.happiness;
  p.happiness = clamp(p.happiness + Math.sign(diff) * Math.min(Math.abs(diff), 0.5 + Math.abs(diff) * 0.02), 0, 120);
  // unrest accumulates when unhappy, decays otherwise
  p.unrest = unrestStep(state, p, k, p.unrest, p.happiness, k.stability);
  if (p.devastation > 0) p.devastation = Math.max(0, p.devastation - 0.002 * (1 + (k.mods?.devastationRecovery || 0))); // 1.4.2 Drevan +25%
}
/** 1.3: the guild of a province's Guildhall: chosen by the ruler, else the product it makes most of (by value). */
const GUILD_VALUE = { food: 0.5, wood: 0.7, stone: 0.9, iron: 1.4, gold: 1 };
export function guildOf(p) {
  if (!lvl(p, 'guildhall')) return null;
  if (p.guild && ROLES.guilds[p.guild]) return p.guild;
  const w = p.workers || {}, out = { food: (w.farm || 0) * 0.042 + (w.harbor || 0) * 0.035, wood: (w.lumber_mill || 0) * 0.025, stone: (w.quarry || 0) * 0.02, iron: (w.iron_mine || 0) * 0.015, gold: (w.market || 0) * 0.035 };
  let best = 'merchants', bv = -1;
  for (const g in ROLES.guilds) { const v = out[ROLES.guilds[g].res] * GUILD_VALUE[ROLES.guilds[g].res] * ROLES.guilds[g].per; if (v > bv) { bv = v; best = g; } }
  return best;
}
/** 1.3 Warehouse: monthly food spoilage rate of a realm. */
export function spoilRate(state, k) {
  let w = 0; for (const pid of k.provinces) w += lvl(state.provinces[pid], 'warehouse');
  return ECON.foodSpoil * (1 - Math.min(ROLES.warehouseSpoilMax, w * ROLES.warehouseSpoil));
}

export function happinessBreakdown(state, p, k) {
  const e = p.stats || provinceEconomy(state, p, k);
  const m = k.mods; const out = [];
  const add = (label, v) => { if (Math.abs(v) >= 0.5) out.push([label, Math.round(v)]); };
  add('Base', HAPPY.base);
  add('Taxes: ' + TAX_LEVELS[e.taxLevel].name, TAX_LEVELS[e.taxLevel].happy);
  // 1.1: Temple and University bonuses shrink at higher levels (each level gives 85% of the one before)
  add('Temple', HAPPY.temple * dimin(lvl(p, 'temple')) * (1 + (m.templePower || 0)));
  add('University', dimin(effLvl(p, 'university')));
  { const f = foreignShare(state, p); if (f > 0.005) add(`Foreign culture (${Math.round(f * 100)}% not accepted)`, CULTURE_RULES.foreignHappy * f); } // 1.2; 1.4.2 scaled by share
  add('Fortress', lvl(p, 'fortress') * HAPPY.fortress);
  add('Town hall', lvl(p, 'town_hall') * HAPPY.townHall);
  add('Capital', isCapital(state, p) ? HAPPY.capital : 0);
  add('Kingdom modifiers', m.happiness || 0);
  add('Governor', e.gov.happiness);
  add('Stability', (k.stability - 50) * HAPPY.stability);
  add(p.religion === k.religion ? 'State faith' : k.tolerant ? 'Foreign faith (tolerated)' : 'Foreign faith', p.religion === k.religion ? HAPPY.stateFaith : HAPPY.foreignFaith * (k.tolerant ? 0.5 : 1) + lvl(p, 'temple'));
  add('Clergy', Math.min(FAITH.clergyHappyMax, (p.clergy || 0) / 100 * FAITH.clergyHappyPer100)); // 1.2
  add('Idle workers', -clamp(e.unemployed / Math.max(1, e.labor) - 0.2, 0, 1) * 30); // 1.1: some idle hands are normal
  add('Quarry and mine work', -((p.workers?.quarry || 0) * WORK.quarryUnhappy + (p.workers?.iron_mine || 0) * WORK.ironUnhappy) / 1000);
  add('Famine', -(p.famine || 0) * HAPPY.famine);
  const sh = e.shelter ?? e.housing; add('Overcrowding', -clamp((p.pop / Math.max(1, sh) - 0.95) / 0.05, 0, 1) * 6 - clamp((p.pop / Math.max(1, sh) - 1) / 0.5, 0, 1) * 14); // 1.4.4: -6 at shelter, up to -20 at 150%
  if (lvl(p, 'houses')) add('Houses', lvl(p, 'houses') * 0.5);
  if (k?.lack?.wood) add('No firewood', -5);
  add('War exhaustion', -weariness(k) * HAPPY.warExhaustion);
  add('Overextension', -overextension(state, k) * ECON.overextensionHappy * (1 + (m.overextension || 0)));
  add('Occupied', p.controller !== p.owner ? HAPPY.occupied : 0);
  add('Other cultures', (1 - ownShare(p, k)) * HAPPY.foreignCulture); // 1.4.2 scaled by the share of other cultures
  add('Recently conquered', p.coreOf.includes(k.id) ? 0 : -Math.max(0, 30 - (state.day - p.conqueredDay) / 24));
  // 1.1 integration bonus: for 5 years the crown courts new subjects (tax relief, local offices, alms)
  add('Integration effort', !p.coreOf.includes(k.id) && state.day - p.conqueredDay < HAPPY.integrationDays ? HAPPY.integration : 0);
  add('Colony distance', p.colony ? -Math.min(25, distance(state, p, state.provinces[k.capital]) * 0.12) : 0);
  add('Devastation', -p.devastation * HAPPY.devastation);
  add('Plague', p.plague ? HAPPY.plague : 0);
  add('Garrison', Math.min(5, garrisonSize(p) / 300));
  add('Honour', clamp(((k.honor ?? 50) - 50) / 8, -5, 3)); // 1.4: honour 0-100
  add('Restless nobles (long peace)', -restlessness(state, k));
  for (const ev of p.modifiers || []) add(ev.name, ev.happiness || 0);
  return out;
}
const dimin = (L) => (L <= 0 ? 0 : (1 - Math.pow(0.85, L)) / 0.15);
export function happinessTarget(state, p, k) {
  return clamp(happinessBreakdown(state, p, k).reduce((s, [, v]) => s + v, 0), 0, isCapital(state, p) ? 120 : 100);
}
export const garrisonSize = (p) => { let n = 0; for (const t in p.garrison) n += p.garrison[t] || 0; return n; };
export const distance = (state, a, b) => Math.hypot(a.cx - b.cx, a.cy - b.cy);

/** Kingdom stability: drifts toward a target built from government, law, happiness, legitimacy, war, overextension */
export function stabilityBreakdown(state, k) {
  const out = [];
  const add = (l, v) => { if (Math.abs(v) >= 0.5) out.push([l, Math.round(v)]); };
  add('Base', STAB.base);
  add('Government & laws', k.mods.stability || 0);
  add('Legitimacy', (k.legitimacy - 50) * STAB.legitimacy);
  { const le = legitimacyEffects(k); add(le.label || 'Legitimacy band', le.stability); } // 1.3: 80+ / below 50 / below 30
  add('Average happiness', ((k.stats?.happiness || 50) - 50) * STAB.happiness);
  add('War exhaustion', -weariness(k) * STAB.warExhaustion);
  add('Overextension', -overextension(state, k) * STAB.overextension);
  // balance pass 2: large, diverse realms are harder to hold together (DECISION_LOG D-022)
  add('Size of the realm', -Math.max(0, k.provinces.length - STAB.sizeFree) * STAB.sizePerProvince);
  const foreign = k.provinces.length ? k.provinces.reduce((t, pid) => { const q = state.provinces[pid]; return t + Math.max(1 - ownShare(q, k), q.religion !== k.religion ? 1 : 0); }, 0) / k.provinces.length : 0; // 1.4.2: culture by share
  add('Foreign subjects', -foreign * STAB.foreignSubjects);
  add('Debt', k.res.gold < 0 ? STAB.debt : 0);
  add('Famine', k.foodShortageDays > 0 ? -Math.min(20, k.foodShortageDays / 3) : 0);
  add('Regency', k.regent ? STAB.regency : 0);
  add('Recent reform', state.day - k.govChanged < DAYS_PER_YEAR ? -15 : k.government === 'commonwealth' && state.day - k.govChanged < 2 * DAYS_PER_YEAR ? -8 : 0);
  return out;
}
export function stabilityTick(state, k) {
  const target = clamp(stabilityBreakdown(state, k).reduce((s, [, v]) => s + v, 0), 0, 100);
  k.stability = clamp(k.stability + (target - k.stability) * STAB.drift, 0, 100);
  k.stabilityTarget = target;
  // 1.3: legitimacy is active (monthly drift and events in nobles/houses.js) instead of returning to 70
  // war exhaustion decays in peace
  const atWar = state.wars.some((w) => w.active && (w.att.includes(k.id) || w.def.includes(k.id)));
  if (!atWar) k.warExhaustion = Math.max(0, k.warExhaustion - STAB.peaceExhaustionDecay);
}
