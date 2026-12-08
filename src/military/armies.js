import { priceLevel } from '../economy/coin.js';
import { CROWN } from '../data/nobles.js';
import { addHonor } from '../diplomacy/standing.js';
import { addIncident } from '../diplomacy/casusbelli.js';
import { HONOR } from '../data/diplo.js';
// Armies: recruitment, composition management, pathfinding & movement, battles on contact, sieges, occupation,
// pillage, garrisons, supply & attrition, and generals.
import { ROLES } from '../data/balance.js';
import { moveSeason, winterAttrition } from '../world/seasons.js';
import { UNITS, TRAIN_BUILDING, trainBuildingOf, ARSENAL, gunpowderSlots, fortressStats } from '../data/units.js';
import { TERRAIN } from '../data/terrain.js';
import { BUILDINGS } from '../data/buildings.js';
import { hasRes, payRes, scaleRes, clamp, addRes } from '../core/util.js';
import { lvl, effLvl, garrisonSize, isCapital } from '../economy/economy.js';
import { resolveBattle, strength, unitCount, generalEffects } from './combat.js';
import { isAtWar, warsOf, transferProvince, addCasualtyExhaustion, sideOf } from '../diplomacy/wars.js';
import { alliesOf, overlordOf, findTreaty } from '../diplomacy/treaties.js';
import { remember } from '../diplomacy/relations.js';
import { chronicle, notify } from '../events/history.js';
import { charLevel, mayCommand } from '../dynasty/characters.js';

import { recruitPool, isNobleUnit, nobles, STRATA } from '../economy/strata.js';
import { paidGarrison } from './freegarrison.js';
import { takePrisoners, resolvePrisoners } from './prisoners.js';
import { prisonerChoice } from '../ai/reactions.js';
import { scatterTribe, horseDiscount, retinueCap, retinueUsed } from '../territory/tribes.js';
export const BARBARIAN = -1;
export const MAX_REPORTS = 200;

// ---------------- recruitment
/**
 * 1.4.2 (Rajko): when raising troops the player chooses which provinces give the manpower. The troops train at the
 * muster province p (its buildings decide what and how many); the men come from the chosen provinces in proportion
 * to what each can spare (house levies still cap nobles). Returns { pid: men } or null when they cannot cover need.
 */
