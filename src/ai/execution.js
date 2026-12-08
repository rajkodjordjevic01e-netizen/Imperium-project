// 1.4.5 Execution (design section 12): cheap daily orders that follow the plans. Armies move, besiege, defend,
// retreat when the odds fall under 0.6, merge, garrison and embark; peace is offered when the war goal is met or
// lost. No scoring of new actions happens here.
import { CONQUEST } from '../data/ai.js';
import { DAYS_PER_YEAR } from '../core/util.js';
import { lvl, isCapital, garrisonSize } from '../economy/economy.js';
import { armiesOf, mergeArmies, splitArmy, orderMove, pathHops, assignGeneral, toGarrison, armiesAt, hostile, armyCaps, fieldArmiesOf } from '../military/armies.js';
import { strength, unitCount } from '../military/combat.js';
import { fortressStats } from '../data/units.js';
import { SHIPS } from '../data/ships.js';
import { isAtWar, computeWarScore, sideOf, makePeace, evaluatePeace, leaveWar, peaceCost } from '../diplomacy/wars.js';
import { alliesOf, vassalsOf } from '../diplomacy/treaties.js';
import { describeTerms } from '../diplomacy/terms.js';
import { availableForPost } from '../dynasty/characters.js';
import { fleetsOf, capacity, carried, orderSail, embark, land, canLand, fleetPower, seaPath, navalHostile, shipCount, retreatFleet, assignAdmiral } from '../naval/fleets.js';
import { notify } from '../events/history.js';
import { provinceValue } from '../sim/newgame.js';
import { aiUse } from '../dev/usage.js';
import { decide } from './explain.js';
import { lostLand } from './memory.js';

const landArmies = (state, kid) => armiesOf(state, kid).filter((a) => a.embarked == null && !a.transport);
const enemyStr = (state, e) => strength(e.units, state.kingdoms[e.owner]?.mods || {});

/** Generals and admirals for the biggest commands (existing courtiers only). */
export function appointCommanders(state, k) {
  const free = availableForPost(state, k, 'command').filter((c) => c.id !== k.rulerId).sort((a, b) => b.skills.martial - a.skills.martial || a.id - b.id);
  for (const a of armiesOf(state, k.id).sort((x, y) => unitCount(y.units) - unitCount(x.units) || x.id - y.id)) {
    if (a.general != null && state.chars[a.general]?.alive) continue;
    const c = free[0]; if (!c || unitCount(a.units) < 300) break;
    free.shift(); assignGeneral(state, a, c.id);
  }
  for (const f of fleetsOf(state, k.id).filter((x) => shipCount(x) >= 3 && !(x.admiral != null && state.chars[x.admiral]?.alive)).sort((a, b) => shipCount(b) - shipCount(a) || a.id - b.id)) {
    const c = free.shift(); if (!c) break; assignAdmiral(state, f, c.id);
  }
}

