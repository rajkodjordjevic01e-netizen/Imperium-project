// 1.4 private wars between noble houses (approved 2026-12-07; docs/DESIGN_1_4.md section 9).
// Grudges 0-100 build between neighbouring houses and rivals for office; at 70 the houses fight a private war with
// their own levies. The crown may allow, arbitrate, forbid or back a side; the King's Peace law bans them outright.
// Battles are resolved monthly in the background (no map armies): levies bleed, the land burns, the winner takes a barony.
import { clamp } from '../core/util.js';
import { PERSONALITIES } from '../data/politics.js';
import { aiUse } from '../dev/usage.js';
import { PRIVATE_WAR as PW } from '../data/diplo.js';
import { housesOf, baronies, housePower, addGift, addGrievance } from './houses.js';
import { armyCaps } from '../military/armies.js';
import { chronicle, notify, activity } from '../events/history.js';

const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
export const grudge = (a, b) => a?.grudges?.[b.id] || 0;
export function addGrudge(state, a, b, v) {
  if (!a || !b || a === b) return;
  for (const [x, y] of [[a, b], [b, a]]) { x.grudges = x.grudges || {}; x.grudges[y.id] = clamp((x.grudges[y.id] || 0) + v, 0, 100); if (!x.grudges[y.id]) delete x.grudges[y.id]; }
}
export const privateWarsOf = (state, k) => (state.privateWars || []).filter((w) => w.kid === k.id);
const inWar = (state, h) => (state.privateWars || []).some((w) => w.a === h.id || w.b === h.id);

/** King's Peace: bans private wars, -5 loyalty for every house; cannot be enforced under 50 legitimacy. */
export const kingsPeaceEnforced = (k) => !!k.kingsPeace && (k.legitimacy ?? 60) >= PW.kingsPeaceLegit;
export function setKingsPeace(state, k, on) { k.kingsPeace = !!on; k.modsDirty = true; return { ok: true }; }
/** House loyalty term (used by houseLoyalty). */
export const kingsPeaceLoyalty = (k) => (k.kingsPeace ? PW.kingsPeaceLoyalty : 0);
/** Usurper risk: a house holding over 40% of the realm's nobles plots 1.5x faster. */
export const usurperPlotMult = (state, h, k) => (housePower(state, h, k) > PW.usurperShare ? PW.usurperPlot : 1);

/** Levy of a house: 2.5% of the people of its baronies plus 25% of their garrisons, within the realm's army size cap. */
export function houseLevy(state, h, k) {
  let men = 0;
  for (const p of baronies(state, h)) men += (p.pop || 0) * PW.levyPop + Object.values(p.garrison || {}).reduce((a, b) => a + b, 0) * PW.levyGarrison;
  const spec = h.specialty === 'martial' ? 1.25 : 1;
  return { men: Math.round(Math.min(men, armyCaps(state, k).size)), power: Math.min(men, armyCaps(state, k).size) * spec };
}

