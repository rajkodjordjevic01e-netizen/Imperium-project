import { GREAT_POWER } from '../data/diplo.js';
import { areRivals } from './rivals.js';
import { LIMITS } from '../data/diplo.js';
import { crownTransfer } from '../economy/coin.js';
import { aiUse } from '../dev/usage.js';
import { admissionPasses } from './subjects.js';
import { addHonor, honorAcceptance, honorRefuses } from './standing.js';
import { HONOR, PRESTIGE } from '../data/diplo.js';
import { envoysFree, useEnvoy, needsEnvoy, embassyAcceptance, applyDemand, refuseDemand } from './greatpowers.js';
// Diplomatic actions available to every kingdom (player and AI alike). Each proposal is evaluated by the receiver
// with an explainable score: a list of [reason, value] pairs whose sum decides acceptance.
import { clamp } from '../core/util.js';
import { rel, dims, opinion, remember, adjust } from './relations.js';
import { addTreaty, findTreaty, hasTreaty, breakTreaty, alliesOf, federationOf, createFederation, coalitionAgainst, overlordOf, vassalsOf, treatiesOf, TREATY_TYPES, removeTreaty, leaveFederation, coalitionsOf } from './treaties.js';
import { isAtWar, warsOf, declareWar, makePeace, evaluatePeace, computeWarScore, sideOf, enemiesOf } from './wars.js';
import { chronicle, notify, activity } from '../events/history.js';
import { strength } from '../military/combat.js';
import { judgeProposal } from '../ai/answers.js';
import { findHeir, isAdult, age, livingOf } from '../dynasty/characters.js';
import { royalMarriage } from '../dynasty/lifecycle.js';
import { lvl } from '../economy/economy.js';
import { bordering, neighborsOf } from '../sim/newgame.js';

export const ACTIONS = {
  alliance: { name: 'Propose Alliance', desc: 'Mutual military support in all wars.' },
  defensive_pact: { name: 'Propose Defensive Pact', desc: 'Defend each other if attacked.' },
  nap: { name: 'Propose Non-Aggression Pact', desc: '10 years without war between you.' },
  trade: { name: 'Propose Trade Agreement', desc: 'Both earn gold from commerce. Requires Trade 2 (proposer).' },
  military_access: { name: 'Request Military Access', desc: 'Your armies may cross their land.' },
  marriage: { name: 'Propose Royal Marriage', desc: 'Wed an unmarried member of your family to theirs.' },
  vassalize: { name: 'Demand Vassalage', desc: 'Demand they submit as your vassal. Works on much weaker, fearful realms.' },
  tribute: { name: 'Demand Tribute', desc: 'Demand monthly gold payments for 5 years.' },
  federation: { name: 'Invite to Federation', desc: 'Found a federation (allies, or +50 opinion both ways) or invite them into yours (council vote, then they answer).' },
  coalition: { name: 'Invite to Coalition', desc: 'Join a league against a dominant power.' },
  guarantee: { name: 'Guarantee Independence', desc: 'Promise to defend them (no acceptance needed).' },
  gift: { name: 'Send Gift', desc: 'Send gold to improve relations.' },
  peace: { name: 'Offer Peace', desc: 'Propose terms to end a war.' },
  transfer: { name: 'Request Province', desc: 'Ask them to cede a border province for gold.' },
};

export function militaryPower(state, kid) {
  // cached per day: AI calls this thousands of times; intra-day staleness is acceptable for estimates
  const c = state._cache && state._cache.day === state.day ? state._cache : (state._cache = { day: state.day, power: {}, threats: {} });
  if (c.power[kid] !== undefined) return c.power[kid];
  return (c.power[kid] = rawPower(state, kid));
}
function rawPower(state, kid) {
  let s = 0; const K = state.kingdoms[kid];
  for (const id in state.armies) { const a = state.armies[id]; if (a.owner === kid) s += strength(a.units, K.mods); }
  for (const pid of K.provinces) s += strength(state.provinces[pid].garrison, K.mods) * 0.5;
  return s + 1;
}
/** Power of kid plus those obliged to defend it (optionally scaled) */
export function blocPower(state, kid, factor = 0.6) {
  let s = militaryPower(state, kid);
  for (const a of alliesOf(state, kid)) s += militaryPower(state, a) * factor;
  for (const v of vassalsOf(state, kid)) s += militaryPower(state, v) * 0.7;
  return s;
}