/** Every few days: merge idle armies, regroup, garrisons, split for a second front at war. */
export function organiseArmies(state, k, mind, ad, rng) {
  const byLoc = new Map();
  for (const a of landArmies(state, k.id)) if (!a.path.length && a.siegeOf == null) { if (!byLoc.has(a.loc)) byLoc.set(a.loc, []); byLoc.get(a.loc).push(a); }
  for (const list of byLoc.values()) if (list.length > 1 && rng.chance(Math.max(0.2, ad.coordination))) {
    list.sort((a, b) => unitCount(b.units) - unitCount(a.units) || a.id - b.id);
    for (const o of list.slice(1)) { mergeArmies(state, list[0], o); aiUse(state, k, 'army_merge'); }
  }
  // over the field-army cap (a lost capital or academy lowers it): the smallest idle army joins the biggest, or the
  // capital's garrison when it is already home
  const caps = armyCaps(state, k), field = fieldArmiesOf(state, k.id).filter((a) => a.embarked == null && !a.transport);
  if (field.length > caps.count) {
    const idle = field.filter((a) => !a.path.length && a.siegeOf == null && !a.task).sort((a, b) => unitCount(a.units) - unitCount(b.units) || a.id - b.id);
    const big = field.slice().sort((a, b) => unitCount(b.units) - unitCount(a.units) || a.id - b.id)[0];
    const small = idle.find((a) => a !== big);
    if (small) {
      const u = {}; for (const t in small.units) if (t !== 'bodyguard' && small.units[t] > 0) u[t] = small.units[t];
      if (small.loc === big.loc && !big.path.length && big.siegeOf == null) mergeArmies(state, big, small);
      else if (!(small.loc === k.capital && toGarrison(state, small, u).ok)) orderMove(state, small, big.path.length || big.siegeOf != null ? k.capital : big.loc);
    }
  }
  const atWar = mind.sit?.atWar;
  if (!atWar) for (const a of landArmies(state, k.id)) if (!a.path.length && !a.task && a.loc !== k.capital && unitCount(a.units) < 400 && state.provinces[a.loc].owner === k.id && rng.chance(0.3)) orderMove(state, a, k.capital);
  if (atWar && ad.coordination > 0) {
    const big = landArmies(state, k.id).filter((a) => !a.path.length && a.siegeOf == null && !a.warband && unitCount(a.units) > 8000).sort((a, b) => unitCount(b.units) - unitCount(a.units) || a.id - b.id)[0];
    if (big && rng.chance(ad.coordination)) { const part = {}; for (const t in big.units) if (t !== 'bodyguard') part[t] = Math.floor(big.units[t] / 3); if (splitArmy(state, big, part).ok) aiUse(state, k, 'army_split'); }
  }
  garrisons(state, k);
  appointCommanders(state, k);
}
function garrisons(state, k) {
  for (const a of landArmies(state, k.id)) {
    if (a.path.length || a.task) continue;
    const p = state.provinces[a.loc]; if (p.owner !== k.id || !lvl(p, 'fortress')) continue;
    const cap = fortressStats(lvl(p, 'fortress')).garrisonCap;
    const want = Math.min(cap * (isCapital(state, p) ? 0.6 : 0.35), cap) - garrisonSize(p);
    if (want > 50 && unitCount(a.units) > want * 3) {
      const units = {}; let left = want;
      for (const t of ['archer', 'crossbowman', 'spearman', 'pikeman', 'militia']) { const n = Math.min(a.units[t] || 0, Math.floor(left)); if (n > 0) { units[t] = n; left -= n; } if (left <= 0) break; }
      if (Object.keys(units).length) toGarrison(state, a, units);
    }
  }
}
/** Raiders or rebels inside our land: intercept with the strongest army that clearly outmatches them. */
export function defendHome(state, k) {
  for (const id in state.armies) {
    const e = state.armies[id]; if (e.owner === k.id) continue;
    const p = state.provinces[e.loc]; if (p.owner !== k.id || !hostile(state, k.id, e.owner)) continue;
    const es = strength(e.units, {});
    const mine = landArmies(state, k.id).filter((a) => !a.path.length || a.task?.type === 'defend').sort((a, b) => strength(b.units, k.mods) - strength(a.units, k.mods) || a.id - b.id)[0];
    if (mine && strength(mine.units, k.mods) > es * 1.2 && mine.task?.type !== 'defend') orderMove(state, mine, e.loc, { type: 'defend', target: e.loc });
  }
}
/** An army marching into a fight it would lose (odds < 0.6) turns back to the nearest own fortress or the capital. */
function retreatIfOutmatched(state, k, a) {
  if (!a.path.length || !a.task) return false;
  const dest = a.task.target; if (dest == null) return false;
  const mine = strength(a.units, k.mods);
  let foe = 0; for (const e of armiesAt(state, dest)) if (hostile(state, k.id, e.owner)) foe += enemyStr(state, e);
  if (!foe || mine / foe >= CONQUEST.retreatOdds) return false;
  const hops = pathHops(state, k.id, a.loc);
  const safe = k.provinces.filter((pid) => state.provinces[pid].controller === k.id && hops[pid] >= 0).sort((x, y) => (lvl(state.provinces[y], 'fortress') - lvl(state.provinces[x], 'fortress')) || hops[x] - hops[y] || x - y)[0] ?? k.capital;
  if (safe == null || safe === a.loc) { a.path = []; a.task = null; return true; }
  orderMove(state, a, safe, { type: 'retreat', target: safe });
  return true;
}

