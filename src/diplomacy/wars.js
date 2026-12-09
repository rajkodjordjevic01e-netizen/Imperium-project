import { rivalOf } from './rivals.js';
import { RIVAL } from '../data/diplo.js';
import { vaultDissolved, crownTransfer, book, toPeople, moveProvinceCoin, dissolveCoin, coinWorld } from '../economy/coin.js';
import { answerCall, judgePeace, warEnded } from '../ai/answers.js';
import { rememberLoss } from '../ai/memory.js';
import { legitimacyEvent } from '../nobles/houses.js';
import { LEGIT } from '../data/nobles.js';
import { vassalJoins, sackVault } from './subjects.js';
import { addHonor, addThreat } from './standing.js';
import { bestCasusBelli, applyDeclarationCosts, termsMultiplier, applyPeaceStanding } from './casusbelli.js';
import { sphereHolder } from './greatpowers.js';
import { HONOR, GREAT_POWER } from '../data/diplo.js';
// Wars: declaration, calls to arms, war score, war exhaustion, peace terms and their consequences.
import { clamp, DAYS_PER_YEAR } from '../core/util.js';
import { remember, adjust, opinion } from './relations.js';
import { chronicle } from '../events/history.js';
import { addTreaty, findTreaty, breakTreaty, defendersOf, alliesOf, removeAllBetween, removeTreaty, overlordOf, coalitionAgainst, treatiesOf, TREATY_TYPES } from './treaties.js';
import { provinceValue } from '../sim/newgame.js';
import { FAITH } from '../data/faiths.js';

export const WAR_GOALS = {
  conquest: { name: 'Conquest', desc: 'Seize the target\'s provinces.' },
  subjugation: { name: 'Subjugation', desc: 'Force the target to become a vassal.' },
  independence: { name: 'Independence', desc: 'Throw off an overlord\'s rule.' },
  coalition: { name: 'Coalition War', desc: 'Cut a dominant power down to size.' },
  civil_war: { name: 'Civil War', desc: 'Rebels fight for the throne or secession.' },
  humiliation: { name: 'Humiliation', desc: 'Extract tribute and prestige.' },
};

export const isAtWar = (state, a, b) => state.wars.some((w) => w.active && ((w.att.includes(a) && w.def.includes(b)) || (w.def.includes(a) && w.att.includes(b))));
export const warsOf = (state, kid) => state.wars.filter((w) => w.active && (w.att.includes(kid) || w.def.includes(kid)));
export const enemiesOf = (state, kid) => { const s = new Set(); for (const w of warsOf(state, kid)) for (const e of (w.att.includes(kid) ? w.def : w.att)) s.add(e); return [...s]; };
export const sideOf = (w, kid) => (w.att.includes(kid) ? 'att' : w.def.includes(kid) ? 'def' : null);

/** Can a declare war on b? Returns {ok, reason, breaks: [treaties]} */
export function canDeclareWar(state, a, b) {
  const A = state.kingdoms[a], B = state.kingdoms[b];
  if (!A?.alive || !B?.alive || a === b) return { ok: false, reason: 'Invalid target.' };
  if (isAtWar(state, a, b)) return { ok: false, reason: 'Already at war.' };
  if (overlordOf(state, a) === b) return { ok: false, reason: 'Use a war of independence against your overlord.', independence: true };
  if (overlordOf(state, a) !== null) return { ok: false, reason: 'Vassals cannot declare their own wars.' };
  if (overlordOf(state, b) === a) return { ok: false, reason: 'They are your vassal.' };
  // 1.4: a realm in another Great Power's sphere of influence can only be attacked with a casus belli
  const holder = sphereHolder(state, b);
  if (holder != null && holder !== a && bestCasusBelli(state, a, b).type === 'none') return { ok: false, reason: `In ${state.kingdoms[holder].name}'s sphere of influence: needs a casus belli.` };
  const breaks = treatiesOf(state, a).filter((t) => (t.a === b || t.b === b) && ['alliance', 'nap', 'truce', 'marriage', 'defensive_pact', 'military_access', 'guarantee'].includes(t.type));
  return { ok: true, breaks };
}

