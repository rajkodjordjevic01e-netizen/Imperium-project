// Peaceful expansion: annexing independent cities by purchase or diplomacy, colonising wild land, releasing and
// annexing vassals. Administrative capacity (Centralization) limits how far an empire can stretch without penalty.
import { BUILDINGS, convertOldLevel } from '../data/buildings.js';
import { scaleRes, hasRes, payRes, clamp, DAYS_PER_YEAR } from '../core/util.js';
import { transferProvince, isAtWar } from '../diplomacy/wars.js';
import { chronicle } from '../events/history.js';
import { lvl, distance } from '../economy/economy.js';
import { overlordOf, removeTreaty } from '../diplomacy/treaties.js';
import { findPath } from '../military/armies.js';
import { opinion } from '../diplomacy/relations.js';

export function bordersProvince(state, k, p) { return p.neighbors.some((n) => state.provinces[n.id].owner === k.id); }
function buildingValue(p) {
  let v = 0;
  for (const b in p.buildings) {
    const L = p.buildings[b];
    const d = BUILDINGS[b];
    if (!d) continue;
    for (let i = 1; i <= L; i++) for (const r in d.cost) v += d.cost[r] * Math.pow(d.growth, i - 1);
  }
  return v;
}
/** Purchase/integration price for an independent city: 1.5x building value + population (inspired by the original's rule) */
export function annexCost(state, k, p) {
  const v = buildingValue(p) * 1.5 + p.pop * 0.25;
  const near = bordersProvince(state, k, p) ? 1 : 1.5;
  return { gold: Math.round(v * near * Math.max(0.6, 1 - (k.mods.acceptance || 0) / 100)) };
}
export function canAnnex(state, k, p) {
  const cost = annexCost(state, k, p);
  const r = (reason) => ({ ok: false, reason, cost });
  if (p.type !== 'independent' || p.owner !== null) return r('Only free cities can be annexed peacefully.');
  if (p.siege) return r('The city is under siege.');
  const reach = bordersProvince(state, k, p) || p.neighbors.some((n) => { const q = state.provinces[n.id]; return q.neighbors.some((m) => state.provinces[m.id].owner === k.id); });
  if (!reach) return r('The city must be within two provinces of your borders.');
  if (k.provinces.length >= k.mods.adminCapTotal + 6) return r('Your administration is stretched too far (research Centralization or build Town Halls).');
  if (k.res.gold < cost.gold) return r(`Requires ${cost.gold} gold.`);
  return { ok: true, cost };
}
export function annex(state, k, p) {
  const c = canAnnex(state, k, p); if (!c.ok) return c;
  payRes(k.res, c.cost);
  transferProvince(state, p, k.id, 'annexation');
  p.city = null; p.happiness = 70; p.conqueredDay = state.day - 600; // peaceful annexation: little resentment
  chronicle(state, 'annexation', `${k.name} peacefully annexed the free city of ${p.name}.`, [k.id], 2);
  return c;
}

