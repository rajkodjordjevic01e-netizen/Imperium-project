// 1.3 Nobles & Realm: noble houses, barons, legitimacy, royal court, succession laws. Approved spec in
// DEVELOPMENT_ROADMAP.md (Patch 1.2 items 4, 5, 7 and the 1.3 Family system); interpretations in DECISION_LOG D-059+.

export const HOUSES = {
  min: 4, max: 8, perProvinces: 4, // 4 houses plus one per 4 provinces, at most 8
  loyal: 60, disloyal: 35,         // loyalty thresholds (0-100)
  specialties: ['martial', 'mercantile', 'pious', 'scholarly', 'intrigue'],
  goals: ['land', 'office', 'wealth', 'faith'],
  maxMembers: 7,                   // a larger house splits off a cadet branch when there is room
  conspiracyAt: 30, conspiracyRate: 0.1, // progress per month per loyalty point under 30; revolt at 100
  demandChance: 0.04, demandDays: 120, refuseGrievance: -15, grievanceDays: 1800,
};
/** Council: 3 seats plus one per 2 Palace levels (max 8). A seated house is happier and lends its specialty. */
export const COUNCIL = { base: 3, perPalace: 0.5, max: 8, loyalty: 10,
  bonus: { martial: { infAtt: 0.03, cavAtt: 0.03 }, mercantile: { tax: 0.04, trade: 0.04 }, pious: { stability: 1 }, scholarly: { civilResearch: 0.05 }, intrigue: { spyAtt: 1 } } };
export const SPECIALTY_NAMES = { martial: 'Martial', mercantile: 'Mercantile', pious: 'Pious', scholarly: 'Scholarly', intrigue: 'Intrigue' };

export const BARONS = {
  withheld: 0.10,     // a baron keeps 10% of the province's yield and invests it there (the crown gets 90%)
  skimMax: 0.15,      // disloyal barons skim up to 15% more (25% in all)
  directSlotsBase: 1, directPerPalace: 1 / 3, directPerTownHall: 1 / 5,
  directGrievance: -10, grantGift: 8,
  levyLoyal: 1, levyNeutral: 0.6, levyDisloyal: 0, // share of a baron's nobles available as noble recruits
};
export const FOCUS = {
  economy: { name: 'Economy', builds: ['market', 'farm', 'lumber_mill', 'quarry', 'iron_mine', 'guildhall', 'roads', 'warehouse'], work: { weights: { market: 1.4 } } },
  military: { name: 'Military', builds: ['barracks', 'archery_range', 'stables', 'fortress', 'training_grounds', 'iron_mine'], work: { weights: { iron_mine: 1.5, lumber_mill: 1.2 } } },
  growth: { name: 'Growth', builds: ['houses', 'landworks', 'farm', 'town_hall', 'warehouse', 'roads'], work: { weights: { farm: 1.4 } } },
  faith: { name: 'Faith', builds: ['temple', 'town_hall', 'houses', 'farm'], work: {} },
};

/** Active legitimacy (approved): monthly drift terms and one-off events. */
export const LEGIT = {
  perPalace: 0.1, perLoyalHouse: 0.3, faithShare: 0.2, adultHeir: 0.2,
  perDisloyalHouse: -0.4, noHeir: -0.3, regency: -0.2,
  courtPerPct: 0.04,             // Royal Court: +0.04 legitimacy a month per % of income spent
  warWin: 5, holyWarWin: 10, warLoss: -5, capitalLost: -15, treatyBreak: -4, excommunicated: -10,
  high: 80, low: 50, crisis: 30, pretenderChance: 0.03,
  regression: 0.08, // not in the spec: 8% a month of the distance from 50 fades, so the approved drift settles (D-059)
};
export const COURT = { minPct: 3, maxPct: 10, loyaltyPerPct: 1 };
export const GIFTS = [500, 2000, 5000]; // gold: +5 / +10 / +15 loyalty, fading over 5 years
export const giftLoyalty = (g) => (g >= 5000 ? 15 : g >= 2000 ? 10 : 5);
export const DOWRIES = [500, 2000, 5000]; // marriage into a house: +10 / +15 / +20 loyalty while the couple lives; renown +3/+5/+8

export const SUCCESSION_LAWS = {
  primogeniture: { name: 'Primogeniture', desc: 'The eldest child inherits. Stable, but a weak heir is a risk.' },
  seniority: { name: 'Seniority', desc: 'The eldest member of the dynasty inherits. Experienced rulers, often old.' },
  elective: { name: 'Elective', desc: 'The noble houses vote, weighted by renown and loyalty. The best candidate, but a narrow win costs legitimacy.' },
  tanistry: { name: 'Tanistry', desc: 'Tribal only: the clan picks the strongest. Strife and splits on every death.', tribalOnly: true },
};
export const LAW_CHANGE = { legitimacy: -10, stability: -10, cooldownDays: 3600 };
/** Commonwealth (1.3 rework): Civil Law 8, University 11 in the capital, 3+ houses loyal for 10 years; elections every 10 years. */
export const COMMONWEALTH = { civilLaw: 8, university: 11, loyalHouses: 3, loyalDays: 3600 };

/**
 * 1.4.2 Crown Lands (Rajko 2026-12-07): provinces besides the capital that the crown rules by hand (full control,
 * full yield). Slots: base 1, +1 at Palace 4/8/11, +1/+2 at the middle/top realm rank, +1 at Centralization 4/8/12,
 * plus the government's modifier. They must border the capital or another crown land.
 */
export const CROWN = {
  base: 1, palace: [4, 8, 11], rank: [0, 1, 2], centralization: [4, 8, 12],
  takeGrievance: 20, othersGrievance: 5, grantLoyalty: 15, incomeMonths: 12, adminPer: 1,
  govs: {
    feudal_monarchy: { name: 'Royal Demesne', slots: -1, takeMult: 2, levyCost: -0.1 },
    absolute_monarchy: { name: 'Crown Domain', slots: 2, takeMult: 0.5, yield: 0.1, resentShare: 0.4 },
    imperial_administration: { name: 'Imperial Provinces', slots: 1, adminMult: 0.5, bureaucracy: [4, 8] },
    merchant_republic: { name: 'Signoria Holdings', slots: 0, market: 0.15, levies: -0.1, tradeOnly: true },
    theocracy: { name: 'Temple Lands', slots: 0, piety: 30, conversion: 0.5, tax: -0.1, pietyCost: true },
    commonwealth: { name: 'Commonwealth Lands', slots: -1, councilVote: true },
    tribal_confederation: { name: "Khan's Pastures", slots: 0, lightCavCost: -0.1, maxBuilding: 6 },
  },
};