export function declareWar(state, a, b, goal = 'conquest', opts = {}) {
  const c = canDeclareWar(state, a, b);
  if (!c.ok && !(goal === 'independence' && c.independence)) return c;
  const A = state.kingdoms[a], B = state.kingdoms[b];
  for (const t of c.breaks || []) breakTreaty(state, t, a, 'by declaring war');
  removeAllBetween(state, a, b, ['trade', 'military_access']);
  const w = { id: state.nextId++, name: opts.name || `${A.short}–${B.short} War`, att: [a], def: [b], attLeader: a, defLeader: b, goal, start: state.day, active: true, score: 0, battles: [], points: { att: 0, def: 0 }, casualties: { att: 0, def: 0 }, coalition: opts.coalition || null, targetProvinces: opts.targetProvinces || [] };
  state.wars.push(w);
  remember(state, b, a, 'declared_war');
  for (const k of state.kingdoms) if (k.alive && k.id !== a && k.id !== b && opinion(state, k.id, b) > 30) remember(state, k.id, a, 'attacked_friend', 0.5);
  A.wars++; B.wars++;
  A.prestige -= goal === 'conquest' ? 2 : 0;
  // 1.4 casus belli: every war of choice needs a reason, or it costs double, +10 threat, -15 honour, -10 legitimacy
  if (!['civil_war', 'independence'].includes(goal)) {
    const cb = opts.cb || (goal === 'coalition' ? { type: 'coalition', provinces: [] } : bestCasusBelli(state, a, b, goal));
    applyDeclarationCosts(state, w, a, b, cb);
    const sh = sphereHolder(state, b); if (sh != null && sh !== a) { w.sphere = sh; addThreat(state, A, GREAT_POWER.actions.sphere.attackThreat, 'attacked a Great Power\'s sphere'); } // +50% war-score cost of terms
  }
  chronicle(state, 'war', `${A.name} declared war on ${B.name} (${WAR_GOALS[goal]?.name || goal}).`, [a, b], 3, { war: w.id });
  if (goal !== 'civil_war' && goal !== 'independence') {
    // defenders' obligations: allies, pacts, guarantors, overlord, coalition partners when the coalition target attacks
    for (const d of defendersOf(state, b)) if (d !== a) callToArms(state, w, d, 'def', b);
    for (const co of state.coalitions) if (co.target === a && co.members.includes(b)) for (const m of co.members) if (m !== b) callToArms(state, w, m, 'def', b);
    // vassals of both sides join automatically
    for (const t of state.treaties) if (t.type === 'vassal') { if (t.a === a && vassalJoins(state, t, true)) joinWar(state, w, t.b, 'att'); else if (t.a === b && vassalJoins(state, t, false)) joinWar(state, w, t.b, 'def'); } // 1.4 vassal types
    // attacker's allies may join
    for (const al of alliesOf(state, a)) if (al !== b) callToArms(state, w, al, 'att', a);
    // 1.4: against an unjust war the target's allies always join
    if (w.cb?.type === 'none') for (const d of defendersOf(state, b)) if (d !== a && !w.def.includes(d) && !w.att.includes(d) && !state.kingdoms[d].isPlayer) joinWar(state, w, d, 'def');
  } else if (goal === 'independence') {
    for (const g of state.treaties.filter((t) => t.type === 'guarantee' && t.b === a)) callToArms(state, w, g.a, 'att', a);
  }
  return { ok: true, war: w };
}
/** Ask kingdom kid to join war w on side; AI decides, player gets a pending request */
export function callToArms(state, w, kid, side, caller) {
  const K = state.kingdoms[kid]; if (!K?.alive || w.att.includes(kid) || w.def.includes(kid)) return;
  const enemies = side === 'att' ? w.def : w.att;
  if (enemies.includes(kid)) return;
  if (K.isPlayer) { state.pending.push({ id: state.nextId++, type: 'call_to_arms', war: w.id, side, from: caller, day: state.day }); return; }
  // AI (1.4.5): honour, opinion, enmity to the foe, debts of honour, exhaustion (ai/reactions.js)
  const enemyLeader = side === 'att' ? w.defLeader : w.attLeader;
  const join = answerCall(state, K, caller, enemyLeader, enemiesOfCount(state, kid));
  const obligated = findTreaty(state, 'alliance', kid, caller) || findTreaty(state, 'defensive_pact', kid, caller) || overlordOf(state, kid) === caller || findTreaty(state, 'guarantee', kid, caller);
  if (join || overlordOf(state, kid) === caller) { joinWar(state, w, kid, side); remember(state, caller, kid, 'helped_in_war', 0.5); }
  else if (obligated) {
    remember(state, caller, kid, 'refused_call');
    const t = findTreaty(state, 'alliance', kid, caller) || findTreaty(state, 'defensive_pact', kid, caller);
    if (t) { removeTreaty(state, t); chronicle(state, 'treaty', `${K.name} refused the call to arms of ${state.kingdoms[caller].name}; their pact is void.`, [kid, caller], 2); }
    addHonor(state, K, HONOR.refuseCall, 'refused a call to arms');
  }
}
const enemiesOfCount = (state, kid) => warsOf(state, kid).length;
export function joinWar(state, w, kid, side, opts = { obligated: true }) {
  if (w.att.includes(kid) || w.def.includes(kid)) return;
  const other = side === 'att' ? w.def : w.att;
  // can't fight one's own ally on the other side: leaves that alliance. 1.4 (sim fix): when the realm joins because
  // it is bound to (call to arms, overlord, guarantee), the clashing treaty lapses without dishonour; only a
  // voluntary join breaks it with the full honour cost.
  for (const o of other) {
    const t = findTreaty(state, 'alliance', kid, o) || findTreaty(state, 'nap', kid, o) || findTreaty(state, 'truce', kid, o);
    if (!t) continue;
    if (opts.obligated) { removeTreaty(state, t); remember(state, o, kid, 'broke_treaty', 0.3); chronicle(state, 'treaty', `${state.kingdoms[kid].name} let its ${TREATY_TYPES[t.type].name.toLowerCase()} with ${state.kingdoms[o].name} lapse to honour an obligation.`, [kid, o], 1); }
    else breakTreaty(state, t, kid, 'by joining a war against them');
  }
  w[side].push(kid);
  state.kingdoms[kid].wars++;
  chronicle(state, 'war_join', `${state.kingdoms[kid].name} joined the ${w.name} on the ${side === 'att' ? 'attacking' : 'defending'} side.`, [kid], 2);
}
export function leaveWar(state, w, kid) {
  w.att = w.att.filter((x) => x !== kid); w.def = w.def.filter((x) => x !== kid);
  // occupied provinces of/for the leaver revert
  for (const p of state.provinces) {
    if (p.owner === kid && p.controller !== kid && (w.att.includes(p.controller) || w.def.includes(p.controller))) p.controller = kid;
    if (p.controller === kid && p.owner !== kid && (w.att.includes(p.owner) || w.def.includes(p.owner))) p.controller = p.owner;
  }
  if (!w.att.length || !w.def.length) endWar(state, w);
}

