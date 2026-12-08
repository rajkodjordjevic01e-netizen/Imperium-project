// 1.4.5 AI 2 "Ruler and Council": every number the realm AI thinks with (design: docs/DESIGN_AI_2.md).
// Personality weights come from the ruler's traits; goals are chosen by the ruler; six ministers plan and spend.

/** The ten currencies the AI values everything in (design section 5). */
export const VALUES = ['wealth', 'food', 'strength', 'safety', 'land', 'stability', 'standing', 'faith', 'knowledge', 'bonds'];

/**
 * Worth of one unit of each value, in MONTHS OF GROSS GOLD INCOME (so it can be set against a gold price).
 * perm: units are permanent percent gains (worth = gain% / 100 x horizon months); once: one-off points.
 */
export const VALUE_WORTH = {
  horizonMonths: 48,          // x patience: how far ahead a realm counts a permanent gain
  perm: { wealth: 1, food: 0.6, strength: 0.5, safety: 0.6, land: 1.2, knowledge: 0.6, faith: 0.4 },
  once: { stability: 0.06, standing: 0.04, bonds: 0.012, faith: 0.01 },
};

/** Six personality weights, base 1.0, clamped (design section 9). */
export const PERSONALITY_KEYS = ['aggression', 'greed', 'piety', 'honour', 'patience', 'risk'];
export const WEIGHT_RANGE = [0.4, 2.0];
export const TRAIT_WEIGHTS = {
  ambitious:     { aggression: 0.3, patience: -0.2, risk: 0.2 },
  cruel:         { aggression: 0.2, honour: -0.2 },
  brave:         { aggression: 0.2, risk: 0.3, patience: -0.1 },
  strategist:    { aggression: 0.2, patience: 0.3 },
  siegemaster:   { aggression: 0.1 },
  craven:        { aggression: -0.3, risk: -0.4 },
  just:          { aggression: -0.1, honour: 0.4 },
  pious:         { aggression: -0.1, piety: 0.5 },
  greedy:        { greed: 0.4 },
  builder:       { greed: 0.2 },
  administrator: { greed: 0.2 },
  frugal:        { greed: -0.1, patience: 0.2 },
  charismatic:   { greed: -0.1, honour: 0.1 },
  schemer:       { honour: -0.4, piety: -0.2 },
  scholar:       { piety: -0.1, patience: 0.2 },
  loyal:         { honour: 0.3 },
  sickly:        { risk: -0.1 },
  robust:        {},
};
/** Realm tradition (the 1.4.4 archetype, kept): +-0.2 on its signature weights so realms do not flip at every succession. */
export const TRADITION = {
  conqueror:    { aggression: 0.2, risk: 0.1, honour: -0.1 },
  merchant:     { greed: 0.2, aggression: -0.1 },
  diplomat:     { honour: 0.2, aggression: -0.1 },
  defender:     { patience: 0.2, risk: -0.1, aggression: -0.1 },
  manipulator:  { honour: -0.2, risk: 0.1 },
  expansionist: { aggression: 0.1, greed: 0.1, patience: 0.1 },
};
/** Label shown to the player: the archetype whose signature best matches the weights (old names kept). */
export const ARCHETYPE_SIGNATURE = {
  conqueror:    { aggression: 1, risk: 0.6, honour: -0.3 },
  merchant:     { greed: 1, aggression: -0.4 },
  diplomat:     { honour: 1, aggression: -0.3, patience: 0.2 },
  defender:     { patience: 0.8, risk: -0.8, aggression: -0.4 },
  manipulator:  { honour: -1, risk: 0.3 },
  expansionist: { greed: 0.5, aggression: 0.5, patience: 0.3 },
};

/** How much each personality weight scales each value (1 = neutral). */
export const VALUE_PERSONALITY = {
  wealth: { greed: 1 }, food: {}, strength: { aggression: 0.6 }, safety: { risk: -0.5 }, land: { aggression: 1, greed: 0.3 },
  stability: { patience: 0.5, honour: 0.3 }, standing: { honour: 0.4, aggression: 0.3 }, faith: { piety: 1.2 },
  knowledge: { patience: 0.8 }, bonds: { honour: 0.8 },
};

/** Always-on background weights: every realm keeps food, order and the treasury in view whatever its goals. */
export const BASE_WEIGHTS = { wealth: 0.5, food: 0.6, stability: 0.4, safety: 0.3, strength: 0.15, knowledge: 0.2, bonds: 0.1, standing: 0.1, faith: 0.1, land: 0.1 };

