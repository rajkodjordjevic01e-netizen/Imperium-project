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

/** 1.4.3 structural economy (docs/DESIGN_1_4_3_ECONOMY.md): land carrying capacity, job tiers, realm prices. */
export const LAND = {
  base: 9500,             // people a standard (44-cell) province of fertility 1 can sustain
  fertility: { fertile: 1.3, plains: 1.0, steppe: 0.75, forest: 0.7, hills: 0.7, taiga: 0.5, mountains: 0.45, tundra: 0.45, desert: 0.4 },
  river: 1.25, coast: 1.1, capital: 1.5,
  works: 0.10,            // +10% land per Land Works level
  agriculture: 0.03,      // +3% land per Agriculture level
  excessLeave: 0.0007,    // share of the people above the land ceiling who drift away each day (~23% of the excess a year)
  settlers: 0.5,          // settler inflow multiplier (halved)
};
/** Diminishing returns: good jobs per sector (full output), the next equal block at 60%, the rest at 25%. */
export const TIERS = {
  rates: [1, 0.6, 0.25],
  farmLandShare: 0.25,    // good farm jobs = 25% of land capacity
  perSize: { lumber_mill: 1500, quarry: 1200, iron_mine: 900, harbor: 600 }, // x sqrt(cells/44)
  marketPopShare: 0.06,   // good market jobs = 6% of the province's people
};
/** Realm price index per good: clamp(hi - slope x stock/storage, lo, hi), moving 25% toward target each month. */
export const PRICES = { goods: ['food', 'wood', 'stone', 'iron'], hi: 1.6, slope: 1.4, lo: 0.4, move: 0.25, tradeMin: 0.4, tradeMax: 1.5,
  value: { food: 0.5, wood: 0.7, stone: 0.9, iron: 1.4 } };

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
