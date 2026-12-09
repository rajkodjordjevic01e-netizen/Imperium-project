// 1.4 Diplomacy & Intrigue (approved design: docs/DESIGN_1_4.md). All tunable numbers in one place.
import { DAYS_PER_YEAR } from '../core/util.js';

/** Honour 0-100 (start 50). Effects: acceptance +0.3 per point above 50, -0.5 per point below; under 30 alliances and federations refuse. */
export const HONOR = {
  start: 50, min: 0, max: 100, refuseBelow: 30, accUp: 0.3, accDown: 0.5,
  goodYears: 2,                 // +1 per 2 years without breaking a treaty
  breakTreaty: -5, breakSevere: -15, refuseCall: -5, pillage: -1, noCb: -15, exposedFabrication: -10, exposedPoison: -20,
  releasePrisoners: 1, executePrisoners: -4, executeGeneral: -6,
};
/** Threat 0-100 (start 0): decays 1 a year, 1 more a year at peace. Coalition trigger below. */
export const THREAT = { decayYear: 1, peaceDecayYear: 1, extraProvince: 2, max: 100 };
// 1.4.1: trigger 15 -> 12. 1.4.2 (approved): shares scale with the number of real powers n (realms with >= 1% of world
// power): with threat 2/n clamped 4-12%, alone 3/n clamped 6-18%. The caps keep a late-game giant from escaping by killing
// smaller realms (which would otherwise raise the bar to 20%/30% at 10 survivors).
export const COALITION = { threat: 12, leaveBelow: 8, realPowerMin: 0.01, withThreat: { mult: 2, min: 0.04, max: 0.12 }, alone: { mult: 3, min: 0.06, max: 0.18 } };

/** Casus belli (approved table). terms: which peace terms are "cheap" (half war-score cost). */
export const CB = {
  claim:       { name: 'Claim', threat: 3, honor: 0, rel: 0, terms: ['cede'], desc: 'A claim on provinces: former cores, dynastic marriage, or forged by a spy.' },
  reconquest:  { name: 'Reconquest', threat: 1, honor: 0, rel: 5, terms: ['cede'], desc: 'They took a province of yours in the last 25 years.' },
  holy:        { name: 'Holy war', threat: 4, honor: 0, rel: 0, terms: ['cede', 'tribute'], desc: 'A different faith holds your holy site.' },
  border:      { name: 'Border friction', threat: 2, honor: 0, rel: 0, terms: ['cede', 'tribute'], maxProvinces: 1, desc: '3+ raids or incidents on your border in 2 years.' },
  retribution: { name: 'Retribution', threat: 1, honor: 5, rel: 5, terms: ['tribute', 'humiliate'], desc: 'They broke a treaty with you, insulted you, or were caught plotting against you.' },
  liberation:  { name: 'Liberation', threat: 1, honor: 5, rel: 10, terms: ['cede', 'release', 'independence'], desc: 'They rule people of your faith or culture.' },
  coalition:   { name: 'Coalition', threat: 0, honor: 0, rel: 0, terms: ['cede', 'tribute', 'release', 'leave', 'white'], desc: 'You are in a coalition against them.' },
  fed_rivalry: { name: 'Federation rivalry', threat: 2, honor: 0, rel: 0, terms: ['cede', 'tribute', 'leave'], desc: 'Your federation and theirs are rivals (1.4.7).' },
  subjugation: { name: 'Subjugation', threat: 5, honor: -5, rel: -5, terms: ['vassalize'], desc: 'They have under 30% of your power.' },
  none:        { name: 'No casus belli', threat: 10, honor: -15, rel: -20, terms: [], desc: 'Everything costs double; -10 legitimacy; their allies always join.' },
};
export const CB_RULES = {
  expiryDays: 5 * DAYS_PER_YEAR, reconquestDays: 25 * DAYS_PER_YEAR, borderIncidents: 3, borderWindow: 2 * DAYS_PER_YEAR,
  subjugationRatio: 0.3, cheapMult: 0.5, noneMult: 2, extraMult: 1.5, noneLegitimacy: -10,
  fabricateDays: [180, 360], fabricateExposure: 0.2, exposureRelations: -30,
};

/** 1.4.7 peace table (Rajko 2026-12-09): clause costs in war score, before casus-belli / sphere / Negotiation modifiers. */
export const PEACE_CLAUSES = {
  cede:             { base: 10, perValue: 3, capital: 30 },     // 10 + 3 x province value, +30 for a capital (was 8 + 2.5x, +25)
  gold:             { goldPerPoint: 150 },                      // lump sum, capped at the loser's treasury
  reparations:      { base: 15, goldPerPoint: 200, tenYears: 1.5 }, // monthly gold for 5 years; x1.5 for 10 years
  vassalize:        { base: 60 },
  break_alliance:   { base: 15, banYears: 10 },
  leave_federation: { base: 20 },
  leave_coalition:  { base: 20 },
  release_vassal:   { base: 25 },
  release_province: { base: 25 },
  humiliate:        { base: 10, prestige: 15, legitimacy: -5 },
  prisoners:        { base: 5 },
  claims:           { base: 5 },
  independence:     { base: 40 },
};
export const PEACE = { sphereMult: 1.5, negotiationFloor: 0.5 };

