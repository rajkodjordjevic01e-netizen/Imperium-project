// 1.4.6 Reckoner: daily execution (design section 6.4). Cheap orders that follow the plan: armies defend, march on the
// provinces the war was declared for, retreat from fights the odds rule says they lose, merge, man the walls of hot
// provinces (a garrison over 3% of the people halves the monthly revolt chance: rebellion.js REVOLT), and cross the sea.
// Peace is weighed every 15 days in crowns: the terms on offer against the worth of fighting on (peaceMargin knob).
import { DAYS_PER_YEAR, clamp } from '../core/util.js';
import { lvl, isCapital, garrisonSize } from '../economy/economy.js';
import { armiesOf, mergeArmies, splitArmy, orderMove, pathHops, assignGeneral, toGarrison, armiesAt, hostile, armyCaps, fieldArmiesOf } from '../military/armies.js';
import { strength, unitCount } from '../military/combat.js';
import { fortressStats } from '../data/units.js';
import { REVOLT } from '../territory/rebellion.js';
import { isAtWar, computeWarScore, sideOf, makePeace, evaluatePeace, leaveWar, separatePeace, peaceCost, warsOf } from '../diplomacy/wars.js';
import { vassalsOf, alliesOf } from '../diplomacy/treaties.js';
import { describeTerms } from '../diplomacy/terms.js';
import { clauseValid, clauseCost } from '../diplomacy/peacetable.js';
import { clauseWorth } from './peaceprice.js';
import { PEACE_CLAUSES } from '../data/diplo.js';
import { availableForPost } from '../dynasty/characters.js';
import { fleetsOf, capacity, carried, orderSail, embark, land, canLand, fleetPower, seaPath, navalHostile, shipCount, retreatFleet, assignAdmiral } from '../naval/fleets.js';
import { notify } from '../events/history.js';
import { aiUse } from '../dev/usage.js';
import { provinceYield, upkeepMonth, homeFront, revoltChance, landWorth } from './model.js';
import { odds } from './security.js';
import { decide } from './explain.js';
import { lostLand } from './memory.js';
import { ledger } from './exchequer.js';

const landArmies = (state, kid) => armiesOf(state, kid).filter((a) => a.embarked == null && !a.transport);
const enemyStr = (state, e) => strength(e.units, state.kingdoms[e.owner]?.mods || {});
const enemiesOfK = (state, k) => { const s = new Set(); for (const w of warsOf(state, k.id)) for (const e of (w.att.includes(k.id) ? w.def : w.att)) s.add(e); return [...s]; };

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