/** War campaign (every 3 days at war): defend first, then the strongest free armies go for the best objective. */
export function campaign(state, k, mind, ad, rng) {
  const enemies = mind.sit?.enemies || []; if (!enemies.length) return;
  const arms = landArmies(state, k.id).filter((a) => unitCount(a.units) > 0);
  const risk = mind.pers?.risk ?? 1;
  for (const a of arms) { if (a.task?.type === 'retreat' && !a.path.length) a.task = null; retreatIfOutmatched(state, k, a); }
  const threats = Object.values(state.armies).filter((e) => enemies.includes(e.owner) && state.provinces[e.loc].owner === k.id);
  const assigned = new Set();
  for (const e of threats) {
    const es = enemyStr(state, e);
    const hops0 = new Map();
    const hl = (a) => { if (!hops0.has(a.id)) { const h = pathHops(state, k.id, a.loc)[e.loc]; hops0.set(a.id, h < 0 ? 99 : h); } return hops0.get(a.id); };
    const cands = arms.filter((a) => !assigned.has(a.id) && a.task?.type !== 'retreat' && strength(a.units, k.mods) > es * (1.1 - 0.2 * (risk - 1)) && unitCount(a.units) > 200).sort((a, b) => hl(a) - hl(b) || a.id - b.id);
    const a = cands[0]; if (!a) continue;
    assigned.add(a.id);
    if (a.task?.target !== e.loc) orderMove(state, a, e.loc, { type: 'defend', target: e.loc });
  }
  // offence: war goal targets first (the plan's realm, remembered lost land), then any enemy province
  const goalTargets = new Set((mind.plans || []).filter((p) => p.stage === 'war').map((p) => p.target));
  const lost = new Set(lostLand(state, k).map((p) => p.id));
  const free = arms.filter((a) => !assigned.has(a.id) && a.task?.type !== 'retreat' && unitCount(a.units) >= 300).sort((a, b) => strength(b.units, k.mods) - strength(a.units, k.mods) || a.id - b.id);
  const myAllies = alliesOf(state, k.id);
  for (const a of free.slice(0, 1 + Math.round(ad.coordination * 2))) {
    if (a.siegeOf != null) continue;
    if (a.task?.type === 'attack' && a.path.length) continue;
    const myStr = strength(a.units, k.mods, { siege: true });
    const hops = pathHops(state, k.id, a.loc);
    let best = null;
    for (const eid of enemies) {
      const E = state.kingdoms[eid]; if (!E?.alive) continue;
      for (const pid of E.provinces) {
        const p = state.provinces[pid]; if (p.controller === k.id || myAllies.includes(p.controller)) continue;
        const plen = hops[pid]; if (plen < 0) continue;
        const defStr = strength(p.garrison, E.mods) * (1 + 0.12 * lvl(p, 'fortress')) * 1.5 + armiesAt(state, pid).filter((x) => x.owner === eid).reduce((s, x) => s + strength(x.units, E.mods), 0);
        if (defStr > myStr * (0.6 + 0.25 * risk)) continue;
        const val = provinceValue(p) * (E.capital === pid ? 2 : 1) * (p.pass ? 1.3 : 1) * (goalTargets.has(eid) ? 1.4 : 1) * (lost.has(pid) ? 1.6 : 1);
        const score = val / (1 + plen * 0.5) / (1 + defStr / Math.max(1, myStr)) * (1 + (rng.next() - 0.5) * (ad.estErr || 0) * 2);
        if (!best || score > best.score) best = { pid, score };
      }
    }
    if (best) { orderMove(state, a, best.pid, { type: 'attack', target: best.pid }); a.stance = 'attack'; }
    else if (planSeaInvasion(state, k, a, enemies, rng)) { /* no land route: cross by sea */ }
    else if ((mind.pers?.aggression ?? 1) > 1 && rng.chance(0.3)) {
      const tgt = enemies.flatMap((e) => state.kingdoms[e]?.provinces || []).map((pid) => state.provinces[pid]).find((p) => state.day - p.lastPillage > 60 && hops[p.id] > 0);
      if (tgt) orderMove(state, a, tgt.id, { type: 'pillage', target: tgt.id });
    }
  }
}

