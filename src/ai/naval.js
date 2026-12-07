// AI navy (1.1): builds fleets when it has reasons to (overseas land or enemies, rival fleets), ferries armies
// across water (march to port -> embark -> sail -> land -> attack), and sends warships against weaker enemy fleets.
import { SHIPS, SHIP_TYPES } from '../data/ships.js';
import { fleetsOf, fleetsAt, capacity, carried, canBuildShips, buildShips, orderSail, embark, land, canLand, fleetPower, seaPath, navalHostile, shipCount, retreatFleet, assignAdmiral } from '../naval/fleets.js';
import { availableForPost } from '../dynasty/characters.js';
import { orderMove, pathHops, armiesOf } from '../military/armies.js';
import { unitCount } from '../military/combat.js';
import { lvl } from '../economy/economy.js';
import { isAtWar, enemiesOf } from '../diplomacy/wars.js';
import { activity } from '../events/history.js';
import { goldSurplus, goldReserve } from './ai.js';

/** Does this kingdom have business across the water? */
function overseasNeed(state, k) {
  const P = state.provinces; const home = P[k.capital]; if (!home) return 0;
  const homeLand = home.landmass, myLands = new Set(k.provinces.map((pid) => P[pid].landmass));
  const overseas = (E) => E.provinces.every((pid) => !myLands.has(P[pid].landmass));
  let need = 0;
  if (myLands.size > 1 || [...myLands].some((l) => l !== homeLand)) need = 1; // own land on another landmass
  for (const e of enemiesOf(state, k.id)) { const E = state.kingdoms[e]; if (E?.alive && E.provinces.length && overseas(E)) need = 2; }
  if (k.warPlan && state.kingdoms[k.warPlan.target] && overseas(state.kingdoms[k.warPlan.target])) need = 2;
  return need;
}
function enemyFleetPower(state, k) {
  let p = 0; for (const id in state.fleets || {}) { const f = state.fleets[id]; if (f.owner !== k.id && isAtWar(state, k.id, f.owner)) p += fleetPower(state, f, null); }
  return p;
}
function bestYard(state, k) {
  let best = null;
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    if (p.coastal && p.controller === k.id && lvl(p, 'harbor') > 0 && (!best || lvl(p, 'harbor') > lvl(best, 'harbor'))) best = p;
  }
  return best;
}
function queued(state, k) { let n = 0; for (const pid of k.provinces) for (const q of state.provinces[pid].shipQueue || []) n += q.count * SHIPS[q.type].carry; return n; }

export function navalAI(state, k, ctx, dp, rng) {
  const fleets = fleetsOf(state, k.id);
  // admirals for the bigger fleets
  for (const f of fleets.filter((x) => shipCount(x) >= 3 && !(x.admiral != null && state.chars[x.admiral]?.alive)).sort((a, b) => shipCount(b) - shipCount(a))) {
    const c = availableForPost(state, k, 'command').filter((x) => x.id !== k.rulerId).sort((a, b) => b.skills.martial - a.skills.martial)[0]; if (!c) break;
    assignAdmiral(state, f, c.id);
  }
  const yard = bestYard(state, k); if (!yard) return;
  const cap = fleets.reduce((s, f) => s + capacity(f), 0) + queued(state, k);
  const power = fleets.reduce((s, f) => s + fleetPower(state, f, null), 0);
  const need = overseasNeed(state, k);
  const mainArmy = Math.max(0, ...armiesOf(state, k.id).map((a) => unitCount(a.units)));
  const coasts = k.provinces.filter((pid) => state.provinces[pid].coastal).length;
  // a small coastal patrol for every seafaring realm; real transport capacity when there is business overseas
  const wantCap = need >= 2 ? Math.min(6000, Math.max(1500, mainArmy)) : need === 1 ? 1000 : Math.min(4, Math.ceil(coasts / 2)) * 250 * (k.personality === 'merchant' || k.personality === 'expansionist' ? 1.5 : 1);
  const wantPower = enemyFleetPower(state, k) * 1.2;
  if (cap >= wantCap && power >= wantPower) return;
  // a war across the water may draw on the treasury above one month's bills; otherwise only true surplus is spent
  const surplus = need >= 2 ? Math.max(goldSurplus(k), k.res.gold - goldReserve(k)) : cap < 250 * Math.min(4, Math.ceil(coasts / 2)) ? k.res.gold - goldReserve(k) * 2 : goldSurplus(k);
  if (surplus <= 0) return;
  // biggest hull the yard can build that the treasury can afford without dipping into the reserve
  for (const t of ['heavy', 'medium', 'light']) {
    if (lvl(yard, 'harbor') < SHIPS[t].harbor) continue;
    const gap = Math.max((wantCap - cap) / SHIPS[t].carry, (wantPower - power) / SHIPS[t].att);
    let n = Math.max(1, Math.min(4, Math.ceil(gap)));
    while (n > 0 && (SHIPS[t].cost.gold * n > surplus * 0.5 || !canBuildShips(state, k, yard, t, n).ok)) n--;
    if (n > 0) {
      buildShips(state, k, yard, t, n);
      if (rng.chance(0.5)) activity(state, k.id, `Laid down ${n} ${SHIPS[t].name}${n > 1 ? 's' : ''} at ${yard.name}.`, need >= 2 ? 'The enemy lies across the water.' : wantPower > power ? 'Enemy fleets threaten our coasts.' : 'Guarding our trade.');
      return;
    }
  }
}