export function privateWarsMonthly(state, rng) {
  state.privateWars = state.privateWars || [];
  for (const k of state.kingdoms) {
    if (!k.alive || k.tribal || k.id < 0) continue;
    const hs = housesOf(state, k); if (hs.length < 2) continue;
    // grudges: neighbouring baronies +1 a month, fade 1 a month (net growth only for neighbours with friction)
    const owner = {}; for (const h of hs) for (const p of baronies(state, h)) owner[p.id] = h;
    const near = new Set();
    for (const h of hs) for (const p of baronies(state, h)) for (const n of p.neighbors) { const o = owner[n.id]; if (o && o !== h) near.add(pairKey(h.id, o.id)); }
    for (const h of hs) for (const oid of Object.keys(h.grudges || {})) { const o = state.houses[oid]; if (!o || o.gone) delete h.grudges[oid]; }
    for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) {
      const a = hs[i], b = hs[j];
      const d = near.has(pairKey(a.id, b.id)) ? PW.neighbourMonth * (1 + (k.mods?.grudgeGrowth || 0)) : -PW.fadeMonth; // 1.4.2 Drevan: feuds grow faster
      if (d > 0 || grudge(a, b) > 0) addGrudge(state, a, b, d);
    }
    // rivals for office: once a year the two most renowned houses without a council seat compete for one
    if (state.day % 365 === 0) { const r = hs.filter((h) => !h.seat && !h.imprisoned).sort((a, b) => b.renown - a.renown); if (r.length >= 2) addGrudge(state, r[0], r[1], PW.rivalOffice); }
    // outbreak
    for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) {
      const a = hs[i], b = hs[j];
      if (grudge(a, b) < PW.threshold || inWar(state, a) || inWar(state, b) || a.imprisoned || b.imprisoned) continue;
      if (kingsPeaceEnforced(k)) { addGrudge(state, a, b, -(grudge(a, b) - PW.threshold + 1)); continue; } // the King's Peace holds them
      startPrivateWar(state, k, a, b);
    }
  }
  for (const w of state.privateWars.slice()) fightMonth(state, w, rng);
  for (const k of state.kingdoms) if (k.alive && (!k.isPlayer || k.autoManage)) privateWarAI(state, k, rng);
}
export function startPrivateWar(state, k, a, b) {
  const w = { id: state.nextId++, kid: k.id, a: a.id, b: b.id, start: state.day, score: 0, crown: 'allow', backed: null, menA: houseLevy(state, a, k).men, menB: houseLevy(state, b, k).men };
  state.privateWars.push(w);
  chronicle(state, 'private_war', `${a.name} and ${b.name} took up arms against each other in ${k.name}.`, [k.id], 2);
  if (k.isPlayer) notify(state, `${a.name} and ${b.name} are at war. Allow it, arbitrate, forbid it or back a side (Court).`, 'warning', 'nobles');
  return w;
}
function fightMonth(state, w, rng) {
  const k = state.kingdoms[w.kid], A = state.houses[w.a], B = state.houses[w.b];
  if (!k?.alive || !A || !B || A.gone || B.gone || A.kingdomId !== k.id || B.kingdomId !== k.id) return endWar(state, w, null, 'ended');
  const la = houseLevy(state, A, k), lb = houseLevy(state, B, k);
  const pa = la.power * (w.backed === A.id ? 1.5 : 1) * Math.min(1, w.menA / Math.max(1, la.men)), pb = lb.power * (w.backed === B.id ? 1.5 : 1) * Math.min(1, w.menB / Math.max(1, lb.men));
  const pA = pa / Math.max(1, pa + pb);
  const winA = rng.chance(pA);
  w.score = clamp(w.score + (winA ? 1 : -1) * (15 + rng.int(0, 15)), -100, 100);
  // levies bleed; the land of both houses burns (devastation spread over the war)
  w.menA = Math.max(0, Math.round(w.menA * (winA ? 0.95 : 0.85))); w.menB = Math.max(0, Math.round(w.menB * (winA ? 0.85 : 0.95)));
  const burn = PW.devastation / 12;
  for (const h of [A, B]) for (const p of baronies(state, h)) { p.pop = Math.round(p.pop * (1 - burn * 0.3)); p.happiness = Math.max(0, (p.happiness || 50) - burn * 20); }
  const days = state.day - w.start;
  if (Math.abs(w.score) >= 100 || !w.menA || !w.menB || days >= PW.maxDays) endWar(state, w, w.score >= 0 ? A : B, 'won');
}
function endWar(state, w, winner, how) {
  state.privateWars = state.privateWars.filter((x) => x !== w);
  const k = state.kingdoms[w.kid]; if (!winner || !k) return;
  const loser = state.houses[winner.id === w.a ? w.b : w.a];
  // the winner takes one barony (not the loser's last)
  const lands = baronies(state, loser);
  if (lands.length > 1) { const p = lands.sort((x, y) => (x.pop || 0) - (y.pop || 0))[0]; p.baron = winner.id; }
  addGrudge(state, winner, loser, -grudge(winner, loser) + 20); // a lingering grudge
  // backing a side: the backed house, if it wins, turns loyal; the house the crown opposed feuds with it
  if (w.backed) { if (w.backed === winner.id) addGift(state, winner, 15, 'the crown backed us'); state.houses[w.backed === w.a ? w.b : w.a].feud = true; }
  chronicle(state, 'private_war', `${winner.name} won its private war against ${loser.name}${lands.length > 1 ? ' and took a barony' : ''}.`, [k.id], 2);
}