/** Every few days: merge idle armies, respect the field-army cap, man the walls, split for a second front at war. */
export function organiseArmies(state, k, mind, ad, rng) {
  const byLoc = new Map();
  for (const a of landArmies(state, k.id)) if (!a.path.length && a.siegeOf == null) { if (!byLoc.has(a.loc)) byLoc.set(a.loc, []); byLoc.get(a.loc).push(a); }
  for (const list of byLoc.values()) if (list.length > 1 && rng.chance(Math.max(0.2, ad.coordination))) {
    list.sort((a, b) => unitCount(b.units) - unitCount(a.units) || a.id - b.id);
    for (const o of list.slice(1)) if (!o.warband) { mergeArmies(state, list[0], o); aiUse(state, k, 'army_merge'); }
  }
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
  if (mind.atWar && ad.coordination > 0) {
    const big = landArmies(state, k.id).filter((a) => !a.path.length && a.siegeOf == null && !a.warband && unitCount(a.units) > 8000).sort((a, b) => unitCount(b.units) - unitCount(a.units) || a.id - b.id)[0];
    if (big && rng.chance(ad.coordination)) { const part = {}; for (const t in big.units) if (t !== 'bodyguard') part[t] = Math.floor(big.units[t] / 3); if (splitArmy(state, big, part).ok) aiUse(state, k, 'army_split'); }
  }
  // at peace, orders left from a war that has ended (attack, siege) no longer bind an army: it is free for garrisons
  if (!mind.atWar) for (const a of landArmies(state, k.id)) if (a.task && ['attack', 'siege', 'raid', 'intercept'].includes(a.task.type) && !a.path.length) a.task = null;
  garrisons(state, k, mind);
  appointCommanders(state, k);
}
/** Walls first where they matter: the capital, the front, and provinces close to revolt (3% of the people). */
function garrisons(state, k, mind) {
  const hot = new Set(mind.hot || []);
  for (const a of landArmies(state, k.id)) {
    if (a.path.length || (a.task && a.task.type !== 'garrison') || a.warband) continue; // an army sent to garrison has arrived: leave the men
    const p = state.provinces[a.loc]; if (p.owner !== k.id || p.controller !== k.id) { if (a.task?.type === 'garrison') a.task = null; continue; }
    if (a.task?.type === 'garrison') a.task = null;
    const cap = fortressStats(lvl(p, 'fortress')).garrisonCap;
    const want = hot.has(p.id) ? Math.min(cap, p.pop * REVOLT.garrisonShare * 1.1) : lvl(p, 'fortress') ? Math.min(cap * (isCapital(state, p) ? 0.6 : 0.35), cap) : 0;
    const need = want - garrisonSize(p);
    if (need > 50 && unitCount(a.units) > need * (hot.has(p.id) ? 1.5 : 3)) {
      const units = {}; let left = need;
      for (const t of ['militia', 'spearman', 'archer', 'crossbowman', 'pikeman', 'swordsman', 'light_cavalry', 'man_at_arms']) { const n = Math.min(a.units[t] || 0, Math.floor(left)); if (n > 0) { units[t] = n; left -= n; } if (left <= 0) break; }
      if (Object.keys(units).length && toGarrison(state, a, units).ok && hot.has(p.id)) aiUse(state, k, 'garrison_hot');
    }
  }
  // send the nearest idle army to a hot province that has no garrison enough (at war too: a rising at home loses more
  // than a few weeks of one army's time; two at most a month)
  if (!hot.size) return;
  let sent = 0;
  for (const pid of hot) {
    if (sent >= 2) break;
    const p = state.provinces[pid]; if (garrisonSize(p) > p.pop * REVOLT.garrisonShare) continue;
    if (armiesAt(state, pid).some((a) => a.owner === k.id)) continue;
    const need = p.pop * REVOLT.garrisonShare * 1.1 - garrisonSize(p);
    const hops = pathHops(state, k.id, pid);
    const a = landArmies(state, k.id).filter((x) => !x.path.length && !x.task && !x.warband && x.siegeOf == null && unitCount(x.units) > need * 1.5).sort((x, y) => (hops[x.loc] ?? 99) - (hops[y.loc] ?? 99) || x.id - y.id)[0];
    if (a && orderMove(state, a, pid, { type: 'garrison', target: pid })?.ok !== false) sent++;
  }
}
/** Raiders or rebels inside our land: intercept with the strongest army that clearly outmatches them. */
export function defendHome(state, k) {
  for (const id in state.armies) {
    const e = state.armies[id]; if (e.owner === k.id) continue;
    const p = state.provinces[e.loc]; if (p.owner !== k.id || !hostile(state, k.id, e.owner)) continue;
    const es = strength(e.units, {});
    const mine = landArmies(state, k.id).filter((a) => !a.path.length || a.task?.type === 'defend' || a.task?.type === 'garrison').sort((a, b) => strength(b.units, k.mods) - strength(a.units, k.mods) || a.id - b.id)[0];
    if (mine && odds(strength(mine.units, k.mods) / Math.max(1, es)) > 0.7 && mine.task?.type !== 'defend') orderMove(state, mine, e.loc, { type: 'defend', target: e.loc });
  }
}
/** An army marching into a fight the odds rule says it loses turns back to the nearest fortress or the capital. */
function retreatIfOutmatched(state, k, mind, a) {
  if (!a.path.length || !a.task) return false;
  const dest = a.task.target; if (dest == null) return false;
  const mine = strength(a.units, k.mods);
  let foe = 0; for (const e of armiesAt(state, dest)) if (hostile(state, k.id, e.owner)) foe += enemyStr(state, e);
  if (!foe) return false;
  const p = odds(mine / foe);
  const need = 0.5 - 0.15 * ((mind.pers?.risk ?? 1) - 1);
  if (p >= need) return false;
  const hops = pathHops(state, k.id, a.loc);
  const safe = k.provinces.filter((pid) => state.provinces[pid].controller === k.id && hops[pid] >= 0).sort((x, y) => (lvl(state.provinces[y], 'fortress') - lvl(state.provinces[x], 'fortress')) || hops[x] - hops[y] || x - y)[0] ?? k.capital;
  if (safe == null || safe === a.loc) { a.path = []; a.task = null; return true; }
  orderMove(state, a, safe, { type: 'retreat', target: safe });
  return true;
}