export function colonyCount(state, k) { return k.provinces.filter((pid) => state.provinces[pid].colony).length + state.colonyMissions.filter((m) => m.owner === k.id).length; }
export function colonyCost(state, k, p) { return { gold: 600 + 150 * colonyCount(state, k), food: 500, wood: 400, stone: 150 }; }
export function canColonize(state, k, p, from) {
  const cost = colonyCost(state, k, p);
  const r = (reason) => ({ ok: false, reason, cost });
  if (p.type !== 'wild' || p.owner !== null) return r('Only unclaimed wilderness can be colonised.');
  if ((k.techs.colonization || 0) <= colonyCount(state, k) - 0) {
    if ((k.techs.colonization || 0) === 0) return r('Requires the Colonization technology.');
    return r(`Colony limit reached (${k.techs.colonization}). Research more Colonization.`);
  }
  if (state.colonyMissions.some((m) => m.target === p.id)) return r('A colony is already being founded there.');
  const src = from != null ? state.provinces[from] : state.provinces[k.capital];
  if (src.owner !== k.id) return r('Colonists must leave from your own province.');
  if (src.pop < 3000) return r('The source province needs at least 3,000 people.');
  const range = 60 * (1 + (k.mods.colonyRange || 0));
  const d = distance(state, src, p);
  if (d > range) return r(`Too far (${Math.round(d)} > ${Math.round(range)} leagues). Research Colonization.`);
  const path = findPath(state, k.id, src.id, p.id, { sea: k.provinces.some((pid) => (state.provinces[pid].buildings.harbor || 0) > 0) }); // overseas colonists need a harbor
  if (!path) return r('No route for the colonists (overseas colonies need a Harbor).');
  if (!hasRes(k.res, cost)) return r('Not enough resources.');
  return { ok: true, cost, days: Math.max(10, Math.round(d * 1.5)), src: src.id };
}
export function colonize(state, k, p, from) {
  const c = canColonize(state, k, p, from); if (!c.ok) return c;
  payRes(k.res, c.cost);
  state.provinces[c.src].pop -= 1500;
  state.colonyMissions.push({ id: state.nextId++, owner: k.id, target: p.id, arrive: state.day + c.days, settlers: 1500 });
  return c;
}
export function colonyTick(state) {
  for (const m of state.colonyMissions.slice()) {
    if (state.day < m.arrive) continue;
    state.colonyMissions = state.colonyMissions.filter((x) => x !== m);
    const p = state.provinces[m.target]; const k = state.kingdoms[m.owner];
    if (!k.alive) continue;
    if (p.owner !== null || p.type !== 'wild') {
      chronicle(state, 'colony', `${k.name}'s settlers found ${p.name} already taken and returned home.`, [k.id], 1);
      state.provinces[k.capital].pop += m.settlers * 0.8;
      continue;
    }
    transferProvince(state, p, k.id, 'colonization');
    p.colony = true; p.pop += m.settlers; p.happiness = 65; p.conqueredDay = state.day - 9999; p.coreOf = [k.id];
    p.buildings = { farm: 1, lumber_mill: 1, houses: 1, fortress: 1, ...p.buildings }; // 1.1 level cap: Farms/Houses 1 = old 2
    p.religion = k.religion;
    chronicle(state, 'colony', `${k.name} founded a colony at ${p.name}.`, [k.id], 2);
  }
}
/** Annex a vassal (requires long loyal vassalage, a shared border, and admin room) */
export function canAnnexVassal(state, k, vid) {
  const V = state.kingdoms[vid];
  const t = state.treaties.find((x) => x.type === 'vassal' && x.a === k.id && x.b === vid);
  if (!t) return { ok: false, reason: 'Not your vassal.' };
  const years = (state.day - (t.data.since ?? t.start)) / DAYS_PER_YEAR;
  if (years < 10) return { ok: false, reason: `Vassal must serve 10 years first (${years.toFixed(1)}).` };
  if (opinion(state, vid, k.id) < 20) return { ok: false, reason: 'The vassal\'s opinion of you must be at least 20.' };
  if (!V.provinces.some((pid) => bordersProvince(state, k, state.provinces[pid]))) return { ok: false, reason: 'You must share a border.' };
  const cost = { gold: 300 * V.provinces.length };
  if (k.res.gold < cost.gold) return { ok: false, reason: `Requires ${cost.gold} gold.`, cost };
  return { ok: true, cost };
}
export function annexVassal(state, k, vid) {
  const c = canAnnexVassal(state, k, vid); if (!c.ok) return c;
  payRes(k.res, c.cost);
  const V = state.kingdoms[vid];
  chronicle(state, 'annexation', `${k.name} integrated its vassal ${V.name}.`, [k.id, vid], 3);
  for (const pid of V.provinces.slice()) transferProvince(state, state.provinces[pid], k.id, 'integration');
  return c;
}
export function releaseVassal(state, k, vid) {
  const t = state.treaties.find((x) => x.type === 'vassal' && x.a === k.id && x.b === vid);
  if (!t) return { ok: false, reason: 'Not your vassal.' };
  removeTreaty(state, t); state.kingdoms[vid].overlord = null;
  chronicle(state, 'vassal', `${k.name} released ${state.kingdoms[vid].name} from vassalage.`, [k.id, vid], 2);
  return { ok: true };
}
/** Independent cities grow slowly; garrisons recover */
export function independentsMonthly(state, rng) {
  for (const p of state.provinces) {
    if (p.type === 'independent' && p.city) {
      p.pop = Math.min(p.pop * 1.003, 30000);
      if (!p.siege) {
        p.garrison.militia = Math.min((p.garrison.militia || 0) + 5 * p.city.level, 80 * p.city.level);
        p.garrison.spearman = Math.min((p.garrison.spearman || 0) + 3 * p.city.level, 60 * p.city.level);
        p.garrison.archer = Math.min((p.garrison.archer || 0) + 2 * p.city.level, 40 * p.city.level);
      }
      if (rng.chance(1 / 72) && p.city.level < 10) {
        p.city.level++;
        p.buildings.fortress = Math.min(8, (p.buildings.fortress || 0) + (rng.chance(0.5) ? 1 : 0));
        p.buildings.farm = Math.max(p.buildings.farm || 0, convertOldLevel('farm', 1 + p.city.level, false)); // grows with the city, capped at 10
        p.buildings.houses = Math.max(p.buildings.houses || 0, convertOldLevel('houses', 1 + p.city.level, false));
      }
    } else if (p.type === 'wild') {
      p.pop = Math.min(p.pop * 1.002, 2500);
    }
  }
}
export { isAtWar, overlordOf };
