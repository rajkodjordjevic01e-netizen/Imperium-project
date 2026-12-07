import { aiUse } from '../dev/usage.js';
// 1.4 Great Power actions, prestige spending and envoys (docs/DESIGN_1_4.md sections 6 and 7).
// Every action is available to the player and the AI through the same functions; the AI picks by personality.
import { DAYS_PER_YEAR, clamp } from '../core/util.js';
import { GREAT_POWER, PRESTIGE, ENVOYS } from '../data/diplo.js';
import { isGreatPower, powerScore, addThreat } from './standing.js';
import { addClaim } from './casusbelli.js';
import { addTreaty, hasTreaty, overlordOf, federationOf, alliesOf } from './treaties.js';
import { sideOf, computeWarScore, makePeace, peaceCost, warsOf } from './wars.js';
import { adjust, remember } from './relations.js';
import { chronicle, notify, activity } from '../events/history.js';
import { lvl } from '../economy/economy.js';
import { pendingCrown, canCrown, crown } from '../culture/ranks.js';
import { neighborsOf } from '../sim/newgame.js';

const GA = GREAT_POWER.actions;

// ---------- envoys ----------
export const embassyLevel = (state, k) => (k?.capital != null && state.provinces[k.capital] ? lvl(state.provinces[k.capital], 'embassy') : 0);
export const envoyCap = (state, k) => ENVOYS.base + ENVOYS.perEmbassy * embassyLevel(state, k);
const busy = (state, k) => (k.envoyJobs || []).filter((d) => d > state.day).length;
export const envoysFree = (state, k) => envoyCap(state, k) - busy(state, k);
/** Ties up one envoy for `days`. */
export function useEnvoy(state, k, days = ENVOYS.proposalDays) {
  k.envoyJobs = (k.envoyJobs || []).filter((d) => d > state.day);
  k.envoyJobs.push(state.day + days);
}
/** Proposals that need an envoy (peace offers and gifts do not). */
export const needsEnvoy = (type) => !['peace', 'gift'].includes(type);
/** Embassy acceptance bonus for a proposal (score points; +5 per level). */
export const embassyAcceptance = (state, k) => embassyLevel(state, k) * ENVOYS.acceptPerLevel;
/** Embassy 5 reveals the casus belli rivals hold against you. */
export const revealsCb = (state, k) => embassyLevel(state, k) >= ENVOYS.revealCbLevel;

// ---------- Great Power actions ----------
const spheresOf = (state, kid) => state.treaties.filter((t) => t.type === 'sphere' && t.a === kid);
export const sphereHolder = (state, kid) => state.treaties.find((t) => t.type === 'sphere' && t.b === kid)?.a ?? null;
const pay = (k, n) => { k.prestige = (k.prestige || 0) - n; };

