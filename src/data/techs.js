// Technology tree. Cost of level L: resources cost*growth^(L-1) paid on start; research points pts*growth^(L-1).
// track 'civil' uses civil research points (base + universities); 'military' uses military points (base + academy).
// per: modifiers granted per level (see core/modifiers.js for the meaning of each key).
export const TECHS = {
  // ---- Economic
  agriculture:   { name: 'Agriculture', cat: 'economy', track: 'civil', max: 10, cost: { gold: 80, wood: 40 }, pts: 60, per: { food: 0.06 }, desc: '+6% food production per level.' },
  forestry:      { name: 'Forestry', cat: 'economy', track: 'civil', max: 10, cost: { gold: 80 }, pts: 60, per: { wood: 0.06 }, desc: '+6% wood production per level.' },
  mining:        { name: 'Mining', cat: 'economy', track: 'civil', max: 10, cost: { gold: 100, wood: 50 }, pts: 75, per: { iron: 0.06, stone: 0.06 }, desc: '+6% iron and stone production per level.' },
  storage:       { name: 'Storage', cat: 'economy', track: 'civil', max: 8, cost: { gold: 80, wood: 60 }, pts: 60, per: { storage: 0.12 }, desc: '+12% storage capacity per level.' },
  trade:         { name: 'Trade', cat: 'economy', track: 'civil', max: 10, cost: { gold: 150 }, pts: 90, per: { trade: 0.08, marketFee: -0.006 }, desc: '+8% trade income and -0.6% market fee per level. Level 2 enables trade agreements.' },
  transportation:{ name: 'Transportation', cat: 'economy', track: 'civil', max: 8, cost: { gold: 120, wood: 80 }, pts: 75, per: { speed: 0.04, trade: 0.04, transport: 0.15 }, desc: '+4% movement, +4% trade, +15% market transport capacity per level.' },
  architecture:  { name: 'Architecture', cat: 'economy', track: 'civil', max: 10, cost: { gold: 120, stone: 60 }, pts: 90, per: { buildTime: -0.05, buildCost: -0.02 }, desc: '-5% construction time and -2% construction cost per level.' },
  medicine:      { name: 'Medicine', cat: 'economy', track: 'civil', max: 8, cost: { gold: 150 }, pts: 105, req: { university: 1 }, per: { popGrowth: 0.08, mortality: -0.06 }, desc: '+8% births and -6% mortality (also for nobles) per level.' },
  // ---- Military
  smithing:      { name: 'Smithing', cat: 'military', track: 'military', max: 10, cost: { gold: 100, iron: 60 }, pts: 75, per: { infAtt: 0.04 }, desc: '+4% infantry attack at level 1, less for each further level. Level 1 unlocks Swordsmen.' },
  armor:         { name: 'Armour', cat: 'military', track: 'military', max: 10, cost: { gold: 100, iron: 80 }, pts: 75, per: { unitHp: 0.03 }, desc: '+3% hit points for all troops at level 1, less for each further level.' },
  archery:       { name: 'Archery', cat: 'military', track: 'military', max: 10, cost: { gold: 90, wood: 80 }, pts: 75, per: { rangedAtt: 0.04 }, desc: '+4% ranged attack at level 1, less for each further level.' },
  horsemanship:  { name: 'Horsemanship', cat: 'military', track: 'military', max: 10, cost: { gold: 120, food: 100 }, pts: 75, per: { cavAtt: 0.04 }, desc: '+4% cavalry attack at level 1, less for each further level.' },
  polearms:      { name: 'Polearms', cat: 'military', track: 'military', max: 5, cost: { gold: 150, wood: 120 }, pts: 105, req: { smithing: 1 }, per: { antiCav: 0.06 }, desc: 'Unlocks Pikemen. +6% damage against cavalry per level.' },
  crossbows:     { name: 'Crossbows', cat: 'military', track: 'military', max: 5, cost: { gold: 150, iron: 80 }, pts: 105, req: { archery: 2 }, per: { rangedAtt: 0.03 }, desc: 'Unlocks Crossbowmen. +3% ranged attack per level.' },
  heavy_cavalry: { name: 'Heavy Cavalry', cat: 'military', track: 'military', max: 5, cost: { gold: 220, iron: 120 }, pts: 135, req: { horsemanship: 3, armor: 2 }, per: { cavAtt: 0.03 }, desc: 'Unlocks Knights.' },
  plate_armor:   { name: 'Plate Armour', cat: 'military', track: 'military', max: 5, cost: { gold: 220, iron: 160 }, pts: 135, req: { armor: 3, smithing: 3 }, per: { unitHp: 0.03 }, desc: 'Unlocks Men-at-Arms.' },
  siege_engineering: { name: 'Siege Engineering', cat: 'military', track: 'military', max: 8, cost: { gold: 150, wood: 150 }, pts: 105, per: { siegeDmg: 0.1 }, desc: '+10% wall damage. Level 1 unlocks Catapults, level 4 Trebuchets.' },
  fortification: { name: 'Fortification', cat: 'military', track: 'military', max: 10, cost: { gold: 120, stone: 120 }, pts: 90, per: { fortHp: 0.08 }, desc: '+8% wall integrity and strength of the defenders shooting from the walls per level.' },
  logistics:     { name: 'Logistics', cat: 'military', track: 'military', max: 8, cost: { gold: 120, food: 120 }, pts: 90, per: { upkeep: -0.03, speed: 0.03, supply: 0.1 }, desc: '-3% upkeep, +3% army speed, +10% supply range per level.' },
  military_medicine: { name: 'Military Medicine', cat: 'military', track: 'military', max: 8, cost: { gold: 140 }, pts: 90, per: { recover: 0.04 }, desc: 'Recovers 4% of the winners\' casualties per level after battle.' },
  drills:        { name: 'Army Drills', cat: 'military', track: 'military', max: 10, cost: { gold: 100, food: 80 }, pts: 75, per: { morale: 2, trainTime: -0.03 }, desc: '+2 starting morale and -3% training time at level 1, less for each further level.' },
  tactics:       { name: 'Tactics', cat: 'military', track: 'military', max: 6, cost: { gold: 160 }, pts: 120, req: { drills: 1 }, per: { flank: 0.03 }, desc: 'Unlocks one formation per level; +3% flanking bonus.' },
  discipline:    { name: 'Military Discipline', cat: 'military', track: 'military', max: 5, cost: { gold: 160, food: 100 }, pts: 120, req: { drills: 2 }, per: { fleeThreshold: -3 }, desc: 'Troops hold their ground 3 morale points longer per level.' },
  // ---- Administrative
  centralization:{ name: 'Centralization', cat: 'admin', track: 'civil', max: 12, cost: { gold: 200, stone: 80 }, pts: 105, per: { adminCap: 2 }, desc: '+2 administrative capacity (provinces governed without penalty) per level.' },
  taxation:      { name: 'Taxation', cat: 'admin', track: 'civil', max: 10, cost: { gold: 120 }, pts: 75, per: { tax: 0.05 }, desc: '+5% tax income per level.' },
  // ---- 1.1 gunpowder line: deliberately the most expensive research in the game
  gunpowder:     { name: 'Gunpowder', cat: 'military', track: 'military', max: 3, cost: { gold: 300000, iron: 20000, stone: 10000 }, pts: 800000, req: { smithing: 6, siege_engineering: 6, architecture: 6, mining: 6, academy: 11 }, gp: true, per: { siegeDmg: 0.1 }, desc: 'Black powder from saltpetre, charcoal and sulphur. Very costly. Opens Handgonnes, Bombards and Wheel-lock Pistols; +10% wall damage per level.' },
  handgonnes:    { name: 'Handgonnes', cat: 'military', track: 'military', max: 3, cost: { gold: 9000, iron: 3000 }, pts: 6000, req: { gunpowder: 1, archery: 6, arsenal: 1 }, gp: true, per: { rangedAtt: 0.04 }, desc: 'Unlocks Handgunners. +4% ranged attack per level.' },
  bombards:      { name: 'Bombards', cat: 'military', track: 'military', max: 3, cost: { gold: 12000, iron: 4500, stone: 1500 }, pts: 7500, req: { gunpowder: 2, arsenal: 5 }, gp: true, per: { siegeDmg: 0.12 }, desc: 'Unlocks Cannon. +12% wall damage per level.' },
  wheellock_pistols: { name: 'Wheel-lock Pistols', cat: 'military', track: 'military', max: 3, cost: { gold: 11000, iron: 3500 }, pts: 7000, req: { gunpowder: 2, horsemanship: 7, arsenal: 3 }, gp: true, per: { cavAtt: 0.03 }, desc: 'Unlocks Pistoleer light cavalry. +3% cavalry attack per level.' },
  bureaucracy:   { name: 'Bureaucracy', cat: 'admin', track: 'civil', max: 8, cost: { gold: 180 }, pts: 105, req: { centralization: 1 }, per: { overextension: -0.08, colonyEff: 0.06 }, desc: '-8% overextension penalties, +6% colony efficiency per level.' },
  civil_law:     { name: 'Civil Law', cat: 'admin', track: 'civil', max: 8, cost: { gold: 160 }, pts: 90, per: { stability: 2, rebellion: -0.06 }, desc: '+2 stability and -6% rebellion risk per level.' },
  census:        { name: 'Census', cat: 'admin', track: 'civil', max: 6, cost: { gold: 100 }, pts: 60, per: { popGrowth: 0.05, housing: 0.04 }, desc: '+5% births and +4% housing per level.' },
  colonization:  { name: 'Colonization', cat: 'admin', track: 'civil', max: 8, cost: { gold: 200, food: 150 }, pts: 105, req: { centralization: 1 }, per: { colonies: 1, colonyRange: 0.15 }, desc: 'Allows one colony per level and +15% colonisation range per level.' },
  vassalage:     { name: 'Vassal Administration', cat: 'admin', track: 'civil', max: 6, cost: { gold: 220 }, pts: 120, req: { centralization: 2 }, per: { vassals: 2, tribute: 0.05 }, desc: '+2 vassal capacity and +5% tribute per level.' },
  // ---- Diplomatic & intelligence
  diplomacy:     { name: 'Diplomacy', cat: 'intel', track: 'civil', max: 8, cost: { gold: 140 }, pts: 75, per: { relations: 0.1, acceptance: 3 }, desc: 'Relations improve 10% faster; +3 acceptance for proposals per level.' },
  negotiation:   { name: 'Negotiation', cat: 'intel', track: 'civil', max: 6, cost: { gold: 160 }, pts: 90, req: { diplomacy: 1 }, per: { acceptance: 4, peaceTerms: 0.05 }, desc: '+4 acceptance and better peace terms per level.' },
  espionage:     { name: 'Espionage', cat: 'intel', track: 'civil', max: 10, cost: { gold: 120 }, pts: 75, per: { spyAtt: 1 }, desc: '+1 espionage level per level.' },
  counter_espionage: { name: 'Counter-Espionage', cat: 'intel', track: 'civil', max: 10, cost: { gold: 120 }, pts: 75, per: { spyDef: 1 }, desc: '+1 counter-espionage level per level.' },
  intelligence_networks: { name: 'Intelligence Networks', cat: 'intel', track: 'civil', max: 5, cost: { gold: 200 }, pts: 120, req: { espionage: 2 }, per: { intelDecay: -0.15, intelAccuracy: 0.06 }, desc: 'Reports stay accurate longer and are more precise.' },
};
export const TECH_IDS = Object.keys(TECHS);
// Balance pass 2 (DECISION_LOG D-021): research is paid mainly in gold.
for (const t of TECH_IDS) if (TECHS[t].cost.gold) TECHS[t].cost.gold = Math.round(TECHS[t].cost.gold * 2);

