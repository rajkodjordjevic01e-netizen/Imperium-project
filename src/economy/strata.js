// Population strata (patch 1.1): every province's population is split into nobility and peasants.
// p.pop stays the total (housing, food and labour use it); p.nobles is the noble share of it.
// Nobles pay twice the per-head tax, are few, breed slowly and are the only source of
// Pikemen, Knights and Holy Order Knights (1.4.2: Swordsmen now come from the peasants, Rajko). See DECISION_LOG D-032.
import { UNITS } from '../data/units.js';
import { levelScale } from '../data/buildings.js';

export const STRATA = {
  startShare: 0.03,     // nobles as a share of population at the start / when migrating old saves (capped by nobleCap)
  taxMult: 2,           // a noble pays 2x the tax of a peasant
  birthMult: 0.75,      // nobles have fewer children...
  deathMult: 0.9,       // ...but live a little better
  keepNobles: 20,       // a province always keeps a few noble households
  keepPeasants: 800,    // and enough villagers to work the land
  // growth bonuses per building level, PER MONTH (Rajko, 1.1)
  courtBuildings: ['palace', 'fortress', 'university', 'academy'], courtGrowth: 0.002,
  landBuildings: ['farm', 'houses'], landGrowth: 0.0005, // 1.4.3: was 0.003 (36%/yr at 10 levels), see DESIGN_1_4_3_ECONOMY
  // noble ceiling per province: base + per level (approved table); peasants are capped by housing (Houses +3,750/level since the 1.1 level cap)
  nobleBase: 150, nobleCapitalBase: 150, nobleCapPer: { palace: 150, fortress: 100, university: 75 },
};
export const isNobleUnit = (type) => UNITS[type]?.stratum === 'noble';
const lv = (p, b) => (p.buildings?.[b] || 0) * levelScale(b); // effect levels (1.1 level cap)
export function nobleCap(p, isCap = false) {
  let c = STRATA.nobleBase + (isCap ? STRATA.nobleCapitalBase : 0);
  for (const b in STRATA.nobleCapPer) c += lv(p, b) * STRATA.nobleCapPer[b];
  return c;
}
export function nobles(p) {
  if (p.nobles == null || !Number.isFinite(p.nobles)) p.nobles = Math.min(Math.round(p.pop * STRATA.startShare), nobleCap(p, true));
  if (p.nobles > p.pop) p.nobles = p.pop;
  return p.nobles;
}
export const peasants = (p) => Math.max(0, p.pop - nobles(p));
/** How many recruits of this type the province can still provide. */
export function recruitPool(p, type) {
  if (isNobleUnit(type)) return Math.max(0, Math.floor((nobles(p) - STRATA.keepNobles) * (p.levy ?? 1))); // 1.3: house levies (disloyal barons refuse)
  // 1.1 workforce: recruits come from idle hands, plus up to a quarter of the working crews (who leave their jobs)
  const W = peasants(p) * 0.6;
  let busy = 0; if (p.workers) for (const s in p.workers) busy += p.workers[s] || 0;
  busy = Math.min(W, busy);
  return Math.max(0, Math.floor(Math.min(peasants(p) - STRATA.keepPeasants, (W - busy) + busy * 0.25)));
}
/** Multiplier on a province's tax from its noble share (1 + share). */
export function strataTaxMult(p) { return p.pop > 0 ? 1 + (STRATA.taxMult - 1) * nobles(p) / p.pop : 1; }
export function courtLevels(p) { let L = 0; for (const b of STRATA.courtBuildings) L += lv(p, b); return L; }
export function landLevels(p) { let L = 0; for (const b of STRATA.landBuildings) L += lv(p, b); return L; }
/** Monthly growth bonus rates (shown in the UI). */
export const nobleBonus = (p) => courtLevels(p) * STRATA.courtGrowth;
export const peasantBonus = (p) => landLevels(p) * STRATA.landGrowth;
/**
 * Daily noble change, called by populationTick with the province's per-head daily rates. Returns the daily
 * peasant bonus births (farms/houses) so the caller can add them to the total while there is housing.
 */
export function nobleTick(p, birthRate, deathRate, otherLoss, isCap, growthMod = 0) {
  const n = nobles(p), cap = nobleCap(p, isCap);
  let d = n * (birthRate * STRATA.birthMult * (1 + growthMod) - deathRate * STRATA.deathMult + nobleBonus(p) / 30); // growthMod: 1.2 Way of the Ancestors
  if (n < Math.min(cap, p.pop * STRATA.startShare)) d += 0.2; // slow ennoblement where nobles are scarce
  if (otherLoss < 0 && p.pop > 0) d += otherLoss * (n / p.pop) * 0.5; // nobles flee hardship less readily
  let next = n + d;
  if (next > cap) next = Math.max(cap, n - (n - cap) * 0.01); // over the ceiling: households drift away
  p.nobles = Math.max(0, Math.min(p.pop, next));
  return peasants(p) * peasantBonus(p) / 30;
}