function baseReasons(state, from, to) {
  const out = [];
  const op = opinion(state, to, from); out.push(['Opinion of you', Math.round(op * 0.6)]);
  const d = dims(state, to, from);
  if (d.trust) out.push(['Trust', Math.round(d.trust * 0.3)]);
  const F = state.kingdoms[from], T = state.kingdoms[to];
  out.push(['Diplomatic reputation', Math.round((F.mods.acceptance || 0) + honorAcceptance(F))]);
  const emb = lvl(state.provinces[F.capital], 'embassy'); if (emb) out.push(['Your embassy', emb * 2 + embassyAcceptance(state, F)]); // 1.4: +5 per level on top of +2
  return out;
}
/** Evaluate a proposal from `from` to `to`. Returns { accept, score, reasons } */
export function evaluateProposal(state, from, to, type, data = {}) {
  const F = state.kingdoms[from], T = state.kingdoms[to];
  const r = baseReasons(state, from, to);
  const add = (l, v) => r.push([l, Math.round(v)]);
  const pFrom = blocPower(state, from), pTo = blocPower(state, to);
  const ratio = pFrom / pTo;
  const enemiesT = enemiesOf(state, to), enemiesF = enemiesOf(state, from);
  const sharedEnemy = enemiesT.some((e) => enemiesF.includes(e));
  const threatsTo = threatsOf(state, to);
  const sharedThreat = threatsTo.some((t) => threatsOf(state, from).includes(t));
  if (isAtWar(state, from, to) && type !== 'peace') return { accept: false, score: -999, reasons: [['You are at war', -999]] };
  if (['alliance', 'federation', 'defensive_pact'].includes(type) && honorRefuses(F)) return { accept: false, score: -999, reasons: [['Your honour is under 30: nobody trusts your word', -999]] }; // 1.4
  switch (type) {
    case 'alliance':
    case 'defensive_pact': {
      add('Base reluctance', type === 'alliance' ? -35 : -25);
      add('Your relative strength', clamp((ratio - 0.5) * 20, -20, 25));
      if (sharedEnemy) add('Common enemy', 30);
      if (sharedThreat) add('Common threat', 20);
      if (T.religion === F.religion) add('Same faith', 8);
      if (enemiesF.length && type === 'alliance') add('Would drag them into your wars', -12 * enemiesF.length);
      if (alliesOf(state, to).length >= 3) add('Already has many allies', -15);
      if (hasTreaty(state, 'marriage', from, to)) add('Royal marriage', 15);
      break;
    }
    case 'nap': add('Base', -5); add('They fear your strength', clamp((ratio - 1) * 15, -10, 25)); if (bordering(state, F, T)) add('Shared border', 5); break;
    case 'trade': {
      if ((F.techs.trade || 0) < 2) return { accept: false, score: -999, reasons: [['You need the Trade technology at level 2', -999]] };
      add('Base', 5); add('Mutual profit', 15); if (warsOf(state, from).length) add('You are at war (risky)', -10);
      if (T.personality === 'merchant') add('Merchant realm', 15);
      break;
    }
    case 'military_access': add('Base', -10); if (sharedEnemy) add('Common enemy', 25); break;
    case 'marriage': {
      add('Base', 0); if (hasTreaty(state, 'marriage', from, to)) add('Already related', -20);
      const fr = state.chars[F.rulerId], tr = state.chars[T.rulerId];
      if (fr && tr && fr.dynasty === tr.dynasty) add('Same dynasty', -30);
      add('Prestige', clamp((F.prestige - T.prestige) / 5, -10, 10));
      break;
    }
    case 'vassalize': {
      add('Base reluctance', -60);
      add('Your overwhelming strength', clamp((ratio - 2.5) * 18, -40, 60));
      add('Fear of you', dims(state, to, from).fear * 0.5);
      if (T.provinces.length > 4) add('Too large to submit', -10 * (T.provinces.length - 4));
      if (overlordOf(state, to) !== null) return { accept: false, score: -999, reasons: [['Already a vassal', -999]] };
      if (warsOf(state, to).length) add('Desperate in war', 15);
      break;
    }
    case 'tribute': add('Base reluctance', -45); add('Your strength', clamp((ratio - 1.5) * 20, -30, 45)); add('Fear', dims(state, to, from).fear * 0.4); break;
    case 'federation': add('Base', -20);
    if (hasTreaty(state, 'alliance', from, to)) add('Existing alliance', 25);
    else add('Not allied', opinion(state, to, from) >= 50 ? -10 : -30); // 1.4.7: close friends may found one without an alliance
    if (sharedThreat) add('Common threat', 15);
    if (federationOf(state, to)) add('Already in a federation', -100);
    { const f = federationOf(state, from); if (f && !admissionPasses(state, f, to)) add('The federation council votes against', -100); } // 1.4
    break;
    case 'coalition': {
      const target = data.target; const tgt = state.kingdoms[target];
      add('Base', -15);
      add('Fear of ' + tgt.short, dims(state, to, target).fear * 0.6 + dims(state, to, target).hostility * 0.5);
      add(tgt.short + ' is dominant', clamp((blocPower(state, target) / averagePower(state) - 2) * 15, -10, 30));
      if (alliesOf(state, to).includes(target)) add('Allied to ' + tgt.short, -80);
      add('Opinion of ' + tgt.short, -opinion(state, to, target) * 0.4);
      if (state.gpSuspect?.[to + ':' + target]) add('A Great Power on their border', GREAT_POWER.suspicion.coalitionAccept); // 1.4.6
      break;
    }
    case 'transfer': {
      const p = state.provinces[data.pid]; const gold = data.gold || 0;
      add('Base reluctance', -50); if (T.capital === data.pid) return { accept: false, score: -999, reasons: [['Never their capital', -999]] };
      add('Gold offered', gold / 60 - p.pop / 400); add('Your strength', clamp((ratio - 1.5) * 10, -10, 20));
      break;
    }
    case 'peace': {
      const w = state.wars.find((x) => x.id === data.war); if (!w) return { accept: false, score: -999, reasons: [['No such war', -999]] };
      computeWarScore(state, w);
      const s = evaluatePeace(state, w, to, data.terms);
      return { accept: s > 0, score: Math.round(s), reasons: [['War score / exhaustion / terms', Math.round(s)]] };
    }
    default: break;
  }
  // 1.4.6 Reckoner: an AI receiver adds what the treaty is worth to it (crowns against a month of its income)
  if (T.mind && (!T.isPlayer || T.autoManage) && type !== 'gift') add('Their interests', judgeProposal(state, T, F, type, data));
  const score = r.reduce((s, [, v]) => s + v, 0);
  // difficulty: worse diplomatic reasoning adds noise to AI judgement
  return { accept: score > 0, score, reasons: r };
}
export function threatsOf(state, kid) {
  militaryPower(state, kid);
  if (state._cache.threats[kid]) return state._cache.threats[kid];
  return (state._cache.threats[kid] = rawThreats(state, kid));
}
function rawThreats(state, kid) {
  // kingdoms with high hostility toward kid and much stronger, or currently at war with kid
  const out = new Set(enemiesOf(state, kid));
  const mine = militaryPower(state, kid);
  for (const n of neighborsOf(state, state.kingdoms[kid])) {
    const k = state.kingdoms[n];
    if (k.alive && militaryPower(state, k.id) > mine * 1.5 && dims(state, kid, k.id).hostility + dims(state, k.id, kid).hostility > 30) out.add(k.id);
  }
  return [...out];
}
export function averagePower(state) { const alive = state.kingdoms.filter((k) => k.alive); return alive.reduce((s, k) => s + militaryPower(state, k.id), 0) / Math.max(1, alive.length); }

