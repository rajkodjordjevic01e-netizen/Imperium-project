import { mayCommand } from '../dynasty/characters.js';
// Fleets (1.1): ships built in harbors, admirals and flagships, sailing over a sea graph of coastal provinces,
// carrying armies across water (armies can no longer march over sea lanes), naval battles, drowning, repairs.
import { seasonOf, SEASON_FX } from '../world/seasons.js';
import { SHIPS, SHIP_TYPES, NAVAL, WATER_NAMES } from '../data/ships.js';
import { hasRes, payRes, scaleRes } from '../core/util.js';
import { lvl } from '../economy/economy.js';
import { unitCount } from '../military/combat.js';
import { isAtWar } from '../diplomacy/wars.js';
import { canEnter, releaseGeneral, BARBARIAN } from '../military/armies.js';
import { chronicle, notify } from '../events/history.js';

// ---------------------------------------------------------------- sea graph
/** Build the sea graph from the map: every water cell belongs to the sea zone of its nearest coastal province.
 *  Provinces whose zones touch are linked; the water type of a zone is 'ocean' when it reaches far from land.
 *  Light ships may also sail between neighbouring river provinces along the river. Stored on provinces. */
export function buildSeaGraph(state) {
  const { w, h, terr, owner } = state.map; const N = w * h; const P = state.provinces;
  const label = new Int32Array(N).fill(-1), depth = new Int32Array(N).fill(-1);
  const q = new Int32Array(N); let qh = 0, qt = 0;
  const nb = (i, f) => { const x = i % w; if (x > 0) f(i - 1); if (x < w - 1) f(i + 1); if (i >= w) f(i - w); if (i < N - w) f(i + w); };
  for (let i = 0; i < N; i++) {
    if (terr[i] > 1) continue;
    let lab = -1; nb(i, (j) => { if (lab < 0 && terr[j] > 1 && owner[j] >= 0) lab = owner[j]; });
    if (lab >= 0) { label[i] = lab; depth[i] = 1; q[qt++] = i; }
  }
  while (qh < qt) { const i = q[qh++]; nb(i, (j) => { if (terr[j] <= 1 && label[j] < 0) { label[j] = label[i]; depth[j] = depth[i] + 1; q[qt++] = j; } }); }
  const zoneDepth = new Map(); const edges = new Map();
  for (let i = 0; i < N; i++) {
    if (label[i] < 0) continue;
    zoneDepth.set(label[i], Math.max(zoneDepth.get(label[i]) || 0, depth[i]));
    nb(i, (j) => {
      if (label[j] < 0 || label[j] === label[i] || j < i) return;
      const a = Math.min(label[i], label[j]), b = Math.max(label[i], label[j]); const key = a * 100000 + b;
      const d = Math.max(depth[i], depth[j]);
      const e = edges.get(key);
      if (!e) edges.set(key, { a, b, len: 1, deep: d, shallow: d });
      else {
        e.len++;
        e.deep = Math.max(e.deep, d);
        e.shallow = Math.min(e.shallow, d);
      }
    });
  }
  for (const p of P) { p.seaNb = []; p.seaWater = zoneDepth.has(p.id) ? (zoneDepth.get(p.id) >= NAVAL.oceanDepth ? 'ocean' : 'coast') : null; }
  // anchorage: the shallow water cell of the zone nearest the province centre (where its fleets are drawn)
  const anchor = new Map();
  for (let i = 0; i < N; i++) {
    const l = label[i];
    if (l < 0 || depth[i] > 3) continue;
    const x = i % w, y = (i / w) | 0;
    const d = (x - P[l].cx) ** 2 + (y - P[l].cy) ** 2;
    const b = anchor.get(l);
    if (!b || d < b[2]) anchor.set(l, [x, y, d]);
  }
  for (const p of P) { const a = anchor.get(p.id); p.anchor = a ? [a[0], a[1]] : null; }
  for (const e of edges.values()) {
    if (e.len < 2) continue; // a single touching cell is a corner, not a passage
    const A = P[e.a], B = P[e.b]; const dist = Math.round(Math.hypot(A.cx - B.cx, A.cy - B.cy) * 10) / 10;
    const water = e.shallow >= NAVAL.oceanDepth - 2 ? 'ocean' : 'coast';
    A.seaNb.push({ id: B.id, dist, water }); B.seaNb.push({ id: A.id, dist, water });
  }
  // rivers: light ships sail between neighbouring river provinces whose shared border carries the river
  for (const p of P) if (p.river) for (const n of p.neighbors) {
    const r = P[n.id]; if (n.sea || !n.river || !r.river || n.id < p.id) continue;
    if (p.seaNb.some((x) => x.id === r.id)) continue;
    p.seaNb.push({ id: r.id, dist: n.dist, water: 'river' }); r.seaNb.push({ id: p.id, dist: n.dist, water: 'river' });
    if (!p.seaWater) p.seaWater = 'river'; if (!r.seaWater) r.seaWater = 'river';
  }
}
/** Water a battle at this province is fought on. */
export const waterAt = (p) => p.seaWater || 'coast';