/**
 * Goal catalogue (design section 8). weights: values the goal pushes; ministers: budget shares while active.
 * pers: personality fit (weight -> factor). review: months until the goal is reviewed at the latest.
 */
export const GOALS = {
  prosper:      { name: 'Prosper', weights: { wealth: 1, food: 0.5, knowledge: 0.4 }, ministers: { steward: 0.65, marshal: 0.1, chancellor: 0.1, spymaster: 0.05, priest: 0.05, treasurer: 0.05 }, pers: { greed: 1, patience: 0.5 } },
  secure:       { name: 'Secure the realm', weights: { safety: 1, strength: 0.8 }, ministers: { steward: 0.25, marshal: 0.55, chancellor: 0.1, spymaster: 0.05, priest: 0, treasurer: 0.05 }, pers: { risk: -0.6, patience: 0.3 } },
  order:        { name: 'Restore order', weights: { stability: 1.2, food: 0.3 }, ministers: { steward: 0.35, marshal: 0.1, chancellor: 0.05, spymaster: 0, priest: 0.15, treasurer: 0.35 }, pers: { honour: 0.3, patience: 0.3 } },
  recover:      { name: 'Recover finances', weights: { wealth: 1.4 }, ministers: { steward: 0.15, marshal: 0.05, chancellor: 0.05, spymaster: 0, priest: 0.05, treasurer: 0.7 }, pers: { greed: 0.5 } },
  conquer:      { name: 'Conquer', weights: { land: 1.2, strength: 0.7 }, ministers: { steward: 0.3, marshal: 0.55, chancellor: 0.05, spymaster: 0.1, priest: 0, treasurer: 0 }, pers: { aggression: 1.2, risk: 0.4 }, target: 'realm' },
  avenge:       { name: 'Avenge', weights: { land: 0.8, standing: 0.6, strength: 0.7 }, ministers: { steward: 0.25, marshal: 0.55, chancellor: 0.05, spymaster: 0.15, priest: 0, treasurer: 0 }, pers: { aggression: 0.7, honour: -0.2 }, target: 'realm' },
  reclaim:      { name: 'Reclaim lost land', weights: { land: 1.2, standing: 0.3, strength: 0.6 }, ministers: { steward: 0.3, marshal: 0.55, chancellor: 0.05, spymaster: 0.1, priest: 0, treasurer: 0 }, pers: { aggression: 0.6, honour: 0.3 }, target: 'realm' },
  expand:       { name: 'Expand peacefully', weights: { land: 1, wealth: 0.3 }, ministers: { steward: 0.6, marshal: 0.1, chancellor: 0.15, spymaster: 0.05, priest: 0, treasurer: 0.1 }, pers: { greed: 0.6, patience: 0.4 } },
  rank:         { name: 'Rise in rank', weights: { standing: 1, land: 0.4, stability: 0.3 }, ministers: { steward: 0.45, marshal: 0.15, chancellor: 0.25, spymaster: 0.05, priest: 0.05, treasurer: 0.05 }, pers: { aggression: 0.3, honour: 0.3 } },
  faith:        { name: 'Spread the faith', weights: { faith: 1.2, stability: 0.2 }, ministers: { steward: 0.35, marshal: 0.1, chancellor: 0.05, spymaster: 0, priest: 0.45, treasurer: 0.05 }, pers: { piety: 1.5 } },
  alliances:    { name: 'Build alliances', weights: { bonds: 1, safety: 0.6 }, ministers: { steward: 0.35, marshal: 0.2, chancellor: 0.35, spymaster: 0.05, priest: 0, treasurer: 0.05 }, pers: { honour: 0.8, risk: -0.3 } },
  contain:      { name: 'Contain a rival', weights: { safety: 0.8, bonds: 0.5, strength: 0.5 }, ministers: { steward: 0.3, marshal: 0.35, chancellor: 0.2, spymaster: 0.15, priest: 0, treasurer: 0 }, pers: { risk: -0.2, honour: 0.2 }, target: 'realm' },
  freedom:      { name: 'Break free', weights: { strength: 1, standing: 0.6 }, ministers: { steward: 0.3, marshal: 0.55, chancellor: 0.1, spymaster: 0.05, priest: 0, treasurer: 0 }, pers: { aggression: 0.5, risk: 0.5 } },
  sea:          { name: 'Rule the sea', weights: { strength: 0.8, land: 0.4, wealth: 0.2 }, ministers: { steward: 0.45, marshal: 0.45, chancellor: 0.05, spymaster: 0, priest: 0, treasurer: 0.05 }, pers: { greed: 0.3, aggression: 0.3 } },
  learning:     { name: 'Advance learning', weights: { knowledge: 1.2, wealth: 0.3 }, ministers: { steward: 0.7, marshal: 0.05, chancellor: 0.1, spymaster: 0.05, priest: 0.05, treasurer: 0.05 }, pers: { patience: 1 } },
  war:          { name: 'Win this war', weights: { strength: 1.2, safety: 0.8, land: 0.6 }, ministers: { steward: 0.15, marshal: 0.75, chancellor: 0.05, spymaster: 0.05, priest: 0, treasurer: 0 }, pers: {}, target: 'war', forced: true },
};
export const GOAL_IDS = Object.keys(GOALS);

