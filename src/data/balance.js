// Balance constants for the economy (1.1 tech-debt pass: moved here out of economy.js so tuning
// never touches game logic). Values are unchanged from the formulas they came from.

export const ECON = {
  treasuryMin: 6000, corruption: 0.01, // 1.1: corruption 1%/month of the treasury above 12 months of income
  foodSpoil: 0.02,          // 1.1: share of stored food that rots each month
  maintenance: 0.02,        // 1.2.1 (approved): buildings cost 2% of the gold price of their current level per month to maintain (was 1%)
  output: { food: 0.042, wood: 0.025, stone: 0.02, iron: 0.015, gold: 0.035 }, // per employed worker per day
  foodPerPop: 0.01,         // food eaten per person per day
  baseHousing: 2600,        // per standard (44-cell) province before terrain
  birthRate: 0.036, deathRate: 0.026, // per year
  baseStorage: 3500, emigrationRate: 0.004,
  overextensionProd: 0.05, overextensionHappy: 3,
  garrisonUpkeepMult: 0.5, campaignUpkeepMult: 1.2,
  colonyBaseEff: 0.85,
};

/** 1.4.4 economy 2 "Land, Labour, Market" (docs/DESIGN_ECONOMY_2.md). */
export const ECO2 = {
  workShare: 0.6,
  // output = rate x terrain yield x C x (1 - e^(-workers/C)) x (1 + 0.08 x level) x mods
  rate: { farm: 0.07, lumber_mill: 0.035, quarry: 0.028, iron_mine: 0.02, market: 0.05 },
  crowd: { farm: 2500, lumber_mill: 1200, quarry: 900, iron_mine: 600 }, // x sqrt(cells/44); market: share of people
  marketCrowd: 0.05, roadsCrowd: 0.05, farmCrowdPerLevel: 0.10, harborCrowdPerLevel: 0.10,
  workCrowdPerLevel: 0.10, // 1.4.5: Lumber Mill / Stone Quarry / Iron Mine +10% room per level
  foodTarget: { normal: 1.10, high: 1.20, full: 1.00 }, // 1.4.5 AI 2 food plan
  levelBonus: 0.08,
  food: 0.02, armyFoodMult: 2,
  needs: { wood: 0.002, stone: 0.0005, iron: 0.0003 }, // per person per day (firewood, repairs, tools)
  growth: { foodWeight: 0.03, foodLo: -0.5, foodHi: 0.25, perHouse: 0.0008, crowdBirths: 0.7 },
  shelterPerHouse: 2500,
  // market
  worldDays: 60, worldDrain: 0.01, worldMove: 0.05, worldElastic: 0.8, worldMin: 0.1, worldMax: 4,
  localDays: 90, localElastic: 0.4, localMin: 0.6, localMax: 1.8, localMove: 0.1,
  sellAbove: 150, sellTo: 120, buyBelow: 30, buyTo: 60, storeShare: { local: 0.5, sellAbove: 0.8, sellTo: 0.6, buyBelow: 0.2, buyTo: 0.35 }, // days of use, but never more than these shares of storage
  fee: 0.08, feeHarbor: 0.005, feeRoads: 0.003, feeMin: 0.02, marketSale: 0.02,
  townHall: 0.03,
  matIndexMin: 0.5, matIndexMax: 2,
};

/** Province production and tax multipliers */
export const PROD = {
  happyFull: 50, happyRiot: 25,        // full output at 50+ happiness; riots (no tax) below 25
  rebellionHappy: 10, rebellionUnrest: 50,
  guildhall: 0, fortress: 0.02, capital: 0.1, // general production bonus per level / capital (1.3: Guildhall is a specialised guild, see ROLES)
  roadsTrade: 0.03, harborTrade: 0.06, // market trade bonus per level
  townHallTax: 0.05,                   // tax bonus per Town Hall level
};

/** Food shortage and bankruptcy */
export const SHORTAGE = {
  starvation: 0.0015,   // share of population lost per day at full famine severity
  armySupply: 0.02,     // army supply lost per day at full severity
  debtGraceDays: 5,     // days in debt before unpaid troops desert
  debtDesertKeep: 0.995, // share of troops kept per day while unpaid
};

/** Province happiness target (happinessBreakdown) */
export const HAPPY = {
  base: 47, temple: 3, fortress: 1.2, townHall: 2, capital: 10, stability: 0.2,
  stateFaith: 4, foreignFaith: -10, famine: 40, warExhaustion: 0.25, occupied: -25, foreignCulture: -6,
  integration: 8, integrationDays: 1800, devastation: 25, plague: -10,
  warExhaustionFree: 15, // 1.4.6.6 (Rajko): the first 15 points of war weariness cost no happiness or stability (was 0)
};