export function drawPlan(state, k, p, type, need, from = null) {
  const ids = (from && from.length ? from : [p.id]).filter((id) => { const q = state.provinces[id]; return q && q.owner === k.id && q.controller === k.id; });
  const pools = ids.map((id) => [id, recruitPool(state.provinces[id], type)]).filter(([, n]) => n > 0);
  const total = pools.reduce((a, [, n]) => a + n, 0);
  if (total < need) return null;
  const plan = {}; let left = need;
  pools.forEach(([id, n], i) => { const take = i === pools.length - 1 ? left : Math.min(n, left, Math.round(need * n / total)); if (take > 0) { plan[id] = take; left -= take; } });
  for (const [id, n] of pools) { if (left <= 0) break; const more = Math.min(left, n - (plan[id] || 0)); if (more > 0) { plan[id] = (plan[id] || 0) + more; left -= more; } }
  return left > 0 ? null : plan;
}
export const drawPool = (state, k, p, type, from = null) => (from && from.length ? from : [p.id]).reduce((a, id) => { const q = state.provinces[id]; return a + (q && q.owner === k.id && q.controller === k.id ? recruitPool(q, type) : 0); }, 0);
export function canRecruit(state, k, p, type, count, from = null) {
  const d = UNITS[type]; if (!d || d.noRecruit) return { ok: false, reason: 'This unit cannot be recruited.' };
  count = Math.floor(count);
  const cg = p.direct && p.id !== k.capital ? CROWN.govs[k.government] : null; // 1.4.2 crown lands: feudal levies cheaper, khan's pastures breed horses
  const crownCut = (cg?.levyCost || 0) + (cg?.lightCavCost && (type === 'light_cavalry' || type === 'light_cav') ? cg.lightCavCost : 0);
  const cost = scaleRes(d.cost, count * Math.max(0.5, 1 + (k.mods.recruitCost || 0) + crownCut) * horseDiscount(state, k, type)); // 1.4 horse trade
  if (cost.gold) cost.gold *= priceLevel(k); // 1.4.5.3: recruits' bounty at the realm's price level
  const r = (reason) => ({ ok: false, reason, cost });
  if (count <= 0) return r('Choose how many to recruit.');
  if (p.owner !== k.id || p.controller !== k.id) return r('You must control this province.');
  for (const b in d.req?.b || {}) if (lvl(p, b) < d.req.b[b]) return r(`Requires ${BUILDINGS[b].name} level ${d.req.b[b]} in this province.`);
  for (const t in d.req?.t || {}) if ((k.techs[t] || 0) < d.req.t[t]) return r(`Requires technology ${t.replace(/_/g, ' ')} ${d.req.t[t]}.`);
  const bld = trainBuildingOf(type);
  const capacity = trainingCapacity(p, bld);
  const inQueue = p.recruitQueue.filter((q) => trainBuildingOf(q.type) === bld).reduce((s, q) => s + q.count, 0);
  if (inQueue + count > capacity) return r(`${BUILDINGS[bld].name} can train ${capacity} at once (${capacity - inQueue} free).`);
  if (d.holy) { // 1.2 Holy Order: piety cost and 80 knights per Temple level in the realm
    const cap = holyKnightCap(state, k), used = holyKnightsOf(state, k);
    if (used + count > cap) return r(`Your Temples support ${cap} Holy Order Knights (80 per Temple level); ${Math.max(0, cap - used)} free.`);
    const rc = retinueCap(state, k), ru = retinueUsed(state, k); // 1.4 Retinue cap shared with warbands
    if (ru + count > rc) return r(`Retinue cap: ${Math.max(0, rc - ru)} of ${rc} free (Holy Order Knights and warbands share 40% of the army cap, +5% per Palace level).`);
    if ((k.piety || 0) < d.pietyCost * count) return r(`Needs ${d.pietyCost * count} piety (you have ${Math.floor(k.piety || 0)}).`);
  }
  if (d.gunpowder) {
    const cap = gunpowderCap(state, k), used = gunpowderUsed(state, k);
    if (used + gunpowderSlots(type, count) > cap) return r(`Your Arsenals support ${cap} gunpowder troops (2 cannon count as 300); ${Math.max(0, cap - used)} free.`);
  }
  const popNeed = count * d.pop;
  const pool = drawPool(state, k, p, type, from);
  if (popNeed > pool) return r(isNobleUnit(type) ? `Recruited only from the nobility: ${pool} nobles available in the chosen provinces (needs ${popNeed}).` : `Not enough peasants (needs ${popNeed}, ${pool} available after keeping ${STRATA.keepPeasants} villagers).`);
  if (k.res.gold < 0) return r('The treasury is in debt: recruitment is suspended.');
  if (p.happiness < 10 && p.unrest > 50) return r('The province is in open rebellion.');
  if (!hasRes(k.res, cost)) return r('Not enough resources.');
  const plan = drawPlan(state, k, p, type, popNeed, from); if (!plan) return r('The chosen provinces cannot spare enough men.');
  return { ok: true, cost, days: trainDays(state, k, p, type), popNeed, plan };
}
/** 1.2 Holy Order Knights: 80 per Temple level across the realm; count includes armies, garrisons and training queues. */
export function holyKnightCap(state, k) { let n = 0; for (const pid of k.provinces) n += lvl(state.provinces[pid], 'temple'); return n * 80; }
export function holyKnightsOf(state, k) {
  let n = 0;
  for (const id in state.armies) { const a = state.armies[id]; if (a.owner === k.id) n += a.units.holy_knight || 0; }
  for (const pid of k.provinces) { const p = state.provinces[pid]; n += p.garrison.holy_knight || 0; for (const q of p.recruitQueue) if (q.type === 'holy_knight') n += q.count; }
  return n;
}
/** Gunpowder troop slots supported by all Arsenals of the realm (1.1). */
export function gunpowderCap(state, k) { let n = 0; for (const pid of k.provinces) n += lvl(state.provinces[pid], 'arsenal'); return n * ARSENAL.slotsPerLevel; }
export function gunpowderUsed(state, k) {
  let n = 0;
  for (const id in state.armies) { const a = state.armies[id]; if (a.owner === k.id) for (const t in a.units) n += gunpowderSlots(t, a.units[t]); }
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    const paid = paidGarrison(k, p);
    for (const t in paid) n += gunpowderSlots(t, paid[t]);
    for (const q of p.recruitQueue) n += gunpowderSlots(q.type, q.count);
  }
  return n;
}
/** Best Arsenal level in the realm: -3% gunpowder upkeep per level, max -30%. */
export function arsenalUpkeepCut(state, k) {
  let L = 0;
  for (const pid of k.provinces) L = Math.max(L, lvl(state.provinces[pid], 'arsenal'));
  return Math.min(ARSENAL.upkeepCutMax, L * ARSENAL.upkeepCut);
}
export function trainingCapacity(p, bld) { const L = effLvl(p, bld); return L ? Math.round(100 * L * (1 + L * 0.1)) : 0; }
export function trainDays(state, k, p, type) {
  const d = UNITS[type]; const L = effLvl(p, trainBuildingOf(type));
  return Math.max(1, Math.round(d.days * (1 - L * 0.02) * (1 - lvl(p, 'training_grounds') * 0.05) * Math.max(0.4, 1 + (k.mods.trainTime || 0))));
}
export function recruit(state, k, p, type, count, dest = 'army', from = null) {
  const c = canRecruit(state, k, p, type, count, from); if (!c.ok) return c;
  payRes(k.res, c.cost);
  if (UNITS[type].pietyCost) k.piety -= UNITS[type].pietyCost * Math.floor(count);
  for (const [id, n] of Object.entries(c.plan)) { // men leave their home provinces; drafting hurts happiness there
    const q = state.provinces[id]; q.pop -= n; if (isNobleUnit(type)) q.nobles = nobles(q) - n;
    q.happiness = Math.max(0, q.happiness - Math.min(5, n / Math.max(1, q.pop) * 100 * 0.3));
  }
  p.recruitQueue.push({ type, count: Math.floor(count), left: c.days, days: c.days, dest, cost: c.cost, pop: c.popNeed, from: c.plan });
  return c;
}
export function cancelRecruit(state, k, p, i) {
  const q = p.recruitQueue[i]; if (!q) return { ok: false };
  addRes(k.res, q.cost, 0.75); if (UNITS[q.type].pietyCost) k.piety = (k.piety || 0) + UNITS[q.type].pietyCost * q.count * 0.75; for (const [id, n] of Object.entries(q.from || { [p.id]: q.pop })) { const o = state.provinces[id]; if (!o) continue; o.pop += n; if (isNobleUnit(q.type)) o.nobles = nobles(o) + n; } p.recruitQueue.splice(i, 1); return { ok: true };
}
export function recruitmentTick(state, k) {
  for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (!p.recruitQueue.length || p.controller !== k.id) continue;
    // each class trains in parallel; within a class sequentially
    const seen = new Set();
    for (const q of p.recruitQueue.slice()) {
      const cls = UNITS[q.type].cls; if (seen.has(cls)) continue; seen.add(cls);
      q.left--;
      if (q.left <= 0) {
        p.recruitQueue.splice(p.recruitQueue.indexOf(q), 1);
        if (q.dest === 'garrison') p.garrison[q.type] = (p.garrison[q.type] || 0) + q.count;
        else {
          const cap = armyCaps(state, k);
          let a = Object.values(state.armies).find((x) => x.owner === k.id && x.loc === p.id && !x.path.length && !x.task && !x.siegeOf && unitCount(x.units) < cap.size);
          if (!a && fieldArmiesOf(state, k.id).length < cap.count) a = createArmy(state, k, p.id, {});
          const fit = a ? Math.min(q.count, cap.size - unitCount(a.units)) : 0;
          if (fit > 0) {
            a.units[q.type] = (a.units[q.type] || 0) + fit;
            a.morale = Math.min(a.morale, 100) + lvl(p, 'training_grounds') * 2 * fit / Math.max(1, unitCount(a.units));
          }
          if (q.count > fit) p.garrison[q.type] = (p.garrison[q.type] || 0) + q.count - fit; // no room in the field armies: they man the walls
        }
      }
    }
  }
}

