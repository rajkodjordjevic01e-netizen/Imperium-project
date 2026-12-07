// Faith (1.2): identities of the three world faiths, piety, clergy, holy sites, conversion and piety actions.
// Approved spec: DEVELOPMENT_ROADMAP "Patch 1.2" item 1. Percent morale bonuses are flat army morale points
// (army morale is 100 at full strength, so +10% = +10). See DECISION_LOG D-054.

export const FAITH_IDENTITY = {
  radiant: { mods: { tax: 0.10, stability: 2 }, holyWarCostMult: 1.5, desc: '+10% tax, +2 stability. Holy wars cost 50% more piety.' },
  covenant: { mods: { civilResearch: 0.10, acceptance: 3, morale: -5 }, holyWarCostMult: 1, desc: '+10% research, +3 diplomatic acceptance, -5% morale.' },
  ancestors: { mods: { morale: 10, nobleGrowth: 0.10, trade: -0.05 }, holyWarCostMult: 1, desc: '+10% morale, +10% noble growth, -5% trade.' },
};

export const FAITH = {
  // piety income per month
  pietyPerTempleLevel: 60, pietyPer100Clergy: 1, theocracyPiety: 0.2, piousRulerPiety: 0.15, holyWarPiety: 0.5,
  tolerancePiety: -0.25, pietyCapMonths: 12, pietyCapMin: 3000, pietyDecay: 0.1, // 10% a month of the stock above 12 months of income (min 3,000)
  // clergy stratum: ~1% of the people, capped by Temple level; pays no tax
  clergyShare: 0.01, clergyPerTempleLevel: 60, clergyHappyPer100: 1, clergyHappyMax: 4,
  // conversion progress per YEAR toward the owner's faith (1 = converted)
  convBase: 0.02, convPerTemple: 0.03, convClergy: 3, convBorderPerTemple: 0.01, missionaryProgress: 0.25,
  // tolerance: no conversion, foreign-faith unhappiness halved, -25% piety
  // holy sites
  sitesPerFaith: 3, sitePiety: 25, sitePrestige: 0.1, siteForeignPrestige: 0.05, siteLossStability: 5,
  // actions (piety)
  cost: { missionary: 600, holyWar: 5000, excommunicate: 6000, league: 3000 },
  excommunicationDays: 1800, excommunicationStability: 10,
  // holy war
  holyWarMorale: 10, holyWarAtt: 0.05, holyWarExhaustion: 0.5, holyWarWinPiety: 500,
  leagueOpinion: 5,
};

/** Player-founded faith (approved): Temple 10 somewhere in the realm and a large piety cost; name, colour and 2 of 7 tenets. */
export const FOUNDING = {
  cost: 50000, templeLevel: 10, tenetCount: 2, winDays: 1800, // 5 years of the victory bonus
  win: { happiness: 10, faithSpread: 0.15 }, winLegitimacy: 20, deterDays: 1800, lossPietyShare: 0.5,
};
export const TENETS = {
  warrior: { name: 'Warrior Creed', mods: { infAtt: 0.10, rangedAtt: 0.10, cavAtt: 0.10, morale: 5 }, desc: '+10% attack, +5 morale.' },
  prosperity: { name: 'Prosperity', mods: { tax: 0.15, trade: 0.15 }, desc: '+15% tax and trade.' },
  scholarly: { name: 'Scholarly', mods: { civilResearch: 0.20 }, desc: '+20% research.' },
  fertile: { name: 'Fertile', mods: { popGrowth: 0.20 }, desc: '+20% population growth.' },
  discipline: { name: 'Iron Discipline', mods: { stability: 10, rebellion: -0.25 }, desc: '+10 stability (about +15%), -25% rebellion risk.' },
  zealous: { name: 'Zealous', mods: { faithSpread: 1.0 }, desc: 'Faith spreads twice as fast (conversion and missionaries).' },
  monastic: { name: 'Monastic', mods: { food: 0.10, wood: 0.10, stone: 0.10, iron: 0.10 }, desc: '+10% production.' },
};
/** AI zeal by personality (0..2): missionaries, holy wars, temples, leagues. */
export const ZEAL = { conqueror: 1.3, merchant: 0.5, diplomat: 0.9, defender: 1.1, manipulator: 0.8, expansionist: 1.0 };