/** Great Power score: six markers relative to the world average. */
export const GREAT_POWER = {
  weights: { military: 0.30, economy: 0.25, population: 0.15, land: 0.10, tech: 0.10, prestige: 0.10 },
  vassalMilitary: 0.7, nobleWeight: 3, nonCoreLand: 0.5,
  minProvinces: 8, minStability: 30, count: 5, countLarge: 8, needChecks: 2, graceYears: 1, prestigePerMonth: 1,
  // 1.4.6 (Rajko): neighbours grow suspicious of a Great Power: relations -15, a coalition against it needs 4 threat less
  // and 3/4 of the usual power share, its neighbours join coalitions more readily (+15), and they expect it to attack
  suspicion: { opinion: -15, threatEase: 4, shareMult: 0.75, coalitionAccept: 15, hazardMult: 1.5 },
  actions: {
    enforce_peace: { name: 'Enforce Peace', prestige: 25, threat: 2 },
    demand_tribute: { name: 'Demand Tribute', prestige: 15, threat: 3, maxRatio: 0.5, rate: [0.05, 0.10], years: 5 },
    sphere: { name: 'Sphere of Influence', prestige: 10, threat: 1, max: 3, attackThreat: 2 }, // 1.4.1: +1 threat; attacking a sphere member +2
    guarantee: { name: 'Guarantee', prestige: 5, threat: 0 },
    congress: { name: 'Call a Congress', prestige: 20, threat: 0 },
    arbitrate: { name: 'Arbitrate', prestige: 5, threat: -1 },
  },
};
/** Prestige spending (existing number, earned from wins, buildings, holy sites). */
export const PRESTIGE = { demandVassal: 20, coronation: 30, coronationLegit: 10, coronationYears: 10, marriageClaim: 15, hostElection: 10, electionYears: 5 };

/** Envoys: 2 + Embassy level, one per running diplomatic action. */
export const ENVOYS = { base: 2, perEmbassy: 1, proposalDays: 30, gpActionDays: 30, acceptPerLevel: 5, revealCbLevel: 5 };

/** Vassal types (existing vassals load as Feudal). */
export const VASSAL_TYPES = {
  tributary: { name: 'Tributary', rate: 0.20, levy: 0, desc: '20% tribute, no troops.' },
  feudal:    { name: 'Feudal', rate: 0.15, levy: 0.20, desc: '15% tribute and a levy of 20% of its army in your wars.' },
  march:     { name: 'March', rate: 0, levy: 0, defense: 0.2, desc: 'No tribute; guards a border with +20% defence.' },
};
export const VASSALS = { powerTerm: 60, powerCap: 40, noTroopsAbove: 50, rebelAbove: 80, annexYears: 10, annexBelow: 30, annexDuration: 5 * DAYS_PER_YEAR, differentFaith: -15 };

/** Federations: council, cohesion, vault, army. */
export const FEDERATION = {
  marketFee: 0.5, cohesionStart: 70, rivalry: -1, dominant: -1, dominantShare: 0.5, perVault: 1, splitBelow: 30, baseGain: 0.5,
  deposit: 0.02, vaultLevels: 5, vaultCost: [5000, 12000, 25000, 45000, 80000], vaultCapacity: [20000, 50000, 100000, 180000, 300000],
  sackShare: 0.3, embezzle: [0.05, 0.10], embezzleCohesion: -15,
  armyBase: 5000, armyPerVault: 1000, emptyDesertion: 0.10, recruitCostPerMan: 2, upkeepPerMan: 0.06,
};

/** 1.4.7 federation rework (Rajko 2026-12-09). Levels 1-5 keep the 1.4 numbers. */
export const FED = {
  membersPerRealms: 6, membersMin: 3, membersMax: 10, foundOpinion: 50, leaveCohesion: 10,
  dues: 0.05, voluntaryMax: 0.25, arrearsCohesion: 1,
  levels: 11,
  cost:     [5000, 12000, 25000, 45000, 80000, 130000, 200000, 300000, 440000, 620000, 850000],
  capacity: [20000, 50000, 100000, 180000, 300000, 450000, 650000, 900000, 1250000, 1700000, 2300000], capacity0: 5000,
  aiLevelAt: 0.8,
  at: { bailouts: 1, freeTrade: 2, warFund: 3, theft: 4, envoy: 5, loans: 6, exposed: 7, commonDefence: 8, trade: 9, cohesionFloor: 10, grand: 11 },
  milestones: ['bail-outs for members in debt', 'no market fee for members', 'the vault pays 25% of army upkeep in federation wars', 'vault theft halved', '+1 envoy for every member', 'loans to members at 2% a year', 'embezzlement always exposed', 'common defence', '+5% trade income', 'cohesion never below 40', 'the Grand Treasury: counted as a Great Power'],
  warFund: 0.25, theftMult: 0.5, envoy: 1, trade: 0.05, cohesionFloor: 40,
  withdrawShare: 0.30, withdrawCooldown: 90, bigShare: 0.05, bigCohesion: -3,
  loanShare: 0.10, loanRate: 0.02, loanMonths: 24,
  embezzleCatch: 0.5, embezzleHonour: -10,
  rivalOpinion: -10,
};