/**
 * 1.4.6 separate peace (Rajko): the war leaders negotiate for their whole side; any other member may make its own
 * white peace with the enemy and leave. The enemy is glad to see one foe fewer (a 3-year truce with the enemy side);
 * the allies left fighting remember it (trust -30, hostility +10).
 */
export function canSeparatePeace(state, w, kid) {
  if (!w.active) return { ok: false, reason: 'The war is over.' };
  const side = w.att.includes(kid) ? 'att' : w.def.includes(kid) ? 'def' : null;
  if (!side) return { ok: false, reason: 'Not in this war.' };
  if (w[side + 'Leader'] === kid) return { ok: false, reason: 'The war leader makes peace for the whole side.' };
  return { ok: true, side };
}
export function separatePeace(state, w, kid) {
  const c = canSeparatePeace(state, w, kid); if (!c.ok) return c;
  const allies = w[c.side].filter((x) => x !== kid), enemies = w[c.side === 'att' ? 'def' : 'att'].slice();
  leaveWar(state, w, kid);
  for (const a of allies) if (state.kingdoms[a]?.alive) remember(state, a, kid, 'separate_peace');
  for (const e of enemies) if (state.kingdoms[e]?.alive) addTreaty(state, 'truce', kid, e, { years: 3 });
  chronicle(state, 'peace', `${state.kingdoms[kid].name} made a separate peace and left the ${w.name}.`, [kid, ...allies.slice(0, 2)], 2);
  return { ok: true };
}