/** Can kingdom `kid` take Great Power action `act` against `target`? (target is a war id for enforce_peace and congress) */
export function canGpAction(state, kid, act, target, data = {}) {
  const k = state.kingdoms[kid], a = GA[act];
  if (!a) return { ok: false, reason: 'Unknown action.' };
  if (!k?.alive) return { ok: false, reason: 'Invalid realm.' };
  if (!isGreatPower(state, kid)) return { ok: false, reason: 'Only a Great Power can do this.' };
  if ((k.prestige || 0) < a.prestige) return { ok: false, reason: `Needs ${a.prestige} prestige (you have ${Math.floor(k.prestige || 0)}).` };
  if (act !== 'guarantee' && envoysFree(state, k) <= 0) return { ok: false, reason: 'No free envoys (build an Embassy).' };
  if (act === 'enforce_peace' || act === 'congress') {
    const w = state.wars.find((x) => x.id === target && x.active);
    if (!w) return { ok: false, reason: 'No such war.' };
    if (sideOf(w, kid)) return { ok: false, reason: 'You are fighting in this war.' };
    if (w.goal === 'civil_war') return { ok: false, reason: 'A civil war is an internal matter.' };
    if (act === 'congress' && w.att.length + w.def.length < 3 && (state.day - w.start) < DAYS_PER_YEAR) return { ok: false, reason: 'Only for big wars (3+ realms or over a year long).' };
    return { ok: true };
  }
  const T = state.kingdoms[target];
  if (!T?.alive || target === kid) return { ok: false, reason: 'Invalid target.' };
  if (act === 'demand_tribute') {
    if (powerScore(state, target) >= powerScore(state, kid) * a.maxRatio) return { ok: false, reason: 'They have more than half your power.' };
    if (hasTreaty(state, 'gp_tribute', kid, target)) return { ok: false, reason: 'They already pay you.' };
    if (overlordOf(state, target) === kid) return { ok: false, reason: 'Your own vassal.' };
  }
  if (act === 'sphere') {
    if (spheresOf(state, kid).length >= a.max) return { ok: false, reason: `At most ${a.max} realms in your sphere.` };
    if (sphereHolder(state, target) != null) return { ok: false, reason: 'Already in a sphere of influence.' };
    if (isGreatPower(state, target)) return { ok: false, reason: 'Great Powers cannot be in a sphere.' };
    if (!neighborsOf(state, k).includes(target)) return { ok: false, reason: 'Must be a neighbour.' };
    if (powerScore(state, target) >= powerScore(state, kid) * 0.5) return { ok: false, reason: 'Only small neighbours (under half your power).' };
  }
  if (act === 'guarantee' && hasTreaty(state, 'guarantee', kid, target)) return { ok: false, reason: 'Already guaranteed.' };
  if (act === 'arbitrate') {
    const other = data.other; if (other == null || !state.kingdoms[other]?.alive) return { ok: false, reason: 'Choose the second realm.' };
    const n = (state.incidents?.[target + ':' + other]?.length || 0) + (state.incidents?.[other + ':' + target]?.length || 0);
    if (!n) return { ok: false, reason: 'No border friction between them.' };
  }
  return { ok: true };
}

/** A rival Great Power may pay the same prestige to contest; the stronger power wins. Returns the winner's id. */
function contest(state, kid, act, victims, rng) {
  const cost = GA[act].prestige;
  const rivals = (state.greatPowers || []).filter((g) => g !== kid && !victims.includes(g) && state.kingdoms[g]?.alive && !state.kingdoms[g].isPlayer
    && (state.kingdoms[g].prestige || 0) >= cost * 1.5
    && victims.some((v) => alliesOf(state, g).includes(v) || sphereHolder(state, v) === g || hasTreaty(state, 'guarantee', g, v) || overlordOf(state, v) === g));
  for (const g of rivals) {
    const G = state.kingdoms[g];
    if (rng && !rng.chance(0.6)) continue;
    pay(G, cost);
    const win = powerScore(state, g) > powerScore(state, kid) ? g : kid;
    chronicle(state, 'great_power', `${G.name} contested ${state.kingdoms[kid].name}'s ${GA[act].name}; ${state.kingdoms[win].name} prevailed.`, [kid, g], 2);
    if (win === g) { remember(state, kid, g, 'insulted', 0.5); return g; }
  }
  return kid;
}

