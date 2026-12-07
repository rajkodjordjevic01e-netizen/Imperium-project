// Culture groups (1.2, approved by Rajko 2026-12-07). Five groups placed by geography at world generation, each
// split into 2-3 named cultures (which also pick the syllable set used for names). Group bonuses are kingdom
// modifiers (src/core/modifiers.js); the rules for province culture, assimilation and accepted cultures live in
// src/culture/culture.js. There is no Nomadic group: nomads are a later crisis (roadmap 1.7).
export const CULTURE_GROUPS = {
  imperial: { name: 'Imperial', color: '#b8483c', where: 'Central fertile plains and old cities',
    mods: { tax: 0.1, adminCap: 1, cavAtt: -0.1, trainTime: 0.1 }, buildCost: { palace: -0.15, roads: -0.15 },
    desc: '+10% tax, +1 administrative capacity, Palace and Roads 15% cheaper. -10% cavalry attack, 10% slower recruiting.' },
  highland: { name: 'Highland', color: '#7a6a9a', where: 'Hills and mountains',
    mods: { hillDef: 0.15, iron: 0.1, trade: -0.1, popGrowth: -0.1 }, buildCost: { fortress: -0.15 },
    desc: '+15% defence when defending in hills and mountains, Fortress 15% cheaper, +10% iron. -10% trade, 10% slower growth.' },
  maritime: { name: 'Maritime', color: '#3f7fae', where: 'Coasts and islands',
    mods: { trade: 0.2, fleetCost: -0.15, heavyInf: -0.1 },
    desc: '+20% trade, ships 15% cheaper. -10% attack for heavy infantry (Swordsmen, Pikemen, Men-at-Arms).' },
  northern: { name: 'Northern', color: '#5e8f8a', where: 'The cold north',
    mods: { morale: 6, noWinterAttrition: 1, wood: 0.1, food: -0.1, civilResearch: -0.05 },
    desc: '+10% morale (+6), no winter attrition, +10% wood. -10% food, -5% civil research.' },
  southern: { name: 'Southern', color: '#c99a3a', where: 'Deserts and the hot south',
    mods: { trade: 0.15, noHeatAttrition: 1, heavyInf: -0.1 }, desertFarm: 0.75,
    desc: '+15% trade (caravans), no summer heat attrition, desert farms x0.75 instead of x0.5. -10% attack for heavy infantry; armoured troops tire faster (from 1.5, when battle fatigue arrives).' },
};
export const GROUP_IDS = Object.keys(CULTURE_GROUPS);
/** Named cultures: group, display name and the syllable set (src/world/names.js) their names come from. */
export const CULTURES = {
  aldmeric: { group: 'imperial', name: 'Aldmeric', names: 'west' },
  velikan: { group: 'imperial', name: 'Velikan', names: 'east' },
  cairnish: { group: 'highland', name: 'Cairnish', names: 'west' },
  gorvan: { group: 'highland', name: 'Gorvan', names: 'east' },
  tidewater: { group: 'maritime', name: 'Tidewater', names: 'west' },
  skerrish: { group: 'maritime', name: 'Skerrish', names: 'north' },
  corsani: { group: 'maritime', name: 'Corsani', names: 'south' },
  nordmark: { group: 'northern', name: 'Nordmarker', names: 'north' },
  taigan: { group: 'northern', name: 'Taigan', names: 'east' },
  solari: { group: 'southern', name: 'Solari', names: 'south' },
  qaradi: { group: 'southern', name: 'Qaradi', names: 'steppe' },
};
export const CULTURE_IDS = Object.keys(CULTURES);
/** Pre-1.2 cultures were name sets; map them to a named culture of the matching region. */
export const LEGACY_CULTURE = { north: 'nordmark', west: 'aldmeric', east: 'velikan', south: 'solari', steppe: 'qaradi' };
export const groupOf = (c) => CULTURES[c]?.group || CULTURES[LEGACY_CULTURE[c]]?.group || 'imperial';
export const nameSetOf = (c) => CULTURES[c]?.names || c || 'west';
/** Culture rules (approved numbers). */
export const CULTURE_RULES = {
  foreignHappy: -5, foreignTax: -0.1,      // province culture differs from the ruler's and is not accepted
  assimilationPerYear: 0.01,              // base share of a province's people that adopt the ruler's culture each year
  sameGroupMult: 2,                       // twice as fast within the same group
  templeMult: 0.1, townHallMult: 0.1,     // +10% speed per Temple / Town Hall level
  nobleMult: 0.5,                         // +50% when the province has a full noble class (nobles at their cap)
  acceptedBase: 1, acceptedPerPalace: 1 / 3, // accepted cultures: 1 + 1 per 3 Palace levels
  relationsSameGroup: 5, relationsOpposite: -5,
  opposite: { northern: 'southern', southern: 'northern', imperial: 'highland', highland: 'imperial' },
};
