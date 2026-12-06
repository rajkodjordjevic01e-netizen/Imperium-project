// Character traits. Effects are read by dynasty/characters.js (ruler/governor/general effects) and AI.
export const TRAITS = {
  brave:       { name: 'Brave', opposite: 'craven', general: { morale: 6, att: 0.04 }, desc: 'Leads from the front: +6 morale, +4% attack as general.' },
  craven:      { name: 'Craven', opposite: 'brave', general: { morale: -6 }, ruler: { stability: -1 }, desc: '-6 morale as general.' },
  strategist:  { name: 'Strategist', general: { att: 0.08, flank: 0.05 }, desc: '+8% attack and better flanking as general.' },
  siegemaster: { name: 'Siege Master', general: { siegeDmg: 0.25 }, desc: '+25% wall damage when besieging.' },
  administrator:{ name: 'Administrator', governor: { prod: 0.06, tax: 0.06 }, ruler: { adminCap: 2 }, desc: '+6% production/tax as governor; +2 admin capacity as ruler.' },
  just:        { name: 'Just', governor: { happiness: 4 }, ruler: { stability: 4 }, desc: '+4 happiness as governor; +4 stability as ruler.' },
  cruel:       { name: 'Cruel', governor: { happiness: -4, rebellion: -0.2 }, ruler: { stability: -2, fear: 10 }, general: { morale: 2 }, desc: 'Feared: suppresses revolts but lowers happiness.' },
  greedy:      { name: 'Greedy', governor: { tax: 0.08, happiness: -2 }, ruler: { tax: 0.05 }, loyalty: -10, desc: 'Squeezes taxes, less loyal.' },
  charismatic: { name: 'Charismatic', ruler: { relations: 8, legitimacy: 5 }, governor: { happiness: 3 }, desc: 'Admired abroad: +8 opinion with all rulers.' },
  ambitious:   { name: 'Ambitious', loyalty: -15, governor: { prod: 0.03 }, desc: 'Capable but may plot against the crown.' },
  loyal:       { name: 'Loyal', loyalty: 25, desc: 'Steadfastly loyal.' },
  pious:       { name: 'Pious', ruler: { stability: 2, templePower: 0.2 }, governor: { happiness: 2 }, desc: 'Respected by the clergy.' },
  schemer:     { name: 'Schemer', ruler: { spyAtt: 2 }, loyalty: -5, desc: '+2 espionage as ruler.' },
  scholar:     { name: 'Scholar', ruler: { civilResearch: 0.1 }, governor: { research: 1 }, desc: '+10% civil research as ruler.' },
  builder:     { name: 'Builder', governor: { buildTime: -0.15 }, ruler: { buildTime: -0.05 }, desc: 'Faster construction.' },
  sickly:      { name: 'Sickly', health: -25, desc: 'Poor health, likely to die young.' },
  robust:      { name: 'Robust', health: 20, desc: 'Strong constitution.' },
  frugal:      { name: 'Frugal', ruler: { upkeep: -0.05, buildCost: -0.03 }, desc: 'Careful with money.' },
};
export const TRAIT_IDS = Object.keys(TRAITS);
export const ADULT_AGE = 16;