/** Take a Great Power action. AI targets answer at once; the player gets a pending decision for demands. */
export function gpAction(state, kid, act, target, data = {}, rng) {
  const c = canGpAction(state, kid, act, target, data); if (!c.ok) return c;
  const K = state.kingdoms[kid], a = GA[act];
  pay(K, a.prestige);
  if (a.threat) addThreat(state, K, a.threat, a.name);
  if (act !== 'guarantee') useEnvoy(state, K, ENVOYS.gpActionDays);
  switch (act) {
    case 'enforce_peace': {
      const w = state.wars.find((x) => x.id === target);
      if (contest(state, kid, act, [w.attLeader, w.defLeader], rng) !== kid) return { ok: true, contested: true, msg: 'A rival Great Power blocked your demand.' };
      return demandOf(state, kid, w.attLeader, 'gp_enforce_peace', { war: w.id }, rng);
    }
    case 'demand_tribute': {
      if (contest(state, kid, act, [target], rng) !== kid) return { ok: true, contested: true, msg: 'A rival Great Power blocked your demand.' };
      const ratio = powerScore(state, target) / Math.max(1, powerScore(state, kid));
      const rate = a.rate[0] + (a.rate[1] - a.rate[0]) * clamp(1 - ratio / a.maxRatio, 0, 1);
      return demandOf(state, kid, target, 'gp_tribute', { rate: Math.round(rate * 100) / 100 }, rng);
    }
    case 'sphere': {
      if (contest(state, kid, act, [target], rng) !== kid) return { ok: true, contested: true, msg: 'A rival Great Power blocked your claim.' };
      addTreaty(state, 'sphere', kid, target);
      adjust(state, target, kid, { trust: 5 });
      chronicle(state, 'great_power', `${state.kingdoms[target].name} fell into the sphere of influence of ${K.name}.`, [kid, target], 2);
      return { ok: true, msg: `${state.kingdoms[target].name} is now in your sphere of influence.` };
    }
    case 'guarantee': {
      addTreaty(state, 'guarantee', kid, target);
      remember(state, target, kid, 'defended_us', 0.5);
      chronicle(state, 'treaty', `${K.name} guaranteed the independence of ${state.kingdoms[target].name}.`, [kid, target], 2);
      return { ok: true, msg: `You now guarantee ${state.kingdoms[target].name}.` };
    }
    case 'congress': return congress(state, kid, state.wars.find((x) => x.id === target));
    case 'arbitrate': {
      const other = data.other;
      for (const key of [target + ':' + other, other + ':' + target]) if (state.incidents) delete state.incidents[key];
      adjust(state, target, kid, { trust: 3 }); adjust(state, other, kid, { trust: 3 });
      chronicle(state, 'great_power', `${K.name} arbitrated the border quarrel between ${state.kingdoms[target].name} and ${state.kingdoms[other].name}.`, [kid, target, other], 1);
      return { ok: true, msg: 'The border quarrel is settled.' };
    }
  }
  return { ok: false, reason: 'Unknown action.' };
}

/** A demand to one realm: the player gets a pending decision; the AI decides at once. Refusal gives a free casus belli. */
function demandOf(state, kid, target, kind, data, rng) {
  const T = state.kingdoms[target], K = state.kingdoms[kid];
  if (T.isPlayer && !T.autoManage) {
    state.pending.push({ id: state.nextId++, type: 'proposal', kind, from: kid, data, day: state.day });
    notify(state, `${K.name}, a Great Power, makes a demand of you.`, 'diplomacy', 'proposal');
    return { ok: true, pending: true };
  }
  const accept = demandAcceptance(state, kid, target, kind, data) + (rng ? (rng.next() - 0.5) * 10 : 0) > 0;
  if (accept) { applyDemand(state, kid, target, kind, data); return { ok: true, accepted: true, msg: `${T.name} gave in.` }; }
  refuseDemand(state, kid, target, kind);
  return { ok: true, accepted: false, msg: `${T.name} refused. You gain a casus belli (Retribution).` };
}
/** AI acceptance of a Great Power demand (score > 0 accepts). */
export function demandAcceptance(state, kid, target, kind, data) {
  const T = state.kingdoms[target];
  const backers = alliesOf(state, target).reduce((s, a) => s + powerScore(state, a), 0);
  const ratio = powerScore(state, kid) / Math.max(1, powerScore(state, target) + backers * 0.5);
  if (kind === 'gp_enforce_peace') {
    const w = state.wars.find((x) => x.id === data.war); if (!w?.active) return -999;
    computeWarScore(state, w);
    // the side that is losing is glad to stop; the winner gives in to a far stronger power
    const myScore = sideOf(w, target) === 'att' ? w.score : -w.score;
    return (ratio - 1) * 20 - myScore * 0.6 + (T.warExhaustion || 0) * 0.3;
  }
  return (ratio - 2) * 15 + (T.stability < 40 ? 5 : 0) - (warsOf(state, target).length ? 0 : 5);
}
export function applyDemand(state, kid, target, kind, data) {
  const K = state.kingdoms[kid], T = state.kingdoms[target];
  if (kind === 'gp_enforce_peace') {
    const w = state.wars.find((x) => x.id === data.war); if (!w?.active) return;
    makePeace(state, w, { type: 'white' });
    chronicle(state, 'great_power', `${K.name} enforced peace in the ${w.name}.`, [kid, w.attLeader, w.defLeader], 3);
  } else if (kind === 'gp_tribute') {
    addTreaty(state, 'gp_tribute', kid, target, { rate: data.rate, years: GA.demand_tribute.years });
    remember(state, target, kid, 'insulted', 0.4);
    chronicle(state, 'great_power', `${T.name} agreed to pay ${Math.round(data.rate * 100)}% of its income to ${K.name}.`, [kid, target], 2);
  }
}
export function refuseDemand(state, kid, target, kind) {
  addClaim(state, kid, target, 'retribution', { why: kind === 'gp_tribute' ? 'refused a Great Power\'s demand for tribute' : 'refused to make peace' });
  remember(state, kid, target, 'rejected_proposal', 0.5);
  chronicle(state, 'great_power', `${state.kingdoms[target].name} defied ${state.kingdoms[kid].name}.`, [kid, target], 2);
}