/** Espionage depth. */
export const SPY_NET = {
  perSpyMonth: 2, spymasterPerSkill: 0.03, maxNet: 100, caughtLoss: [20, 40], decayMonth: 0.5,
  missions: {
    fabricate_claim: { name: 'Fabricate claim', net: 30, days: [180, 360], spies: 2, base: 0.8, cost: 15, desc: 'Forge documents for a claim on one of their provinces (a casus belli).' },
    bribe_baron:     { name: 'Bribe a baron', net: 40, days: 30, spies: 1, base: 0.6, cost: 10, gold: 1500, desc: '-15 loyalty for one of their noble houses.' },
    stir_feud:       { name: 'Stir a feud', net: 40, days: 45, spies: 2, base: 0.55, cost: 10, desc: 'Turn two of their houses against each other (+20 grudge).' },
    steal_vault:     { name: 'Steal from vault', net: 60, days: 60, spies: 3, base: 0.4, cost: 20, desc: 'Take 5% of their federation vault.' },
    sabotage_roads:  { name: 'Sabotage roads', net: 30, days: 30, spies: 2, base: 0.55, cost: 10, desc: 'Their Roads in a province lose a level.' },
    expose_fabrication: { name: 'Expose forgery', net: 20, days: 30, spies: 1, base: 0.7, cost: 5, desc: 'Reveal a claim they forged against you; it is void and they lose honour.' },
    false_intel:     { name: 'Plant false intel', net: 50, days: 45, spies: 2, base: 0.5, cost: 10, desc: 'For a year their AI misjudges your armies by up to 30%.' },
    poison_wells:    { name: 'Poison wells', net: 70, days: 60, spies: 3, base: 0.35, cost: 25, desc: 'Famine and unrest in a province (plague comes in 1.7). Exposure is a grave crime.' },
  },
};

/** Private wars between houses. */
export const PRIVATE_WAR = {
  neighbourMonth: 1, rivalOffice: 10, killedJilted: 30, stirred: 20, fadeMonth: 1, threshold: 70,
  levyPop: 0.025, levyGarrison: 0.25, forbidLegit: 60, forbidFail: -5, kingsPeaceLoyalty: -5, kingsPeaceLegit: 50,
  usurperShare: 0.4, usurperPlot: 1.5, maxDays: 2 * DAYS_PER_YEAR, devastation: 0.15, arbitratePrestige: 5,
};

/** Tribes (landless, persistent) and frontier diplomacy. */
export const TRIBES = {
  // 1.4.6.3: tribes = starting realms / perRealms (min 4, max 12, as many as the steppe camps allow); count{} only for old saves
  count: { small: 4, medium: 5, large: 6, extreme: 8 }, perRealms: 5, min: 4, max: 12, goodwillStart: 20, raidThreatMult: 1.5, noRaidAbove: 50, giftGold: 1000, giftGoodwill: 10, ironGoodwill: 0.02,
  hireCost: 3000, hireYears: [1, 2], hireMen: 600, horseTradeCost: 2500, horseDiscount: 0.2, raidCost: 4000, marryGoodwill: 20, marryClaimYears: 10,
  campGrowth: 0.01, campMax: 4000, raidChance: 0.04, rebuildDays: 180,
};
/** Retinue cap (pulled forward from 1.5): Holy Order Knights and hired warbands share it. */
export const RETINUE = { base: 0.40, perPalace: 0.05 };
/** 1.4.6 (Rajko 2026-12-09): limits on ties per realm, and the one rival every realm keeps. */
export const LIMITS = { allies: 3, federations: 1, coalitions: 3, naps: 3, defensivePacts: 3, marriages: 2 };
export const RIVAL = {
  opinion: -30,        // both ways: a rival is disliked and dislikes back
  warScore: 1.2,       // war score gained against your rival counts 20% more
  changeYears: 10,     // a rival may be replaced by choice once in ten years (at once when it falls or becomes a friend we must keep)
  // 1.4.7 (Rajko): chosen, not assigned. Grace 12 months at the start, 1 month after the rival falls or becomes tied to us;
  // then -0.5 legitimacy and -1 prestige a month until one is named
  graceStartDays: 365, graceLostDays: 30, noRivalLegit: 0.5, noRivalPrestige: 1,
};