export const MINISTERS = {
  treasurer:  { name: 'Treasurer', skill: 'admin' },
  steward:    { name: 'Steward', skill: 'admin' },
  marshal:    { name: 'Marshal', skill: 'martial' },
  chancellor: { name: 'Chancellor', skill: 'diplomacy' },
  spymaster:  { name: 'Spymaster', skill: 'intrigue' },
  priest:     { name: 'Priest', skill: 'diplomacy' },
};
export const MINISTER_IDS = Object.keys(MINISTERS);

export const COUNCIL = {
  officialSkill: 4,        // an empty seat: unnamed official
  minLoyalty: 30,
  errPerMissingSkill: 0.015, // estimate error = (20 - skill) x 1.5%
};

export const BUDGET = {
  reserveMonths: 3, reserveMonthsWar: 6,  // upkeep months kept before any minister spends
  minReserve: 300,
  upkeepShare: 0.7,          // recurring costs (army + buildings) kept within 70% of gross income
  councilScore: 0.5,         // an action worth this much (months of income, net) may draw on every minister's share
};

/** Thinking quality by difficulty (design section 13). No resource bonuses anywhere. */
export const AI_DIFFICULTY = {
  easy:      { horizon: 1, reviewDays: 90, estErr: 0.20, goalNoise: 0.5, coordination: 0, allies: false },
  normal:    { horizon: 3, reviewDays: 30, estErr: 0.10, goalNoise: 0.25, coordination: 0.5, allies: false },
  hard:      { horizon: 5, reviewDays: 30, estErr: 0.04, goalNoise: 0.1, coordination: 1, allies: false },
  very_hard: { horizon: 99, reviewDays: 15, estErr: 0, goalNoise: 0.03, coordination: 1, allies: true },
};

/** Goal review cadence and shocks. */
export const MIND = {
  goalMonths: [12, 24],    // goals reviewed every 12-24 months (random per realm) or at once on a shock
  maxGoals: 3, minGoals: 2,
  logSize: 30,
  planDropCost: 1.5,       // a plan costing 1.5x its estimate is dropped
  planDropOdds: 0.3,       // success odds under 30% drop it
  planMisses: 2,           // a step missing its deadline twice drops the plan
  lessonYears: 10, lessonFear: 20,
  lostLandYears: 50,
  grudgeAt: 60,
  debtYears: 15,
};
/** Deterministic work cap: realm reviews per game day (design section 12: AI <= 6 ms/day avg, 12 ms hard cap). */
export const TIME_BUDGET = { reviewsPerDayMin: 3, reviewsSpread: 1.5, msAvgTarget: 6, msCap: 12 };

/** Perception: error of each information source (design section 6). */
export const PERCEPTION = {
  sourceErr: { own: 0.05, border: 0.15, spy: 0.10, envoy: 0.25, rumour: 0.45 },
  rumourDays: 360,
  bandWrong: { spy: 0.10, envoy: 0.2, trade: 0.25, rumour: 0.35 },
  goalsNetLevel: 2,        // spy network level that reveals a realm's goals
};

/** Conquest plan (design section 11). */
export const CONQUEST = {
  intelDays: 120, intelDeadline: 180,
  cbDeadline: 450,
  // after a war the realm rests: no new war of choice for restYears[0], full appetite after restYears[1] (x patience)
  restYears: [3, 8],
  armyRatio: 1.3, armyDeadline: 730,
  alliesDeadline: 180,
  peaceExhaustion: 40,
  retreatOdds: 0.6,
};

/** Treasurer tax policy (design section 14). */
export const TAX_POLICY = { base: 2, lowerBelowHappy: 55, raiseHappyMin: 62, peacefulMaxAboveBase: 0, needGoldMaxAboveBase: 1, warMaxAboveBase: 1 };