/** Called by the land campaign when an army has no land route to any target. Starts a sea invasion if possible. */
export function planSeaInvasion(state, k, a, enemies, rng) {
  if (a.transport || a.embarked != null) return true;
  const P = state.provinces; const n = unitCount(a.units);
  const fleet = fleetsOf(state, k.id).filter((f) => !f.task && !f.path.length && capacity(f) - carried(state, f) >= n).sort((x, y) => capacity(x) - capacity(y))[0];
  if (!fleet) return false;
  // embark where the army can reach by land: its own province if it is a port, else the nearest own port
  const hops = pathHops(state, k.id, a.loc);
  let port = null, bh = Infinity;
  for (const pid of k.provinces) { const p = P[pid]; if (!p.coastal || p.controller !== k.id) continue; const h = pid === a.loc ? 0 : hops[pid]; if (h >= 0 && h < bh) { bh = h; port = pid; } }
  if (port == null || !seaPath(state, fleet, port)) return false;
  // target: the most valuable enemy coastal province the fleet can reach
  let target = null, bs = -Infinity;
  for (const e of enemies) for (const pid of state.kingdoms[e]?.provinces || []) {
    const p = P[pid]; if (!p.coastal || p.controller === k.id) continue;
    const d = Math.hypot(p.cx - P[port].cx, p.cy - P[port].cy);
    const s = (p.pop / 1000) + (state.kingdoms[e].capital === pid ? 5 : 0) - d * 0.05 - (p.buildings.fortress || 0) * 0.8 + rng.next();
    if (s > bs) { bs = s; target = pid; }
  }
  if (target == null) return false;
  a.transport = { fleet: fleet.id, port, target, stage: 'gather', since: state.day };
  fleet.task = { type: 'transport', army: a.id };
  if (a.loc !== port) orderMove(state, a, port, { type: 'embark', target: port });
  if (fleet.loc !== port) orderSail(state, fleet, port, fleet.task);
  activity(state, k.id, `${a.name} prepares to cross the sea to ${P[target].name} with the ${fleet.name}.`, 'No land route to the enemy.');
  return true;
}

function endTransport(state, a, f) {
  if (a) a.transport = null;
  if (f && f.task?.type === 'transport') f.task = null;
}
/** Daily state machine for AI armies being ferried. */
export function transportTick(state, k, rng) {
  for (const a of armiesOf(state, k.id)) {
    const T = a.transport; if (!T) continue;
    const f = state.fleets?.[T.fleet];
    if (!f) { endTransport(state, a, null); if (a.embarked != null) a.embarked = null; continue; }
    const tgt = state.provinces[T.target];
    const stillEnemy = tgt.owner !== null && tgt.owner !== k.id && isAtWar(state, k.id, tgt.owner);
    if (state.day - T.since > 240) { if (a.embarked != null) { orderSail(state, f, T.port); T.stage = 'return'; } else endTransport(state, a, f); continue; }
    if (T.stage === 'gather') {
      if (!stillEnemy) { endTransport(state, a, f); continue; }
      if (a.loc === T.port && f.loc === T.port && !a.path.length && !f.path.length) {
        if (embark(state, a, f).ok) { T.stage = 'sail'; const r = orderSail(state, f, T.target, f.task); if (!r.ok) { land(state, f, a.id); endTransport(state, a, f); } }
        else endTransport(state, a, f);
      } else {
        if (a.loc !== T.port && !a.path.length && orderMove(state, a, T.port, { type: 'embark', target: T.port }).ok === false) endTransport(state, a, f);
        if (f.loc !== T.port && !f.path.length) orderSail(state, f, T.port, f.task);
      }
    } else if (T.stage === 'sail') {
      if (f.path.length) continue;
      if (f.loc !== T.target && f.task?.type !== 'transport') { orderSail(state, f, T.port); T.stage = 'return'; continue; } // driven off
      if (!stillEnemy) { orderSail(state, f, T.port); T.stage = 'return'; continue; }
      if (f.loc !== T.target) { orderSail(state, f, T.target, f.task); continue; }
      if (canLand(state, f, a).ok) {
        land(state, f, a.id); state.stats.seaInvasions = (state.stats.seaInvasions || 0) + 1;
        a.stance = 'attack';
        a.task = { type: 'attack', target: T.target };
        endTransport(state, a, f);
        activity(state, k.id, `${a.name} landed at ${tgt.name}.`, 'Sea invasion.');
      }
      else { orderSail(state, f, T.port); T.stage = 'return'; }
    } else if (T.stage === 'return') {
      if (f.path.length) continue;
      land(state, f, a.id); endTransport(state, a, f);
    }
  }
  // idle war fleets hunt weaker enemy fleets; badly damaged ones go home
  if ((state.day + k.id) % 5 !== 0) return;
  for (const f of fleetsOf(state, k.id)) {
    if (f.task || f.path.length || f.cargo.length) continue;
    if (f.morale < 50) { retreatFleet(state, f); continue; }
    const mine = fleetPower(state, f, null); if (mine <= 0) continue;
    let best = null, bd = Infinity;
    for (const id in state.fleets) {
      const g = state.fleets[id]; if (!navalHostile(state, k.id, g.owner) || g.owner < 0) continue;
      if (fleetPower(state, g, null) * 1.3 > mine) continue;
      const P = state.provinces, d = Math.hypot(P[g.loc].cx - P[f.loc].cx, P[g.loc].cy - P[f.loc].cy);
      if (d < bd && d < 80) { bd = d; best = g; }
    }
    if (best && shipCount(best) > 0) orderSail(state, f, best.loc, { type: 'hunt', target: best.id });
  }
  for (const f of fleetsOf(state, k.id)) if (f.task?.type === 'hunt' && !f.path.length) f.task = null;
}
void SHIP_TYPES; void fleetsAt;
