// 1.4.5.2 Run Journal health targets: green / amber / red bands for each check (src/dev/journal/health.js).
// STATUS: 'proposed' until Rajko approves the table; the end report prints the status so a run never passes off
// unapproved targets as final. Wars, rebellions, happiness and similar are logged without a colour on purpose:
// a calm world is not a failure (design principle 2026-12-08: never force drama).
export const TARGETS_STATUS = 'proposed';

export const TARGETS = {
  // integrity
  invariants:        { label: 'Invariant violations', red: 1 },                       // any = red
  determinism:       { label: 'Save/load gives an identical game' },                  // false = red
  charsFromNothing:  { label: 'Characters appearing from nothing', red: 1 },
  armyOverCap:       { label: 'Army over its size cap (monthly checks)', amber: 1, red: 11 },
  landless:          { label: 'Realm alive with no provinces, or fallen realm owning land', red: 1 },
  // speed
  msPerDay:          { label: 'Average ms per game day (whole run)', amber: 25, red: 40 }, // above amber = amber, above red = red
  slowestDay:        { label: 'Slowest single day (ms)', amber: 150, red: 400 },
  // economy
  priceAtLimit:      { label: 'A good at its world price cap or floor (years in a row)', amber: 2, red: 5, nearCap: 0.98, nearFloor: 0.02 },
  debtShare:         { label: 'Realms in debt (%)', amber: 5, red: 10 },
  treasuryMonths:    { label: 'Median gold reserve (months of income)', green: [2, 12], amber: [0.5, 24] },
  corruptionShare:   { label: 'Median corruption (% of gross income)', amber: 10, red: 25 }, // 1.4.5.3 (proposed)
  coinBooks:         { label: 'Coin books off (% of world coin)', amber: 0.1, red: 1 },       // 1.4.5.3: coin is conserved
  foodMonths:        { label: 'Median food stock (months of use)', green: [1, 12], redBelow: 0.25 },
  famineShare:       { label: 'Provinces in famine (%)', amber: 5, red: 15 },
  popGrowth:         { label: 'World population growth per year, 5-year average (%)', green: [0, 3], amber: [-2, 5] },
  // AI
  goalCompletion:    { label: 'AI wars ended with aim met (%)', green: [50, 100], amberFrom: 30, minResolved: 20 }, // 1.4.6 Reckoner
  warGuard:          { label: 'AI wars declared with the Home Front guard breached', red: 1 },                 // 1.4.6 Reckoner
  noGoalShare:       { label: 'AI realms with no goal for 5+ years (%)', amber: 10, red: 25, days: 5 * 365 },
  warWithoutAim:     { label: 'AI war declared without an aim', red: 1 },
  // world
  largestShare:      { label: "Largest realm's share of owned provinces (%)", amber: 25, red: 40 },
  realmsAlive:       { label: 'Realms alive (scaled to the starting count; bands are for 41 at start)', amberBelow: 15, redBelow: 8, ofStart: 41 },
  quietYears:        { label: 'Years with no war anywhere (flag only)', amber: 20 },
  // research
  firstGunpowder:    { label: 'First gunpowder realm (year)', greenFrom: 90, amberFrom: 70 },
};

/** Chronicle types the journal keeps in its event log (each with its text, which carries the reason). */
export const NOTABLE_EVENTS = ['war', 'peace', 'conquest', 'fall', 'eliminated', 'rebellion', 'independence', 'coalition', 'treaty_broken',
  'government', 'transfer', 'annexation', 'victory', 'assassination', 'capital', 'private_war', 'federation', 'colony', 'intervention', 'nobles', 'crown', 'regency', 'inheritance'];