// 1.1 research rebalance (approved): diminishing returns and steeper costs.
// Level n gives 0.85^(n-1) of level 1. Resources grow x1.4 per level, research points x1.5; gunpowder line x3 on top.
export const TECH_DIMINISH = 0.85, TECH_RES_GROWTH = 1.4, TECH_PTS_GROWTH = 1.7, GUNPOWDER_MULT = 3;
/**
 * 1.4.2 research slowdown (Rajko): every non-gunpowder tech costs 7x the points and 1.5x the level-1 resources, and
 * points grow x1.7 per level (gunpowder keeps x1.5 so its year-100 target holds). Staged gates: from level 4 a tech
 * needs a University (civil) or War Academy (military) of level L-1 somewhere in the realm.
 */
export const TECH_SLOW = { pts: 9, res: 1.5, gunpowderPtsGrowth: 1.5, gateFrom: 4, gateOffset: 1, gate: { civil: 'university', military: 'academy' }, outerShare: 0.5 };
/** Sum of the per-level multipliers for levels 1..L (level 1 = 1.0). */
export const techTotal = (L) => (L <= 0 ? 0 : (1 - Math.pow(TECH_DIMINISH, L)) / (1 - TECH_DIMINISH));
/** Effect of one specific level L relative to level 1. */
export const techLevelFactor = (L) => Math.pow(TECH_DIMINISH, L - 1);
/** Kingdom-wide caps on summed bonuses (approved). Keys are modifier keys; [min, max]. */
export const MOD_CAPS = { buildTime: [-0.35, 1], buildCost: [-0.15, 1], popGrowth: [-0.3, 0.3], mortality: [-0.3, 0.3], upkeep: [-0.2, 1], tax: [-1, 0.6] };
