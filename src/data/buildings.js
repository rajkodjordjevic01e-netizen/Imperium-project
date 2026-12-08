// Building catalogue. Cost of level L (1-based) = baseCost * growth^(L-1). Duration days = baseDays * timeGrowth^(L-1).
// jobs: worker slots per level; produces: resource made by those workers. All effects are read by systems through
// helper functions in economy/buildings.js; this file is the single source of building numbers.
export const BUILDINGS = {
  farm:         { name: 'Farms', cat: 'economy', max: 10, per: 2, cost: { wood: 96, iron: 12, gold: 48 }, growth: 1.35, days: 8, jobs: 800, produces: 'food', desc: 'Employs farmers who produce food. Each level adds 800 jobs.' },
  lumber_mill:  { name: 'Lumber Mill', cat: 'economy', max: 10, per: 2, cost: { wood: 64, gold: 64 }, growth: 1.35, days: 8, jobs: 500, produces: 'wood', desc: 'Employs woodcutters (500 jobs per level). Forests greatly boost output.' },
  quarry:       { name: 'Stone Quarry', cat: 'economy', max: 10, per: 2, cost: { wood: 112, gold: 64 }, growth: 1.35, days: 10, jobs: 500, produces: 'stone', desc: 'Employs quarrymen (500 jobs per level). Hills and mountains boost output.' },
  iron_mine:    { name: 'Iron Mine', cat: 'economy', max: 10, per: 2, cost: { wood: 128, stone: 64, gold: 96 }, growth: 1.37, days: 12, jobs: 400, produces: 'iron', req: { quarry: 1 }, desc: 'Employs miners who dig iron, the base of all weapons (400 jobs per level).' },
  houses:       { name: 'Houses', cat: 'economy', max: 10, per: 2.5, cost: { wood: 128, stone: 32, gold: 32 }, growth: 1.38, days: 8, housing: 2500, desc: 'Each level shelters 2,500 more people, up to what the land can feed. Overcrowding causes emigration and unrest.' },
  landworks:    { name: 'Land Works', cat: 'economy', max: 5, cost: { wood: 300, stone: 150, gold: 250 }, growth: 1.6, days: 40, land: 0.1, desc: 'Clears forest, digs irrigation, drains fields or cuts terraces (by terrain). Each level: +10% land, so the province can feed more people and gives more good farm jobs.' },
  warehouse:    { name: 'Warehouse', cat: 'economy', max: 10, per: 1.5, cost: { wood: 160, stone: 96, gold: 64 }, growth: 1.37, days: 10, storage: 3750, desc: 'Adds 3,750 storage for food, wood, stone and iron to the kingdom. Each level also cuts realm food spoilage by 2% of its rate (max 50%), pillage losses here by 8% (max 60%), and supply loss of your armies in or next to this province by 10% (max 50%).' },
  market:       { name: 'Market', cat: 'economy', max: 10, per: 1.5, cost: { wood: 192, stone: 96, gold: 192 }, growth: 1.39, days: 14, jobs: 180, produces: 'gold', desc: 'Merchants earn gold (180 jobs per level), raise trade capacity and lower market fees.' },
  guildhall:    { name: 'Guildhall', cat: 'economy', max: 10, cost: { wood: 240, stone: 240, iron: 96, gold: 320 }, growth: 1.47, days: 20, req: { market: 3 }, desc: 'Houses one guild (Smiths +10% iron, Masons +10% stone, Carpenters +10% wood per level; Merchants +6% gold, Bakers +6% food per level). The guild is chosen in the Work tab; on Auto it follows what the province makes most.' },
  town_hall:    { name: 'Town Hall', cat: 'admin', max: 10, cost: { wood: 192, stone: 192, gold: 240 }, growth: 1.47, days: 18, desc: '+2 happiness and +5% tax in this province per level; the local counter to unrest (unrest fades +0.1 a day faster and grows 5% slower per level, max 50%); +0.5 administrative capacity per level.' },
  roads:        { name: 'Roads', cat: 'admin', max: 10, cost: { wood: 96, stone: 192, iron: 24, gold: 96 }, growth: 1.42, days: 12, desc: 'Armies move 8% faster through this province per level; +3% trade.' },
  harbor:       { name: 'Harbor', cat: 'economy', max: 10, cost: { wood: 320, stone: 128, iron: 40, gold: 192 }, growth: 1.42, days: 16, coastal: true, jobs: 150, produces: 'food', desc: 'Coastal only. Fishermen produce food; +6% trade per level.' },
  university:   { name: 'University', cat: 'research', max: 10, per: 1.5, cost: { wood: 240, stone: 240, gold: 400 }, growth: 1.45, days: 20, desc: '+1.5 civil research points/day per level. Happiness about +1.4 at level 1, each further level adds less (about +5.9 at level 10). Each level: +0.3% nobility growth per month and room for 112 more nobles here.' },
  academy:      { name: 'War Academy', cat: 'research', max: 10, per: 1.5, cost: { wood: 240, stone: 320, iron: 128, gold: 400 }, growth: 1.45, days: 20, capitalOnly: true, desc: 'Capital only. +2.25 military research points/day per level; every 2 levels allow one more field army. Each level: +0.3% nobility growth per month here.' },
  barracks:     { name: 'Barracks', cat: 'military', max: 10, per: 2, cost: { wood: 160, stone: 64, gold: 96 }, growth: 1.37, days: 10, train: true, desc: 'Trains infantry. Higher levels unlock better infantry and train faster. Each level keeps 300 free garrison troops.' },
  archery_range:{ name: 'Archery Range', cat: 'military', max: 10, per: 2, cost: { wood: 192, gold: 96 }, growth: 1.37, days: 10, req: { barracks: 1 }, train: true, desc: 'Trains archers and crossbowmen. Each level keeps 300 free garrison troops.' },
  stables:      { name: 'Stables', cat: 'military', max: 10, per: 2, cost: { wood: 224, stone: 96, gold: 160 }, growth: 1.39, days: 12, req: { barracks: 1 }, train: true, desc: 'Trains cavalry. Each level keeps 300 free garrison troops.' },
  siege_workshop:{ name: 'Siege Workshop', cat: 'military', max: 10, per: 1.5, cost: { wood: 320, iron: 96, gold: 192 }, growth: 1.42, days: 14, req: { barracks: 2 }, train: true, desc: 'Builds rams, catapults and trebuchets.' },
  training_grounds:{ name: 'Training Grounds', cat: 'military', max: 10, cost: { wood: 160, stone: 160, gold: 240 }, growth: 1.42, days: 14, req: { barracks: 2 }, desc: '-5% training time and +2 starting morale for troops raised here per level.' },
  arsenal:      { name: 'Arsenal', cat: 'military', max: 10, cost: { wood: 400, stone: 400, iron: 300, gold: 600 }, growth: 1.5, days: 30, timeGrowth: 1.12, train: true, req: { barracks: 5, siege_workshop: 4 }, reqTech: { gunpowder: 1 }, desc: 'The only place gunpowder troops are made: Handgunners need level 1, Pistoleers level 3, Cannon level 5. Each level supports 300 gunpowder troops or 2 cannon in the realm, cuts their gold upkeep by 3% (max 30%) and keeps 150 free Handgunners. Powder stores are dangerous: about 0.5% a month per level of an explosion (halved by a Fortress).' },
  fortress:     { name: 'Fortress', cat: 'military', max: 10, cost: { stone: 480, wood: 160, iron: 80, gold: 320 }, growth: 1.57, days: 25, timeGrowth: 1.25, desc: 'Stone walls and a garrison. Required to resist sieges. +1.2 happiness and +2% production per level. Each level: +0.2% nobility growth per month here.' },
  temple:       { name: 'Temple', cat: 'special', max: 10, cost: { wood: 160, stone: 240, gold: 192 }, growth: 1.42, days: 15, desc: '+3 happiness at level 1, each further level gives 85% of the one before (about +20 at most), and converts the population to the state faith.' },
  palace:       { name: 'Palace', cat: 'special', max: 10, cost: { wood: 320, stone: 480, gold: 640 }, growth: 1.52, days: 30, capitalOnly: true, desc: 'Capital only. +1 court slot and +1 administrative capacity per level; +legitimacy. Each level: +0.2% nobility growth per month here.' },
  embassy:      { name: 'Embassy', cat: 'special', max: 10, cost: { wood: 160, stone: 160, gold: 400 }, growth: 1.47, days: 18, capitalOnly: true, desc: 'Capital only. Improves relations with all kingdoms over time and diplomatic acceptance.' },
  spy_guild:    { name: 'Spy Guild', cat: 'special', max: 10, cost: { wood: 128, stone: 128, gold: 320 }, growth: 1.47, days: 15, capitalOnly: true, desc: 'Capital only. +4 spy capacity per level and +1 counter-espionage per level.' },
};
export const BUILDING_IDS = Object.keys(BUILDINGS);
/** 1.4.3: what Land Works are in a province of this terrain. */
export const LAND_WORKS_KIND = { forest: 'Forest Clearing', taiga: 'Forest Clearing', desert: 'Irrigation', steppe: 'Irrigation', plains: 'Drainage', fertile: 'Drainage', tundra: 'Drainage', hills: 'Terraces', mountains: 'Terraces' };
// Balance pass 2 (see DECISION_LOG D-021): 10-year simulations showed gold piling up while wood and stone were the
// real bottleneck. Gold is the medieval economy's main currency, so the gold share of every building cost is raised.
for (const b of BUILDING_IDS) if (BUILDINGS[b].cost.gold) BUILDINGS[b].cost.gold = Math.round(BUILDINGS[b].cost.gold * 2.5);