/** Congress: Great Powers vote on the outcome of a big war, weighted by power. The winner keeps what it holds (cheaply). */
function congress(state, kid, w) {
  computeWarScore(state, w);
  const winner = w.score >= 0 ? 'att' : 'def', loser = winner === 'att' ? 'def' : 'att';
  let yes = 0, no = 0;
  for (const g of state.greatPowers || []) {
    const G = state.kingdoms[g]; if (!G?.alive) continue; const ps = powerScore(state, g);
    const s = sideOf(w, g);
    const leans = s === winner ? 1 : s === loser ? -1 : (G.personality === 'conqueror' ? 0.3 : -0.3) + clamp(Math.abs(w.score) / 100, 0, 0.5);
    if (leans > 0) yes += ps; else no += ps;
  }
  const lw = winner === 'att' ? w.attLeader : w.defLeader, ll = winner === 'att' ? w.defLeader : w.attLeader;
  let terms = { type: 'white' };
  if (yes > no) {
    const occ = state.kingdoms[ll].provinces.filter((pid) => w[winner].includes(state.provinces[pid].controller));
    const pick = []; let cost = 0;
    for (const pid of occ) { const c = peaceCost(state, w, { type: 'cede', provinces: [pid] }) * 0.5; if (cost + c <= Math.abs(w.score) + 10 && pick.length < state.kingdoms[ll].provinces.length - 1) { pick.push(pid); cost += c; } }
    if (pick.length) terms = { type: 'cede', provinces: pick, winner };
  }
  makePeace(state, w, terms);
  chronicle(state, 'great_power', `A congress called by ${state.kingdoms[kid].name} ended the ${w.name}: ${terms.type === 'white' ? 'status quo' : state.kingdoms[lw].name + ' keeps ' + terms.provinces.length + ' province(s)'}.`, [kid, lw, ll], 3);
  return { ok: true, msg: 'The congress has ruled.' };
}