/** Kingdom stability target (stabilityBreakdown) and drift rates */
export const STAB = {
  base: 50, legitimacy: 0.3, happiness: 0.4, warExhaustion: 0.35, overextension: 3,
  sizeFree: 6, sizePerProvince: 0.6, foreignSubjects: 15, debt: -15, regency: -8,
  drift: 0.02, peaceExhaustionDecay: 0.05,
};

/** Trade agreements (diplomacy/treaties.js) */
export const TRADE = {
  base: 0.06,     // daily gold per agreement = sqrt(goldA x goldB) x base x distance factor
  diminish: 0.5,  // each realm's agreements are scaled by n^-diminish (1.1 balance: total grows with sqrt(n))
};

/** 1.3 building identity reworks (Nobles & Realm). */
export const ROLES = {
  // Guildhall: one guild per province, a strong boost to one product instead of +4% to everything
  guilds: {
    smiths: { name: 'Smiths', res: 'iron', per: 0.10 }, masons: { name: 'Masons', res: 'stone', per: 0.10 },
    carpenters: { name: 'Carpenters', res: 'wood', per: 0.10 }, merchants: { name: 'Merchants', res: 'gold', per: 0.06 },
    bakers: { name: 'Bakers', res: 'food', per: 0.06 },
  },
  // Warehouse: realm food spoilage -2% of the rate per level (max -50%), pillage loot -8% per level here (max -60%),
  // armies in or next to an own province with a Warehouse lose supply more slowly (-10% per level, max -50%)
  warehouseSpoil: 0.02, warehouseSpoilMax: 0.5, warehouseLoot: 0.08, warehouseLootMax: 0.6, warehouseSupply: 0.1, warehouseSupplyMax: 0.5,
  // Town Hall: the local counter to unrest: +0.1 unrest decay a day and -5% unrest growth per level (max -50%)
  townHallDecay: 0.1, townHallDamp: 0.05, townHallDampMax: 0.5,
};

/** 1.4.5.3 "Money from silver" (docs/DESIGN_COIN.md, D-126..D-135). Coin is a real stock: it is mined from silver
 *  deposits or paid in by foreign buyers, it circulates between the crown and the people, and taxes take a share of
 *  the coin the people actually hold. Nothing prints gold. */
export const COIN = {
  velocity: 0.25,       // the people's coin changes hands about three times a year (D-127)
  startMonths: 6,       // the people start with six months of output value in coin (coin factor 1.5 on the first day)
  royalty: 0.2,         // the crown's fifth of all silver mined (regalian right); the rest is the miners' and smelters' pay
  silverRate: 0.04,     // coin per first miner per day at richness 1, before building level (D-128)
  silverChance: { mountains: 0.4, hills: 0.25, tundra: 0.06, taiga: 0.05, desert: 0.04, forest: 0.03, steppe: 0.03, plains: 0.02, fertile: 0.02 },
  richness: [0.5, 1.5], // deposit richness, fixed at world creation
  wear: 0.005,          // share of the people's coin worn, lost or buried each year
  abroadStart: 0.1,     // the outside world's purse at the start, as a share of the world's coin (D-130)
  abroadIncome: 0.06,   // its own silver each year, as a share of the world's starting coin
  poolLeak: 0.01,       // share of the foreign merchants' coin carried home each month
  poolSpend: 0.02,      // share of the merchants' purse spent among the realms each month (D-139)
  poolStart: 0.05,      // foreign merchants start with this share of the people's coin
  priceMove: 1 / 90,   // wages and prices close this share of the gap to the coin's level each day (sticky prices, about a season)
  priceMax: 4,         // 1.4.6 bug fix (Rajko OK 2026-12-09): a realm whose real output collapses (land occupied or in revolt) saw prices run to x300 and sank into endless debt; wages cannot climb past 4x the start
  crownWeight: 0.5,     // half the crown's treasury counts toward the realm's price level (D-131)
  waresShare: 0.03,     // share of the people's coin spent each month on wares from the world merchants (times the coin factor, at most 1)
  importShare: 0.1,     // share of the coin above a month of output that the people spend on foreign wares each month
  exportMin: 0.4,       // coin-poor realms sell surplus from 40% of the usual stock level (cheap goods attract merchants)
};
