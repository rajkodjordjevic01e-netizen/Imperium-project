// 1.4.6 Reckoner: answers. Decisions an AI realm takes on the spot when another realm or the world asks something of it:
// calls to arms, proposals, peace terms, Great Power demands, prisoners, house demands, events, vassal types.
// Each one is the same sum as everywhere else: what saying yes is worth in crowns against saying no.
// Rajko's rule: an ally's call to arms is answered (refusing is betrayal) unless joining would break the realm itself.
import { clamp } from '../core/util.js';
import { HONOR, VASSAL_TYPES } from '../data/diplo.js';
import { alliesOf, findTreaty, overlordOf } from '../diplomacy/treaties.js';
import { warsOf, sideOf, peaceCost } from '../diplomacy/wars.js';
import { opinion } from '../diplomacy/relations.js';
import { militaryPower, blocPower } from '../diplomacy/actions.js';
import { provinceYield, landWorth } from './model.js';
import { odds, dangerOf, conquestOption } from './security.js';
import { mayTurnOn } from './memory.js';
import { answerHouseDemand } from './court.js';
import { ledger } from './exchequer.js';

const mindOf = (k) => k?.mind || null;
const L0 = (state, k) => ledger(state, k, k.mind, k.mind.knobs);
const pw = (k, s) => (k.mind?.pers?.[s] ?? 1);

/** Call to arms. Obligated (ally, pact, overlord, guarantee): join unless the home front is breaking. Otherwise, worth. */
export function answerCall(state, K, caller, enemyLeader, wars) {
  if (!mindOf(K)) return opinion(state, K.id, caller) > 20;
  const obligated = alliesOf(state, K.id).includes(caller) || !!findTreaty(state, 'defensive_pact', K.id, caller) || overlordOf(state, K.id) === caller || !!findTreaty(state, 'guarantee', K.id, caller);
  if (enemyLeader != null && !mayTurnOn(state, K, enemyLeader) && !obligated) return false;
  if (obligated) return !(K.mind.guardBreached && wars >= 1) && !(wars >= 2 && (K.warExhaustion || 0) > 60);
  // a free choice: the caller's goodwill and a share of the spoils, against the war's cost and the risk of losing
  const L = L0(state, K);
  const p = odds(blocPower(state, caller) / Math.max(1, blocPower(state, enemyLeader)));
  const worth = p * L.inc * 3 + Math.max(0, opinion(state, K.id, caller)) * L.inc * 0.05 - (1 - p) * L.inc * 4 - wars * L.inc * 3;
  return worth > 0;
}

/** Prisoners after a won battle: release (honour, goodwill), press them into our ranks, or put them to the sword. */
export function prisonerChoice(state, k, pr) {
  if (!mindOf(k)) return { soldiers: 'release', general: 'ransom' };
  const L = L0(state, k), m = k.mind;
  const n = pr.total || 0;
  const stillFoe = pr.from != null && warsOf(state, k.id).some((w) => { const a = sideOf(w, k.id), b = sideOf(w, pr.from); return a && b && a !== b; });
  const sw = m.soldierWorth || 30;
  const release = HONOR.releasePrisoners * L.honour - (stillFoe ? n * sw * 0.4 : 0);
  const recruit = n * 0.3 * sw * ((m.armyGap || 0) > 0 || m.atWar ? 1 : 0.3) - (stillFoe ? n * 0.7 * sw * 0.4 : 0);
  const execute = HONOR.executePrisoners * L.honour; // the enemy loses them too, but so does our name
  const best = [['release', release], ['recruit', recruit], ['execute', execute + (stillFoe ? n * sw * 0.4 : 0)]].sort((a, b) => b[1] - a[1])[0][0];
  const general = pr.general == null ? null : (stillFoe && (state.chars[pr.general]?.skills?.martial || 0) >= 7 ? 'hostage' : 'ransom');
  return { soldiers: best, general };
}

/**
 * The receiver's interest in a proposal, in acceptance points (evaluateProposal adds it to the game's reasons):
 * the worth of the treaty to the receiver in crowns, against a month of its income per 10 points.
 */
export function judgeProposal(state, T, F, type, data = {}) {
  if (!mindOf(T)) return 0;
  const L = L0(state, T);
  const D = dangerOf(state, T, L), d0 = D(0);
  const fp = militaryPower(state, F.id);
  let w = 0;
  if (type === 'alliance') w = d0 - D(fp * 0.6, F.id) - (warsOf(state, F.id).length ? L.inc * 3 : 0) - conquestOption(state, T, F.id, L);
  else if (type === 'defensive_pact') w = d0 - D(fp * 0.4, F.id) - conquestOption(state, T, F.id, L); // off-limits afterwards, as an ally
  else if (type === 'nap') w = (d0 - D(0, F.id)) - conquestOption(state, T, F.id, L);
  else if (type === 'trade') w = L.inc * 0.5;
  else if (type === 'marriage') w = L.inc * 0.3 + (d0 - D(fp * 0.1, F.id)) - conquestOption(state, T, F.id, L); // a marriage swears off war on them
  else if (type === 'federation') w = d0 - D(fp * 0.3, F.id);
  else if (type === 'coalition') { const X = data.target; w = X != null ? d0 - D(0, X) - L.inc : 0; }
  else if (type === 'vassalize' || type === 'tribute') {
    // submitting: the war it avoids against what it costs
    const p = odds(blocPower(state, F.id) / Math.max(1, blocPower(state, T.id)));
    const war = p * (L.inc * 6 + T.provinces.slice(0, 2).reduce((s, pid) => s + (state.provinces[pid].stats ? provinceYield(state, T, state.provinces[pid]) : 0), 0) * L.A * 0.6);
    const price = type === 'vassalize' ? L.inc * VASSAL_TYPES.feudal.rate * L.A + L.inc * 4 : (data.gold || L.inc * 0.1) * 60;
    w = war * 0.5 - price; // a demand is only a threat until the war is declared
  }
  return clamp(w / Math.max(1, L.inc) * 2, -30, 30);
}