/** Peace (every 15 days at war): the war leader settles when its goal is met, the odds turned, or it is exhausted. */
export function peace(state, k, mind, ad, rng) {
  for (const w of state.wars.filter((x) => x.active && (x.att.includes(k.id) || x.def.includes(k.id)))) {
    computeWarScore(state, w);
    const side = sideOf(w, k.id); const leader = side === 'att' ? w.attLeader : w.defLeader;
    const enemyLeader = side === 'att' ? w.defLeader : w.attLeader;
    const myScore = side === 'att' ? w.score : -w.score;
    const years = (state.day - w.start) / DAYS_PER_YEAR;
    if (k.id !== leader) { if (k.warExhaustion > 70 && myScore < 0 && rng.chance(0.3)) { leaveWar(state, w, k.id); decide(state, k, mind, 'chancellor', `Left the ${w.name}.`, 'Exhausted and losing.'); } continue; }
    if (years < 0.25) continue;
    const E = state.kingdoms[enemyLeader]; if (!E?.alive) continue;
    const goal = w.aiGoal?.[k.id] || null;
    const eager = (mind.pers?.aggression ?? 1) > 1.3 || (mind.pers?.patience ?? 1) < 0.8;
    const lostIds = new Set(lostLand(state, k).map((p) => p.id));
    const covered = (pid) => (side === 'att' && w.cb?.provinces?.includes(pid) ? 2 : 0) + (lostIds.has(pid) ? 3 : 0);
    let terms = null;
    if (myScore >= (eager ? 15 : 25)) {
      const occ = E.provinces.filter((pid) => state.provinces[pid].controller === k.id || w[side].includes(state.provinces[pid].controller)).sort((a, b) => (covered(b) - covered(a)) || provinceValue(state.provinces[b]) - provinceValue(state.provinces[a]) || a - b);
      const pick = []; let cost = 0;
      for (const pid of occ) { const c = peaceCost(state, w, { type: 'cede', provinces: [pid] }); if (cost + c <= myScore + 10) { pick.push(pid); cost += c; } }
      if (pick.length && pick.length < E.provinces.length) terms = { type: 'cede', provinces: pick, winner: side };
      else if (pick.length === E.provinces.length && E.provinces.length <= 2 && myScore > 70) terms = { type: 'cede', provinces: pick, winner: side };
      else if (myScore >= 60 && E.provinces.length <= 4 && (mind.pers?.honour ?? 1) >= 1 && vassalsOf(state, k.id).length < 2 + (k.mods.vassals || 0)) terms = { type: 'vassalize', winner: side };
      else if (myScore >= 30 || goal === 'avenge') terms = { type: 'tribute', gold: Math.round(Math.max(30, (E.stats.prod?.gold || 50) * 5)), winner: side };
      if (w.goal === 'independence' && side === 'att') terms = { type: 'independence', winner: side };
    } else if (myScore <= -30 || k.warExhaustion > (eager ? CONQUEST.peaceExhaustion : CONQUEST.peaceExhaustion + 15) || (years > (eager ? 2 : 3) && Math.abs(myScore) < 15)) {
      const mine = k.provinces.filter((pid) => w[side === 'att' ? 'def' : 'att'].includes(state.provinces[pid].controller));
      if (w.goal === 'independence' && side === 'def' && myScore <= -40) terms = { type: 'independence', winner: side === 'att' ? 'def' : 'att' };
      else if (mine.length && myScore <= -30 && mine.length < k.provinces.length) terms = { type: 'cede', provinces: mine.slice(0, Math.max(1, Math.floor(-myScore / 25))), winner: side === 'att' ? 'def' : 'att' };
      else terms = { type: 'white' };
    }
    if (!terms) continue;
    if (E.isPlayer && !E.autoManage) {
      if (!state.pending.some((p) => p.type === 'proposal' && p.kind === 'peace' && p.data.war === w.id)) {
        state.pending.push({ id: state.nextId++, type: 'proposal', kind: 'peace', from: k.id, data: { war: w.id, terms }, day: state.day });
        notify(state, `${k.name} offers peace: ${describeTerms(state, terms)}.`, 'diplomacy', 'proposal');
      }
      continue;
    }
    const s = evaluatePeace(state, w, enemyLeader, terms) + (rng.next() - 0.5) * 20 * (ad.estErr || 0) * 5;
    if (s > 0) { makePeace(state, w, terms); aiUse(state, k, 'peace_made'); decide(state, k, mind, 'chancellor', `Made peace: ${describeTerms(state, terms)}.`, `War score ${w.score}.`); }
  }
}

