// Governments, religions, special resources, AI personalities, difficulty, world presets, tax levels.
export const TAX_LEVELS = [
  { name: 'Very Low', rate: 0.002, share: 0.08, happy: +12 },
  { name: 'Low', rate: 0.004, share: 0.12, happy: +6 },
  { name: 'Moderate', rate: 0.006, share: 0.16, happy: 0 },
  { name: 'High', rate: 0.008, share: 0.20, happy: -8 },
  { name: 'Very High', rate: 0.010, share: 0.25, happy: -18 },
  { name: 'Extortionate', rate: 0.013, share: 0.32, happy: -32 },
];

export const GOVERNMENTS = {
  feudal_monarchy: { name: 'Feudal Monarchy', mods: { adminCap: 2, tax: -0.05, recruitCost: -0.1, stability: 3 }, succession: 'primogeniture', req: null, desc: 'Vassal lords raise levies cheaply and govern distant lands, but keep part of the taxes.' },
  absolute_monarchy: { name: 'Absolute Monarchy', mods: { tax: 0.1, adminCap: 1, stability: -2, buildCost: -0.03 }, succession: 'primogeniture', req: { techs: { centralization: 3 } }, desc: 'Power rests with the crown: higher taxes and efficient projects, nobles resent it.' },
  imperial_administration: { name: 'Imperial Administration', mods: { adminCap: 6, tax: 0.05, buildCost: -0.05, overextension: -0.15, stability: -3 }, succession: 'primogeniture', req: { techs: { centralization: 6, bureaucracy: 3 } }, desc: 'A professional civil service governs a large empire efficiently.' },
  merchant_republic: { name: 'Merchant Republic', mods: { trade: 0.3, marketFee: -0.02, tax: 0.05, recruitCost: 0.15, adminCap: -1 }, succession: 'election', req: { techs: { trade: 3 }, buildings: { market: 4 } }, desc: 'Guild councils elect a doge. Rich trade, expensive armies, no succession crises.' },
  theocracy: { name: 'Theocracy', mods: { templePower: 0.5, stability: 8, civilResearch: -0.1, relationsSameFaith: 15 }, succession: 'election', req: { buildings: { temple: 4 } }, desc: 'The clergy rules. Very stable and devout, slower civil research.' },
  tribal_confederation: { name: 'Tribal Confederation', mods: { cavAtt: 0.1, trainTime: -0.15, tax: -0.15, adminCap: -1, morale: 5 }, succession: 'seniority', req: null, tribesOnly: true, desc: 'Clans unite behind a warlord. Fierce cavalry, weak administration.' },
  commonwealth: { name: 'Commonwealth', mods: { civilResearch: 0.2, tax: 0.1, food: 0.05, wood: 0.05, stone: 0.05, iron: 0.05, stability: 5, adminCap: 4, popGrowth: 0.1, upkeep: 0.1 }, succession: 'election', electionYears: 10, endgame: true, req: { techs: { civil_law: 8 }, buildings: { university: 11 }, loyalHouses: 3 }, /* 1.3 rework: no gunpowder; 3+ houses loyal for 10 years */ desc: 'A Renaissance commonwealth of citizens and estates. Elected leaders every ten years, strong economy and research, but professional soldiers cost more and the nobility resents lost privileges.' },
};
/** Governments a player may pick at campaign start (requirements waived). */
export const STARTING_GOVS = ['feudal_monarchy', 'absolute_monarchy', 'imperial_administration', 'theocracy'];
export const GOV_CHANGE = { cost: { gold: 1500 }, stabilityHit: 25, cooldownDays: 3600 };

export const RELIGIONS = {
  radiant: { name: 'Radiant Faith', color: '#e8c15a' },
  covenant: { name: 'Old Covenant', color: '#6aa0d8' },
  ancestors: { name: 'Way of the Ancestors', color: '#c46a4a' },
};
export const RELIGION_IDS = Object.keys(RELIGIONS);

// Special resources: empire-wide modifiers. Identical resources do not stack (max one counts).
export const SPECIAL_RESOURCES = {
  wine:    { name: 'Vineyards', mods: { happiness: 4 }, icon: '🍷' },
  silk:    { name: 'Silk', mods: { happiness: 3, trade: 0.05 }, icon: '🧵' },
  spices:  { name: 'Spices', mods: { marketFee: -0.01, trade: 0.05 }, icon: '🌶' },
  gold_vein: { name: 'Gold Vein', mods: { tax: 0.06 }, icon: '◈' },
  horses:  { name: 'Horse Breeders', mods: { cavAtt: 0.08 }, icon: '🐎' },
  yew:     { name: 'Yew Groves', mods: { rangedAtt: 0.08 }, icon: '🏹' },
  coal:    { name: 'Coal Seams', mods: { infAtt: 0.06, iron: 0.06 }, icon: '⬛' },
  marble:  { name: 'Marble', mods: { buildCost: -0.06, stone: 0.05 }, icon: '◻' },
  salt:    { name: 'Salt Pans', mods: { food: 0.06, upkeep: -0.04 }, icon: '◇' },
  incense: { name: 'Incense', mods: { stability: 3, templePower: 0.15 }, icon: '✦' },
  timber:  { name: 'Great Timber', mods: { wood: 0.08 }, icon: '🌲' },
  herbs:   { name: 'Healing Herbs', mods: { mortality: -0.05, recover: 0.04 }, icon: '☘' },
};
export const SPECIAL_IDS = Object.keys(SPECIAL_RESOURCES);