// ---------------------------------------------------------------- admirals
export function assignAdmiral(state, f, cid) {
  const c = state.chars[cid]; if (!c || !c.alive || c.kingdomId !== f.owner) return { ok: false, reason: 'Not available.' };
  if (c.post && c.post.type !== 'admiral') return { ok: false, reason: `${c.name} already holds a post.` };
  if (!mayCommand(state, c, state.kingdoms[f.owner])) return { ok: false, reason: `By law, women of ${state.kingdoms[f.owner]?.name || 'this realm'} may not command fleets.` };
  if (c.post?.type === 'admiral' && state.fleets[c.post.fleet]) state.fleets[c.post.fleet].admiral = null;
  releaseAdmiral(state, f); f.admiral = cid; c.post = { type: 'admiral', fleet: f.id };
  return { ok: true };
}
export function releaseAdmiral(state, f) { const c = state.chars[f.admiral]; if (c?.post?.type === 'admiral') c.post = null; f.admiral = null; }

// ---------------------------------------------------------------- fleets
export function fleetsOf(state, kid) { return Object.values(state.fleets || {}).filter((f) => f.owner === kid); }
export function fleetsAt(state, pid) { return Object.values(state.fleets || {}).filter((f) => f.loc === pid); }
export const shipCount = (f) => SHIP_TYPES.reduce((s, t) => s + (f.ships[t] || 0), 0);
export const capacity = (f) => SHIP_TYPES.reduce((s, t) => s + (f.ships[t] || 0) * SHIPS[t].carry, 0);
export const carried = (state, f) => f.cargo.reduce((s, id) => s + (state.armies[id] ? unitCount(state.armies[id].units) : 0), 0);
export function flagshipType(f) { for (const t of ['heavy', 'medium', 'light']) if ((f.ships[t] || 0) > 0) return t; return null; }
export function fleetSpeed(state, f) {
  let s = Infinity; for (const t of SHIP_TYPES) if ((f.ships[t] || 0) > 0) s = Math.min(s, SHIPS[t].speed);
  if (s === Infinity) s = 5;
  const k = state.kingdoms[f.owner]; return s * (1 + (k?.mods?.navalSpeed || 0)) * (0.7 + 0.3 * Math.min(1, f.morale / 100)) * (seasonOf(state.day) === 'winter' ? SEASON_FX.sea.winterSpeed : 1);
}
export function fleetPower(state, f, water) {
  const adm = f.admiral != null ? state.chars[f.admiral] : null;
  const ab = adm?.alive ? adm.skills.martial * NAVAL.admiralPerMartial : 0;
  let p = 0; for (const t of SHIP_TYPES) p += (f.ships[t] || 0) * SHIPS[t].att * (water && SHIPS[t].home === water ? NAVAL.homeWaterMult : 1);
  return p * (1 + ab);
}
export function createFleet(state, k, loc, ships = {}, name) {
  state.fleets = state.fleets || {};
  k.fleetCounter = (k.fleetCounter || 0) + 1;
  const f = { id: state.nextId++, owner: k.id, name: name || `${ordinal(k.fleetCounter)} Fleet`, ships: { light: 0, medium: 0, heavy: 0, ...ships }, dmg: { light: 0, medium: 0, heavy: 0 },
    loc, path: [], progress: 0, admiral: null, morale: 100, cargo: [], flagshipAfloat: true, home: loc, created: state.day };
  state.fleets[f.id] = f; return f;
}
const ordinal = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');

