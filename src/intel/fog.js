// Fog of war (1.1, approved): a realm sees provinces within 2 steps of land it holds, the land of its allies and
// vassals, around its own armies and fleets, and the realms its spies have scouted recently. Elsewhere the map shows
// terrain and what was last seen. The same vision feeds the map, side panels, rankings and reports.
import { alliesOf, overlordOf } from '../diplomacy/treaties.js';

export const FOG = { radius: 2, armyRadius: 1, fleetRadius: 1, spyDays: 90 };
export const fogOn = (state) => state.settings?.fog !== false && state.playerId != null;

const cache = new WeakMap();
/** Uint8Array over provinces: 1 = visible to this kingdom today. Cached per day. */
export function visionOf(state, kid) {
  let c = cache.get(state); if (!c || c.day !== state.day) { c = { day: state.day, m: new Map() }; cache.set(state, c); }
  const hit = c.m.get(kid); if (hit) return hit;
  const P = state.provinces, N = P.length, vis = new Uint8Array(N);
  const k = state.kingdoms[kid]; if (!k) return vis;
  const dist = new Int8Array(N).fill(-1); const q = [];
  const seed = (pid, r) => { if (dist[pid] < r) { dist[pid] = r; q.push(pid); } };
  for (const pid of k.provinces) seed(pid, FOG.radius);
  const friends = new Set(alliesOf(state, kid));
  for (const o of state.kingdoms) if (o.alive && overlordOf(state, o.id) === kid) friends.add(o.id);
  for (const f of friends) for (const pid of state.kingdoms[f]?.provinces || []) seed(pid, 0);
  for (const id in state.armies) { const a = state.armies[id]; if (a.owner === kid && a.embarked == null) seed(a.loc, FOG.armyRadius); }
  for (const id in state.fleets || {}) { const f = state.fleets[id]; if (f.owner === kid) { seed(f.loc, FOG.fleetRadius); for (const e of P[f.loc].seaNb || []) seed(e.id, 0); } }
  const intel = state.intel?.[kid] || {};
  for (const t in intel) {
    const rec = intel[t];
    const fresh = Object.values(rec).some((r) => r && state.day - r.day <= FOG.spyDays);
    if (fresh) for (const pid of state.kingdoms[t]?.provinces || []) seed(pid, 0);
  }
  // spread
  while (q.length) {
    const pid = q.shift(); vis[pid] = 1; const r = dist[pid]; if (r <= 0) continue;
    for (const n of P[pid].neighbors) if (dist[n.id] < r - 1) { dist[n.id] = r - 1; q.push(n.id); }
  }
  c.m.set(kid, vis);
  return vis;
}
export function isVisible(state, kid, pid) { if (kid == null) return true; return !!visionOf(state, kid)[pid]; }
/** For the player: is this province fogged right now (fog enabled and not in vision)? */
export function fogged(state, pid) { return fogOn(state) && !visionOf(state, state.playerId)[pid]; }

/** Remember what the player last saw of each province (owner and day). Run daily; cheap. */
export function updateFogMemory(state) {
  if (!fogOn(state)) return;
  const vis = visionOf(state, state.playerId); const P = state.provinces;
  const mem = state.fogSeen || (state.fogSeen = { owner: new Array(P.length).fill(-9), day: new Array(P.length).fill(-1) });
  for (let i = 0; i < P.length; i++) if (vis[i]) { mem.owner[i] = P[i].owner ?? -1; mem.day[i] = state.day; }
  const k = state.kingdoms[state.playerId]; if (k) { k.knownKingdoms = k.knownKingdoms || {}; for (let i = 0; i < P.length; i++) if (vis[i] && P[i].owner != null) k.knownKingdoms[P[i].owner] = true; }
}
/** What the player believes owns a province: the truth when visible, else the last seen owner (null = never seen). */
export function seenOwner(state, pid) {
  if (!fogged(state, pid)) return { owner: state.provinces[pid].owner, day: state.day, live: true };
  const m = state.fogSeen; if (!m || m.owner[pid] === -9) return null;
  return { owner: m.owner[pid] < 0 ? null : m.owner[pid], day: m.day[pid], live: false };
}
/** Signature of the player's vision, for redraw caching. */
export function visionSig(state) {
  if (!fogOn(state)) return 0; const v = visionOf(state, state.playerId); let h = 0; for (let i = 0; i < v.length; i++) if (v[i]) h = (h * 31 + i) % 1e9; return h;
}
/** Does the player know this kingdom (met it, or sees any of its land)? */
export function knowsKingdom(state, kid) {
  if (!fogOn(state) || kid === state.playerId) return true;
  return !!state.kingdoms[state.playerId]?.knownKingdoms?.[kid];
}
