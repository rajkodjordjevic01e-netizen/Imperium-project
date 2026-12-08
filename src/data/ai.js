// 1.4.6 AI 3 "The Reckoner" (design: imperium-docs/DESIGN_AI_3.md). Every number the realm AI thinks with.
// The AI prices every option in crowns (gold now, or gold-worth later, discounted) using the game's own formulas.
// Nothing here restates a game rule: rules are read from the game (economy.js, wars.js, coin.js...) at the moment
// of the decision. What is here is the AI's own taste and nerve: 12 knobs (tuned by machine, section 12), the
// personality table, the friendship rule and the difficulty table.

/** The 12 knobs (design section 12). Values are the tuned ones; ranges bound the tuner. */
export const KNOBS = {
  discount:     0.015, // per month: how fast the future loses worth
  revoltLimit:  0.05,  // Home Front guard: largest accepted chance that a home province revolts within 24 months
  minOdds:      0.55,  // smallest chance of winning a war of choice
  glory:        0.15,  // land is worth this much more than its money
  prestige:     50,    // crowns per point of prestige
  honour:       80,    // crowns per point of honour
  piety:        10,    // crowns per point of piety
  debtFear:     3,     // cost of one projected month in debt, in months of income
  faminePremium: 2,    // food is worth this multiple of its price when the granary could run dry
  keepHurdle:   1.05,  // an option must be worth this many crowns per crown spent (times the price of gold)
  peaceMargin:  0.5,   // months of income the next 6 months of war must add to fight on
  opportunism:  0.2,   // extra odds on a target that is busy elsewhere, broke, in regency or in revolt
};
export const KNOB_RANGES = {
  discount: [0.005, 0.03], revoltLimit: [0.02, 0.1], minOdds: [0.4, 0.7], glory: [0, 0.4], prestige: [0, 200], honour: [0, 300],
  piety: [0, 50], debtFear: [1, 6], faminePremium: [1, 5], keepHurdle: [0.9, 1.3], peaceMargin: [0, 3], opportunism: [0, 0.5],
};
export const KNOB_IDS = Object.keys(KNOBS);

/** Horizon in months by patience 0.4..2 (design section 10: 36 to 84 months; 60 at patience 1). */
export const HORIZON = { base: 60, min: 36, max: 84 };

/** Six personality weights from the ruler's traits plus a small realm tradition (kept from 1.4.5, clamped). */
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
/** What each weight changes (design section 10). Weight 1 = the knob as is. */
export const PERSONALITY_EFFECT = {
  glory: { aggression: 0.5 },          // +50% of the glory knob per point of aggression above 1 (0..+50% on land)
  wealth: { greed: 0.2 },              // gold kept and income weigh up to +-20%
  revolt: [0.02, 0.10],                // revolt limit from risk appetite 0.4..2
  odds: [0.65, 0.40],                  // minimum war odds from risk appetite 0.4..2
};

/**
 * Loyalty to friends (Rajko 2026-12-08): the AI respects long-standing good relations and never betrays an ally out
 * of the blue. These limits sit above the sums.
 */
export const FRIENDS = {
  goodOpinion: 40,        // opinion of a friend
  oldFriendYears: 10,     // years of good relations (or of a treaty) that make an old friend
  collapseOpinion: -40,   // an alliance may end only after opinion stays under this...
  collapseMonths: 12,     // ...for a whole year
  grievanceYears: 10,     // a grievance this recent frees the AI to act against a former friend
  grievances: ['broke_treaty', 'betrayed_ally', 'declared_war', 'took_land', 'refused_call', 'assassination', 'pillaged', 'executed_prisoners', 'excommunicated', 'independence'],
};

/** Thinking quality by difficulty (design section 11). No resource bonuses anywhere. */
export const AI_DIFFICULTY = {
  easy:      { estErr: 0.25, plans: 2, strategyDays: 730, exchequerDays: 60, opportunism: 0.5, coordination: 0, horizon: 1, reviewDays: 60 },
  normal:    { estErr: 0.12, plans: 4, strategyDays: 365, exchequerDays: 30, opportunism: 1, coordination: 0.5, horizon: 3, reviewDays: 30 },
  hard:      { estErr: 0.05, plans: 8, strategyDays: 365, exchequerDays: 30, opportunism: 1, coordination: 1, horizon: 5, reviewDays: 30 },
  very_hard: { estErr: 0.02, plans: 12, strategyDays: 180, exchequerDays: 15, opportunism: 1, coordination: 1, horizon: 99, reviewDays: 15 },
};

/** Perception: error of each information source (kept from 1.4.5; a belief can be wrong). */
export const PERCEPTION = {
  sourceErr: { own: 0.05, border: 0.15, spy: 0.10, envoy: 0.25, rumour: 0.45 },
  freshDays: 120, staleDays: 360,
  goalsNetLevel: 2,       // spy network level that reveals a realm's plan
};

/** Fixed time budget (design principle 9): realm reviews per day are capped, deterministically. */
export const TIME_BUDGET = { reviewsPerDayMin: 3, reviewsSpread: 1.6, msAvgTarget: 8 };

/** Small fixed facts of the AI's own bookkeeping (not game rules). */
export const MIND = { logSize: 30, lostLandYears: 50, maxStepsPerMonth: 8 };
