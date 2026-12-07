// Unit catalogue. morale: base morale 0-100 (1.1) — how long a block holds before wavering/routing.
// bspeed: battlefield speed in the tactical battle (1.1), separate from campaign march speed.
// Unit catalogue. class: infantry | ranged | cavalry | siege. Stats per single soldier/engine.
// bonus: multiplicative attack vs a target class. wallDmg: damage per day/round to fortress walls.
export const UNITS = {
  militia:       { name: 'Militia', morale: 45, bspeed: 1.0, cls: 'infantry', tier: 1, att: 4, def: 2, hp: 30, speed: 3.2, carry: 10, cost: { food: 6, wood: 4, gold: 5 }, pop: 1, upkeep: { gold: 0.0072, food: 0.008 }, days: 4, req: { b: { barracks: 1 } }, desc: 'Cheap levy. Weak, but fills the line.' },
  spearman:      { name: 'Spearmen', morale: 60, bspeed: 1.0, cls: 'infantry', tier: 1, att: 7, def: 5, hp: 50, speed: 3, carry: 15, cost: { wood: 12, iron: 5, gold: 9 }, pop: 1, upkeep: { gold: 0.0144, food: 0.01 }, days: 6, bonus: { cavalry: 1.6 }, wallDmg: 0.02, req: { b: { barracks: 1 } }, desc: 'Solid line infantry, strong against cavalry.' },
  swordsman:     { name: 'Swordsmen', morale: 70, bspeed: 1.05, cls: 'infantry', stratum: 'noble', tier: 2, att: 11, def: 6, hp: 60, speed: 3, carry: 15, cost: { wood: 4, iron: 15, gold: 15 }, pop: 1, upkeep: { gold: 0.0216, food: 0.01 }, days: 8, bonus: { ranged: 1.3, infantry: 1.1 }, wallDmg: 0.04, req: { b: { barracks: 2 }, t: { smithing: 1 } }, desc: 'Aggressive infantry; cuts down archers and helps assault walls.' },
  pikeman:       { name: 'Pikemen', morale: 72, bspeed: 0.8, cls: 'infantry', stratum: 'noble', tier: 2, att: 9, def: 10, hp: 70, speed: 2.8, carry: 12, cost: { wood: 18, iron: 10, gold: 14 }, pop: 1, upkeep: { gold: 0.0198, food: 0.01 }, days: 8, bonus: { cavalry: 2.0 }, wallDmg: 0.02, req: { b: { barracks: 3 }, t: { polearms: 1 } }, desc: 'Heavy spear wall, deadly to cavalry.' },
  man_at_arms:   { name: 'Men-at-Arms', morale: 85, bspeed: 0.85, cls: 'infantry', tier: 3, att: 16, def: 13, hp: 95, speed: 2.7, carry: 20, cost: { wood: 6, iron: 30, gold: 32 }, pop: 1, upkeep: { gold: 0.0432, food: 0.012 }, days: 12, bonus: { infantry: 1.15 }, wallDmg: 0.05, req: { b: { barracks: 4 }, t: { plate_armor: 1 } }, desc: 'Elite armoured infantry.' },
  archer:        { name: 'Archers', morale: 55, bspeed: 1.05, cls: 'ranged', tier: 1, att: 8, def: 2, hp: 35, speed: 3.2, carry: 10, cost: { wood: 16, gold: 9 }, pop: 1, upkeep: { gold: 0.0144, food: 0.01 }, days: 6, volleys: 3, req: { b: { archery_range: 1 } }, desc: 'Ranged volleys before melee. Excellent on walls.' },
  crossbowman:   { name: 'Crossbowmen', morale: 62, bspeed: 0.95, cls: 'ranged', tier: 2, att: 13, def: 4, hp: 45, speed: 2.9, carry: 10, cost: { wood: 14, iron: 10, gold: 15 }, pop: 1, upkeep: { gold: 0.0234, food: 0.01 }, days: 9, volleys: 2, bonus: { cavalry: 1.2, infantry: 1.1 }, req: { b: { archery_range: 3 }, t: { crossbows: 1 } }, desc: 'Heavier ranged infantry with a stronger bolt.' },
  light_cavalry: { name: 'Light Cavalry', morale: 65, bspeed: 2.6, cls: 'cavalry', tier: 1, att: 11, def: 4, hp: 75, speed: 6, carry: 40, cost: { wood: 10, iron: 8, food: 20, gold: 22 }, pop: 1, upkeep: { gold: 0.036, food: 0.025 }, days: 10, bonus: { ranged: 1.5, siege: 1.6 }, req: { b: { stables: 1 } }, desc: 'Fast raiders and flankers. Ride down archers and siege crews.' },
  knight:        { name: 'Knights', morale: 90, bspeed: 2.0, cls: 'cavalry', stratum: 'noble', tier: 3, att: 22, def: 14, hp: 130, speed: 4.5, carry: 30, cost: { wood: 10, iron: 35, food: 30, gold: 60 }, pop: 1, upkeep: { gold: 0.072, food: 0.03 }, days: 16, bonus: { infantry: 1.2, ranged: 1.4 }, req: { b: { stables: 3 }, t: { heavy_cavalry: 1 } }, desc: 'Devastating shock cavalry.' },
  ram:           { name: 'Battering Ram', morale: 50, bspeed: 0.4, cls: 'siege', tier: 1, att: 0, def: 6, hp: 200, speed: 2, carry: 0, cost: { wood: 120, iron: 10, gold: 40 }, pop: 8, upkeep: { gold: 0.144, food: 0.08 }, days: 10, wallDmg: 6, req: { b: { siege_workshop: 1 } }, desc: 'Breaks gates and walls during sieges. Useless in the field.' },
  catapult:      { name: 'Catapult', morale: 50, bspeed: 0.3, cls: 'siege', tier: 2, att: 30, def: 2, hp: 120, speed: 1.8, carry: 0, cost: { wood: 200, iron: 40, stone: 40, gold: 90 }, pop: 10, upkeep: { gold: 0.27, food: 0.1 }, days: 14, wallDmg: 15, volleys: 2, req: { b: { siege_workshop: 2 }, t: { siege_engineering: 1 } }, desc: 'Bombards walls and enemy lines.' },
  trebuchet:     { name: 'Trebuchet', morale: 55, bspeed: 0.2, cls: 'siege', tier: 3, att: 45, def: 2, hp: 150, speed: 1.5, carry: 0, cost: { wood: 350, iron: 60, stone: 80, gold: 160 }, pop: 12, upkeep: { gold: 0.45, food: 0.12 }, days: 20, wallDmg: 40, volleys: 2, req: { b: { siege_workshop: 4 }, t: { siege_engineering: 4 } }, desc: 'Massive counterweight engine, crushes fortresses.' },
  // ---- 1.1 late-game gunpowder (very expensive; see DECISION_LOG D-029). pierce: share of target armour ignored.
  handgunner:    { name: 'Handgunners', morale: 68, bspeed: 0.9, cls: 'ranged', tier: 4, att: 26, def: 5, hp: 50, speed: 2.8, carry: 10, cost: { wood: 10, iron: 30, stone: 6, gold: 60 }, pop: 1, upkeep: { gold: 0.06, food: 0.011 }, days: 14, volleys: 2, pierce: 1, bonus: { cavalry: 1.35, infantry: 1.15 }, trainAt: 'arsenal', gunpowder: true, req: { b: { arsenal: 1 }, t: { handgonnes: 1 } }, desc: 'Gunpowder infantry. Slow, costly volleys that punch through plate armour.' },
  pistoleer:     { name: 'Pistoleers', morale: 75, bspeed: 2.4, cls: 'cavalry', tier: 4, att: 25, def: 9, hp: 105, speed: 5.6, carry: 35, cost: { wood: 8, iron: 30, food: 30, gold: 95 }, pop: 1, upkeep: { gold: 0.085, food: 0.028 }, days: 16, pierce: 0.6, bonus: { cavalry: 1.35, infantry: 1.1, siege: 1.6 }, trainAt: 'arsenal', gunpowder: true, req: { b: { arsenal: 3 }, t: { wheellock_pistols: 1 } }, desc: 'Light cavalry with wheel-lock pistols: fire at close range, wheel away, reload.' },
  cannon:        { name: 'Cannon', morale: 60, bspeed: 0.3, cls: 'siege', tier: 4, att: 85, def: 3, hp: 180, speed: 1.3, carry: 0, cost: { wood: 250, iron: 220, stone: 60, gold: 420 }, pop: 14, upkeep: { gold: 0.75, food: 0.15 }, days: 26, wallDmg: 110, volleys: 3, pierce: 0.5, trainAt: 'arsenal', gunpowder: true, gpSlots: 150, req: { b: { arsenal: 5 }, t: { bombards: 1 } }, desc: 'Bronze siege gun. Shatters walls in days and tears through packed ranks.' },
  // 1.2 Holy Order Knights (approved): Knight stats, raised from the nobility at a Temple 5+, paid in piety (pietyCost per knight,
  // pietyUpkeep per knight per month; food 0.9/month). Strengthened by the faith bonus (faith/faith.js holyOrderBonus).
  holy_knight:   { name: 'Holy Order Knights', morale: 90, bspeed: 2.0, cls: 'cavalry', stratum: 'noble', tier: 3, att: 22, def: 14, hp: 130, speed: 4.5, carry: 30, cost: { wood: 10, iron: 35, food: 30 }, pietyCost: 30, pietyUpkeep: 2.2, pop: 1, upkeep: { gold: 0, food: 0.03 }, days: 16, bonus: { infantry: 1.2, ranged: 1.4 }, trainAt: 'temple', holy: true, req: { b: { temple: 5 } }, desc: 'Sworn knights of the faith. Knight stats, paid in piety instead of gold; stronger the more realms share the faith, the more of the world it holds, and the more holy sites you keep. 80 per Temple level in the realm. Without piety 10% desert each month.' },
  // 1.1: the general's personal guard. Never recruited; joins any army led by a general, in battle only.
  bodyguard:     { name: "General's Bodyguard", morale: 95, bspeed: 2.1, cls: 'cavalry', tier: 3, att: 24, def: 16, hp: 140, speed: 4.5, carry: 0, cost: {}, pop: 0, upkeep: { gold: 0, food: 0 }, days: 0, noRecruit: true, bonus: { infantry: 1.15, ranged: 1.3 }, desc: 'Hand-picked heavy horsemen sworn to the general. If the general falls, the whole army breaks — keep them out of harm\'s way. Their presence steadies nearby troops.' },
};
export const GUARD_SIZE = 80; // one cavalry block
export const UNIT_IDS = Object.keys(UNITS);
export const TRAIN_BUILDING = { infantry: 'barracks', ranged: 'archery_range', cavalry: 'stables', siege: 'siege_workshop' };
/** Building that trains a unit type (gunpowder troops come only from the Arsenal, 1.1). */
export const trainBuildingOf = (type) => UNITS[type].trainAt || TRAIN_BUILDING[UNITS[type].cls];
/** Arsenal capacity (approved): each level supports 300 gunpowder troops, or 2 cannon (a cannon uses 150 slots). */
export const ARSENAL = { slotsPerLevel: 300, upkeepCut: 0.03, upkeepCutMax: 0.3, explodeChance: 0.005 };
export const gunpowderSlots = (type, n) => (UNITS[type]?.gunpowder ? n * (UNITS[type].gpSlots || 1) : 0);
// Formations: share of front-line melee in left/centre/right/reserve. 'req' = tactics level.
export const FORMATIONS = {
  balanced:  { name: 'Balanced', left: 0.17, centre: 0.56, right: 0.17, reserve: 0.10, tactics: 0, desc: 'Standard deployment.' },
  wide:      { name: 'Wide Flanks', left: 0.27, centre: 0.36, right: 0.27, reserve: 0.10, tactics: 1, desc: 'Strong flanks; good for cavalry-heavy armies.' },
  deep:      { name: 'Deep Reserve', left: 0.12, centre: 0.48, right: 0.12, reserve: 0.28, tactics: 2, desc: 'Large reserve refills broken lines. Resilient.' },
  hammer:    { name: 'Hammer', left: 0.10, centre: 0.70, right: 0.10, reserve: 0.10, tactics: 3, desc: 'Massive centre to punch through.' },
  skirmish:  { name: 'Skirmish', left: 0.2, centre: 0.4, right: 0.2, reserve: 0.2, tactics: 4, rangedBonus: 1.15, desc: 'Screens the archers; +15% ranged attack.' },
};
// Garrison stats per fortress level (index = level). wallHp is total wall integrity; towers deal damage each round.
export function fortressStats(level, fortTech = 0, terrainMod = 1) {
  if (!level) return { wallHp: 0, towers: 0, garrisonCap: 300, defBonus: 1 };
  return {
    wallHp: Math.round(400 * Math.pow(1.75, level - 1) * (1 + 0.08 * fortTech) * terrainMod),
    towers: Math.round(4 * level * level * (1 + 0.06 * fortTech)),
    garrisonCap: Math.round(300 + 400 * level * Math.pow(1.3, level - 1)),
    defBonus: 1 + 0.2 * level,
  };
}
// 1.1 (approved "more uses for iron"): armoured and gunpowder troops need iron for repairs and shot, per man per day,
// charged monthly with the gold upkeep. If the realm has no iron, smiths buy it at 1.5x the market price in gold.
export const IRON_UPKEEP = { spearman: 0.0005, swordsman: 0.002, pikeman: 0.0015, man_at_arms: 0.003, crossbowman: 0.0015, light_cavalry: 0.001, knight: 0.004, holy_knight: 0.004, catapult: 0.01, trebuchet: 0.02, handgunner: 0.002, pistoleer: 0.003, cannon: 0.05 };
for (const t in IRON_UPKEEP) UNITS[t].upkeep.iron = IRON_UPKEEP[t];
