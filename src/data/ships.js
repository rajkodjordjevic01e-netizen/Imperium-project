// Ship types (1.1, approved). Costs are per ship; upkeep is gold per month, charged with the monthly bill.
// Each type fights 1.5x in its own water: Light on rivers, Medium in coastal waters, Heavy on the open ocean.
export const SHIPS = {
  light: {
    name: 'Light Ship', short: 'Light', att: 20, hull: 150, carry: 250, speed: 6.5, harbor: 1, days: 20,
    cost: { wood: 300, iron: 50, gold: 200 }, upkeep: 60, home: 'river', river: true, morale: 60,
    desc: 'Fast oared galley. The only ship that can sail up rivers. Fights best on rivers.',
  },
  medium: {
    name: 'Medium Ship', short: 'Medium', att: 40, hull: 300, carry: 500, speed: 5.5, harbor: 4, days: 35,
    cost: { wood: 600, iron: 120, gold: 450 }, upkeep: 130, home: 'coast', river: false, morale: 70,
    desc: 'Sailing cog for coastal waters. Fights best near the shore.',
  },
  heavy: {
    name: 'Heavy Ship', short: 'Heavy', att: 70, hull: 600, carry: 1000, speed: 4.5, harbor: 7, days: 50,
    cost: { wood: 1200, iron: 250, gold: 900 }, upkeep: 280, home: 'ocean', river: false, morale: 80,
    desc: 'Great carrack for the open ocean. Fights best far from land.',
  },
};
export const SHIP_TYPES = ['light', 'medium', 'heavy'];
export const WATER_NAMES = { river: 'River', coast: 'Coastal waters', ocean: 'Open ocean' };
export const NAVAL = {
  homeWaterMult: 1.5,
  flagshipHull: 0.25,     // the flagship has +25% hull
  flagshipMorale: 10,     // morale aura while it floats
  retreatMorale: 25,      // fleets break below this
  rounds: 8,
  dmgPerRound: 0.45,      // share of attack dealt as hull damage per round
  cooldown: 10,           // days before the same fleets can fight again (lets the loser withdraw)
  repairPerDay: 0.04,     // share of a ship's hull repaired per day in an own harbor
  windEdge: 0.08,         // auto-resolve: the side holding the weather gauge
  admiralPerMartial: 0.012,
  oceanDepth: 7,          // water cells from land beyond which a sea zone counts as open ocean
};