// 1.1 level cap (Rajko 2026-12-07, DECISION_LOG D-052): every building stops at level 10; buildings in the capital
// may go one level further (11). Buildings that used to go higher (max 15-25) now give `per` times the old effect
// per level (jobs, housing and storage above are already scaled), so a fully built province is about as strong as
// before. Their level-1 cost and build time scale by the same factor, so value per gold is unchanged at level 1.
// Every building's cost grows at least x1.55 per level and its build time at least x1.15 per level (century pacing).
export const LEVEL_CAP = 10, CAPITAL_EXTRA = 1, CAP_PRESTIGE = 2;
export const COST_GROWTH_MIN = 1.55, TIME_GROWTH_MIN = 1.15;
for (const b of BUILDING_IDS) {
  const d = BUILDINGS[b]; const per = d.per || 1;
  if (per !== 1) { for (const r in d.cost) d.cost[r] = Math.round(d.cost[r] * per); d.days = Math.round(d.days * per); }
  d.growth = Math.max(d.growth, COST_GROWTH_MIN);
  d.timeGrowth = Math.max(d.timeGrowth || 1.12, TIME_GROWTH_MIN);
}
/** Effect scale of one level of building b (1 for buildings that always stopped at 10). */
export const levelScale = (b) => BUILDINGS[b]?.per || 1;
/** Highest level building b may reach in a province (capital: one more). */
export const maxLevelOf = (b, isCapital) => BUILDINGS[b].max + (isCapital ? CAPITAL_EXTRA : 0);
/** Convert a pre-cap level (old saves, old start tables) to the capped scale without losing output. */
export function convertOldLevel(b, L, isCapital) {
  if (!L || !BUILDINGS[b]) return L || 0;
  return Math.min(maxLevelOf(b, isCapital), Math.ceil(L / levelScale(b) - 1e-9));
}
// 1.2.1 (Rajko, 2026-12-07): every building costs a bit more gold, as a gold sink against hoarding (+10%, gold only).
// Maintenance (1% of the level's gold cost a month) rises with it. See DECISION_LOG D-057.
export const BUILDING_GOLD_MULT = 1.1;
for (const b in BUILDINGS) if (BUILDINGS[b].cost?.gold) BUILDINGS[b].cost.gold = Math.round(BUILDINGS[b].cost.gold * BUILDING_GOLD_MULT);