/** Peace terms, as the AI judge sees them: accepting against fighting on (positive accepts). */
export function judgePeace(state, w, judge, terms) {
  const K = state.kingdoms[judge]; if (!mindOf(K)) return null;
  const L = L0(state, K);
  const side = sideOf(w, judge); if (!side) return -999;
  const other = side === 'att' ? 'def' : 'att';
  const myScore = side === 'att' ? w.score : -w.score;
  // odds of fighting on: the field armies and the score
  let mine = 0, theirs = 0;
  for (const kid of w[side]) mine += militaryPower(state, kid);
  for (const kid of w[other]) theirs += militaryPower(state, kid);
  const p = clamp(odds(mine / Math.max(1, theirs)) * 0.6 + (0.5 + myScore / 200) * 0.4, 0.02, 0.98);
  const pv = (pids) => landWorth(state, K, L, pids);
  const enemyLeader = state.kingdoms[other === 'att' ? w.attLeader : w.defLeader];
  const mineHeld = K.provinces.filter((pid) => w[other].includes(state.provinces[pid].controller));
  const theirsHeld = (enemyLeader?.provinces || []).filter((pid) => w[side].includes(state.provinces[pid].controller));
  const month = (K.stats?.armyUpkeep?.gold || 0) * 30 * 0.5 + (K.mind.guardBreached ? L.inc * 2 : 0) + (K.warExhaustion || 0) * L.inc * 0.01;
  // the war's own aim still in reach counts too (a war is not given up before its armies have marched)
  const aimLeft = (w.aiAim?.[judge]?.provinces || []).filter((pid) => state.provinces[pid]?.owner != null && state.provinces[pid].owner !== judge && !theirsHeld.includes(pid));
  // the aim stays in reach for the campaign's planned months and fades over half as many again (as in war.js)
  const M = w.aiAim?.[judge]?.months || 14, gone = (state.day - w.start) / 30;
  const young = clamp(1 - (gone - M) / (0.5 * M), 0, 1);
  const fightOn = p * (pv(theirsHeld.slice(0, 2)) + pv(aimLeft.slice(0, 2)) * young) - (1 - p) * pv(mineHeld.slice(0, 2)) - month * 6;
  let accept = 0;
  const iWin = terms.winner === side, iLose = terms.winner && terms.winner !== side;
  if (terms.type === 'cede') accept = (iWin ? 1 : -1) * pv(terms.provinces || []);
  else if (terms.type === 'tribute') accept = (iWin ? 1 : -1) * (terms.gold || 0) * 60 * 0.6;
  else if (terms.type === 'vassalize') accept = iLose ? -(L.inc * VASSAL_TYPES.feudal.rate * L.A + L.inc * 6) : L.inc * 6;
  else if (terms.type === 'independence') accept = iLose ? -L.inc * 8 : L.inc * 8;
  if (terms.gold && terms.type !== 'tribute') accept += (iWin ? 1 : -1) * terms.gold;
  const margin = (K.mind.knobs?.peaceMargin ?? 0.5) * L.inc * 0.5;
  void peaceCost;
  return (accept - fightOn + margin) / Math.max(1, L.inc) * 10;
}

/** A Great Power's demand (tribute or enforced peace): pay, or take the casus belli they gain and the war it may bring. */
export function judgeDemand(state, kid, target, kind, data) {
  const T = state.kingdoms[target]; if (!mindOf(T)) return null;
  const L = L0(state, T);
  const p = odds(blocPower(state, kid) / Math.max(1, blocPower(state, target)));
  const warRisk = 0.35 * p * (L.inc * 6 + L.inc * 0.5 * L.A * 0.3);
  if (kind === 'gp_tribute') return (warRisk - L.inc * (data.rate || 0.05) * 60) / Math.max(1, L.inc) * 10;
  if (kind === 'gp_enforce_peace') { const w = state.wars.find((x) => x.id === data.war); if (!w) return -999; const s = judgePeace(state, w, target, { type: 'white' }); return (s ?? 0) + warRisk / Math.max(1, L.inc) * 5; }
  return 0;
}