// AI personalities. Weights scale utility scores in each AI layer. All values ~0..2.
export const PERSONALITIES = {
  conqueror:    { name: 'The Conqueror', aggression: 1.8, military: 1.7, economy: 0.8, research: 0.8, milResearch: 1.5, diplomacy: 0.6, defense: 0.8, expansion: 1.2, espionage: 0.6, trade: 0.5, honor: 0.6, riskTolerance: 1.5, colonize: 0.6, desc: 'Seeks glory through conquest; invests in armies and attacks the weak.' },
  merchant:     { name: 'The Merchant', aggression: 0.5, military: 0.7, economy: 1.7, research: 1.2, milResearch: 0.6, diplomacy: 1.1, defense: 1.0, expansion: 0.8, espionage: 0.7, trade: 2.0, honor: 1.2, riskTolerance: 0.6, colonize: 1.0, desc: 'Builds wealth, markets and trade networks; avoids costly wars.' },
  diplomat:     { name: 'The Diplomat', aggression: 0.6, military: 0.9, economy: 1.1, research: 1.1, milResearch: 0.8, diplomacy: 2.0, defense: 1.0, expansion: 0.9, espionage: 0.8, trade: 1.2, honor: 1.6, riskTolerance: 0.7, colonize: 0.8, desc: 'Builds alliances, federations and vassal networks.' },
  defender:     { name: 'The Defender', aggression: 0.4, military: 1.2, economy: 1.1, research: 1.0, milResearch: 1.0, diplomacy: 1.1, defense: 2.0, expansion: 0.6, espionage: 0.7, trade: 0.9, honor: 1.4, riskTolerance: 0.5, colonize: 0.6, desc: 'Fortifies borders and garrisons; joins defensive pacts.' },
  manipulator:  { name: 'The Manipulator', aggression: 1.0, military: 1.0, economy: 1.0, research: 1.0, milResearch: 0.9, diplomacy: 1.3, defense: 0.9, expansion: 1.0, espionage: 2.0, trade: 1.0, honor: 0.4, riskTolerance: 1.1, colonize: 0.8, desc: 'Spies, sabotages and strikes at distracted rivals.' },
  expansionist: { name: 'The Expansionist', aggression: 1.1, military: 1.1, economy: 1.1, research: 1.0, milResearch: 0.9, diplomacy: 0.9, defense: 0.9, expansion: 2.0, espionage: 0.7, trade: 0.8, honor: 1.0, riskTolerance: 1.0, colonize: 2.0, desc: 'Colonises, annexes and consolidates land and resources.' },
};
export const PERSONALITY_IDS = Object.keys(PERSONALITIES);

// Difficulty changes the QUALITY of AI decisions, not free resources (bonus fields are explicit and default 0).
export const DIFFICULTY = {
  easy:      { name: 'Easy', evalInterval: 20, noise: 0.45, planning: 0.5, threatAccuracy: 0.6, coordination: 0.4, econEfficiency: 0.6, diploReason: 0.6, aggressionMult: 0.7, resourceBonus: 0, desc: 'AI re-plans rarely, misjudges threats and builds inefficiently.' },
  normal:    { name: 'Normal', evalInterval: 12, noise: 0.25, planning: 0.75, threatAccuracy: 0.8, coordination: 0.7, econEfficiency: 0.8, diploReason: 0.8, aggressionMult: 1.0, resourceBonus: 0, desc: 'Competent AI.' },
  hard:      { name: 'Hard', evalInterval: 8, noise: 0.12, planning: 0.9, threatAccuracy: 0.92, coordination: 0.9, econEfficiency: 0.95, diploReason: 0.95, aggressionMult: 1.1, resourceBonus: 0, desc: 'Sharp AI that coordinates armies and allies.' },
  very_hard: { name: 'Very Hard', evalInterval: 5, noise: 0.04, planning: 1.0, threatAccuracy: 1.0, coordination: 1.0, econEfficiency: 1.0, diploReason: 1.0, aggressionMult: 1.2, resourceBonus: 0, desc: 'Near-optimal AI decisions. Still no cheating.' },
};

export const PRESETS = {
  balanced:    { name: 'Balanced', landRatio: 0.55, continents: 1, resourceMult: 1.0, specialChance: 0.12, startArmyMult: 1.0, barbarianDensity: 1.0, independentShare: 0.35, mountainBias: 0, desc: 'One continent, balanced resources.' },
  rich:        { name: 'Resource-Rich', landRatio: 0.58, continents: 1, resourceMult: 1.35, specialChance: 0.22, startArmyMult: 0.9, barbarianDensity: 0.8, independentShare: 0.4, mountainBias: 0.03, desc: 'More fertile land and special resources. Faster economies.' },
  militarized: { name: 'Militarized', landRatio: 0.55, continents: 1, resourceMult: 0.95, specialChance: 0.1, startArmyMult: 2.2, barbarianDensity: 1.6, independentShare: 0.25, mountainBias: 0, aggressionBonus: 0.3, desc: 'Large starting armies, more barbarians, aggressive rulers.' },
  fragmented:  { name: 'Fragmented', landRatio: 0.45, continents: 4, resourceMult: 1.0, specialChance: 0.12, startArmyMult: 1.0, barbarianDensity: 1.0, independentShare: 0.35, mountainBias: 0.06, desc: 'Several landmasses and mountain ranges split the world.' },
  random:      { name: 'Random', random: true, desc: 'Parameters are rolled from the seed.' },
};