/** War campaign (every 3 days at war): defend first, then the strongest free armies go for the war's aims. */
export function campaign(state, k, mind, ad, rng) {
  const enemies = enemiesOfK(state, k); if (!enemies.length) return;
  const arms = landArmies(state, k.id).filter((a) => unitCount(a.units) > 0);
  for (const a of arms) { if (a.task?.type === 'retreat' && !a.path.length) a.task = null; retreatIfOutmatched(state, k, mind, a); }
  const threats = Object.values(state.armies).filter((e) => enemies.includes(e.owner) && state.provinces[e.loc].owner === k.id);
  const assigned = new Set();
  for (const e of threats) {
    const es = enemyStr(state, e);
    const hops0 = new Map();
    const hl = (a) => { if (!hops0.has(a.id)) { const h = pathHops(state, k.id, a.loc)[e.loc]; hops0.set(a.id, h < 0 ? 99 : h); } return hops0.get(a.id); };
    const cands = arms.filter((a) => !assigned.has(a.id) && a.task?.type !== 'retreat' && odds(strength(a.units, k.mods) / Math.max(1, es)) > 0.6 && unitCount(a.units) > 200).sort((a, b) => hl(a) - hl(b) || a.id - b.id);
    const a = cands[0]; if (!a) continue;
    assigned.add(a.id);
    if (a.task?.target !== e.loc) orderMove(state, a, e.loc, { type: 'defend', target: e.loc });
  }
  // offence: the provinces the war was declared for, remembered lost land, then any enemy province worth taking
  const aims = new Set(); for (const w of warsOf(state, k.id)) for (const pid of w.aiAim?.[k.id]?.provinces || []) aims.add(pid);
  const lost = new Set(lostLand(state, k).map((p) => p.id));
  const free = arms.filter((a) => !assigned.has(a.id) && a.task?.type !== 'retreat' && !a.task?.type?.startsWith('garrison') && unitCount(a.units) >= 300).sort((a, b) => strength(b.units, k.mods) - strength(a.units, k.mods) || a.id - b.id);
  for (const a of free.slice(0, 1 + Math.round(ad.coordination * 2))) {
    if (a.siegeOf != null) continue;
    if (a.task?.type === 'attack' && a.path.length) continue;
    const myStr = strength(a.units, k.mods, { siege: true });
    const hops = pathHops(state, k.id, a.loc);
    let best = null;
    for (const eid of enemies) {
      const E = state.kingdoms[eid]; if (!E?.alive) continue;
      for (const pid of E.provinces) {
        const p = state.provinces[pid]; if (p.controller === k.id) continue;
        const plen = hops[pid]; if (plen < 0) continue;
        const defStr = strength(p.garrison, E.mods) * (1 + 0.12 * lvl(p, 'fortress')) * 1.5 + armiesAt(state, pid).filter((x) => x.owner === eid).reduce((s, x) => s + strength(x.units, E.mods), 0);
        const p0 = odds(myStr / Math.max(1, defStr)); if (p0 < 0.55) continue;
        const worth = (p.stats ? provinceYield(state, k, p) : 50) * (E.capital === pid ? 2 : 1) * (aims.has(pid) ? 2 : 1) * (lost.has(pid) ? 1.6 : 1);
        const score = worth * p0 / (1 + plen * 0.5) * (1 + (rng.next() - 0.5) * (ad.estErr || 0) * 2);
        if (!best || score > best.score) best = { pid, score };
      }
    }
    if (best) { orderMove(state, a, best.pid, { type: 'attack', target: best.pid }); a.stance = 'attack'; }
    else planSeaInvasion(state, k, a, enemies, rng);
  }
}