// ---------- crown choices ----------
export function arbitratePrivateWar(state, k, wid) {
  const w = (state.privateWars || []).find((x) => x.id === wid && x.kid === k.id); if (!w) return { ok: false, reason: 'No such war.' };
  if ((k.prestige || 0) < PW.arbitratePrestige) return { ok: false, reason: `Needs ${PW.arbitratePrestige} prestige.` };
  k.prestige -= PW.arbitratePrestige;
  const A = state.houses[w.a], B = state.houses[w.b];
  const win = A.renown >= B.renown ? A : B, lose = win === A ? B : A; // prestige (renown) decides it
  addGrievance(state, lose, 10, 'lost the crown\'s arbitration');
  addGrudge(state, A, B, -grudge(A, B) + 30);
  state.privateWars = state.privateWars.filter((x) => x !== w);
  chronicle(state, 'private_war', `The crown of ${k.name} arbitrated between ${A.name} and ${B.name} in favour of ${win.name}.`, [k.id], 1);
  return { ok: true, msg: `Settled in favour of ${win.name}.` };
}
export function forbidPrivateWar(state, k, wid) {
  const w = (state.privateWars || []).find((x) => x.id === wid && x.kid === k.id); if (!w) return { ok: false, reason: 'No such war.' };
  if ((k.legitimacy ?? 0) < PW.forbidLegit) {
    k.legitimacy = Math.max(0, (k.legitimacy ?? 0) + PW.forbidFail); w.crown = 'ignored';
    return { ok: true, ignored: true, msg: `They ignore you (legitimacy under ${PW.forbidLegit}): ${PW.forbidFail} legitimacy.` };
  }
  const A = state.houses[w.a], B = state.houses[w.b];
  addGrudge(state, A, B, -grudge(A, B) + 40);
  state.privateWars = state.privateWars.filter((x) => x !== w);
  return { ok: true, msg: 'The houses lay down their arms.' };
}
export function backSide(state, k, wid, hid) {
  const w = (state.privateWars || []).find((x) => x.id === wid && x.kid === k.id); if (!w) return { ok: false, reason: 'No such war.' };
  if (hid !== w.a && hid !== w.b) return { ok: false, reason: 'Not a side in this war.' };
  w.backed = hid; w.crown = 'backed'; return { ok: true };
}
/** A crown-brokered marriage between two houses ends their grudge (diplomats use it before a war breaks out). */
export function brokerMarriage(state, k, a, b) {
  const gold = 1000; if (k.res.gold < gold) return { ok: false, reason: `Needs ${gold} gold.` };
  if (inWar(state, a) && (state.privateWars || []).some((w) => (w.a === a.id && w.b === b.id) || (w.a === b.id && w.b === a.id))) return { ok: false, reason: 'They are already at war.' };
  k.res.gold -= gold; addGrudge(state, a, b, -100);
  chronicle(state, 'private_war', `A marriage between ${a.name} and ${b.name} ended their feud.`, [k.id], 1);
  return { ok: true };
}

/** AI crown, by personality (design section 12). */
/** 1.4.2: personality weights instead of one fixed answer per personality (review item 8). */
function privateWarAI(state, k, rng) {
  const hs = housesOf(state, k), P = PERSONALITIES[k.personality] || {};
  // marriages end feuds before they boil over (diplomats most readily)
  for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) {
    if (grudge(hs[i], hs[j]) >= 60 && k.res.gold > 5000 && rng.chance(0.15 * (P.diplomacy || 1))) { if (brokerMarriage(state, k, hs[i], hs[j])?.ok !== false) aiUse(state, k, 'feud_marriage'); return; }
  }
  // King's Peace: a strong crown with many houses, weighted by care for defence and order
  if (!k.kingsPeace && (k.legitimacy ?? 0) >= 60 && hs.length >= 5 && rng.chance(0.1 * (P.defense || 1) * (P.honor || 1))) { setKingsPeace(state, k, true); aiUse(state, k, 'kings_peace'); }
  for (const w of privateWarsOf(state, k)) {
    if (w.crown !== 'allow') continue;
    const A = state.houses[w.a], B = state.houses[w.b];
    const weights = {
      forbid: (k.legitimacy ?? 0) > 60 ? (P.defense || 1) * (P.honor || 1) : 0,
      arbitrate: (k.prestige || 0) > 15 ? ((P.diplomacy || 1) + (P.trade || 1)) / 2 : 0,
      back: ((P.aggression || 1) + (P.espionage || 1)) / 2 * (1.5 - Math.min(1.4, P.honor || 1)),
      allow: 0.4,
    };
    const tot = Object.values(weights).reduce((x, y) => x + y, 0); let r = rng.next() * tot, pick = 'allow';
    for (const [act, v] of Object.entries(weights)) { if ((r -= v) <= 0) { pick = act; break; } }
    if (pick === 'forbid') forbidPrivateWar(state, k, w.id);
    else if (pick === 'arbitrate') arbitratePrivateWar(state, k, w.id);
    else if (pick === 'back') { const sd = A.loyalty >= B.loyalty ? A : B; backSide(state, k, w.id, sd.id); activity(state, k.id, `Backed ${sd.name} in its private war.`, 'The loyal house should win.'); }
    else w.crown = 'allowed';
    aiUse(state, k, 'private_war_' + pick);
  }
}