// ---------- prestige spending ----------
export function canCoronation(state, k) {
  if (pendingCrown(state, k)) return canCrown(state, k); // 1.4.2: a rank coronation replaces the ordinary one while it is open
  if ((k.prestige || 0) < PRESTIGE.coronation) return { ok: false, reason: `Needs ${PRESTIGE.coronation} prestige.` };
  if (k.lastCoronation != null && state.day - k.lastCoronation < PRESTIGE.coronationYears * DAYS_PER_YEAR) return { ok: false, reason: `Once every ${PRESTIGE.coronationYears} years.` };
  if (k.legitimacy == null) return { ok: false, reason: 'No crown to place.' };
  return { ok: true };
}
export function coronation(state, k) {
  if (pendingCrown(state, k)) return crown(state, k);
  const c = canCoronation(state, k); if (!c.ok) return c;
  pay(k, PRESTIGE.coronation); k.lastCoronation = state.day;
  k.legitimacy = Math.min(100, k.legitimacy + PRESTIGE.coronationLegit);
  chronicle(state, 'court', `A grand coronation was held in ${k.name}.`, [k.id], 2);
  return { ok: true, msg: `Coronation held: +${PRESTIGE.coronationLegit} legitimacy.` };
}
/** A claim through royal marriage: one border (or any non-capital) province of a realm you are married into. */
export function canMarriageClaim(state, k, target) {
  const T = state.kingdoms[target];
  if (!T?.alive || target === k.id) return { ok: false, reason: 'Invalid target.' };
  if (!hasTreaty(state, 'marriage', k.id, target)) return { ok: false, reason: 'Needs a royal marriage with them.' };
  if ((k.prestige || 0) < PRESTIGE.marriageClaim) return { ok: false, reason: `Needs ${PRESTIGE.marriageClaim} prestige.` };
  if ((state.claims || []).some((c) => c.holder === k.id && c.target === target && c.why === 'royal marriage' && c.until > state.day)) return { ok: false, reason: 'You already press a marriage claim.' };
  if (T.provinces.length < 2) return { ok: false, reason: 'They have no province to spare.' };
  return { ok: true };
}
export function marriageClaim(state, k, target) {
  const c = canMarriageClaim(state, k, target); if (!c.ok) return c;
  const T = state.kingdoms[target];
  const cand = T.provinces.filter((pid) => pid !== T.capital);
  const border = cand.filter((pid) => state.provinces[pid].neighbors.some((n) => state.provinces[n.id].owner === k.id));
  const pid = (border.length ? border : cand)[0];
  pay(k, PRESTIGE.marriageClaim);
  addClaim(state, k.id, target, 'claim', { provinces: [pid], why: 'royal marriage' });
  remember(state, target, k.id, 'insulted', 0.3);
  return { ok: true, msg: `You press a claim on ${state.provinces[pid].name}.` };
}
/** Host a federation election: preside over the federation for 5 years. */
export function canHostElection(state, k) {
  const f = federationOf(state, k.id);
  if (!f) return { ok: false, reason: 'Not in a federation.' };
  if (f.leader === k.id) return { ok: false, reason: 'You already preside.' };
  if (f.elected && f.elected.until > state.day) return { ok: false, reason: 'An elected president still serves.' };
  if ((k.prestige || 0) < PRESTIGE.hostElection) return { ok: false, reason: `Needs ${PRESTIGE.hostElection} prestige.` };
  return { ok: true };
}
export function hostElection(state, k) {
  const c = canHostElection(state, k); if (!c.ok) return c;
  const f = federationOf(state, k.id);
  pay(k, PRESTIGE.hostElection);
  f.elected = { kid: k.id, until: state.day + PRESTIGE.electionYears * DAYS_PER_YEAR };
  chronicle(state, 'federation', `${k.name} was elected president of the ${f.name}.`, [k.id], 2);
  return { ok: true, msg: `You preside over the ${f.name} for ${PRESTIGE.electionYears} years.` };
}

/** Monthly: Great Power tribute payments (share of the payer's income). */
export function gpTributeMonthly(state) {
  for (const t of state.treaties) {
    if (t.type !== 'gp_tribute') continue;
    const A = state.kingdoms[t.a], B = state.kingdoms[t.b]; if (!A?.alive || !B?.alive) continue;
    const g = Math.max(0, (B.stats?.prod?.gold || 0) * 30 * (t.data.rate || 0.05));
    if (B.res.gold >= g) { B.res.gold -= g; A.res.gold += g; t.data.paid = (t.data.paid || 0) + g; }
  }
}