// ---------------------------------------------------------------- peace
/** Worth (crowns, to k) of a set of provinces changing hands. */
const provWorth = landWorth;
/** Odds now: the blocs in the field and the war score. */
function oddsNow(state, w, k, side) {
  let mine = 0, theirs = 0;
  for (const kid of w[side]) mine += state.kingdoms[kid]?.alive ? armiesOf(state, kid).reduce((s, a) => s + strength(a.units, state.kingdoms[kid].mods), 0) : 0;
  for (const kid of w[side === 'att' ? 'def' : 'att']) theirs += state.kingdoms[kid]?.alive ? armiesOf(state, kid).reduce((s, a) => s + strength(a.units, state.kingdoms[kid].mods), 0) : 0;
  const myScore = side === 'att' ? w.score : -w.score;
  return clamp(odds(Math.max(1, mine) / Math.max(1, theirs)) * 0.6 + (0.5 + myScore / 200) * 0.4, 0.02, 0.98);
}
/** The month's cost of fighting on: campaign upkeep and the home front's lost yield. */
function monthCost(state, k, mind) {
  const H = homeFront(state, k, { exhaustion: 1 });
  const L = ledger(state, k, mind, mind.knobs);
  // our provinces under enemy occupation gather unrest (no happiness) and rise when they come back: a month more of
  // occupation costs the extra chance of that rising
  let occ = 0;
  for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (p.controller === k.id || !p.stats) continue;
    const u = p.unrest || 0;
    occ += (revoltChance(p, -0.4, 24, Math.min(150, u + 36)) - revoltChance(p, -0.4, 24, u)) * L.revoltLoss(p);
  }
  // 1.4.6.3: each month at war adds exhaustion (learned: mind.exRate), which lowers happiness and stability at home:
  // price the extra chance of a rising it brings over the next quarter, a third of it per month
  const rate = Math.max(1, mind.exRate || 1);
  const H0 = homeFront(state, k), H3 = homeFront(state, k, { exhaustion: rate * 3 });
  let rise = 0;
  for (let i = 0; i < H3.provinces.length; i++) { const a = H0.provinces[i], b = H3.provinces[i]; if (a && b && a.pid === b.pid && b.P > a.P) rise += (b.P - a.P) * L.revoltLoss(state.provinces[b.pid]); }
  return (k.stats?.armyUpkeep?.gold || 0) * 30 * 0.5 + H.lostYield + occ + rise / 3 + (mind.guardBreached ? L.inc * 2 : 0);
}
/** 1.4.7: the best clauses the war score buys, greedy by crowns per point (each clause priced by ai/peaceprice.js). */
export function basket(state, w, k, L, side, budget, aim = new Set(), lostIds = new Set()) {
  const other = side === 'att' ? 'def' : 'att';
  const losers = w[other], E = state.kingdoms[side === 'att' ? w.defLeader : w.attLeader];
  const cands = [];
  const add = (c, bonus = 1) => {
    if (!clauseValid(state, w, c, side).ok) return;
    const worth = clauseWorth(state, k, L, w, c, true) * bonus; if (!(worth > 0)) return;
    const cost = Math.max(0.5, clauseCost(state, w, c, side).cost);
    cands.push({ c, worth, cost, raw: worth / bonus });
  };
  for (const kid of losers) for (const pid of state.kingdoms[kid]?.provinces || []) {
    if (!w[side].includes(state.provinces[pid].controller)) continue;
    add({ type: 'cede', province: pid }, (aim.has(pid) ? 1.5 : 1) * (lostIds.has(pid) ? 2 : 1));
    add({ type: 'release_province', province: pid });
  }
  const g = Math.floor(Math.min(Math.max(0, E.res.gold), budget * PEACE_CLAUSES.gold.goldPerPoint) / 100) * 100;
  if (g >= 500) add({ type: 'gold', gold: g }); // (the remainder is filled with coin below)
  if (budget >= 25) { const rg = Math.round(Math.max(30, (E.stats?.prod?.gold || 50) * 5)); add({ type: 'reparations', gold: rg, years: 5 }); add({ type: 'reparations', gold: rg, years: 10 }); }
  if (w.goal === 'independence' && side === 'att' && budget >= 30) cands.push({ c: { type: 'independence' }, worth: L.inc * 12, cost: clauseCost(state, w, { type: 'independence' }, side).cost, raw: L.inc * 12 });
  if (budget >= 60 && E.provinces.length <= 4 && vassalsOf(state, k.id).length < 2 + (k.mods.vassals || 0)) add({ type: 'vassalize' });
  add({ type: 'humiliate' }); add({ type: 'prisoners' }); add({ type: 'claims' });
  for (const x of alliesOf(state, E.id)) if (!w[side].includes(x)) add({ type: 'break_alliance', with: x });
  add({ type: 'leave_federation' });
  for (const co of state.coalitions) if (co.members.includes(E.id)) add({ type: 'leave_coalition', target: co.target });
  for (const v of vassalsOf(state, E.id)) add({ type: 'release_vassal', vassal: v });
  cands.sort((a, b) => b.worth / b.cost - a.worth / a.cost || b.worth - a.worth);
  const out = []; let spent = 0, worth = 0; const used = new Set(); const kept = {};
  for (const x of cands) {
    const c = x.c;
    const key = ['gold', 'reparations', 'vassalize', 'humiliate', 'prisoners', 'claims', 'leave_federation', 'independence'].includes(c.type) ? c.type : c.province != null ? 'p' + c.province : c.type + ':' + (c.with ?? c.target ?? c.vassal);
    if (used.has(key) || spent + x.cost > budget) continue;
    if (c.province != null) { const o = state.provinces[c.province].owner; const n = state.kingdoms[o].provinces.length; if ((kept[o] || 0) + 1 >= n) continue; kept[o] = (kept[o] || 0) + 1; }
    if (c.type === 'vassalize' && out.some((y) => y.type === 'cede' || y.type === 'release_province')) continue;
    used.add(key); out.push(c); spent += x.cost; worth += x.raw;
  }
  // what is left of the score is taken in coin: a lump sum up to their treasury (gold is always worth having)
  const left = budget - spent;
  if (!used.has('gold') && left >= 2) {
    const gm = clauseCost(state, w, { type: 'gold', gold: PEACE_CLAUSES.gold.goldPerPoint }, side).cost; // cost of 150 gold
    const gg = Math.floor(Math.min(Math.max(0, E.res.gold), PEACE_CLAUSES.gold.goldPerPoint * left / Math.max(0.01, gm)) / 50) * 50;
    if (gg >= 200) { const c = { type: 'gold', gold: gg }; const cc = clauseCost(state, w, c, side).cost; if (spent + cc <= budget) { out.push(c); spent += cc; worth += gg; } }
  }
  return { clauses: out, worth, cost: spent };
}
/** Peace (every 15 days at war): the war leader settles when the terms on offer beat fighting on. */
export function peace(state, k, mind, ad, rng) {
  const L = ledger(state, k, mind, mind.knobs);
  const margin = 1 + (mind.knobs?.peaceMargin ?? 0.5);
  for (const w of warsOf(state, k.id)) {
    computeWarScore(state, w);
    const side = sideOf(w, k.id); const leader = side === 'att' ? w.attLeader : w.defLeader;
    const other = side === 'att' ? 'def' : 'att';
    const enemyLeader = side === 'att' ? w.defLeader : w.attLeader;
    const myScore = side === 'att' ? w.score : -w.score;
    const years = (state.day - w.start) / DAYS_PER_YEAR;
    if (k.id !== leader) {
      // a junior partner leaves a lost war when the home front breaks (an ally's war: it fought, it does not betray)
      // a junior partner makes a separate peace only when its home front breaks in a war going badly: the allies it
      // leaves remember it (relations), which it weighs against another season of a lost war
      if (mind.guardBreached && myScore < -20 && years > 1) {
        const L2 = ledger(state, k, mind, mind.knobs);
        const allies = w[side].filter((x) => x !== k.id).length;
        if (monthCost(state, k, mind) * 6 > allies * L2.inc * 1.5) { separatePeace(state, w, k.id); aiUse(state, k, 'separate_peace'); decide(state, k, mind, 'strategy', `Made a separate peace and left the ${w.name}.`, 'The home front cannot bear more; our allies will remember it.'); }
      }
      continue;
    }
    if (years < 0.25) continue;
    const E = state.kingdoms[enemyLeader]; if (!E?.alive) continue;
    const pNow = oddsNow(state, w, k, side);
    const cost = monthCost(state, k, mind);
    const aim = new Set(w.aiAim?.[k.id]?.provinces || []);
    const lostIds = new Set(lostLand(state, k).map((p) => p.id));
    // what the score buys now: occupied provinces, the aim and lost land first, then by worth
    let terms = null, termsWorth = 0;
    if (myScore >= 10) {
      // 1.4.7 peace table: fill the basket with the clauses worth the most crowns per point of war score
      const pk = basket(state, w, k, L, side, myScore, aim, lostIds);
      if (pk.clauses.length && pk.worth > 0) { terms = { winner: side, clauses: pk.clauses }; termsWorth = pk.worth; }
      const ceded = (terms?.clauses || []).filter((c) => c.type === 'cede').map((c) => c.province);
      // fight on while the provinces still in reach are worth more than the months they cost; an aim the armies
      // have not reached in a year is less likely, after two years it is given up
      const left = [...aim].filter((pid) => state.provinces[pid].owner === E.id && !ceded.includes(pid));
      const M = w.aiAim?.[k.id]?.months || 14, gone = years * 12; // the campaign's planned months, then a half more at most
      const reach = clamp(1 - (gone - M) / (0.5 * M), 0, 1);
      const more = Math.max(0, provWorth(state, k, L, left.slice(0, 2))) * pNow * reach;
      const covered = left.length === 0;
      // six more months of occupation sour what we already hold (36 unrest a month without happiness)
      const rot = ceded.length ? Math.max(0, provWorth(state, k, L, ceded) - provWorth(state, k, L, ceded, 36 * 6)) : 0;
      if (terms && !covered && more > cost * 6 * margin + rot && !mind.guardBreached) terms = null;
      // nothing worth taking and nothing left in reach: end it
      if (!terms && more <= cost * 6 * margin && years * 12 >= M) { terms = { clauses: [] }; termsWorth = 0; }
    } else {
      // losing or stuck: weigh white peace (or giving up what they hold) against more months of a war going badly
      const contValue = pNow * provWorth(state, k, L, [...aim].slice(0, 2)) * 0.5 - (1 - pNow) * provWorth(state, k, L, k.provinces.filter((pid) => w[other].includes(state.provinces[pid].controller)).slice(0, 2)) - cost * 6;
      if (contValue < 0 || mind.guardBreached || years > 3) {
        const held = k.provinces.filter((pid) => w[other].includes(state.provinces[pid].controller));
        if (w.goal === 'independence' && side === 'def' && myScore <= -40) terms = { winner: other, clauses: [{ type: 'independence' }] };
        else if (myScore <= -30 && held.length && held.length < k.provinces.length) {
          // 1.4.7: concede what the winner would ask for (its own reckoning of the clauses), for four fifths of its score
          const WL = state.kingdoms[enemyLeader];
          const pk = WL?.mind?.knobs ? basket(state, w, WL, ledger(state, WL, WL.mind, WL.mind.knobs), other, -myScore * 0.8, new Set(w.aiAim?.[WL.id]?.provinces || [])) : null;
          terms = pk?.clauses.length ? { winner: other, clauses: pk.clauses } : { winner: other, clauses: held.slice(0, Math.max(1, Math.floor(-myScore / 25))).map((pid) => ({ type: 'cede', province: pid })) };
        }
        else terms = { clauses: [] };
      }
    }
    if (!terms) continue;
    if (E.isPlayer && !E.autoManage) {
      if (!state.pending.some((p) => p.type === 'proposal' && p.kind === 'peace' && p.data.war === w.id)) {
        state.pending.push({ id: state.nextId++, type: 'proposal', kind: 'peace', from: k.id, data: { war: w.id, terms }, day: state.day });
        notify(state, `${k.name} offers peace: ${describeTerms(state, terms)}.`, 'diplomacy', 'proposal');
      }
      continue;
    }
    if (evaluatePeace(state, w, enemyLeader, terms) > 0) {
      makePeace(state, w, terms); aiUse(state, k, 'peace_made'); // aims met or not: answers.js warEnded (makePeace hook)
      decide(state, k, mind, 'strategy', `Made peace: ${describeTerms(state, terms)}.`, `War score ${Math.round(w.score)}; worth ${Math.round(termsWorth)} crowns against ${Math.round(cost)} a month to fight on.`, { worth: termsWorth });
    }
  }
}
// ---------------------------------------------------------------- navy
/** Called when an army has no land route to any target. Starts a sea invasion if possible. */
export function planSeaInvasion(state, k, a, enemies, rng) {
  if (a.transport || a.embarked != null) return true;
  const P = state.provinces; const n = unitCount(a.units);
  const fleet = fleetsOf(state, k.id).filter((f) => !f.task && !f.path.length && capacity(f) - carried(state, f) >= n).sort((x, y) => capacity(x) - capacity(y) || x.id - y.id)[0];
  if (!fleet) { if (k.mind) k.mind.overseas = true; return false; }
  const hops = pathHops(state, k.id, a.loc);
  let port = null, bh = Infinity;
  for (const pid of k.provinces) { const p = P[pid]; if (!p.coastal || p.controller !== k.id) continue; const h = pid === a.loc ? 0 : hops[pid]; if (h >= 0 && h < bh) { bh = h; port = pid; } }
  if (port == null || !seaPath(state, fleet, port)) return false;
  let target = null, bs = -Infinity;
  for (const e of enemies) for (const pid of state.kingdoms[e]?.provinces || []) {
    const p = P[pid]; if (!p.coastal || p.controller === k.id) continue;
    const d = Math.hypot(p.cx - P[port].cx, p.cy - P[port].cy);
    const s = (p.stats ? provinceYield(state, k, p) / 100 : p.pop / 1000) + (state.kingdoms[e].capital === pid ? 5 : 0) - d * 0.05 - (p.buildings.fortress || 0) * 0.8 + rng.next();
    if (s > bs) { bs = s; target = pid; }
  }
  if (target == null) return false;
  a.transport = { fleet: fleet.id, port, target, stage: 'gather', since: state.day };
  fleet.task = { type: 'transport', army: a.id };
  if (a.loc !== port) orderMove(state, a, port, { type: 'embark', target: port });
  if (fleet.loc !== port) orderSail(state, fleet, port, fleet.task);
  decide(state, k, k.mind, 'war', `${a.name} prepares to cross the sea to ${P[target].name} with the ${fleet.name}.`, 'No land route to the enemy.', { quiet: true });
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
      if (odds(mine / Math.max(1, fleetPower(state, g, null))) < 0.65) continue;
      const P = state.provinces, d = Math.hypot(P[g.loc].cx - P[f.loc].cx, P[g.loc].cy - P[f.loc].cy);
      if (d < bd && d < 80) { bd = d; best = g; }
    }
    if (best && shipCount(best) > 0) orderSail(state, f, best.loc, { type: 'hunt', target: best.id });
  }
  for (const f of fleetsOf(state, k.id)) if (f.task?.type === 'hunt' && !f.path.length) f.task = null;
}