// ---------------------------------------------------------------- shipbuilding
export function shipCost(type, count, k = null) { return scaleRes(SHIPS[type].cost, count * (1 + (k?.mods?.fleetCost || 0))); } // Maritime culture: cheaper ships (1.2)
export function canBuildShips(state, k, p, type, count = 1) {
  const S = SHIPS[type]; const r = (reason) => ({ ok: false, reason });
  if (!S) return r('Unknown ship type.');
  if (p.owner !== k.id || p.controller !== k.id) return r('Ships are built in your own harbors.');
  if (!p.coastal) return r('Ships are built in coastal provinces.');
  if (lvl(p, 'harbor') < S.harbor) return r(`${S.name} needs Harbor level ${S.harbor}.`);
  if (count < 1) return r('Choose how many.');
  if (!hasRes(k.res, shipCost(type, count, k))) return r('Not enough resources.');
  return { ok: true, cost: shipCost(type, count, k), days: S.days };
}
export function buildShips(state, k, p, type, count = 1) {
  const c = canBuildShips(state, k, p, type, count); if (!c.ok) return c;
  payRes(k.res, c.cost);
  p.shipQueue = p.shipQueue || []; p.shipQueue.push({ type, count, left: c.days });
  return c;
}
export function cancelShips(state, k, p, i) {
  const q = p.shipQueue?.[i]; if (!q || p.owner !== k.id) return;
  for (const [r, v] of Object.entries(shipCost(q.type, q.count, k))) k.res[r] += Math.round(v * 0.75);
  p.shipQueue.splice(i, 1);
}
function shipyardTick(state) {
  for (const p of state.provinces) {
    if (!p.shipQueue?.length) continue;
    const k = state.kingdoms[p.owner];
    if (!k || p.controller !== p.owner) continue; // occupied yards stop
    // a hostile fleet in the port blockades the yard
    if (fleetsAt(state, p.id).some((f) => f.owner !== p.owner && isAtWar(state, f.owner, p.owner))) continue;
    const q = p.shipQueue[0]; q.left -= 1;
    if (q.left > 0) continue;
    p.shipQueue.shift();
    let f = fleetsAt(state, p.id).find((x) => x.owner === k.id && !x.path.length);
    if (!f) f = createFleet(state, k, p.id);
    f.ships[q.type] = (f.ships[q.type] || 0) + q.count;
    if (!f.flagshipAfloat) f.flagshipAfloat = true;
    if (k.isPlayer) notify(state, `${q.count} ${SHIPS[q.type].name}${q.count > 1 ? 's' : ''} launched at ${p.name} (${f.name}).`, 'build', 'fleet', { pid: p.id });
  }
}
/** Monthly gold upkeep of a kingdom's fleets, per day (charged with the monthly bill). */
export function fleetUpkeepDaily(state, k) {
  let g = 0; for (const f of fleetsOf(state, k.id)) for (const t of SHIP_TYPES) g += (f.ships[t] || 0) * SHIPS[t].upkeep;
  return g / 30;
}