// ---------- AI ----------
/** Personality table (design section 11): which prestige uses each AI prefers. Runs monthly with a small chance. */
// 1.4.2: every personality can use every Great Power action; personality only weights the order they are tried in.
const AI_WEIGHTS = {
  conqueror:    { demand_tribute: 3, sphere: 2.5, enforce_peace: 1, arbitrate: 0.5, congress: 0.3, guarantee: 0.5, coronation: 1 },
  expansionist: { sphere: 3, arbitrate: 2, demand_tribute: 1.5, enforce_peace: 1, congress: 0.5, guarantee: 0.7, coronation: 1 },
  merchant:     { arbitrate: 3, congress: 2.5, sphere: 1, guarantee: 1, demand_tribute: 0.7, enforce_peace: 0.5, coronation: 1 },
  diplomat:     { congress: 3, guarantee: 2.5, coronation: 2, arbitrate: 1.5, sphere: 0.7, enforce_peace: 0.7, demand_tribute: 0.2 },
  defender:     { guarantee: 3, coronation: 2, congress: 1.5, arbitrate: 1, sphere: 0.7, enforce_peace: 0.5, demand_tribute: 0.3 },
  manipulator:  { enforce_peace: 3, sphere: 2.5, demand_tribute: 1.5, arbitrate: 1, congress: 1, guarantee: 0.5, coronation: 1 },
};
const weightedOrder = (w, rng) => Object.entries(w).map(([a, v]) => [a, v * (0.5 + rng.next())]).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
export function greatPowerAI(state, rng) {
  for (const kid of state.greatPowers || []) {
    const k = state.kingdoms[kid];
    if (!k?.alive || (k.isPlayer && !k.autoManage) || !rng.chance(0.25)) continue;
    for (const act of weightedOrder(AI_WEIGHTS[k.personality] || AI_WEIGHTS.diplomat, rng)) if (aiTry(state, k, act, rng)) { aiUse(state, k, 'gp_action'); aiUse(state, k, 'gp_' + act); break; }
  }
  // any realm: coronation when legitimacy sags and prestige allows; marriage claims for the ambitious
  for (const k of state.kingdoms) {
    if (!k.alive || k.id < 0 || (k.isPlayer && !k.autoManage)) continue;
    if ((k.legitimacy ?? 100) < 55 && canCoronation(state, k).ok && coronation(state, k).ok) aiUse(state, k, 'coronation');
  }
}
function aiTry(state, k, act, rng) {
  if (act === 'coronation') return (k.legitimacy ?? 100) < 70 && canCoronation(state, k).ok && coronation(state, k).ok;
  if ((k.prestige || 0) < GA[act].prestige + 10) return false; // keep a little in reserve
  const nb = neighborsOf(state, k);
  const pick = (list) => list.find((t) => canGpAction(state, k.id, act, t).ok);
  let target = null, data = {};
  if (act === 'demand_tribute') target = pick(nb.filter((n) => !alliesOf(state, k.id).includes(n)));
  else if (act === 'sphere') target = pick(nb);
  else if (act === 'guarantee') { // only small neighbours under attack, at most 3 guarantees
    if (state.treaties.filter((t) => t.type === 'guarantee' && t.a === k.id).length >= 3) return false;
    target = pick(nb.filter((n) => state.wars.some((w) => w.active && w.def.includes(n)) && powerScore(state, n) < powerScore(state, k.id) * 0.5));
  }
  else if (act === 'enforce_peace') {
    // a manipulator stops wars its rivals are winning
    const w = state.wars.find((x) => x.active && !sideOf(x, k.id) && x.goal !== 'civil_war' && (state.day - x.start) > 180 && [x.attLeader, x.defLeader].some((l) => isGreatPower(state, l)));
    target = w?.id ?? null;
  } else if (act === 'congress') {
    const w = state.wars.find((x) => x.active && canGpAction(state, k.id, 'congress', x.id).ok && (state.day - x.start) > DAYS_PER_YEAR);
    target = w?.id ?? null;
  } else if (act === 'arbitrate') {
    for (const key of Object.keys(state.incidents || {})) {
      const [a, b] = key.split(':').map(Number);
      if (a !== k.id && b !== k.id && state.incidents[key].length >= 2 && canGpAction(state, k.id, 'arbitrate', a, { other: b }).ok) { target = a; data = { other: b }; break; }
    }
  }
  if (target == null) return false;
  const r = gpAction(state, k.id, act, target, data, rng);
  if (r.ok) activity(state, k.id, `${GA[act].name}.`, r.msg || '');
  return r.ok;
}