/** War score from the attacking side's perspective, -100..100 */
export function computeWarScore(state, w) {
  const val = (side) => {
    let tot = 0, occ = 0;
    for (const k of side) for (const pid of state.kingdoms[k].provinces) {
      const p = state.provinces[pid];
      const v = provinceValue(p) * (state.kingdoms[k].capital === pid ? 2 : 1);
      tot += v;
      if (p.controller !== p.owner) occ += v;
    }
    return { tot, occ };
  };
  const A = val(w.att), D = val(w.def);
  const occScore = (D.occ / Math.max(1, D.tot)) * 80 - (A.occ / Math.max(1, A.tot)) * 80;
  const pts = w.points.att - w.points.def; const totalPts = w.points.att + w.points.def;
  const battleScore = totalPts > 0 ? (pts / totalPts) * 30 * Math.min(1, totalPts / 20) : 0;
  // defender slowly gains if the attacker achieves nothing (ticking war score)
  const years = (state.day - w.start) / DAYS_PER_YEAR;
  const tick = occScore + battleScore < 10 ? -Math.min(20, years * 6) : 0;
  let sc = occScore + battleScore + tick;
  // 1.4.6: war score taken from your rival counts more
  if (sc > 0 && rivalOf(state, w.attLeader) === w.defLeader) sc *= RIVAL.warScore;
  else if (sc < 0 && rivalOf(state, w.defLeader) === w.attLeader) sc *= RIVAL.warScore;
  w.score = Math.round(clamp(sc, -100, 100));
  return w.score;
}
/** Daily: war exhaustion grows with war duration, casualties, occupation, and supply problems */
export function warTick(state) {
  for (const w of state.wars) {
    if (!w.active) continue;
    w.att = w.att.filter((k) => state.kingdoms[k].alive); w.def = w.def.filter((k) => state.kingdoms[k].alive);
    if (!w.att.length || !w.def.length) { endWar(state, w); continue; }
    if (state.day % 10 === 0) computeWarScore(state, w);
    for (const kid of [...w.att, ...w.def]) {
      const K = state.kingdoms[kid];
      const hw = holyMult(state, kid);
      let occ = 0; for (const pid of K.provinces) if (state.provinces[pid].controller !== kid) occ++;
      K.warExhaustion = clamp(K.warExhaustion + (0.012 + occ / Math.max(1, K.provinces.length) * 0.06 + (K.foodShortageDays > 0 ? 0.02 : 0)) * hw, 0, 100);
    }
  }
}
export function addCasualtyExhaustion(state, kid, lost) {
  const K = state.kingdoms[kid]; if (!K || kid < 0) return;
  const pop = Math.max(1, K.stats?.pop || 1);
  K.warExhaustion = clamp(K.warExhaustion + (lost / pop) * 250 * holyMult(state, kid), 0, 100);
}
/** 1.2: realms fighting a holy war tire half as fast. */
function holyMult(state, kid) { return state.wars.some((w) => w.active && w.holy && (w.att.includes(kid) || w.def.includes(kid))) ? FAITH.holyWarExhaustion : 1; }

/**
 * Peace terms: { type: 'white' | 'cede' | 'vassalize' | 'tribute' | 'independence' | 'release', provinces: [], gold, winner: 'att'|'def' }
 * Returns AI acceptance score (>0 accepts) for the kingdom `judge` (the side receiving the offer).
 */
