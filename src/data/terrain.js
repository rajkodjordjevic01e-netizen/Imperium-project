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
};
export const LAND_TERRAINS = ['plains', 'fertile', 'forest', 'hills', 'mountains', 'steppe'];
export const RIVER_MODS = { food: 1.15, trade: 1.15, crossingCost: 1.6, defenseAcross: 1.15 };
export const COAST_MODS = { food: 1.05, trade: 1.1 };
