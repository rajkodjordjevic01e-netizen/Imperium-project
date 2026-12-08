// 1.4.5.2 Run Journal: metric registry. Every game system declares what the journal tracks for it, in its own
// journal-metrics.js (same idea as the AI action registry), so a new system is watched from the day it is added.
// A metric is either
//   { id, kind: 'realm', value(state, k, ctx) }  -> logged yearly as min / median / max over living realms
//   { id, kind: 'world', value(state, ctx) }     -> logged yearly as one number (or a small { key: number } map)
// Optional: label, unit, info (free text). Values must be numbers (or maps of numbers); null means "not measured".
// Nothing here changes the game: metrics only read state.
const SYSTEMS = new Map();

export function registerMetrics(system, list) {
  const cur = SYSTEMS.get(system) || [];
  for (const m of list) {
    if (!m.id || !['realm', 'world'].includes(m.kind) || typeof m.value !== 'function') throw new Error(`journal metric ${system}.${m.id}: needs id, kind realm|world and value()`);
    if (cur.some((x) => x.id === m.id)) throw new Error(`journal metric ${system}.${m.id} registered twice`);
    cur.push(m);
  }
  SYSTEMS.set(system, cur);
}
export function metricSystems() { return [...SYSTEMS.keys()]; }
export function allMetrics() { return [...SYSTEMS.entries()].flatMap(([system, list]) => list.map((m) => ({ ...m, system, key: `${system}.${m.id}` }))); }
