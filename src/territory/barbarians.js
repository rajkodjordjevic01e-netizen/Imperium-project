import { TRIBES } from '../data/diplo.js';
// Barbarian camps: occupy wild territory, regrow warriors up to a level cap, raid weak nearby provinces when their
// threat meter fills, level up over time, and respawn by rule (a fixed target population of camps, placed only on
// remote wilderness). Kinds: raiders (mixed), tribe (infantry), slavers (carry off people), horde (horse archers).
import { BARBARIAN, findPath, armiesAt } from '../military/armies.js';
import { unitCount, strength } from '../military/combat.js';
import { garrisonSize, lvl } from '../economy/economy.js';
import { campUnits } from '../sim/newgame.js';
import { barbarianName } from '../world/names.js';
import { chronicle } from '../events/history.js';
import { raidAllowed, paidRaidLanded, tribesMonthly } from './tribes.js';

const CAP_PER_LEVEL = 380;
export function barbariansMonthly(state, rng) {
  tribesMonthly(state, rng);
  const camps = state.provinces.filter((p) => p.type === 'barbarian' && p.camp);
  if (state.campTarget == null) state.campTarget = camps.length;
  for (const p of camps) {
    const c = p.camp;
    // regrow toward cap
    const cap = CAP_PER_LEVEL * c.level * (state.preset.barbarianDensity || 1);
    const n = unitCount(c.units);
    if (n < cap) { const grow = campUnits(c, rng, 1); for (const t in grow) c.units[t] = (c.units[t] || 0) + Math.round(grow[t] * 0.06); }
    if (rng.chance(1 / 48) && c.level < 10) { c.level++; }
    c.threat += (rng.int(2, 6) + c.level) * (c.tribe != null ? TRIBES.raidThreatMult : 1); // 1.4.1: fewer camps, angrier tribes
    c.raidCooldown = Math.max(0, c.raidCooldown - 30);
    if (c.threat >= 100 && c.raidCooldown === 0 && n > 100) launchRaid(state, p, rng);
  }
  // respawn: keep the number of camps near the initial target, but only every few years
  if (state.day % 720 === 0 && camps.length < state.campTarget) {
    const wild = state.provinces.filter((p) => p.type === 'wild' && p.owner === null && !p.neighbors.some((n) => state.provinces[n.id].owner !== null));
    if (wild.length) {
      const p = rng.pick(wild);
      const kind = p.terrain === 'steppe' || p.terrain === 'desert' ? 'horde' : rng.pick(['raiders', 'tribe', 'slavers']);
      p.type = 'barbarian'; p.camp = { kind, name: barbarianName(rng, kind), level: rng.int(1, 3), threat: 0, raidCooldown: 180, loot: { gold: 0 } };
      p.camp.units = campUnits(p.camp, rng, 1);
      chronicle(state, 'barbarian', `A new barbarian band, the ${p.camp.name}, gathered at ${p.name}.`, [], 2);
    }
  }
}
function launchRaid(state, p, rng) {
  const c = p.camp;
  // target: reachable owned province within ~5 hops with weak defences, weighted by wealth
  const targets = [];
  const seen = new Set([p.id]); let frontier = [p.id];
  for (let d = 1; d <= 5; d++) {
    const nf = [];
    for (const id of frontier) for (const n of state.provinces[id].neighbors) {
      if (seen.has(n.id)) continue; seen.add(n.id); nf.push(n.id);
      const q = state.provinces[n.id];
      if (q.owner !== null && q.controller === q.owner && raidAllowed(state, p, q.owner)) targets.push({ q, d }); // 1.4 tribe goodwill
    }
    frontier = nf;
  }
  if (!targets.length) { c.threat = 50; return; }
  const raidUnits = {}; for (const t in c.units) { raidUnits[t] = Math.round(c.units[t] * 0.6); c.units[t] -= raidUnits[t]; }
  const pick = rng.weighted(targets, (t) => (t.q.pop / 1000) / (1 + garrisonSize(t.q) / 200 + lvl(t.q, 'fortress')) / t.d);
  const army = { id: state.nextId++, owner: BARBARIAN, name: c.name, units: raidUnits, loc: p.id, path: [], progress: 0, general: null, morale: 100, formation: 'wide', stance: 'attack', task: { type: c.kind === 'tribe' ? 'siege' : 'pillage', target: pick.q.id }, supply: 1, home: p.id, created: state.day, raid: true };
  const path = findPath(state, BARBARIAN, p.id, pick.q.id);
  if (!path) { for (const t in raidUnits) c.units[t] += raidUnits[t]; return; }
  army.path = path;
  state.armies[army.id] = army;
  c.threat = 0; c.raidCooldown = 240;
  paidRaidLanded(state, p, rng);
  if (pick.q.owner !== null) chronicle(state, 'barbarian', `The ${c.name} rode out to raid ${pick.q.name} (${state.kingdoms[pick.q.owner].name}).`, [pick.q.owner], 2);
}
/** Daily: raiding barbarians whose task is done head home and rejoin the camp; stranded bands disperse */
export function barbarianArmiesTick(state) {
  for (const id in state.armies) {
    const a = state.armies[id]; if (a.owner !== BARBARIAN) continue;
    const home = state.provinces[a.home];
    if (a.loc === a.home && !a.path.length) {
      if (home.camp) for (const t in a.units) home.camp.units[t] = (home.camp.units[t] || 0) + a.units[t];
      delete state.armies[id]; continue;
    }
    if (state.day - a.created > 240 || !home.camp) { delete state.armies[id]; continue; }
    if (!a.path.length && !a.task && a.siegeOf == null) { const path = findPath(state, BARBARIAN, a.loc, a.home); if (path) a.path = path; else delete state.armies[id]; }
  }
}
export { strength };