// ---------------------------------------------------------------- movement
/** Shortest sea route between two ports for this fleet; river legs only for all-light fleets. */
export function seaPath(state, f, to) {
  const P = state.provinces; if (f.loc === to) return [];
  const riverOk = SHIP_TYPES.every((t) => t === 'light' || !(f.ships[t] > 0));
  const N = P.length, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  dist[f.loc] = 0; const open = [f.loc];
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
    const i = open.splice(bi, 1)[0]; if (done[i]) continue; done[i] = 1; if (i === to) break;
    for (const e of P[i].seaNb || []) {
      if (e.water === 'river' && !riverOk) continue;
      // sailing up a foreign river needs the right to enter
      if (e.water === 'river' && P[e.id].owner !== null && !canEnter(state, f.owner, P[e.id])) continue;
      const d = dist[i] + e.dist; if (d < dist[e.id]) { dist[e.id] = d; prev[e.id] = i; open.push(e.id); }
    }
  }
  if (dist[to] === Infinity) return null;
  const path = []; for (let c = to; c !== f.loc; c = prev[c]) path.unshift(c); return path;
}
export function seaEdge(state, a, b) { return (state.provinces[a].seaNb || []).find((e) => e.id === b); }
export function orderSail(state, f, to, task = null) {
  if (f.battleLock) return { ok: false, reason: 'The fleet is in battle.' };
  const path = seaPath(state, f, to);
  if (!path) return { ok: false, reason: 'No sea route (only Light ships sail rivers).' };
  f.path = path; f.progress = 0; f.task = task;
  return { ok: true, days: sailDays(state, f) };
}
export function sailDays(state, f) {
  let c = 0, prev = f.loc; for (const p of f.path) { c += seaEdge(state, prev, p)?.dist || 10; prev = p; }
  return Math.ceil(Math.max(0, c - f.progress) / Math.max(1, fleetSpeed(state, f)));
}

// ---------------------------------------------------------------- embark / land
export function canEmbark(state, a, f) {
  if (!a || !f || a.owner !== f.owner) return { ok: false, reason: 'Not your fleet.' };
  if (a.embarked != null) return { ok: false, reason: 'Already aboard.' };
  if (a.loc !== f.loc) return { ok: false, reason: 'The army and fleet must be in the same port.' };
  if (f.path.length) return { ok: false, reason: 'The fleet is under way.' };
  if (a.siegeOf != null) return { ok: false, reason: 'Lift the siege first.' };
  const p = state.provinces[a.loc];
  if (p.controller !== a.owner && p.owner !== null && p.owner !== a.owner) return { ok: false, reason: 'Armies embark in a port you hold.' };
  const free = capacity(f) - carried(state, f), n = unitCount(a.units);
  if (n > free) return { ok: false, reason: `Not enough room: ${n} soldiers, ${free} berths free.` };
  return { ok: true };
}
export function embark(state, a, f) {
  const c = canEmbark(state, a, f); if (!c.ok) return c;
  a.embarked = f.id; a.path = []; a.progress = 0; a.task = null; f.cargo.push(a.id);
  return c;
}
export function canLand(state, f, a) {
  const p = state.provinces[f.loc];
  if (f.path.length) return { ok: false, reason: 'The fleet must be at anchor to land troops.' };
  if (p.owner !== null && !canEnter(state, f.owner, p)) return { ok: false, reason: 'Landing there needs war, alliance or military access.' };
  if (a && a.embarked !== f.id) return { ok: false, reason: 'That army is not aboard.' };
  return { ok: true };
}
export function land(state, f, armyId = null) {
  const c = canLand(state, f, armyId != null ? state.armies[armyId] : null); if (!c.ok) return c;
  for (const id of f.cargo.slice()) {
    if (armyId != null && id !== armyId) continue;
    const a = state.armies[id]; f.cargo = f.cargo.filter((x) => x !== id); if (!a) continue;
    a.embarked = null; a.loc = f.loc; a.path = []; a.progress = 0; a.landedDay = state.day;
  }
  return c;
}
/** Remove soldiers when ships go down: whatever no longer fits is lost with the ships. */
function drown(state, f) {
  if (!f.cargo.length) return 0;
  const total = carried(state, f), excess = total - capacity(f); if (excess <= 0) return 0;
  const ratio = Math.min(1, excess / Math.max(1, total)); let lost = 0;
  for (const id of f.cargo.slice()) {
    const a = state.armies[id]; if (!a) continue;
    for (const t in a.units) { const d = Math.min(a.units[t], Math.ceil(a.units[t] * ratio)); a.units[t] -= d; lost += d; }
    if (unitCount(a.units) <= 0) { releaseGeneral(state, a); delete state.armies[id]; f.cargo = f.cargo.filter((x) => x !== id); }
  }
  return lost;
}
function sinkFleet(state, f) {
  for (const id of f.cargo) { const a = state.armies[id]; if (a) { releaseGeneral(state, a); delete state.armies[id]; } }
  if (f.admiral != null && state.chars[f.admiral]) { const c = state.chars[f.admiral]; if (c.post?.type === 'admiral') c.post = null; }
  delete state.fleets[f.id];
}