/** Can `from` make this proposal at all (independent of acceptance)? */
export function canPropose(state, from, to, type, data = {}) {
  const F = state.kingdoms[from], T = state.kingdoms[to];
  if (!F?.alive || !T?.alive || from === to) return { ok: false, reason: 'Invalid target.' };
  if (state.pending.some((p) => p.type === 'proposal' && p.from === from && p.kind === type) && T.isPlayer) return { ok: false, reason: 'Proposal already pending.' };
  if (['alliance', 'defensive_pact', 'nap', 'trade', 'military_access'].includes(type) && hasTreaty(state, type, from, to)) return { ok: false, reason: `You already have a ${TREATY_TYPES[type].name}.` };
  if (type === 'peace') { const w = state.wars.find((x) => x.id === data.war); if (!w?.active) return { ok: false, reason: 'The war is over.' }; const v = termsValid(state, w, data.terms || { clauses: [] }, { offeredByLoser: !!data.terms?.winner && data.terms.winner !== sideOf(w, from) }); if (!v.ok) return v; } // 1.4.7
  if (type === 'alliance' && allianceBanned(state, from, to)) return { ok: false, reason: 'A peace treaty forbids this alliance for 10 years.' }; // 1.4.7
  if (type === 'alliance' && overlordOf(state, to) !== null && overlordOf(state, to) !== from) return { ok: false, reason: 'They are a vassal and cannot ally.' };
  if (type === 'marriage') { const pair = marriageCandidates(state, from, to, data.rel); if (!pair) return { ok: false, reason: 'No unmarried adults available on both sides.' }; }
  if (type === 'trade' && (F.techs.trade || 0) < 2) return { ok: false, reason: 'Requires Trade technology level 2.' };
  if (type === 'federation') { const c = federationOf(state, from) ? canInvite(state, from, to) : canFound(state, from, to); if (!c.ok) return c; } // 1.4.7
  if (type === 'vassalize' && overlordOf(state, from) !== null) return { ok: false, reason: 'A vassal cannot take vassals.' };
  if (type === 'vassalize' && vassalsOf(state, from).length >= 2 + (F.mods.vassals || 0)) return { ok: false, reason: 'Vassal capacity reached (research Vassal Administration).' };
  if (type === 'gift' && F.res.gold < (data.gold || 0)) return { ok: false, reason: 'Not enough gold.' };
  if (type === 'transfer' && (state.provinces[data.pid]?.owner !== to)) return { ok: false, reason: 'They do not own that province.' };
  if (type === 'transfer' && F.res.gold < (data.gold || 0)) return { ok: false, reason: 'Not enough gold.' };
  if (type === 'coalition' && (data.target === to || data.target === from)) return { ok: false, reason: 'Invalid coalition target.' };
  // 1.4.6 limits (Rajko): 3 allies, 3 non-aggression pacts, 3 defensive pacts, 2 royal marriages, 1 federation, 3 coalitions; nothing with a rival
  if (['alliance', 'defensive_pact', 'nap', 'marriage', 'federation'].includes(type) && areRivals(state, from, to)) return { ok: false, reason: 'You cannot sign a treaty with a rival.' };
  const count = (kid, tt) => state.treaties.filter((x) => x.type === tt && (x.a === kid || x.b === kid)).length;
  const lim = { alliance: LIMITS.allies, nap: LIMITS.naps, defensive_pact: LIMITS.defensivePacts, marriage: LIMITS.marriages }[type];
  if (lim != null) { if (count(from, type) >= lim) return { ok: false, reason: `At most ${lim} at a time.` }; if (count(to, type) >= lim) return { ok: false, reason: `They already have ${lim}.` }; }
  if (type === 'coalition' && (coalitionsOf(state, to).length >= LIMITS.coalitions && !coalitionsOf(state, to).some((c) => c.target === data.target))) return { ok: false, reason: `They are already in ${LIMITS.coalitions} coalitions.` };
  if (type === 'coalition' && (coalitionsOf(state, from).length >= LIMITS.coalitions && !coalitionsOf(state, from).some((c) => c.target === data.target))) return { ok: false, reason: `You are already in ${LIMITS.coalitions} coalitions.` };
  // 1.4: demanding vassalage and guaranteeing cost prestige; every proposal ties up an envoy for 30 days
  if (type === 'vassalize' && (F.prestige || 0) < PRESTIGE.demandVassal) return { ok: false, reason: `Needs ${PRESTIGE.demandVassal} prestige.` };
  if (type === 'guarantee' && (F.prestige || 0) < 5) return { ok: false, reason: 'Needs 5 prestige.' };
  if (needsEnvoy(type) && envoysFree(state, F) <= 0) return { ok: false, reason: 'No free envoys (each proposal ties one up for 30 days; build an Embassy).' };
  return { ok: true };
}
/** Royal marriage pair. 1.4.2: the proposer may name its own relative (rel); the other dynasty offers the unmarried
 * adult of the opposite sex closest in age (each family manages only its own members). */