// ---------------- army management
/** 1.1 army caps: men per field army (Palace) and number of field armies (War Academy). Garrisons are separate. */
export const ARMY_CAPS = { baseSize: 5000, perPalace: 1000, baseCount: 2, academyPer: 2 }; // academy max 15 -> 10 (11 capital): one army per 2 levels
export function armyCaps(state, k) {
  const cap = state.provinces[k.capital]; const pal = cap?.buildings?.palace || 0, aca = cap?.buildings?.academy || 0;
  return { size: ARMY_CAPS.baseSize + ARMY_CAPS.perPalace * pal, count: ARMY_CAPS.baseCount + Math.floor(aca / ARMY_CAPS.academyPer) };
}
export function createArmy(state, k, loc, units, name) {
  const a = { id: state.nextId++, owner: k.id, name: name || `${ordinal(k.armyCounter++)} Army`, units: { ...units }, loc, path: [], progress: 0, general: null, morale: 100 + (k.mods.morale || 0), formation: 'balanced', stance: 'defend', task: null, supply: 1, home: loc, created: state.day };
  state.armies[a.id] = a; return a;
}
const ordinal = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
/** 1.4: the Federation Army is outside its president's own army caps. */
export function fieldArmiesOf(state, kid) { return Object.values(state.armies).filter((a) => a.owner === kid && !a.fed && a.warband == null); }
export function armiesOf(state, kid) { return Object.values(state.armies).filter((a) => a.owner === kid); }
export function armiesAt(state, pid) { return Object.values(state.armies).filter((a) => a.loc === pid && a.embarked == null); }
export function mergeArmies(state, into, from) {
  if (into.owner !== from.owner || into.loc !== from.loc || into === from) return { ok: false, reason: 'Armies must be in the same province.' };
  const n1 = unitCount(into.units), n2 = unitCount(from.units);
  if (into.owner >= 0) {
    const cap = armyCaps(state, state.kingdoms[into.owner]);
    if (n1 + n2 > cap.size) return { ok: false, reason: `An army can hold at most ${cap.size} men (Palace raises this).` };
  }
  for (const t in from.units) into.units[t] = (into.units[t] || 0) + from.units[t];
  into.morale = (into.morale * n1 + from.morale * n2) / Math.max(1, n1 + n2);
  if (!into.general && from.general) { into.general = from.general; setGeneralPost(state, from.general, into.id); }
  else if (from.general) releaseGeneral(state, from);
  delete state.armies[from.id];
  return { ok: true };
}
export function splitArmy(state, a, units, name) {
  for (const t in units) if ((a.units[t] || 0) < units[t]) return { ok: false, reason: 'Not enough troops.' };
  if (unitCount(units) <= 0) return { ok: false, reason: 'Select troops to split off.' };
  const k = state.kingdoms[a.owner];
  // check the field-army cap before moving any troops (1.1 integration fix: a refused split used to lose the men)
  if (k && fieldArmiesOf(state, k.id).length >= armyCaps(state, k).count) return { ok: false, reason: `You can field at most ${armyCaps(state, k).count} armies (War Academy raises this).` };
  for (const t in units) a.units[t] -= units[t];
  const b = createArmy(state, k, a.loc, units, name);
  b.morale = a.morale; b.supply = a.supply;
  if (unitCount(a.units) === 0) disband(state, a);
  return { ok: true, army: b };
}
export function disband(state, a, toPop = true) {
  if (toPop) {
    const p = state.provinces[a.loc];
    if (p.owner === a.owner) for (const t in a.units) {
      const back = a.units[t] * UNITS[t].pop;
      p.pop += back;
      if (isNobleUnit(t)) p.nobles = nobles(p) + back;
    }
  }
  releaseGeneral(state, a);
  delete state.armies[a.id];
}
/** 1.4.2: send part of an army home (men return to the province's population, as with disband). */
export function dismissUnits(state, a, units) {
  for (const t in units) if ((a.units[t] || 0) < units[t]) return { ok: false, reason: 'Not enough troops.' };
  const p = state.provinces[a.loc];
  for (const t in units) {
    if (!units[t]) continue;
    a.units[t] -= units[t];
    if (p.owner === a.owner) { const back = units[t] * UNITS[t].pop; p.pop += back; if (isNobleUnit(t)) p.nobles = nobles(p) + back; }
  }
  if (unitCount(a.units) === 0) disband(state, a, false);
  return { ok: true };
}
export function toGarrison(state, a, units) {
  const p = state.provinces[a.loc];
  if (p.owner !== a.owner || p.controller !== a.owner) return { ok: false, reason: 'Can only garrison your own controlled province.' };
  const cap = fortressStats(lvl(p, 'fortress')).garrisonCap;
  let n = unitCount(units); const room = cap - garrisonSize(p);
  if (n > room) return { ok: false, reason: `The fortress has room for ${room} more men.` };
  for (const t in units) { if ((a.units[t] || 0) < units[t]) return { ok: false, reason: 'Not enough troops.' }; }
  for (const t in units) { a.units[t] -= units[t]; p.garrison[t] = (p.garrison[t] || 0) + units[t]; }
  if (unitCount(a.units) === 0) { releaseGeneral(state, a); delete state.armies[a.id]; }
  return { ok: true };
}
export function fromGarrison(state, k, p, units) {
  for (const t in units) if ((p.garrison[t] || 0) < units[t]) return { ok: false, reason: 'Not enough troops in the garrison.' };
  if (p.siege) return { ok: false, reason: 'The garrison cannot leave during a siege.' };
  const cap = armyCaps(state, k);
  let a = Object.values(state.armies).find((x) => x.owner === k.id && x.loc === p.id && !x.path.length);
  if (!a && fieldArmiesOf(state, k.id).length >= cap.count) return { ok: false, reason: `You can field at most ${cap.count} armies (War Academy raises this).` };
  if (a && unitCount(a.units) + unitCount(units) > cap.size) return { ok: false, reason: `An army can hold at most ${cap.size} men (Palace raises this).` };
  if (!a) a = createArmy(state, k, p.id, {});
  for (const t in units) { p.garrison[t] -= units[t]; a.units[t] = (a.units[t] || 0) + units[t]; }
  return { ok: true, army: a };
}
export function setGeneralPost(state, cid, armyId) { const c = state.chars[cid]; if (c) c.post = { type: 'general', army: armyId }; }
export function assignGeneral(state, a, cid) {
  const c = state.chars[cid];
  if (!c || !c.alive || c.kingdomId !== a.owner) return { ok: false, reason: 'Invalid character.' };
  if (c.post && c.post.type !== 'ruler') return { ok: false, reason: `${c.name} already holds a post.` };
  if (!mayCommand(state, c, state.kingdoms[a.owner])) return { ok: false, reason: `By law, women of ${state.kingdoms[a.owner]?.name || 'this realm'} may not command armies.` };
  releaseGeneral(state, a);
  a.general = cid; if (c.post?.type !== 'ruler') c.post = { type: 'general', army: a.id };
  return { ok: true };
}
export function releaseGeneral(state, a) {
  if (a.general == null) return; const c = state.chars[a.general]; if (c && c.post?.type === 'general') c.post = null; a.general = null;
}
export const armySpeed = (state, a) => {
  let s = Infinity; for (const t in a.units) if (a.units[t] > 0) s = Math.min(s, UNITS[t].speed);
  if (s === Infinity) s = 3;
  const k = state.kingdoms[a.owner];
  return s * (1 + (k?.mods.speed || 0)) * (0.6 + 0.4 * a.supply) * moveSeason(state, state.provinces[a.loc]); // 1.1 seasons: snow, thaw, mud
};

// ---------------- pathfinding
export function canEnter(state, kid, p) {
  if (kid === BARBARIAN) return true;
  if (p.owner === null) return true; // independents, wild land, barbarian camps
  if (p.owner === kid || p.controller === kid) return true;
  if (isAtWar(state, kid, p.owner)) return true;
  if (alliesOf(state, kid).includes(p.owner)) return true;
  if (findTreaty(state, 'military_access', kid, p.owner)) return true;
  if (overlordOf(state, kid) === p.owner || overlordOf(state, p.owner) === kid) return true;
  return false;
}
/** Single-source search: returns Int32Array of path lengths (in provinces) from `from` to every reachable province, -1 if unreachable.
 *  Same costs and access rules as findPath, so hops[to] === findPath(...).length. Cached per (kingdom, origin, day). */