// ---------------------------------------------------------------- naval battles (auto-resolve)
export const navalHostile = (state, a, b) => a !== b && (a === BARBARIAN || b === BARBARIAN || isAtWar(state, a, b));
/** Resolve a naval battle between fleet lists. Returns a result; applies losses, drowning and retreats. */
export function navalBattle(state, pid, attFleets, defFleets, rng, opts = {}) {
  const p = state.provinces[pid]; const water = waterAt(p);
  const gauge = opts.gauge ?? (rng.chance(0.5) ? 'attacker' : 'defender'); // which side holds the weather gauge
  const side = (fl, role) => ({ role, fleets: fl, owner: fl[0].owner, morale: avg(fl.map((f) => f.morale)) + (fl.some((f) => f.flagshipAfloat && flagshipType(f)) ? NAVAL.flagshipMorale : 0),
    start: sumShips(fl), lost: { light: 0, medium: 0, heavy: 0 }, flagshipSunk: false, edge: gauge === role ? 1 + NAVAL.windEdge : 1 });
  const A = side(attFleets, 'attacker'), D = side(defFleets, 'defender');
  const log = []; let rounds = 0, winner = null;
  if (opts.result) { // a fought (manual) battle: apply its losses to the fleets, type by type
    const R = opts.result; winner = R.winner;
    [A, D].forEach((S, i) => {
      for (const t of SHIP_TYPES) {
        let n = R.lost[i][t] || 0;
        for (const f of S.fleets) {
          const k = Math.min(f.ships[t] || 0, n);
          f.ships[t] -= k;
          n -= k;
          S.lost[t] += k;
          f.dmg[t] = Math.min(f.dmg[t] || 0, SHIPS[t].hull * 0.5);
        }
      }
      S.flagshipSunk = !!R.flagshipSunk[i]; S.morale = R.morale[i];
    });
    rounds = NAVAL.rounds;
  }
  for (; rounds < NAVAL.rounds && !winner; rounds++) {
    for (const [S, O] of [[A, D], [D, A]]) {
      const pow = S.fleets.reduce((s, f) => s + fleetPower(state, f, water), 0) * S.edge * (0.6 + 0.4 * Math.min(1.2, S.morale / 100)) * rng.float(0.8, 1.2);
      dealDamage(state, O, pow * NAVAL.dmgPerRound, rng);
    }
    for (const S of [A, D]) {
      // morale falls with the share of the line's hull that is sunk or shot through
      const startHull = SHIP_TYPES.reduce((x, t) => x + S.start[t] * SHIPS[t].hull, 0);
      const hurt = SHIP_TYPES.reduce((x, t) => x + S.lost[t] * SHIPS[t].hull, 0) + S.fleets.reduce((x, f) => x + SHIP_TYPES.reduce((y, t) => y + (f.ships[t] > 0 ? f.dmg[t] : 0), 0), 0);
      const frac = Math.min(1, hurt / Math.max(1, startHull));
      S.morale = Math.min(S.morale, 100 + NAVAL.flagshipMorale) - frac * 14 - (S.flagshipSunk && !S.flagMoraleHit ? 30 : 0);
      if (S.flagshipSunk) S.flagMoraleHit = true;
    }
    log.push({ r: rounds + 1, a: shipsLeft(A), d: shipsLeft(D), am: Math.round(A.morale), dm: Math.round(D.morale) });
    const aOut = shipsLeft(A) === 0 || A.morale < NAVAL.retreatMorale || A.flagshipSunk, dOut = shipsLeft(D) === 0 || D.morale < NAVAL.retreatMorale || D.flagshipSunk;
    if (aOut && dOut) winner = shipsLeft(A) >= shipsLeft(D) ? 'attacker' : 'defender';
    else if (aOut) winner = 'defender'; else if (dOut) winner = 'attacker';
  }
  if (!winner) winner = fleetStrength(state, A, water) >= fleetStrength(state, D, water) ? 'attacker' : 'defender';
  let drowned = { attacker: 0, defender: 0 };
  for (const S of [A, D]) for (const f of S.fleets) {
    drowned[S.role] += drown(state, f);
    f.morale = Math.max(5, Math.round(S.morale - (S.role === winner ? 0 : 15)));
    if (shipCount(f) === 0) sinkFleet(state, f);
  }
  const loser = winner === 'attacker' ? D : A;
  for (const S of [A, D]) for (const f of S.fleets) if (state.fleets[f.id]) f.lastBattle = state.day;
  for (const f of loser.fleets) if (state.fleets[f.id]) retreatFleet(state, f);
  for (const S of [A, D]) for (const f of S.fleets) if (state.fleets[f.id] && S.flagshipSunk) f.flagshipAfloat = true; // a new flagship is named after the battle
  const res = { winner, water, gauge, rounds, log, manual: !!opts.result, wind: opts.result?.wind || null, attacker: { owner: A.owner, start: A.start, lost: A.lost, flagshipSunk: A.flagshipSunk, drowned: drowned.attacker },
    defender: { owner: D.owner, start: D.start, lost: D.lost, flagshipSunk: D.flagshipSunk, drowned: drowned.defender } };
  res.reportId = navalReport(state, p, res).id;
  return res;
}
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 100);
function sumShips(fl) { const s = { light: 0, medium: 0, heavy: 0 }; for (const f of fl) for (const t of SHIP_TYPES) s[t] += f.ships[t] || 0; return s; }
const totalOf = (s) => SHIP_TYPES.reduce((a, t) => a + (s[t] || 0), 0);
const shipsLeft = (S) => S.fleets.reduce((a, f) => a + shipCount(f), 0);
function fleetStrength(state, S, water) { return S.fleets.reduce((s, f) => s + fleetPower(state, f, water), 0) * Math.max(0.1, S.morale / 100); }
function dealDamage(state, S, dmg, rng) {
  // spread damage over ship types in proportion to their hull in the line
  const hullOf = (f, t) => (f.ships[t] || 0) * SHIPS[t].hull * (f.flagshipAfloat && flagshipType(f) === t ? 1 + NAVAL.flagshipHull / Math.max(1, f.ships[t]) : 1);
  const total = S.fleets.reduce((s, f) => s + SHIP_TYPES.reduce((a, t) => a + hullOf(f, t), 0), 0); if (total <= 0) return;
  for (const f of S.fleets) for (const t of SHIP_TYPES) {
    if (!(f.ships[t] > 0)) continue;
    f.dmg[t] = (f.dmg[t] || 0) + dmg * hullOf(f, t) / total;
    const hull = SHIPS[t].hull;
    while (f.ships[t] > 0 && f.dmg[t] >= hull) {
      const isFlag = f.flagshipAfloat && flagshipType(f) === t;
      // the flagship is the last of its type to go down unless luck turns
      if (isFlag && (f.ships[t] === 1 || rng.chance(1 / (f.ships[t] * 3)))) {
        if (f.ships[t] === 1 && f.dmg[t] < hull * (1 + NAVAL.flagshipHull)) break;
        f.flagshipAfloat = false; S.flagshipSunk = true;
      }
      f.dmg[t] -= hull; f.ships[t]--; S.lost[t]++;
    }
  }
}
export function retreatFleet(state, f) {
  f.path = []; f.progress = 0; f.task = null;
  // nearest own or allied-free port
  const P = state.provinces; let best = null, bd = Infinity;
  for (const pid of state.kingdoms[f.owner]?.provinces || []) {
    const q = P[pid]; if (!q.coastal || q.controller !== f.owner) continue;
    if (fleetsAt(state, pid).some((g) => navalHostile(state, f.owner, g.owner))) continue;
    const d = Math.hypot(q.cx - P[f.loc].cx, q.cy - P[f.loc].cy); if (d < bd) { bd = d; best = pid; }
  }
  if (best != null && best !== f.loc) orderSail(state, f, best, { type: 'retreat' });
}
function navalReport(state, p, res) {
  const name = (k) => (k === BARBARIAN ? 'Raiders' : state.kingdoms[k]?.name || '?');
  const rep = { id: state.nextId++, day: state.day, kind: 'naval', pid: p.id, place: p.name, ...res, attK: res.attacker.owner, defK: res.defender.owner, attName: name(res.attacker.owner), defName: name(res.defender.owner) };
  state.stats.navalBattles = (state.stats.navalBattles || 0) + 1; // running total (sim reports)
  state.reports.push(rep); if (state.reports.length > 200) state.reports.shift();
  const la = totalOf(res.attacker.lost), ld = totalOf(res.defender.lost);
  const txt = `Sea battle off ${p.name} (${WATER_NAMES[res.water]}): ${res.winner === 'attacker' ? rep.attName : rep.defName} won (${rep.attName} lost ${la} ships, ${rep.defName} lost ${ld}).` +
    (res.attacker.drowned + res.defender.drowned > 0 ? ` ${res.attacker.drowned + res.defender.drowned} soldiers drowned.` : '');
  chronicle(state, 'battle', txt, [res.attacker.owner, res.defender.owner].filter((x) => x >= 0), la + ld >= 6 ? 3 : 2, { report: rep.id });
  return rep;
}

