// 1.4.2 unit descriptions (Rajko: "clear and uniform"). One structure for every unit:
//   role  - what the unit is and what it is for (one line)
//   pros  - verified strengths
//   cons  - verified limits
//   notes - special recruitment rules (buildings, techs, crew and the nobility tag are generated on the card)
// Every claim was checked against src/data/units.js, src/military/combat.js (auto-resolve) and src/battle/tactical.js
// (manual battles); see docs/REVIEW_1_4_1_RESPONSE.md item 10. No mechanics were added to fit the text. Numbers that
// come from data (attack, bonuses, wall damage, costs) are generated on the card itself, so text and data cannot drift.
export const UNIT_DESC = {
  militia: { role: 'Cheap peasant levy that fills the line in an emergency.', pros: 'Very cheap, needs no iron, trains in 4 days.', cons: 'The lowest attack and morale of any soldier, with light armour; breaks easily.', notes: '' },
  spearman: { role: 'Affordable line infantry that holds against horsemen.', pros: 'Strong against cavalry; cheap, little iron.', cons: 'Modest attack and armour against other infantry.', notes: '' },
  swordsman: { role: 'Aggressive noble infantry for breaking enemy foot and archers.', pros: 'Bonus against ranged troops and infantry.', cons: 'Light armour; no bonus against cavalry.', notes: '' },
  pikeman: { role: 'Defensive noble pike block, the hard counter to cavalry.', pros: 'Largest bonus against cavalry; high defence and health.', cons: 'Slowest infantry on the battlefield; no bonus against foot.', notes: '' },
  man_at_arms: { role: 'Heavily armoured professional infantry for the front line.', pros: 'Best infantry attack, defence and morale; bonus against infantry.', cons: 'Costly in gold and iron, with high upkeep; slow on the battlefield.', notes: '' },
  archer: { role: 'Affordable ranged support that shoots before the melee.', pros: 'Longest infantry range and the most volleys; very strong shooting from walls.', cons: 'Very light armour; suffers badly in melee.', notes: '' },
  crossbowman: { role: 'Heavier ranged infantry with a stronger bolt.', pros: 'Higher attack than archers; bonus against cavalry and infantry.', cons: 'Shorter range, slower reload and fewer volleys than archers; weak in melee.', notes: '' },
  light_cavalry: { role: 'Fast horsemen for raiding, flanking and pursuit.', pros: 'Fastest unit on the march; bonus against ranged troops and siege crews.', cons: 'Light armour; spears and pikes beat them.', notes: '' },
  knight: { role: 'Elite noble heavy cavalry, the battle-winning charge.', pros: 'Very high attack and health; in manual battles the first charge hits much harder.', cons: 'Very expensive, with high upkeep; spears and pikes beat them.', notes: '' },
  ram: { role: 'Siege engine that batters gates and walls.', pros: 'Damages walls; sturdy frame.', cons: 'Cannot harm troops, so nearly useless in a field battle; very slow.', notes: '' },
  catapult: { role: 'Stone-throwing engine for walls and packed formations.', pros: 'Damages walls; long range in manual battles.', cons: 'Very slow; easily destroyed once enemy troops reach it.', notes: '' },
  trebuchet: { role: 'Heavy counterweight engine for reducing strong fortresses.', pros: 'Heavy wall damage; the longest range of any engine.', cons: 'Slowest unit; costly in wood and stone; helpless at close quarters.', notes: '' },
  handgunner: { role: 'Early gunpowder infantry with a heavy, slow volley.', pros: 'High attack that pierces armour; volleys shake morale, cavalry most of all.', cons: 'Long reload and shorter range than archers; cannot fire in rain, snow or fords; weak in melee.', notes: 'Trains only at an Arsenal.' },
  pistoleer: { role: 'Gunpowder light cavalry that fires at close range and wheels away to reload (caracole).', pros: 'Partly armour-piercing; bonus against cavalry and siege crews.', cons: 'Very short range; costly; its charge is weaker than a knight\'s.', notes: 'Trains only at an Arsenal.' },
  cannon: { role: 'Bronze siege gun, the strongest wall-breaker.', pros: 'By far the most wall damage; in manual battles round shot ploughs through lines and grapeshot shreds anything close.', cons: 'Very costly; cannot move while deployed (limbering takes time); cavalry that reaches the guns cuts down the crews.', notes: 'Trains only at an Arsenal.' },
  holy_knight: { role: 'Knights sworn to the faith, paid in piety instead of gold.', pros: 'Knight stats; stronger the more realms share the faith, the more of the world it holds and the more holy sites you keep.', cons: 'Piety to raise and keep; 10% desert each month without piety.', notes: 'Trains at a Temple; at most 80 per Temple level in the realm.' },
  bodyguard: { role: 'The general\'s own heavy horse.', pros: 'Better armour, health and morale than knights; steadies nearby troops.', cons: 'If the general falls, the whole army breaks: keep them out of harm\'s way.', notes: 'Rides with every general; not recruited.' },
};