const hopCache = new WeakMap();
export function pathHops(state, kid, from) {
  let c = hopCache.get(state); if (!c || c.day !== state.day) { c = { day: state.day, m: new Map() }; hopCache.set(state, c); }
  const key = kid * 100000 + from; const hit = c.m.get(key); if (hit) return hit;
  const P = state.provinces, N = P.length;
  const dist = new Float64Array(N).fill(Infinity), hops = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  dist[from] = 0; hops[from] = 0;
  const acc = new Map();
  const enter = (q) => {
    if (q.owner === null || q.owner === kid || q.controller === kid || kid === BARBARIAN) return true;
    let v = acc.get(q.owner);
    if (v === undefined) {
      v = canEnter(state, kid, q);
      acc.set(q.owner, v);
    }
    return v;
  };
  const heap = [[0, from]];
  const push = (d, i) => {
    heap.push([d, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const pp = (k - 1) >> 1;
      if (heap[pp][0] <= heap[k][0]) break;
      [heap[pp], heap[k]] = [heap[k], heap[pp]];
      k = pp;
    }
  };
  const pop = () => {
    const t = heap[0], l = heap.pop();
    if (heap.length) {
      heap[0] = l;
      let k = 0;
      for (;;) {
        const a = 2 * k + 1, b = a + 1;
        let m = k;
        if (a < heap.length && heap[a][0] < heap[m][0]) m = a;
        if (b < heap.length && heap[b][0] < heap[m][0]) m = b;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return t;
  };
  while (heap.length) {
    const [d, i] = pop(); if (done[i]) continue; done[i] = 1;
    for (const n of P[i].neighbors) {
      if (n.sea) continue; // 1.1: crossing water needs a fleet
      const q = P[n.id]; if (!enter(q)) continue;
      const cost = n.cost * (1 - Math.min(0.5, lvl(q, 'roads') * 0.08));
      if (d + cost < dist[n.id]) { dist[n.id] = d + cost; hops[n.id] = hops[i] + 1; push(d + cost, n.id); }
    }
  }
  c.m.set(key, hops);
  return hops;
}
export function findPath(state, kid, from, to, opts = {}) {
  if (from === to) return [];
  const P = state.provinces, N = P.length;
  const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  dist[from] = 0;
  // simple binary heap
  const heap = [[0, from]];
  const push = (d, i) => {
    heap.push([d, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const pp = (k - 1) >> 1;
      if (heap[pp][0] <= heap[k][0]) break;
      [heap[pp], heap[k]] = [heap[k], heap[pp]];
      k = pp;
    }
  };
  const pop = () => {
    const t = heap[0], l = heap.pop();
    if (heap.length) {
      heap[0] = l;
      let k = 0;
      for (;;) {
        const a = 2 * k + 1, b = a + 1;
        let m = k;
        if (a < heap.length && heap[a][0] < heap[m][0]) m = a;
        if (b < heap.length && heap[b][0] < heap[m][0]) m = b;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return t;
  };
  // access depends only on (owner, controller); memoise per owner for this search
  const acc = new Map();
  const enter = (q) => {
    if (q.owner === null || q.owner === kid || q.controller === kid || kid === BARBARIAN) return true;
    let v = acc.get(q.owner);
    if (v === undefined) {
      v = canEnter(state, kid, q);
      acc.set(q.owner, v);
    }
    return v;
  };
  while (heap.length) {
    const [d, i] = pop(); if (done[i]) continue; done[i] = 1; if (i === to) break;
    for (const n of P[i].neighbors) {
      if (n.sea && !opts.sea) continue; // 1.1: armies cross water only aboard a fleet (colonists may sail)
      const q = P[n.id];
      if (n.id !== to && !enter(q)) continue;
      if (n.id === to && !opts.ignoreAccess && !enter(q)) continue;
      const cost = n.cost * (1 - Math.min(0.5, lvl(q, 'roads') * 0.08)) + (opts.avoid && opts.avoid(q) ? 50 : 0);
      if (d + cost < dist[n.id]) { dist[n.id] = d + cost; prev[n.id] = i; push(d + cost, n.id); }
    }
  }
  if (dist[to] === Infinity) return null;
  const path = []; for (let c = to; c !== from; c = prev[c]) path.unshift(c);
  return path;
}
export function edgeCost(state, a, b) {
  const n = state.provinces[a].neighbors.find((x) => x.id === b); if (!n) return 99;
  return n.cost * (1 - Math.min(0.5, lvl(state.provinces[b], 'roads') * 0.08));
}
export function orderMove(state, a, to, task = null) {
  if (a.embarked != null) return { ok: false, reason: 'The army is aboard a fleet. Sail to a coast and land it first.' };
  if (a.loc === to) { a.path = []; a.task = task; return { ok: true, days: 0 }; }
  const path = findPath(state, a.owner, a.loc, to);
  if (!path) return { ok: false, reason: 'No route: borders closed (need war, alliance or military access), or the target is across water and needs a fleet.' };
  if (a.siegeOf != null) endSiegeFor(state, a);
  a.path = path; a.progress = 0; a.task = task;
  return { ok: true, days: estimateDays(state, a) };
}
export function estimateDays(state, a) {
  let c = 0, prev = a.loc; for (const p of a.path) { c += edgeCost(state, prev, p); prev = p; }
  return Math.ceil(Math.max(0, c - a.progress) / Math.max(0.5, armySpeed(state, a)));
}

// ---------------- hostility
export function hostile(state, kidA, kidB) {
  if (kidA === kidB) return false;
  if (kidA === BARBARIAN || kidB === BARBARIAN) return true;
  return isAtWar(state, kidA, kidB);
}
/** May kingdom kid attack this province's holder right now? */
export function canAttackProvince(state, kid, p) {
  if (p.type === 'barbarian') return kid !== BARBARIAN;
  if (p.owner === null) return p.type === 'independent';
  if (p.controller !== p.owner && p.controller === kid) return false;
  return kid === BARBARIAN || isAtWar(state, kid, p.controller ?? p.owner);
}

// ---------------- daily military tick
export function militaryTick(state, rng) {
  for (const id in state.armies) {
    const a = state.armies[id]; if (!a) continue;
    if (unitCount(a.units) <= 0) { releaseGeneral(state, a); delete state.armies[id]; continue; }
    if (a.embarked != null) { if (!state.fleets?.[a.embarked]) a.embarked = null; else continue; } // aboard ship
    supplyTick(state, a);
    if (a.path.length && a.siegeOf == null) {
      a.progress += armySpeed(state, a);
      while (a.path.length && a.progress >= edgeCost(state, a.loc, a.path[0])) {
        a.progress -= edgeCost(state, a.loc, a.path[0]);
        const next = a.path[0];
        // re-check access (treaties change during marches)
        if (!canEnter(state, a.owner, state.provinces[next])) { a.path = []; a.progress = 0; break; }
        // 1.4: remember a river crossing (defenders get +15% against an army fresh across a river)
        a.crossedRiver = state.provinces[a.loc].neighbors.find((x) => x.id === next)?.river ? state.day : null;
        a.loc = next; a.path.shift();
        if (arrive(state, a, rng)) break; // battle or stop
      }
      if (!a.path.length) a.progress = 0;
    }
  }
  // stationary interactions: hostile armies sharing a province fight; armies besiege/occupy/pillage
  const byLoc = new Map();
  for (const id in state.armies) { const a = state.armies[id]; if (a.embarked != null) continue; if (!byLoc.has(a.loc)) byLoc.set(a.loc, []); byLoc.get(a.loc).push(a); }
  for (const [pid, list] of byLoc) {
    if (list.length > 1) fieldBattles(state, pid, list, rng);
  }
  for (const id in state.armies) {
    const a = state.armies[id]; if (!a || a.path.length || a.embarked != null) continue;
    const p = state.provinces[a.loc];
    if (a.task?.type === 'pillage' && canAttackProvince(state, a.owner, p) && p.owner !== null) pillage(state, a, p, rng);
    else if (canAttackProvince(state, a.owner, p) && (a.stance === 'attack' || a.task) ) siegeOrOccupy(state, a, p, rng);
  }
  sieges(state, rng);
}
function arrive(state, a, rng) {
  const p = state.provinces[a.loc];
  const enemies = armiesAt(state, p.id).filter((b) => b !== a && hostile(state, a.owner, b.owner));
  if (enemies.length) { fieldBattles(state, p.id, armiesAt(state, p.id), rng); return true; }
  if (p.type === 'barbarian' && a.owner !== BARBARIAN && p.camp) { attackCamp(state, a, p, rng); return true; }
  // armies on an attack task stop to besiege when they reach a hostile fortress in the path
  return false;
}
/** 1.3 Warehouse: armies in or next to an own province with a Warehouse lose supply more slowly. */
function warehouseSupply(state, owner, p) {
  let L = p.owner === owner ? lvl(p, 'warehouse') : 0;
  for (const n of p.neighbors) { const q = state.provinces[n.id]; if (q.owner === owner) L = Math.max(L, lvl(q, 'warehouse')); }
  return 1 - Math.min(ROLES.warehouseSupplyMax, L * ROLES.warehouseSupply);
}
function supplyTick(state, a) {
  const p = state.provinces[a.loc];
  const friendly = p.owner === a.owner || (a.owner !== BARBARIAN && p.owner !== null && alliesOf(state, a.owner).includes(p.owner));
  const k = state.kingdoms[a.owner];
  const n = unitCount(a.units);
  // supply capacity of a province: its farms and population can feed some troops ("foraging")
  const forage = (p.pop / 8 + effLvl(p, 'farm') * 120) * (1 + (k?.mods.supply || 0)) * (1 - p.devastation);
  if (friendly) a.supply = Math.min(1, a.supply + 0.05);
  else if (n > forage) a.supply = Math.max(0, a.supply - 0.01 * Math.min(3, n / Math.max(1, forage)) * warehouseSupply(state, a.owner, p));
  else a.supply = Math.min(1, a.supply + 0.01);
  if (k && k.res.food <= 0) a.supply = Math.max(0, a.supply - 0.02);
  if (!friendly) a.supply = Math.max(0, a.supply - winterAttrition(state, p, k)); // 1.1 seasons: winter campaigning in hostile land
  if (a.supply < 0.4) { // attrition
    const loss = (0.4 - a.supply) * 0.01;
    for (const t in a.units) a.units[t] = Math.floor(a.units[t] * (1 - loss));
    a.morale = Math.max(10, a.morale - 0.5);
  } else a.morale = Math.min(100 + (k?.mods.morale || 0) + (a.general ? generalEffects(state.chars[a.general]).morale : 0), a.morale + 1);
}

// ---------------- battles
function sideMods(state, kid) { return kid === BARBARIAN ? { infAtt: 0.05, cavAtt: 0.1 } : state.kingdoms[kid].mods; }
function bestGeneral(state, armies) {
  let best = null;
  for (const a of armies) {
    const c = a.general != null ? state.chars[a.general] : null;
    if (c && c.alive && (!best || c.skills.martial > best.skills.martial)) best = c;
  }
  return best;
}
function sumUnits(armies) { const u = {}; for (const a of armies) for (const t in a.units) u[t] = (u[t] || 0) + a.units[t]; return u; }
function avgMorale(armies) { let n = 0, m = 0; for (const a of armies) { const c = unitCount(a.units); n += c; m += a.morale * c; } return n ? m / n : 100; }
function distributeSurvivors(armies, start, survivors) {
  for (const a of armies) for (const t in a.units) {
    const tot = start[t] || 0; if (!tot) continue;
    a.units[t] = Math.floor(a.units[t] * (survivors[t] || 0) / tot);
  }
}
/** Resolve all hostile pairings in a province. Defender = side controlling the province (or the stationary one). */
function fieldBattles(state, pid, list, rng) {
  const p = state.provinces[pid];
  for (let guard = 0; guard < 4; guard++) {
    const alive = list.filter((a) => state.armies[a.id] && a.loc === pid && unitCount(a.units) > 0); // retreated armies have left
    // find a hostile pair
    let A = null, B = null;
    outer: for (const x of alive) for (const y of alive) if (x !== y && hostile(state, x.owner, y.owner)) { A = x; B = y; break outer; }
    if (!A) return;
    // sides: group everyone allied with A vs everyone allied with B
    const sideA = alive.filter((x) => !hostile(state, x.owner, A.owner) && hostile(state, x.owner, B.owner));
    const sideB = alive.filter((x) => !hostile(state, x.owner, B.owner) && hostile(state, x.owner, A.owner));
    // defender is the side whose kingdom controls the province, else the one that was there first (no path)
    const bIsDef = sideB.some((x) => x.owner === p.controller) || (!sideA.some((x) => x.owner === p.controller) && sideB.some((x) => !x.path.length));
    const [att, def] = bIsDef ? [sideA, sideB] : [sideB, sideA];
    if (!battle(state, p, att, def, rng)) return; // waiting for the player's choice
  }
}
export function battle(state, p, att, def, rng, opts = {}) {
  const aK = att[0].owner, dK = def.length ? def[0].owner : (opts.defOwner ?? p.controller);
  // 1.1: battles involving the player pause the game and ask "Auto-resolve or Manual" (browser only)
  if (state.manualBattles && !opts.result && !opts.auto && state.playerId != null && (aK === state.playerId || dK === state.playerId || att.some((a) => a.owner === state.playerId) || def.some((a) => a.owner === state.playerId))) {
    if (!state.pendingBattle) state.pendingBattle = { pid: p.id, att: att.map((a) => a.id), def: def.map((a) => a.id), kind: opts.fort ? 'siege' : 'field', defOwner: opts.defOwner ?? null, day: state.day };
    return null;
  }
  for (const a of [...att, ...def]) if (a.bloodied) { a.morale = Math.min(130, (a.morale ?? 100) + 5); a.bloodied = false; } // executed prisoners last time
  const au = sumUnits(att), du = opts.garrison ? { ...sumUnits(def), ...addUnits(sumUnits(def), opts.garrison) } : sumUnits(def);
  const res = opts.result || resolveBattle(
    { units: au, mods: sideMods(state, aK), formation: att[0].formation, general: bestGeneral(state, att), morale: avgMorale(att) },
    { units: du, mods: dK != null && dK >= 0 ? state.kingdoms[dK].mods : sideMods(state, BARBARIAN), formation: def[0]?.formation || 'balanced', general: bestGeneral(state, def), morale: def.length ? avgMorale(def) : 100 },
    { terrain: p.terrain, river: att.some((a) => a.crossedRiver != null && state.day - a.crossedRiver <= 2), pass: p.pass, fort: opts.fort, assault: !!opts.fort }, rng);
  distributeSurvivors(att, au, res.attacker.survivors);
  if (opts.garrison) {
    // garrison takes its proportional share of defender survivors
    const field = sumUnits(def);
    for (const t in opts.garrison) { const tot = du[t] || 0; const surv = res.defender.survivors[t] || 0; opts.garrison[t] = tot ? Math.floor(opts.garrison[t] * surv / tot) : 0; }
    for (const a of def) for (const t in a.units) { const tot = du[t] || 0; a.units[t] = tot ? Math.floor(a.units[t] * (res.defender.survivors[t] || 0) / tot) : 0; }
    void field;
  } else distributeSurvivors(def, du, res.defender.survivors);
  const winners = res.winner === 'attacker' ? att : def, losers = res.winner === 'attacker' ? def : att;
  for (const a of att) a.morale = Math.max(10, res.attacker.morale * 0.8 + 10);
  for (const a of def) a.morale = Math.max(10, res.defender.morale * 0.8 + 10);
  // losers retreat to the nearest friendly province
  for (const l of losers) if (state.armies[l.id] && unitCount(l.units) > 0) retreat(state, l);
  // a general slain in battle (the army broke because of it)
  if (res.generalSlain) {
    const side = res.generalSlain === 'attacker' ? att : def; const gc = bestGeneral(state, side);
    if (gc?.alive) { killInBattle(state, gc, p); for (const a of side) if (a.general === gc.id) a.general = null; }
  }
  // generals: experience and peril
  for (const g of [...att, ...def]) if (g.general != null) {
    const c = state.chars[g.general]; if (!c?.alive) continue;
    const before = charLevel(c.xp.gen);
    c.xp.gen += winners.includes(g) ? 120 : 50;
    if (charLevel(c.xp.gen) > before) c.skills.martial = Math.min(25, c.skills.martial + 1);
    if (losers.includes(g) && rng.chance(c.post?.type === 'ruler' ? 0.02 : 0.05)) { killInBattle(state, c, p); g.general = null; }
  }
  // 1.1 prisoners of war (auto-resolve and manual alike)
  const pr = takePrisoners(state, res, att, def, aK, dK, rng);
  if (pr) {
    pr.army = winners.find((a) => state.armies[a.id] && a.owner === pr.by)?.id ?? null;
    if (res.generalCaptured != null) pr.general = res.generalCaptured;
    pr.place = p.name; pr.day = state.day;
    const W = state.kingdoms[pr.by];
    if (W.isPlayer && state.manualBattles && !W.autoManage) {
      if (state.pendingPrisoners) resolvePrisoners(state, state.pendingPrisoners, { soldiers: 'release', general: 'ransom' }, rng); // an older decision left open
      state.pendingPrisoners = pr;
    } else resolvePrisoners(state, pr, W.isPlayer ? { soldiers: 'release', general: 'ransom' } : prisonerChoice(state, W, pr), rng);
  }
  const lossA = unitCount(res.attacker.losses), lossD = unitCount(res.defender.losses);
  addCasualtyExhaustion(state, aK, lossA); if (dK != null) addCasualtyExhaustion(state, dK, lossD);
  const rep = report(state, p, res, aK, dK, opts.fort ? 'assault' : 'field');
  // war points: 1 per ~4000 strength destroyed + bonus for winning
  for (const w of state.wars) {
    if (!w.active) continue; const sa = sideOf(w, aK), sd = sideOf(w, dK); if (!sa || !sd || sa === sd) continue;
    const valA = strength(res.attacker.losses, {}), valD = strength(res.defender.losses, {});
    w.points[sa] += valD / 4000 + (res.winner === 'attacker' ? 1 : 0); w.points[sd] += valA / 4000 + (res.winner === 'defender' ? 1 : 0);
    w.casualties[sa] += lossA; w.casualties[sd] += lossD; w.battles.push(rep.id); if (w.battles.length > 60) w.battles.shift();
  }
  if (aK >= 0) state.kingdoms[aK][res.winner === 'attacker' ? 'battlesWon' : 'battlesLost']++;
  if (dK != null && dK >= 0) state.kingdoms[dK][res.winner === 'defender' ? 'battlesWon' : 'battlesLost']++;
  res.reportId = rep.id;
  return res;
}
const addUnits = (a, b) => { const o = { ...a }; for (const t in b) o[t] = (o[t] || 0) + b[t]; return o; };
function killInBattle(state, c, p) {
  c.alive = false; c.died = state.day; c.deathCause = 'battle';
  chronicle(state, 'death', `${c.name} fell in battle at ${p.name}.`, [c.kingdomId], c.post?.type === 'ruler' ? 3 : 2);
  state.deathQueue = state.deathQueue || []; state.deathQueue.push(c.id);
}
export function retreat(state, a) {
  const P = state.provinces;
  let best = null, bd = Infinity;
  for (const n of P[a.loc].neighbors) {
    const q = P[n.id];
    const ok = a.owner === BARBARIAN ? q.type === 'barbarian' || q.owner === null : (q.controller === a.owner || (q.owner !== null && alliesOf(state, a.owner).includes(q.owner)));
    if (ok && !armiesAt(state, q.id).some((b) => hostile(state, a.owner, b.owner)) && n.cost < bd) { bd = n.cost; best = q.id; }
  }
  if (a.siegeOf != null) endSiegeFor(state, a);
  a.task = null;
  if (best !== null) { a.loc = best; a.path = []; a.progress = 0; }
  else if (a.owner !== BARBARIAN) { const home = state.kingdoms[a.owner]?.capital; if (home != null) orderMove(state, a, home); for (const t in a.units) a.units[t] = Math.floor(a.units[t] * 0.85); }
  else { delete state.armies[a.id]; }
}
function report(state, p, res, aK, dK, kind) {
  const name = (k) => (k === BARBARIAN ? 'Barbarians' : k == null ? (p.type === 'independent' ? `Free city of ${p.name}` : 'Locals') : state.kingdoms[k]?.name || '?');
  const rep = { id: state.nextId++, day: state.day, kind, pid: p.id, place: p.name, ...res, attK: aK, defK: dK, attName: name(aK), defName: name(dK) };
  delete rep.log; rep.rounds = res.rounds; rep.roundLog = res.log;
  state.reports.push(rep); if (state.reports.length > MAX_REPORTS) state.reports.shift();
  const lossA = unitCount(res.attacker.losses), lossD = unitCount(res.defender.losses);
  const big = lossA + lossD > 1500;
  const txt = `${kind === 'assault' ? 'Assault on' : 'Battle of'} ${p.name}: ${res.winner === 'attacker' ? rep.attName : rep.defName} won (${rep.attName} lost ${lossA}, ${rep.defName} lost ${lossD}).`;
  chronicle(state, 'battle', txt, [aK, dK].filter((x) => x != null && x >= 0), big ? 3 : 2, { report: rep.id });
  return rep;
}

// ---------------- barbarian camps
function attackCamp(state, a, p, rng) {
  const camp = p.camp; if (!camp) return;
  const fake = [{ owner: BARBARIAN, units: camp.units, formation: 'balanced', general: null, morale: 100, path: [] }];
  const res = battle(state, p, [a], [], rng, { garrison: camp.units, defOwner: BARBARIAN });
  void fake;
  if (res.winner === 'attacker') {
    const k = state.kingdoms[a.owner];
    const loot = { gold: 300 * camp.level + Math.round(camp.loot.gold || 0), food: 200 * camp.level, iron: 80 * camp.level };
    addRes(k.res, loot); k.prestige += camp.level;
    chronicle(state, 'barbarian', `${k.name} destroyed the ${camp.name} at ${p.name} and took ${loot.gold} gold in plunder.`, [k.id], 2);
    scatterTribe(state, p, a.owner); // 1.4: the tribe scatters and rebuilds elsewhere
    p.camp = null; p.type = 'wild';
    state.barbarianDefeats = (state.barbarianDefeats || 0) + 1;
  }
}

// ---------------- siege & occupation
function siegeOrOccupy(state, a, p, rng) {
  if (p.type === 'barbarian') { if (p.camp) attackCamp(state, a, p, rng); return; }
  const fl = lvl(p, 'fortress');
  const gs = garrisonSize(p);
  // a defended fortress (or any garrison) must be besieged
  if (fl > 0 || gs > 0) {
    if (!p.siege) startSiege(state, a, p);
    else if (!p.siege.armies.includes(a.id) && !hostile(state, a.owner, p.siege.by)) p.siege.armies.push(a.id);
    a.siegeOf = p.id;
  } else {
    // undefended: occupy after a few days of presence
    a.occupyDays = (a.occupyDays || 0) + 1;
    if (a.occupyDays >= 3) { capture(state, a, p, rng); a.occupyDays = 0; }
  }
}
function startSiege(state, a, p) {
  const fl = lvl(p, 'fortress'); const k = p.controller !== null ? state.kingdoms[p.controller] : null;
  const fs = fortressStats(fl, k?.mods.fortHp ? k.mods.fortHp / 0.08 : 0, TERRAIN[p.terrain].fortress || 1);
  if (!p.wallHp || p.wallHp > fs.wallHp) p.wallHp = fs.wallHp;
  p.siege = { by: a.owner, armies: [a.id], start: state.day, supplies: 30 + fl * 8 + effLvl(p, 'warehouse') * 4, wallMax: fs.wallHp, towers: fs.towers };
  const defName = p.owner === null ? `the free city of ${p.name}` : p.name;
  chronicle(state, 'siege', `${a.owner === BARBARIAN ? 'Barbarians' : state.kingdoms[a.owner].name} laid siege to ${defName}.`, [a.owner, p.owner].filter((x) => x != null && x >= 0), 2);
}
export function endSiegeFor(state, a) {
  const p = state.provinces[a.siegeOf]; a.siegeOf = null;
  if (p?.siege) { p.siege.armies = p.siege.armies.filter((x) => x !== a.id); if (!p.siege.armies.length) p.siege = null; }
}
function sieges(state, rng) {
  for (const p of state.provinces) {
    const s = p.siege; if (!s) continue;
    const armies = s.armies.map((id) => state.armies[id]).filter((a) => a && a.loc === p.id && unitCount(a.units) > 0);
    if (!armies.length || !canAttackProvince(state, s.by, p)) { p.siege = null; for (const a of armies) a.siegeOf = null; continue; }
    s.armies = armies.map((a) => a.id);
    const days = state.day - s.start;
    // bombardment
    const mods = sideMods(state, s.by);
    const gen = generalEffects(bestGeneral(state, armies));
    let dmg = 0; for (const a of armies) for (const t in a.units) dmg += (UNITS[t].wallDmg || 0) * a.units[t];
    dmg *= (1 + (mods.siegeDmg || 0) + (gen.siegeDmg || 0));
    p.wallHp = Math.max(0, p.wallHp - dmg);
    // towers and sallies harass besiegers
    if (s.towers) for (const a of armies.slice(0, 1)) for (const t in a.units) a.units[t] = Math.max(0, a.units[t] - Math.floor(a.units[t] * Math.min(0.01, s.towers / 40000)));
    // garrison supplies run out
    s.supplies -= 1;
    if (s.supplies < 0) { for (const t in p.garrison) p.garrison[t] = Math.floor(p.garrison[t] * 0.97); p.pop *= 0.998; }
    const gs = garrisonSize(p);
    const attStr = strength(sumUnits(armies), mods), defStr = strength(p.garrison, p.controller != null ? state.kingdoms[p.controller]?.mods || {} : {}) * (1 + 0.2 * lvl(p, 'fortress')) * (p.wallHp > 0 ? 1.8 : 1);
    // surrender when starving and outmatched
    if (s.supplies < 0 && (gs === 0 || rng.chance(0.03 + Math.min(0.2, -s.supplies / 300)))) {
      chronicle(state, 'siege', `The starving garrison of ${p.name} surrendered after ${days} days.`, [s.by, p.owner].filter((x) => x != null && x >= 0), 2);
      p.garrison = {}; capture(state, armies[0], p, rng); continue;
    }
    // assault decision: breached walls, or overwhelming strength (AI and player-auto alike)
    const breached = p.wallHp <= 0;
    const ratio = attStr / Math.max(1, defStr);
    if ((breached && ratio > 1.2) || ratio > 6 || (days > 30 && ratio > 3) || gs === 0) {
      const fl = lvl(p, 'fortress');
      const res = battle(state, p, armies, [], rng, { garrison: p.garrison, fort: { level: fl, wallHp: p.wallHp, wallMax: s.wallMax, towers: s.towers, defBonus: fortressStats(fl).defBonus }, defOwner: p.controller ?? null });
      if (!res) continue; // waiting for the player's choice
      // defending field armies of the owner in the province also fight (handled by fieldBattles earlier)
      if (res.winner === 'attacker' || garrisonSize(p) === 0) { capture(state, armies.find((a) => state.armies[a.id]) || armies[0], p, rng); }
    }
  }
}
/** Capture a province: occupation (enemy kingdom), conquest (independent city), destruction (barbarians pillage) */
export function capture(state, a, p, rng) {
  const by = a.owner;
  for (const id of p.siege?.armies || []) if (state.armies[id]) state.armies[id].siegeOf = null;
  p.siege = null; p.garrison = {};
  const fl = lvl(p, 'fortress');
  if (fl > 0) p.buildings.fortress = Math.max(0, fl - 1);
  p.wallHp = 0;
  if (by === BARBARIAN) { // barbarians sack and leave
    const owner = p.owner;
    p.pop *= 0.85; p.devastation = Math.min(1, p.devastation + 0.4);
    if (owner !== null) {
      const k = state.kingdoms[owner];
      const g = Math.min(k.res.gold * 0.15, 3000);
      k.res.gold -= g;
      chronicle(state, 'barbarian', `Barbarians sacked ${p.name}, carrying off ${Math.round(g)} gold.`, [owner], 2);
    }
    retreat(state, a); return;
  }
  const K = state.kingdoms[by];
  if (p.owner === null && p.type === 'independent') {
    transferProvince(state, p, by, 'conquest');
    p.city = null;
    chronicle(state, 'conquest', `${K.name} conquered the free city of ${p.name}.`, [by], 2);
    K.prestige += 3;
    return;
  }
  if (p.owner === null) { transferProvince(state, p, by, 'conquest'); return; }
  const prevController = p.controller;
  p.controller = by; p.occupiedSince = state.day;
  // an ally of the original owner liberating its own province gives it back
  if (p.owner === by || alliesOf(state, by).includes(p.owner)) { p.controller = p.owner; p.occupiedSince = null; }
  chronicle(state, 'occupation', `${K.name} took ${p.name}${p.owner !== by ? ' from ' + (state.kingdoms[prevController]?.name || 'its defenders') : ''}.`, [by, p.owner], state.kingdoms[p.owner].capital === p.id ? 3 : 2);
  // a kingdom whose every province is occupied is conquered outright: the war leader annexes it
  const owner = state.kingdoms[p.owner];
  if (owner && owner.provinces.every((pid) => state.provinces[pid].controller !== owner.id)) {
    for (const pid of owner.provinces.slice()) transferProvince(state, state.provinces[pid], state.provinces[pid].controller, 'conquest');
  }
}
// ---------------- pillage
export function pillage(state, a, p, rng) {
  if (state.day - p.lastPillage < 60) { a.task = null; return; }
  if (armiesAt(state, p.id).some((b) => hostile(state, a.owner, b.owner))) return;
  const K = a.owner >= 0 ? state.kingdoms[a.owner] : null; const O = state.kingdoms[p.owner];
  const n = unitCount(a.units);
  if (n < p.pop * 0.05) { a.task = null; return; }
  const killed = Math.round(p.pop * Math.min(0.15, 0.05 + n / Math.max(1, p.pop) * 0.2) * (lvl(p, 'fortress') ? 0.6 : 1));
  p.pop -= killed; p.devastation = Math.min(1, p.devastation + 0.3); p.happiness = Math.max(0, p.happiness - 15); p.lastPillage = state.day;
  let carry = 0; for (const t in a.units) carry += UNITS[t].carry * a.units[t];
  const loot = {}; for (const r of ['gold', 'food', 'wood', 'iron']) { const take = Math.min(O.res[r] * 0.08, carry / 4) * (1 - Math.min(ROLES.warehouseLootMax, lvl(p, 'warehouse') * ROLES.warehouseLoot)); /* 1.3 Warehouse */ O.res[r] -= take; loot[r] = Math.round(take); }
  if (K) { addRes(K.res, loot); addHonor(state, K, HONOR.pillage); addIncident(state, O.id, K.id); remember(state, O.id, K.id, 'pillaged'); }
  // damage a random building
  const bs = Object.keys(p.buildings).filter((b) => p.buildings[b] > 0 && b !== 'fortress');
  if (bs.length && rng.chance(0.5)) { const b = rng.pick(bs); p.buildings[b]--; }
  O.warExhaustion = Math.min(100, O.warExhaustion + 2);
  for (const w of state.wars) { if (!w.active) continue; const s = sideOf(w, a.owner); if (s && sideOf(w, O.id) && sideOf(w, O.id) !== s) w.points[s] += killed / 1000; }
  chronicle(state, 'pillage', `${K ? K.name : 'Raiders'} pillaged ${p.name}: ${killed} villagers killed, ${loot.gold || 0} gold taken.`, [a.owner, O.id].filter((x) => x >= 0), 2);
  a.task = null;
}
export { strength, unitCount };

// ---------------- 1.1 player battle choice (Auto-resolve or Manual)
/** Everything the battle prompt and the tactical view need about the pending battle. */
export function pendingBattleInfo(state) {
  const pb = state.pendingBattle; if (!pb) return null;
  const p = state.provinces[pb.pid];
  const att = pb.att.map((id) => state.armies[id]).filter(Boolean), def = pb.def.map((id) => state.armies[id]).filter(Boolean);
  if (!att.length) return null;
  const aK = att[0].owner, dK = def.length ? def[0].owner : (pb.defOwner ?? p.controller);
  const siege = pb.kind === 'siege';
  const fl = lvl(p, 'fortress'), fs = fortressStats(fl);
  const defUnits = siege ? addUnits(sumUnits(def), p.garrison) : sumUnits(def);
  const sideOf = (kid, list) => ({ kid, units: list, mods: sideMods(state, kid), general: bestGeneral(state, kid === aK ? att : def), formation: (kid === aK ? att : def)[0]?.formation || 'balanced' });
  return {
    p, att, def, aK, dK, siege, fortLevel: fl, wallRatio: siege && p.siege ? clamp(p.wallHp / Math.max(1, p.siege.wallMax || fs.wallHp), 0, 1) : 1,
    attacker: { ...sideOf(aK, sumUnits(att)), morale: avgMorale(att) }, defender: { ...sideOf(dK, defUnits), morale: def.length ? avgMorale(def) : 100 },
    playerSide: aK === state.playerId || att.some((a) => a.owner === state.playerId) ? 0 : 1,
  };
}
/** Resolve the pending battle: result = null for auto-resolve, or a tactical battle result (battle/tactical.js toResult). */
export function resolvePendingBattle(state, rng, result = null) {
  const info = pendingBattleInfo(state); const pb = state.pendingBattle; state.pendingBattle = null;
  if (!info) return null;
  const { p, att, def } = info;
  if (info.siege) {
    const fl = lvl(p, 'fortress'), s = p.siege || { wallMax: fortressStats(fl).wallHp, towers: fortressStats(fl).towers };
    if (result?.wallDamage && result.wallTotal) p.wallHp = Math.max(0, p.wallHp - (s.wallMax || 0) * result.wallDamage / result.wallTotal);
    const res = battle(state, p, att, [], rng, { garrison: p.garrison, fort: { level: fl, wallHp: p.wallHp, wallMax: s.wallMax, towers: s.towers, defBonus: fortressStats(fl).defBonus }, defOwner: pb.defOwner, auto: true, result });
    if (res && (res.winner === 'attacker' || garrisonSize(p) === 0)) capture(state, att.find((a) => state.armies[a.id]) || att[0], p, rng);
    return res;
  }
  return battle(state, p, att, def, rng, { auto: true, result });
}