// ---------------------------------------------------------------- daily tick
export function fleetTick(state, rng) {
  if (!state.fleets) state.fleets = {};
  shipyardTick(state);
  for (const id in state.fleets) {
    const f = state.fleets[id]; if (!f) continue;
    if (!state.kingdoms[f.owner]?.alive || shipCount(f) === 0) { sinkFleet(state, f); continue; }
    f.cargo = f.cargo.filter((aid) => state.armies[aid]);
    if (f.path.length) {
      f.progress += fleetSpeed(state, f);
      while (f.path.length) {
        const e = seaEdge(state, f.loc, f.path[0]); const cost = e?.dist || 10;
        if (f.progress < cost) break;
        f.progress -= cost; f.loc = f.path.shift();
        if (fleetsAt(state, f.loc).some((g) => g !== f && navalHostile(state, f.owner, g.owner))) { f.path = []; break; } // contact: stop and fight
      }
      if (!f.path.length) { f.progress = 0; if (f.task?.type === 'retreat') f.task = null; }
      // winter storms on the open ocean batter ships under way
      if (seasonOf(state.day) === 'winter' && state.provinces[f.loc].seaWater === 'ocean' && rng.chance(SEASON_FX.sea.stormChance)) {
        for (const t of SHIP_TYPES) if (f.ships[t] > 0) f.dmg[t] = (f.dmg[t] || 0) + f.ships[t] * SHIPS[t].hull * SEASON_FX.sea.stormDamage;
        for (const t of SHIP_TYPES) while (f.ships[t] > 0 && f.dmg[t] >= SHIPS[t].hull) { f.ships[t]--; f.dmg[t] -= SHIPS[t].hull; }
        f.morale = Math.max(10, f.morale - 5);
        if (state.kingdoms[f.owner]?.isPlayer) notify(state, `${f.name} was caught in a winter storm off ${state.provinces[f.loc].name}.`, 'warning', 'fleet', { pid: f.loc });
      }
    } else {
      // at anchor: repairs in an own harbor, morale recovers slowly anywhere
      const p = state.provinces[f.loc];
      const yard = p.controller === f.owner && lvl(p, 'harbor') > 0;
      for (const t of SHIP_TYPES) if (f.dmg[t] > 0) f.dmg[t] = Math.max(0, f.dmg[t] - SHIPS[t].hull * NAVAL.repairPerDay * (yard ? 1 : 0.15));
      f.morale = Math.min(100, f.morale + (yard ? 3 : 0.5));
    }
    for (const aid of f.cargo) { const a = state.armies[aid]; if (a) a.loc = f.loc; }
  }
  // contact battles
  const byLoc = new Map();
  for (const id in state.fleets) { const f = state.fleets[id]; if (!byLoc.has(f.loc)) byLoc.set(f.loc, []); byLoc.get(f.loc).push(f); }
  for (const [pid, list] of byLoc) {
    if (list.length < 2) continue;
    const owners = [...new Set(list.map((f) => f.owner))];
    for (let i = 0; i < owners.length; i++) for (let j = i + 1; j < owners.length; j++) {
      if (!navalHostile(state, owners[i], owners[j])) continue;
      const A = list.filter((f) => f.owner === owners[i] && state.fleets[f.id]), D = list.filter((f) => f.owner === owners[j] && state.fleets[f.id]);
      if (!A.length || !D.length) continue;
      // fleets that just fought need time to disengage (the loser withdraws; no daily repeat battles)
      if ([...A, ...D].some((f) => state.day - (f.lastBattle ?? -99) < NAVAL.cooldown)) continue;
      // the newcomer (moving, or not in its own waters) is the attacker
      const aFirst = state.provinces[pid].owner === owners[j];
      if (state.kingdoms[owners[i]]?.isPlayer || state.kingdoms[owners[j]]?.isPlayer) {
        if (!state.pendingNaval && state.manualBattles) { state.pendingNaval = { pid, att: (aFirst ? A : D).map((f) => f.id), def: (aFirst ? D : A).map((f) => f.id) }; return; }
      }
      navalBattle(state, pid, aFirst ? A : D, aFirst ? D : A, rng);
    }
  }
}

