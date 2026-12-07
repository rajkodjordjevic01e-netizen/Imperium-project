// Seasons (1.1): the year turns through winter, spring, summer and autumn. Effects depend on each province's climate:
// harvests (food), marching speed, winter attrition outside friendly land, winter storms at sea, and battle weather.
// Food factors average 1.0 over the year for every climate, so seasons shift food in time rather than changing totals.
import { DAYS_PER_YEAR, DAYS_PER_MONTH } from '../core/util.js';

export const SEASON_IDS = ['winter', 'spring', 'summer', 'autumn'];
export const SEASONS = {
  winter: { name: 'Winter', icon: '❄', desc: 'Lean harvests in the north, slow marches through snow and mud, armies in hostile land suffer attrition, storms at sea. In the hot south winter is the growing season.' },
  spring: { name: 'Spring', icon: '🌱', desc: 'Sowing season. Thaw slows marches in the cold north; spring rains.' },
  summer: { name: 'Summer', icon: '☀', desc: 'Campaigning season. Good harvests in the north; the hot south suffers drought.' },
  autumn: { name: 'Autumn', icon: '🍂', desc: 'Harvest time: food production peaks. Autumn rains and mud.' },
};
// month index 0 = Frostmoon. Winter = Darkmoon, Frostmoon, Thawmoon.
const MONTH_SEASON = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
export function seasonOf(day) { return MONTH_SEASON[Math.floor((day % DAYS_PER_YEAR) / DAYS_PER_MONTH)]; }
export const SEASON_FX = {
  food: {
    winter: { arctic: 0.4, cold: 0.6, temperate: 0.8, warm: 0.95, hot: 1.15 },
    spring: { arctic: 0.95, cold: 0.95, temperate: 0.95, warm: 1.0, hot: 1.0 },
    summer: { arctic: 1.35, cold: 1.2, temperate: 1.05, warm: 0.95, hot: 0.75 },
    autumn: { arctic: 1.3, cold: 1.25, temperate: 1.2, warm: 1.1, hot: 1.1 },
  },
  move: {
    winter: { arctic: 0.6, cold: 0.7, temperate: 0.85, warm: 1, hot: 1 },
    spring: { arctic: 0.85, cold: 0.9, temperate: 1, warm: 1, hot: 1 },
    summer: { arctic: 1, cold: 1, temperate: 1, warm: 1, hot: 0.95 },
    autumn: { arctic: 0.9, cold: 0.95, temperate: 0.92, warm: 1, hot: 1 },
  },
  // extra daily supply drain for armies outside friendly land
  attrition: { winter: { arctic: 0.02, cold: 0.012, temperate: 0.005, warm: 0, hot: 0 }, summer: { hot: 0.006, warm: 0.002 } }, // 1.2: summer heat in the south
  rain: { winter: 0.8, spring: 1.3, summer: 0.6, autumn: 1.5 },
  sea: { winterSpeed: 0.85, stormChance: 0.02, stormDamage: 0.04 },
};
const cl = (p) => p?.climate || 'temperate';
export const foodSeason = (state, p) => SEASON_FX.food[seasonOf(state.day)][cl(p)] ?? 1;
export const moveSeason = (state, p) => SEASON_FX.move[seasonOf(state.day)][cl(p)] ?? 1;
/** Seasonal supply drain for armies in hostile land: winter cold (Northern culture immune) and, since 1.2, summer heat (Southern immune). */
export const winterAttrition = (state, p, k = null) => { const s = seasonOf(state.day); if ((s === 'winter' && k?.mods?.noWinterAttrition) || (s === 'summer' && k?.mods?.noHeatAttrition)) return 0; return SEASON_FX.attrition[s]?.[cl(p)] || 0; };
/** Battle weather roll for a province today: 'clear', 'rain' or 'snow'. */
export function battleWeather(state, p, rng) {
  const s = seasonOf(state.day); const base = { arctic: 0.1, cold: 0.2, temperate: 0.18, warm: 0.1, hot: 0.04 }[cl(p)] ?? 0.15;
  const wet = rng.chance(Math.min(0.8, base * SEASON_FX.rain[s]));
  if (s === 'winter' && (cl(p) === 'arctic' || cl(p) === 'cold')) return rng.chance(0.55) ? 'snow' : wet ? 'rain' : 'clear';
  return wet ? 'rain' : 'clear';
}
