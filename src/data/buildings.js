// Building catalogue. Cost of level L (1-based) = baseCost * growth^(L-1). Duration days = baseDays * timeGrowth^(L-1).
// jobs: worker slots per level; produces: resource made by those workers. All effects are read by systems through
// helper functions in economy/buildings.js; this file is the single source of building numbers.
export const BUILDINGS = {
  farm:         { name: 'Farms', cat: 'economy', max: 20, cost: { wood: 96, gold: 48 }, growth: 1.35, days: 8, jobs: 400, produces: 'food', desc: 'Employs farmers who produce food. Each level adds 400 jobs.' },
  lumber_mill:  { name: 'Lumber Mill', cat: 'economy', max: 20, cost: { wood: 64, gold: 64 }, growth: 1.35, days: 8, jobs: 250, produces: 'wood', desc: 'Employs woodcutters. Forests greatly boost output.' },
  quarry:       { name: 'Stone Quarry', cat: 'economy', max: 20, cost: { wood: 112, gold: 64 }, growth: 1.35, days: 10, jobs: 250, produces: 'stone', desc: 'Employs quarrymen. Hills and mountains boost output.' },
  iron_mine:    { name: 'Iron Mine', cat: 'economy', max: 20, cost: { wood: 128, stone: 64, gold: 96 }, growth: 1.37, days: 12, jobs: 200, produces: 'iron', req: { quarry: 1 }, desc: 'Employs miners who dig iron, the base of all weapons.' },
  houses:       { name: 'Houses', cat: 'economy', max: 25, cost: { wood: 128, stone: 32, gold: 32 }, growth: 1.38, days: 8, housing: 1500, desc: 'Each level houses 1,500 more people. Overcrowding causes emigration and unrest.' },
  warehouse:    { name: 'Warehouse', cat: 'economy', max: 15, cost: { wood: 160, stone: 96, gold: 64 }, growth: 1.37, days: 10, storage: 2500, desc: 'Adds 2,500 storage for food, wood, stone and iron to the kingdom.' },
  market:       { name: 'Market', cat: 'economy', max: 15, cost: { wood: 192, stone: 96, gold: 192 }, growth: 1.39, days: 14, jobs: 120, produces: 'gold', desc: 'Merchants earn gold, raise trade capacity and lower market fees.' },
  guildhall:    { name: 'Guildhall', cat: 'economy', max: 10, cost: { wood: 240, stone: 240, iron: 96, gold: 320 }, growth: 1.47, days: 20, req: { market: 3 }, desc: '+4% to all resource production in this province per level.' },
  town_hall:    { name: 'Town Hall', cat: 'admin', max: 10, cost: { wood: 192, stone: 192, gold: 240 }, growth: 1.47, days: 18, desc: '+2 stability, +5% tax in province, and strengthens central control (+0.5 administrative capacity per level).' },
  roads:        { name: 'Roads', cat: 'admin', max: 10, cost: { wood: 96, stone: 192, gold: 96 }, growth: 1.42, days: 12, desc: 'Armies move 8% faster through this province per level; +3% trade.' },
  harbor:       { name: 'Harbor', cat: 'economy', max: 10, cost: { wood: 320, stone: 128, gold: 192 }, growth: 1.42, days: 16, coastal: true, jobs: 150, produces: 'food', desc: 'Coastal only. Fishermen produce food; +6% trade per level.' },
  university:   { name: 'University', cat: 'research', max: 15, cost: { wood: 240, stone: 240, gold: 400 }, growth: 1.45, days: 20, desc: '+1 civil research point/day per level and +1 happiness (max +10). Each level: +0.2%% nobility growth per month here.' },
  academy:      { name: 'War Academy', cat: 'research', max: 15, cost: { wood: 240, stone: 320, iron: 128, gold: 400 }, growth: 1.45, days: 20, capitalOnly: true, desc: 'Capital only. +1.5 military research point/day per level. Each level: +0.2%% nobility growth per month here.' },
  barracks:     { name: 'Barracks', cat: 'military', max: 20, cost: { wood: 160, stone: 64, gold: 96 }, growth: 1.37, days: 10, train: true, desc: 'Trains infantry. Higher levels unlock better infantry and train faster.' },
  archery_range:{ name: 'Archery Range', cat: 'military', max: 20, cost: { wood: 192, gold: 96 }, growth: 1.37, days: 10, req: { barracks: 1 }, train: true, desc: 'Trains archers and crossbowmen.' },
  stables:      { name: 'Stables', cat: 'military', max: 20, cost: { wood: 224, stone: 96, gold: 160 }, growth: 1.39, days: 12, req: { barracks: 2 }, train: true, desc: 'Trains cavalry.' },
  siege_workshop:{ name: 'Siege Workshop', cat: 'military', max: 15, cost: { wood: 320, iron: 96, gold: 192 }, growth: 1.42, days: 14, req: { barracks: 3 }, train: true, desc: 'Builds rams, catapults and trebuchets.' },
  training_grounds:{ name: 'Training Grounds', cat: 'military', max: 10, cost: { wood: 160, stone: 160, gold: 240 }, growth: 1.42, days: 14, req: { barracks: 3 }, desc: '-5% training time and +2 starting morale for troops raised here per level.' },
  fortress:     { name: 'Fortress', cat: 'military', max: 10, cost: { stone: 480, wood: 160, gold: 320 }, growth: 1.57, days: 25, timeGrowth: 1.25, desc: 'Walls, towers and a garrison. Required to resist sieges. +2 happiness and +2% production per level. Each level: +0.2%% nobility growth per month here.' },
  temple:       { name: 'Temple', cat: 'special', max: 10, cost: { wood: 160, stone: 240, gold: 192 }, growth: 1.42, days: 15, desc: '+3 happiness per level and converts the population to the state faith.' },
  palace:       { name: 'Palace', cat: 'special', max: 10, cost: { wood: 320, stone: 480, gold: 640 }, growth: 1.52, days: 30, capitalOnly: true, desc: 'Capital only. +1 court slot and +1 administrative capacity per level; +legitimacy. Each level: +0.2%% nobility growth per month here.' },
  embassy:      { name: 'Embassy', cat: 'special', max: 10, cost: { wood: 160, stone: 160, gold: 400 }, growth: 1.47, days: 18, capitalOnly: true, desc: 'Capital only. Improves relations with all kingdoms over time and diplomatic acceptance.' },
  spy_guild:    { name: 'Spy Guild', cat: 'special', max: 10, cost: { wood: 128, stone: 128, gold: 320 }, growth: 1.47, days: 15, capitalOnly: true, desc: 'Capital only. +4 spy capacity per level and +1 counter-espionage per level.' },
};
export const BUILDING_IDS = Object.keys(BUILDINGS);
// Balance pass 2 (see DECISION_LOG D-021): 10-year simulations showed gold piling up while wood and stone were the
// real bottleneck. Gold is the medieval economy's main currency, so the gold share of every building cost is raised.
for (const b of BUILDING_IDS) if (BUILDINGS[b].cost.gold) BUILDINGS[b].cost.gold = Math.round(BUILDINGS[b].cost.gold * 2.5);