export function marriageCandidates(state, from, to, rel = null) {
  const pick = (kid) => {
    const K = state.kingdoms[kid];
    return livingOf(state, kid).filter((c) => c.spouse == null && isAdult(state, c) && age(state, c) < 40 && c.dynasty === K.dynasty && !c.captive);
  };
  const A = pick(from).filter((c) => rel == null || c.id === rel), B = pick(to);
  for (const a of A) { const b = B.filter((x) => x.gender !== a.gender).sort((x, y) => Math.abs(x.born - a.born) - Math.abs(y.born - a.born))[0]; if (b) return [a, b]; }
  return null;
}
/** Make a proposal. AI receivers answer immediately; player receivers get a pending decision. */
export function propose(state, from, to, type, data = {}, rng) {
  const c = canPropose(state, from, to, type, data); if (!c.ok) return c;
  const F = state.kingdoms[from], T = state.kingdoms[to];
  aiUse(state, F, 'proposal'); if (type === 'guarantee') aiUse(state, F, 'guarantee');
  if (needsEnvoy(type)) useEnvoy(state, F);
  if (type === 'guarantee') F.prestige -= 5;
  if (type === 'gift') {
    crownTransfer(state, F, T, data.gold);
    remember(state, to, from, 'gift', Math.min(2, data.gold / 500));
    adjust(state, to, from, { trust: Math.min(10, data.gold / 100) });
    return { ok: true, accepted: true, msg: `${T.name} gratefully accepted your gift.` };
  }
  if (type === 'guarantee') {
    addTreaty(state, 'guarantee', from, to);
    remember(state, to, from, 'defended_us', 0.5);
    chronicle(state, 'treaty', `${F.name} guaranteed the independence of ${T.name}.`, [from, to], 2);
    return { ok: true, accepted: true, msg: `You now guarantee ${T.name}.` };
  }
  if (T.isPlayer && !T.autoManage) {
    state.pending.push({ id: state.nextId++, type: 'proposal', kind: type, from, data, day: state.day });
    notify(state, `${F.name} proposes: ${(ACTIONS[type]?.name || type).replace(/^(Propose|Demand|Request|Invite to|Offer|Send) /, '').toLowerCase()}.`, 'diplomacy', 'proposal');
    return { ok: true, pending: true };
  }
  const ev = evaluateProposal(state, from, to, type, data);
  // AI reasoning quality: noise based on difficulty
  const noise = rng ? (rng.next() - 0.5) * 20 * (1 - (state.diffParams?.diploReason ?? 0.8)) : 0;
  const accept = ev.score + noise > 0;
  if (!accept) { remember(state, from, to, 'rejected_proposal', 0.3); return { ok: true, accepted: false, evaluation: ev, msg: `${T.name} rejected the proposal.` }; }
  applyProposal(state, from, to, type, data);
  return { ok: true, accepted: true, evaluation: ev, msg: `${T.name} accepted: ${ACTIONS[type]?.name || type}.` };
}
export function applyProposal(state, from, to, type, data = {}) {
  const F = state.kingdoms[from], T = state.kingdoms[to];
  switch (type) {
    case 'alliance': case 'defensive_pact': case 'nap': case 'trade': case 'military_access':
      addTreaty(state, type, from, to); chronicle(state, 'treaty', `${F.name} and ${T.name} signed a ${TREATY_TYPES[type].name}.`, [from, to], type === 'alliance' ? 3 : 2); break;
    case 'marriage': { const pair = marriageCandidates(state, from, to, data.rel); if (pair) royalMarriage(state, from, to, pair[0], pair[1]); break; }
    case 'vassalize': F.prestige = (F.prestige || 0) - PRESTIGE.demandVassal; addTreaty(state, 'vassal', from, to, { rate: 0.15, since: state.day });
    T.overlord = from;
    for (const t of state.treaties.filter((x) => x.type === 'alliance' && (x.a === to || x.b === to))) removeTreaty(state, t);
    leaveFederation(state, to);
    chronicle(state, 'vassal', `${T.name} submitted as a vassal of ${F.name}.`, [from, to], 3);
    break;
    case 'tribute': addTreaty(state, 'tribute', to, from, { gold: data.gold || Math.round(Math.max(20, (T.stats.prod?.gold || 50) * 4)), years: 5 });
    chronicle(state, 'tribute', `${T.name} agreed to pay tribute to ${F.name}.`, [from, to], 2);
    break;
    case 'federation': { const f = federationOf(state, from); if (f) { if (canInvite(state, from, to).ok && inviteVote(state, f, from, to).passed) { f.members.push(to); chronicle(state, 'federation', `${T.name} joined the ${f.name}.`, [to, from], 2); } } else if (canFound(state, from, to).ok) createFederation(state, from, to, data.name); break; }
    case 'coalition': {
      let co = coalitionAgainst(state, data.target);
      if (!co) {
        co = { id: state.nextId++, target: data.target, members: [from], formed: state.day, leader: from };
        state.coalitions.push(co);
        chronicle(state, 'coalition', `A coalition formed against ${state.kingdoms[data.target].name}, led by ${F.name}.`, [from, data.target], 3);
      }
      if (!co.members.includes(to)) { co.members.push(to); chronicle(state, 'coalition', `${T.name} joined the coalition against ${state.kingdoms[data.target].name}.`, [to, data.target], 2); }
      break;
    }
    case 'transfer': { const p = state.provinces[data.pid]; crownTransfer(state, F, T, data.gold); transferForGold(state, p, from); chronicle(state, 'transfer', `${T.name} sold ${p.name} to ${F.name} for ${data.gold} gold.`, [from, to], 2); break; }
    case 'peace': { const w = state.wars.find((x) => x.id === data.war); if (w) makePeace(state, w, data.terms); break; }
  }
}
import { transferProvince } from './wars.js';
import { allianceBanned } from './peaceapply.js';
import { canFound, canInvite, inviteVote } from './federation.js';
import { termsValid } from './peacetable.js';
function transferForGold(state, p, to) { transferProvince(state, p, to, 'treaty'); p.conqueredDay = state.day - 400; }