// ---------------------------------------------------------------- navy
/** Called by the land campaign when an army has no land route to any target. Starts a sea invasion if possible. */
export function planSeaInvasion(state, k, a, enemies, rng) {
  if (a.transport || a.embarked != null) return true;
  const P = state.provinces; const n = unitCount(a.units);
  const fleet = fleetsOf(state, k.id).filter((f) => !f.task && !f.path.length && capacity(f) - carried(state, f) >= n).sort((x, y) => capacity(x) - capacity(y) || x.id - y.id)[0];
  if (!fleet) return false;
  const hops = pathHops(state, k.id, a.loc);
  let port = null, bh = Infinity;
  for (const pid of k.provinces) { const p = P[pid]; if (!p.coastal || p.controller !== k.id) continue; const h = pid === a.loc ? 0 : hops[pid]; if (h >= 0 && h < bh) { bh = h; port = pid; } }
  if (port == null || !seaPath(state, fleet, port)) return false;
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
  decide(state, k, k.mind, 'marshal', `${a.name} prepares to cross the sea to ${P[target].name} with the ${fleet.name}.`, 'No land route to the enemy.', { quiet: true });
  return true;
}
function endTransport(a, f) { if (a) a.transport = null; if (f && f.task?.type === 'transport') f.task = null; }
/** Daily state machine for armies being ferried; idle war fleets hunt weaker enemy fleets. */
export function transportTick(state, k) {
  for (const a of armiesOf(state, k.id)) {
    const T = a.transport; if (!T) continue;
    const f = state.fleets?.[T.fleet];
    if (!f) { endTransport(a, null); if (a.embarked != null) a.embarked = null; continue; }
    const tgt = state.provinces[T.target];
    const stillEnemy = tgt.owner !== null && tgt.owner !== k.id && isAtWar(state, k.id, tgt.owner);
    if (state.day - T.since > 240) { if (a.embarked != null) { orderSail(state, f, T.port); T.stage = 'return'; } else endTransport(a, f); continue; }
    if (T.stage === 'gather') {
      if (!stillEnemy) { endTransport(a, f); continue; }
      if (a.loc === T.port && f.loc === T.port && !a.path.length && !f.path.length) {
        if (embark(state, a, f).ok) { T.stage = 'sail'; const r = orderSail(state, f, T.target, f.task); if (!r.ok) { land(state, f, a.id); endTransport(a, f); } }
        else endTransport(a, f);
      } else {
        if (a.loc !== T.port && !a.path.length && orderMove(state, a, T.port, { type: 'embark', target: T.port }).ok === false) endTransport(a, f);
        if (f.loc !== T.port && !f.path.length) orderSail(state, f, T.port, f.task);
      }
    } else if (T.stage === 'sail') {
      if (f.path.length) continue;
      if (f.loc !== T.target && f.task?.type !== 'transport') { orderSail(state, f, T.port); T.stage = 'return'; continue; }
      if (!stillEnemy) { orderSail(state, f, T.port); T.stage = 'return'; continue; }
      if (f.loc !== T.target) { orderSail(state, f, T.target, f.task); continue; }
      if (canLand(state, f, a).ok) {
        land(state, f, a.id); state.stats.seaInvasions = (state.stats.seaInvasions || 0) + 1;
        a.stance = 'attack'; a.task = { type: 'attack', target: T.target };
        endTransport(a, f);
      } else { orderSail(state, f, T.port); T.stage = 'return'; }
    } else if (T.stage === 'return') {
      if (f.path.length) continue;
      land(state, f, a.id); endTransport(a, f);
    }
  }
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
void SHIPS;