/** House demands (houses.js). */
export function houseDemand(state, k, h, d) { return mindOf(k) ? answerHouseDemand(state, k, h, d, L0(state, k)) : true; }

/** Events: each option is tagged with what it serves; the realm prices those needs from its own situation. */
export function eventChoice(state, k, ev, data, canAfford) {
  const m = mindOf(k);
  const L = m ? L0(state, k) : null;
  const need = {
    economy: L ? Math.max(0.5, L.gp) : 1, trade: L ? Math.max(0.5, L.gp) * 0.8 : 1,
    military: m?.atWar || m?.plan?.type === 'prepare' ? 1.6 : 0.6, defense: m?.guardBreached || (m?.danger || 0) > (L?.inc || 0) * 6 ? 1.6 : 0.8,
    aggression: m ? 0.5 + (m.pers?.aggression ?? 1) * 0.3 : 1, diplomacy: 0.9, research: 1, espionage: 0.6,
  };
  let best = 0, bs = -Infinity;
  ev.options.forEach((o, i) => {
    const cost = o.cost ? o.cost(state, k, data) : null;
    if (!canAfford(k, cost)) return;
    let s = 0; for (const key in o.ai || {}) s += (need[key] ?? 1) * o.ai[key];
    if (cost?.gold && L) s -= cost.gold / Math.max(1, L.inc) * L.gp;
    if (s > bs) { bs = s; best = i; }
  });
  return best;
}

/** Vassal type an AI overlord sets: march on a hostile frontier (defence), else the larger of tribute and levies. */
export function vassalType(state, O, V) {
  const frontier = V.provinces.some((pid) => state.provinces[pid].neighbors.some((n) => { const q = state.provinces[n.id]; return q.owner != null && q.owner !== O.id && q.owner !== V.id && opinion(state, O.id, q.owner) < -20; }));
  if (frontier && !(O.mind?.plan?.type === 'prepare')) return 'march';
  const vpow = militaryPower(state, V.id), vinc = (V.stats?.prod?.gold || 0) * 30;
  const perPower = (O.mind?.soldierWorth || 30) / 12 / Math.max(0.5, militaryPower(state, O.id) / Math.max(1, (O.stats?.soldiers || 1)));
  const feudal = vinc * VASSAL_TYPES.feudal.rate + vpow * VASSAL_TYPES.feudal.levy * perPower * (O.mind?.atWar || O.mind?.plan?.type === 'prepare' ? 1 : 0.3);
  const tributary = vinc * VASSAL_TYPES.tributary.rate;
  return feudal >= tributary ? 'feudal' : 'tributary';
}
/** War ended (makePeace): record whether each AI war-maker met its aim (journal: AI wars ended with aim met). */
export function warEnded(state, w, terms, winnerSide) {
  for (const kid in w.aiGoal || {}) {
    const k = state.kingdoms[kid]; if (!k?.mind || w._aimDone?.[kid]) continue;
    (w._aimDone || (w._aimDone = {}))[kid] = true;
    const side = sideOf(w, +kid);
    const aim = w.aiAim?.[kid]?.provinces || [];
    const owns = aim.some((pid) => state.provinces[pid]?.owner === +kid);
    const met = terms.type === 'end' ? owns || !state.kingdoms[side === 'att' ? w.defLeader : w.attLeader]?.alive
      : side === winnerSide && terms.type !== 'white' && (terms.type !== 'cede' || !aim.length || (terms.provinces || []).some((pid) => aim.includes(pid)) || owns);
    const st = k.mind.stats; if (met) st.aimsMet = (st.aimsMet || 0) + 1; else st.aimsFailed = (st.aimsFailed || 0) + 1;
    // calibration: the odds it went to war on against what came of it (journal: ai.oddsCalibration)
    const o = w.aiAim?.[kid]?.odds; if (o != null && w.aiGoal[kid] === 'conquest') { const b = String(Math.min(9, Math.floor(o * 10))); st.calib = st.calib || {}; const c = st.calib[b] || (st.calib[b] = [0, 0]); c[0]++; if (met) c[1]++; }
    // 1.4.6.6: the war weariness this war really added against what its plan expected (security.js exhaustionCalibration)
    const A = w.aiAim?.[kid];
    if (A?.ex != null && A.ex0 != null) { const real = Math.max(0, Math.max(k.mind.exWar || 0, k.warExhaustion || 0) - A.ex0); st.exCal = st.exCal || [0, 0]; st.exCal[0] += A.ex; st.exCal[1] += real; }
    // and the land it took, watched for five years for a rising (security.js conquestRiseRate)
    if (side === winnerSide && terms.type === 'cede') {
      const L = state.aiConquests || (state.aiConquests = { open: [], rose: 0, held: 0 });
      for (const pid of terms.provinces || []) if (state.provinces[pid]?.owner === +kid) L.open.push({ pid, kid: +kid, day: state.day });
    }
    if (k.mind.plan?.type === 'war' && k.mind.plan.war === w.id) k.mind.plan = { type: 'develop', target: null, worth: 0, why: 'Recover and grow.', since: state.day };
  }
}
void pw;