/** Player answer to a pending proposal */
export function answerPending(state, pendingId, accept, rng) {
  const i = state.pending.findIndex((p) => p.id === pendingId); if (i < 0) return { ok: false };
  const p = state.pending[i]; state.pending.splice(i, 1);
  const me = state.playerId;
  if (p.type === 'proposal') {
    if (accept) {
      if (p.kind === 'peace') {
        const w = state.wars.find((x) => x.id === p.data.war);
        if (w && w.active) makePeace(state, w, p.data.terms);
      } else if (p.kind.startsWith('gp_')) applyDemand(state, p.from, me, p.kind, p.data);
      else applyProposal(state, p.from, me, p.kind, p.data);
    }
    else if (p.kind.startsWith('gp_')) refuseDemand(state, p.from, me, p.kind);
    else remember(state, p.from, me, 'rejected_proposal', 0.5);
    return { ok: true };
  }
  if (p.type === 'call_to_arms') {
    const w = state.wars.find((x) => x.id === p.war);
    if (w && w.active) {
      if (accept) { joinWarSide(state, w, me, p.side); remember(state, p.from, me, 'helped_in_war', 0.5); }
      else {
        remember(state, p.from, me, 'refused_call');
        const t = findTreaty(state, 'alliance', me, p.from) || findTreaty(state, 'defensive_pact', me, p.from);
        if (t) {
          removeTreaty(state, t);
          addHonor(state, state.kingdoms[me], HONOR.refuseCall, 'refused a call to arms');
          notify(state, `Your pact with ${state.kingdoms[p.from].name} is void because you refused to help.`, 'warning');
        }
      }
    }
    return { ok: true };
  }
  return { ok: false };
}
import { joinWar } from './wars.js';
function joinWarSide(state, w, kid, side) { joinWar(state, w, kid, side); }

/** Player/AI: break a treaty voluntarily */
export function cancelTreaty(state, kid, treatyId) {
  const t = state.treaties.find((x) => x.id === treatyId); if (!t || (t.a !== kid && t.b !== kid)) return { ok: false, reason: 'No such treaty.' };
  if (t.type === 'vassal' && t.b === kid) return { ok: false, reason: 'A vassal must fight for independence.' };
  if (['trade', 'military_access'].includes(t.type)) { removeTreaty(state, t); return { ok: true }; }
  if (t.type === 'vassal' && t.a === kid) { removeTreaty(state, t); state.kingdoms[t.b].overlord = null; return { ok: true }; }
  breakTreaty(state, t, kid, 'by renouncing it'); return { ok: true };
}
export { declareWar, makePeace, isAtWar, warsOf, enemiesOf, sideOf, findHeir };
