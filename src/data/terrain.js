// Terrain definitions. All modifiers are multipliers (1 = neutral). Central balance table: edit here, not in logic.
export const TERRAIN = {
  ocean:     { name: 'Ocean', water: true, color: '#2d5873' },
  lake:      { name: 'Lake', water: true, color: '#3f7391' },
  plains:    { name: 'Plains', color: '#b7b26b', food: 1.0, wood: 0.8, stone: 0.8, iron: 0.8, housing: 1.0, defense: 1.0, cavalry: 1.1, archer: 1.0, move: 1.0, fortress: 1.0, desc: 'Open farmland. Balanced, good for cavalry, hard to defend.' },
  fertile:   { name: 'Fertile Lowland', color: '#8fb35a', food: 1.4, wood: 0.8, stone: 0.7, iron: 0.7, housing: 1.15, defense: 0.9, cavalry: 1.15, archer: 1.0, move: 1.0, fortress: 0.9, desc: 'Rich soil: much more food and housing, weak defences.' },
  forest:    { name: 'Forest', color: '#4f7a3d', food: 0.8, wood: 1.6, stone: 0.9, iron: 0.9, housing: 0.85, defense: 1.15, cavalry: 0.8, archer: 0.85, move: 1.4, fortress: 0.95, desc: 'Timber-rich, slows armies, hampers cavalry and attacking archers.' },
  hills:     { name: 'Hills', color: '#a38d5c', food: 0.85, wood: 0.9, stone: 1.35, iron: 1.25, housing: 0.9, defense: 1.2, cavalry: 0.9, archer: 1.1, move: 1.5, fortress: 1.15, desc: 'Good stone and iron, defensive advantage.' },
  mountains: { name: 'Mountains', color: '#8a8378', food: 0.55, wood: 0.8, stone: 1.6, iron: 1.6, housing: 0.7, defense: 1.4, cavalry: 0.65, archer: 1.2, move: 2.3, fortress: 1.3, desc: 'Rich mines, poor farms, very hard to attack and cross.' },
  steppe:    { name: 'Steppe', color: '#c9b57d', food: 0.9, wood: 0.45, stone: 0.8, iron: 0.85, housing: 0.8, defense: 0.9, cavalry: 1.25, archer: 1.0, move: 0.9, fortress: 0.9, desc: 'Dry grassland. Superb for cavalry, poor timber.' },
  // 1.1 latitude climate: the far north is cold, the far south hot and dry
  tundra:    { name: 'Tundra', color: '#b4b9a6', food: 0.45, wood: 0.45, stone: 0.9, iron: 1.05, housing: 0.6, defense: 1.05, cavalry: 0.9, archer: 1.0, move: 1.4, fortress: 1.0, desc: 'Frozen northern plain. Meagre harvests, brutal winters.' },
  taiga:     { name: 'Taiga', color: '#3f6150', food: 0.6, wood: 1.5, stone: 0.9, iron: 1.0, housing: 0.7, defense: 1.15, cavalry: 0.8, archer: 0.85, move: 1.5, fortress: 1.0, desc: 'Cold northern pine forest. Endless timber, little food.' },
  desert:    { name: 'Desert', color: '#d9c28a', food: 0.35, wood: 0.2, stone: 1.15, iron: 0.9, housing: 0.6, defense: 0.95, cavalry: 1.1, archer: 1.0, move: 1.4, fortress: 0.9, desc: 'Scorching southern sands. Barely farmable except along rivers.' },
};
export const LAND_TERRAINS = ['plains', 'fertile', 'forest', 'hills', 'mountains', 'steppe', 'tundra', 'taiga', 'desert'];
/** Climate bands from a province's temperature (0 = polar north, 1 = torrid south). */
export function climateOf(temp) { return temp < 0.16 ? 'arctic' : temp < 0.32 ? 'cold' : temp < 0.66 ? 'temperate' : temp < 0.82 ? 'warm' : 'hot'; }
export const CLIMATES = {
  arctic: { name: 'Arctic', desc: 'Long, killing winters.' }, cold: { name: 'Cold', desc: 'Harsh winters, short summers.' },
  temperate: { name: 'Temperate', desc: 'Mild seasons.' }, warm: { name: 'Warm', desc: 'Hot summers, gentle winters.' }, hot: { name: 'Hot', desc: 'Scorching summers; winter is the growing season.' },
};
export const RIVER_MODS = { food: 1.15, trade: 1.15, crossingCost: 1.6, defenseAcross: 1.15 };
export const COAST_MODS = { food: 1.05, trade: 1.1 };