export function pendingNavalInfo(state) {
  const pn = state.pendingNaval; if (!pn) return null;
  const att = pn.att.map((id) => state.fleets[id]).filter(Boolean), def = pn.def.map((id) => state.fleets[id]).filter(Boolean);
  if (!att.length || !def.length) return null;
  const p = state.provinces[pn.pid];
  const side = (fl) => { const k = state.kingdoms[fl[0].owner]; const adm = fl.map((f) => state.chars[f.admiral]).find((c) => c?.alive);
    return { owner: fl[0].owner, name: k?.name || 'Raiders', flag: k?.flag, ships: sumShips(fl), morale: avg(fl.map((f) => f.morale)), admiral: adm ? adm.skills.martial * NAVAL.admiralPerMartial : 0, admiralName: adm?.name || null,
      troops: fl.reduce((s, f) => s + carried(state, f), 0) }; };
  return { p, water: waterAt(p), att, def, attacker: side(att), defender: side(def), playerSide: att.some((f) => f.owner === state.playerId) ? 0 : 1 };
}
export function resolvePendingNaval(state, rng, result = null) {
  const info = pendingNavalInfo(state); state.pendingNaval = null; if (!info) return null;
  return navalBattle(state, info.p.id, info.att, info.def, rng, result ? { result } : {});
}