export function peaceCost(state, w, terms) {
  // how much war score these terms "cost" (from the perspective of the side giving things up)
  let cost = 0;
  if (terms.type === 'cede') for (const pid of terms.provinces || []) { const p = state.provinces[pid]; cost += 8 + provinceValue(p) * 2.5 + (state.kingdoms[p.owner]?.capital === pid ? 25 : 0); }
  if (terms.type === 'vassalize') cost += 60;
  if (terms.type === 'tribute') cost += 15 + (terms.gold || 0) / 200;
  if (terms.type === 'independence') cost += 40;
  if (terms.gold && terms.type !== 'tribute') cost += terms.gold / 150;
  // 1.4: Negotiation tech (peaceTerms 0.05 per level) makes the winner's demands cheaper
  const wl = terms.winner ? state.kingdoms[terms.winner === 'att' ? w.attLeader : w.defLeader] : null;
  const neg = Math.max(0.5, 1 - (wl?.mods?.peaceTerms || 0));
  return cost * neg * termsMultiplier(state, w, terms) * (w.sphere != null && terms.type !== 'white' ? 1.5 : 1); // 1.4: cheap under the casus belli, double without one; +50% in a sphere
}
export function evaluatePeace(state, w, judge, terms) {
  const side = sideOf(w, judge); if (!side) return -999;
  const K = state.kingdoms[judge];
  if (K?.mind && (!K.isPlayer || K.autoManage)) { const j = judgePeace(state, w, judge, terms); if (j != null) return j; } // 1.4.6 Reckoner: worth of the terms against fighting on
  const myScore = side === 'att' ? w.score : -w.score; // positive = I'm winning
  const loserIsMe = terms.winner && terms.winner !== side;
  const cost = peaceCost(state, w, terms);
  const ex = K.warExhaustion;
  const years = (state.day - w.start) / DAYS_PER_YEAR;
  if (terms.type === 'white') return -myScore * 1.2 + ex * 0.8 + years * 4 - 10 + (K.stability < 30 ? 15 : 0);
  if (loserIsMe) return -myScore - cost + ex * 0.9 + years * 3 + (K.stability < 30 ? 15 : 0) + 5;
  return myScore + cost * 0.5 - 10 + ex * 0.3; // I'm receiving
}
export function makePeace(state, w, terms) {
  const winnerSide = terms.winner || (w.score >= 0 ? 'att' : 'def');
  const winners = w[winnerSide], losers = w[winnerSide === 'att' ? 'def' : 'att'];
  const wl = winnerSide === 'att' ? w.attLeader : w.defLeader, ll = winnerSide === 'att' ? w.defLeader : w.attLeader;
  const WL = state.kingdoms[wl], LL = state.kingdoms[ll];
  let desc = 'white peace';
  if (terms.type === 'cede' && terms.provinces?.length) {
    const names = [];
    for (const pid of terms.provinces) {
      const p = state.provinces[pid]; const from = p.owner; const to = losers.includes(p.controller) || p.controller === from ? wl : p.controller;
      transferProvince(state, p, winners.includes(p.controller) ? p.controller : to, 'treaty');
      names.push(p.name); remember(state, from, p.owner, 'took_land');
    }
    desc = `cession of ${names.join(', ')}`;
  } else if (terms.type === 'vassalize') {
    addTreaty(state, 'vassal', wl, ll, { rate: 0.15, since: state.day });
    for (const t of state.treaties.filter((x) => x.type === 'alliance' && (x.a === ll || x.b === ll))) removeTreaty(state, t);
    LL.overlord = wl; desc = `${LL.name} becomes a vassal of ${WL.name}`;
  } else if (terms.type === 'tribute') {
    addTreaty(state, 'tribute', ll, wl, { gold: terms.gold || 100, years: 5 });
    desc = `tribute of ${terms.gold} gold per month`;
  } else if (terms.type === 'independence') {
    const t = state.treaties.find((x) => x.type === 'vassal' && ((x.a === ll && x.b === wl) || (x.a === wl && x.b === ll)));
    if (t) { removeTreaty(state, t); state.kingdoms[t.b].overlord = null; remember(state, t.a, t.b, 'independence'); }
    desc = `${WL.name} wins its independence`;
  }
  if (terms.gold && terms.type !== 'tribute') { const g = Math.max(0, Math.min(LL.res.gold, terms.gold)); crownTransfer(state, LL, WL, g); desc += ` and ${Math.round(g)} gold`; }
  if (w.goal === 'civil_war' && winnerSide === 'def' && (terms.type === 'white' || terms.type === 'cede')) {
    // loyalists won: rebel provinces return
    const rebel = state.kingdoms[w.attLeader];
    if (rebel && rebel.rebelOf === w.defLeader && state.kingdoms[w.defLeader]?.alive) for (const pid of rebel.provinces.slice()) transferProvince(state, state.provinces[pid], w.defLeader, 'reconquest');
  }
  if (w.holy) for (const a of winners) { const K = state.kingdoms[a]; K.piety = (K.piety || 0) + FAITH.holyWarWinPiety; K.modsDirty = true; } // 1.2
  for (const a of winners) legitimacyEvent(state, state.kingdoms[a], w.holy ? LEGIT.holyWarWin : LEGIT.warWin, 'victory in war'); // 1.3 active legitimacy (1.4: from LEGIT)
  for (const a of winners) { state.kingdoms[a].prestige += 5; for (const b of losers) remember(state, b, a, 'peace_made'); }
  for (const b of losers) { state.kingdoms[b].prestige -= 5; legitimacyEvent(state, state.kingdoms[b], LEGIT.warLoss, 'defeat in war'); }
  addTreaty(state, 'truce', wl, ll, { years: 5 });
  for (const a of winners) for (const b of losers) if (!(a === wl && b === ll)) addTreaty(state, 'truce', a, b, { years: 3 });
  applyPeaceStanding(state, w, terms, winnerSide); // 1.4
  w.result = { winner: winnerSide, terms: { ...terms }, desc };
  chronicle(state, 'peace', `The ${w.name} ended: ${desc}.`, [...winners, ...losers], 3, { war: w.id });
  endWar(state, w);
  return { ok: true, desc };
}
export function endWar(state, w) {
  if (!w.active) return;
  w.active = false; w.end = state.day;
  warEnded(state, w, w.result?.terms || { type: 'end' }, w.result?.winner ?? null); // 1.4.6: war aims met or not
  for (const kid of [...w.att, ...w.def]) if (state.kingdoms[kid]) state.kingdoms[kid].lastPeace = state.day;
  const all = [...w.att, ...w.def];
  for (const p of state.provinces) if (p.owner !== null && p.controller !== p.owner && all.includes(p.owner) && all.includes(p.controller)) {
    // return occupations unless still at war elsewhere with that occupier
    if (!isAtWar(state, p.owner, p.controller)) { p.controller = p.owner; p.occupiedSince = null; }
  }
  for (const id in state.armies) { const a = state.armies[id]; if (a.task && a.task.war === w.id) a.task = null; }
  for (const p of state.provinces) if (p.siege && !isAtWar(state, p.siege.by, p.owner ?? -2) && p.owner !== null) p.siege = null;
}
/** Change province ownership with all side effects (capital relocation, elimination, governor removal). */
export function transferProvince(state, p, newOwner, how = 'conquest') {
  const old = p.owner;
  if (old === newOwner) { p.controller = newOwner; return; }
  if (newOwner !== null && !state.kingdoms[newOwner]?.alive) return; // 1.4.2: land never passes to a fallen realm (50-year run, D-094)
  if (old !== null) {
    const O = state.kingdoms[old];
    O.provinces = O.provinces.filter((x) => x !== p.id);
    if (p.governor != null && state.chars[p.governor]) state.chars[p.governor].post = null;
    p.governor = null;
    if (O.capital === p.id) relocateCapital(state, O);
  }
  if (old !== null) state.kingdoms[old].modsDirty = true;
  if (newOwner !== null) state.kingdoms[newOwner].modsDirty = true;
  if (old !== null && (how === 'conquest' || how === 'treaty')) sackVault(state, p, newOwner); // 1.4 Federation Vault
  if (old !== null && newOwner !== null && ['conquest', 'treaty', 'rebellion'].includes(how)) { p.lostBy = { kid: old, day: state.day }; rememberLoss(state, old, p.id); } // 1.4 Reconquest casus belli; 1.4.5 AI memory
  p.owner = newOwner; p.controller = newOwner; p.occupiedSince = null; p.siege = null; p.queue = []; p.recruitQueue = [];
  const movedCoin = moveProvinceCoin(state, p, old !== null ? state.kingdoms[old] : null, newOwner !== null ? state.kingdoms[newOwner] : null); // 1.4.5.3
  p.baron = null; p.direct = false; p.purse = 0; p.focusSetByAi = false; p.annexedDay = how === 'annexation' ? state.day : null; // 1.3: the new owner grants it to a house or rules it
  if (newOwner !== null) {
    const N = state.kingdoms[newOwner];
    if (!N.provinces.includes(p.id)) N.provinces.push(p.id);
    // 1.4.6 fix: land taken back from the realm's own rebels is not newly conquered (its old integration clock and
    // the spent rising's calm return with it); before, each crushed rising reset 'Recently conquered' (-30 happiness)
    // and the province rose again within weeks, over and over
    const back = old !== null && p.rebelHeld && p.rebelHeld.kid === newOwner && state.kingdoms[old]?.rebelOf === newOwner;
    const prevConq = back ? p.rebelHeld.conq : null;
    if (how === 'rebellion' && old !== null) p.rebelHeld = { kid: old, conq: p.conqueredDay ?? -9999 };
    else if (!back) p.rebelHeld = null;
    p.type = p.colony ? 'core' : 'core'; p.conqueredDay = back ? prevConq : p.coreOf.includes(newOwner) ? -9999 : state.day;
    if (back) { p.unrest = Math.min(p.unrest || 0, 40); p.rebelHeld = null; }
    if ((how === 'conquest' || how === 'treaty' || how === 'reconquest') && !back) { p.happiness = Math.min(p.happiness, 45); }
    if (!N.knownKingdoms) N.knownKingdoms = {};
  }
  // 1.1: conquest loot from the province's towns and a share of the loser's treasury (conquerors take more)
  if (how === 'conquest' && old !== null && newOwner !== null) {
    const O = state.kingdoms[old], N = state.kingdoms[newOwner];
    const mult = N.personality === 'conqueror' && !N.isPlayer ? 1.5 : 1;
    const share = O.res.gold > 0 ? O.res.gold * 0.1 / Math.max(1, O.provinces.length + 1) : 0;
    const gold = Math.round((p.pop * 0.25 + share) * mult);
    if (gold > 0) { book(state, N, gold); if (share > 0) book(state, O, -share); toPeople(state, N, -Math.min(gold - share, movedCoin)); if (gold - share > movedCoin) coinWorld(state).created += gold - share - movedCoin; N.lastLoot = { pid: p.id, gold, day: state.day }; }
  }
  if (old !== null && state.kingdoms[old].provinces.length === 0) eliminate(state, state.kingdoms[old], newOwner);
}
export function relocateCapital(state, K) {
  const cands = K.provinces.map((id) => state.provinces[id]).filter((p) => p.controller === K.id);
  const pool = cands.length ? cands : K.provinces.map((id) => state.provinces[id]);
  if (!pool.length) return;
  pool.sort((a, b) => b.pop - a.pop);
  K.capital = pool[0].id; K.capitalLost = true; // 1.4.2: costs one realm rank (culture/ranks.js)
  legitimacyEvent(state, K, LEGIT.capitalLost, 'the capital was lost'); K.stability = Math.max(0, K.stability - 10);
  chronicle(state, 'capital', `${K.name} moved its capital to ${pool[0].name}.`, [K.id], 2);
}
export function eliminate(state, K, by) {
  if (!K.alive) return;
  dissolveCoin(state, K, by); // 1.4.5.3: its coin passes to the victor (or the merchants)
  K.alive = false; K.fallen = state.day;
  for (const w of state.wars) if (w.active && (w.att.includes(K.id) || w.def.includes(K.id))) leaveWar(state, w, K.id);
  state.treaties = state.treaties.filter((t) => t.a !== K.id && t.b !== K.id);
  for (const f of state.federations) f.members = f.members.filter((m) => m !== K.id);
  for (const f of state.federations) if (f.members.length < 2) vaultDissolved(state, f); // 1.4.5.3: the vault's coin is paid out, not lost
  state.federations = state.federations.filter((f) => f.members.length >= 2);
  for (const c of state.coalitions) c.members = c.members.filter((m) => m !== K.id);
  state.coalitions = state.coalitions.filter((c) => c.target !== K.id && c.members.length >= 2);
  for (const id in state.armies) if (state.armies[id].owner === K.id) delete state.armies[id];
  for (const id in state.chars) { const c = state.chars[id]; if (c.alive && c.kingdomId === K.id) { c.kingdomId = by ?? null; c.post = null; c.exiled = K.id; } }
  chronicle(state, 'fall', `${K.name} has fallen${by != null && state.kingdoms[by] ? ' to ' + state.kingdoms[by].name : ''}.`, [K.id, ...(by != null ? [by] : [])], 3);
}
export { TREATY_TYPES };
