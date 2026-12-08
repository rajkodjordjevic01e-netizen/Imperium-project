// 1.4.5 Plans (design section 11): a goal with a target becomes a plan of steps, each with a success check and a
// deadline. Reviewed monthly: a plan is dropped when it costs 1.5x its estimate, its odds fall under 30%, or a step
// misses its deadline twice. A dropped plan leaves a Lesson in memory (no retry for 10 years).
import { goalTally } from './goals.js';
import { CONQUEST, MIND } from '../data/ai.js';
import { SPY_NET } from '../data/diplo.js';
import { DAYS_PER_YEAR, clamp } from '../core/util.js';
import { seasonOf } from '../world/seasons.js';
import { declareWar, canDeclareWar, warsOf } from '../diplomacy/wars.js';
import { propose, canPropose, evaluateProposal, militaryPower, blocPower } from '../diplomacy/actions.js';
import { alliesOf, defendersOf, federationOf, coalitionAgainst, hasTreaty } from '../diplomacy/treaties.js';
import { bestCasusBelli, casusBelli } from '../diplomacy/casusbelli.js';
import { federationWar } from '../diplomacy/subjects.js';
import { coalitionWorthy } from '../diplomacy/standing.js';
import { dims, opinion } from '../diplomacy/relations.js';
import { aiMaybeHolyWar } from '../faith/faith.js';
import { trade, transportCap } from '../economy/market.js';
import { recruitSpy, sendMission, spyCapacity, SPY_COST, MISSIONS } from '../intel/espionage.js';
import { assignAgents, agentsOn, canNetMission } from '../intel/networks.js';
import { chronicle } from '../events/history.js';
import { bordering } from '../sim/newgame.js';
import { aiUse } from '../dev/usage.js';
import { estimateBloc, estimatePower, hasFreshIntel, sourceOf } from './perception.js';
import { learn, promise, trustOf } from './memory.js';
import { goldReserve, spend } from './budget.js';
import { decide } from './explain.js';

const CONQUEST_STEPS = ['intel', 'cb', 'army', 'allies', 'declare'];
const PLAN_OF = { conquer: 'conquest', avenge: 'conquest', reclaim: 'conquest', alliances: 'alliances', contain: 'contain' };
export const planTypeOf = (goalType) => PLAN_OF[goalType] || null;

function stepsFor(type, horizon) {
  if (type === 'conquest') return horizon <= 1 ? ['declare'] : horizon <= 3 ? ['cb', 'army', 'declare'] : CONQUEST_STEPS.slice();
  if (type === 'alliances') return ['find', 'sign'];
  if (type === 'contain') return ['coalition'];
  return [];
}
const DEADLINE = { intel: CONQUEST.intelDeadline, cb: CONQUEST.cbDeadline, army: CONQUEST.armyDeadline, allies: CONQUEST.alliesDeadline, declare: 120, find: 120, sign: 180, coalition: 365 };

/** Ensure each goal that needs one has a plan; drop plans of goals that are gone. */
export function syncPlans(state, k, mind, ad) {
  mind.plans = (mind.plans || []).filter((p) => p.stage === 'war' || mind.goals.some((g) => g.type === p.goal && g.target === p.target));
  for (const g of mind.goals) {
    const type = planTypeOf(g.type); if (!type) continue;
    if (mind.plans.some((p) => p.goal === g.type && p.target === g.target)) continue;
    const steps = stepsFor(type, ad.horizon);
    mind.plans.push({ id: (mind.nextPlan = (mind.nextPlan || 0) + 1), type, goal: g.type, target: g.target, steps, i: 0, stepDay: state.day, deadline: state.day + DEADLINE[steps[0]], misses: 0, start: state.day, est: 0, spent: 0, provStart: state.kingdoms[g.target]?.provinces.length ?? 0, mineStart: k.provinces.length });
    decide(state, k, mind, 'plan', `New plan: ${type} (${g.type}${g.target != null && state.kingdoms[g.target] ? ' ' + state.kingdoms[g.target].short : ''}).`, g.reason);
  }
}

/** Monthly: advance every plan one check. */
export function reviewPlans(state, k, mind, s, ad, rng) {
  for (const plan of mind.plans.slice()) {
    if (plan.stage === 'war') { warStage(state, k, mind, plan); continue; }
    const fn = plan.type === 'conquest' ? conquestStep : plan.type === 'alliances' ? allianceStep : containStep;
    const step = plan.steps[plan.i];
    if (!step) { drop(state, k, mind, plan, 'Nothing left to do.', false); continue; }
    const r = fn(state, k, mind, plan, step, s, ad, rng);
    if (r === 'drop' || (typeof r === 'object' && r?.drop)) { drop(state, k, mind, plan, r.why || 'Plan abandoned.', true); continue; }
    if (r === true) { plan.i++; plan.stepDay = state.day; plan.misses = 0; const nx = plan.steps[plan.i]; plan.deadline = nx ? state.day + DEADLINE[nx] : state.day; continue; }
    if (state.day > plan.deadline) {
      plan.misses++;
      if (plan.misses >= MIND.planMisses) { drop(state, k, mind, plan, `Step "${step}" missed its deadline twice.`, true); continue; }
      plan.deadline = state.day + DEADLINE[step];
    }
  }
}
function drop(state, k, mind, plan, why, lesson) {
  mind.plans = mind.plans.filter((p) => p !== plan);
  if (plan.type === 'conquest') aiUse(state, k, 'war_plan_cancelled');
  if (lesson && plan.type === 'conquest') learn(state, k, plan.target, plan.goal, why);
  if (lesson && mind.goals.some((g) => g.type === plan.goal && g.target === plan.target)) { mind.stats.goalsFailed++; goalTally(mind, plan.goal, 1); }
  mind.goals = mind.goals.filter((g) => !(g.type === plan.goal && g.target === plan.target));
  decide(state, k, mind, 'plan', `Dropped the ${plan.type} plan${plan.target != null && state.kingdoms[plan.target] ? ' against ' + state.kingdoms[plan.target].short : ''}.`, why);
}

// ---------------------------------------------------------------- conquest
const ratioOf = (state, k, s, t) => {
  let theirs = estimateBloc(state, k, t, s.err, 0.7);
  const co = coalitionAgainst(state, k.id); if (co) for (const m of co.members) if (m !== t) theirs += estimatePower(state, k, m, s.err) * 0.5;
  return blocPower(state, k.id, 0.4) / Math.max(1, theirs);
};
export const oddsOf = (ratio) => clamp((ratio - 0.8) / 0.8, 0, 1);

function conquestStep(state, k, mind, plan, step, s, ad, rng) {
  const T = state.kingdoms[plan.target];
  if (!T?.alive) return { drop: true, why: 'The target is gone.' };
  if (s.atWar && step !== 'declare') return false; // wait while other wars run
  const ratio = ratioOf(state, k, s, plan.target); plan.ratio = Math.round(ratio * 100) / 100;
  if (ratio < 0.8) return { drop: true, why: `The odds turned (${ratio.toFixed(1)}x).` };
  if (plan.i > plan.steps.indexOf('army') && plan.steps.includes('army') && oddsOf(ratio) < MIND.planDropOdds) return { drop: true, why: `Success odds fell under 30% (${ratio.toFixed(1)}x).` };
  if (plan.est > 0 && plan.spent > plan.est * MIND.planDropCost + 1000) return { drop: true, why: 'The army cost half again what was planned.' };
  if (plan.i === 0 && !plan.logged) { plan.logged = true; aiUse(state, k, 'war_plan'); }
  switch (step) {
    case 'intel': {
      if (hasFreshIntel(state, k.id, plan.target) || ['own', 'border'].includes(sourceOf(state, k.id, plan.target))) return true;
      if (k.spies < 1 && k.spies < spyCapacity(state, k) && k.res.gold > goldReserve(k) + SPY_COST.gold && spend(mind, 'spymaster', SPY_COST.gold)) recruitSpy(state, k);
      if (k.spies >= MISSIONS.scout_military.spies && !k.spyMissions.some((m) => m.target === plan.target && m.type === 'scout_military') && sendMission(state, k, plan.target, 'scout_military', MISSIONS.scout_military.spies).ok) { decide(state, k, mind, 'spymaster', `Sent scouts into ${T.name}.`, 'We need to know their strength.'); }
      return false;
    }
    case 'cb': {
      if (bestCasusBelli(state, k.id, plan.target, 'conquest').type !== 'none') return true;
      if (mind.pers.honour < 1.2 && state.day - plan.stepDay > DEADLINE.cb * (mind.pers.honour < 0.9 ? 0.4 : 0.75)) return true; // all but the most honourable go without a claim in the end
      if (plan.i === 0 || !plan.claimLogged) { plan.claimLogged = true; aiUse(state, k, 'war_plan_claim_stage'); }
      const want = 2, have = agentsOn(k, plan.target);
      if (have < want) {
        if (k.spies < want - have && k.spies < spyCapacity(state, k) && k.res.gold > goldReserve(k) + SPY_COST.gold && spend(mind, 'spymaster', SPY_COST.gold)) recruitSpy(state, k);
        const n = Math.min(want, have + k.spies); if (n > have && assignAgents(state, k, plan.target, n).ok) aiUse(state, k, 'agents_assigned');
      }
      if (!k.spyMissions.some((m) => m.target === plan.target && m.type === 'fabricate_claim')) {
        const need = SPY_NET.missions.fabricate_claim.spies;
        if (canNetMission(state, k, plan.target, 'fabricate_claim').ok) {
          if (k.spies < need && k.spies < spyCapacity(state, k) && k.res.gold > goldReserve(k) + SPY_COST.gold && spend(mind, 'spymaster', SPY_COST.gold)) recruitSpy(state, k);
          if (k.spies >= need && sendMission(state, k, plan.target, 'fabricate_claim', need).ok) { decide(state, k, mind, 'spymaster', `Forgers set to work in ${T.name}.`, 'A lawful reason for war.'); }
        }
      }
      return false;
    }
    case 'army': {
      const need = estimateBloc(state, k, plan.target, s.err, 0.7) * CONQUEST.armyRatio;
      mind.armyNeed = Math.max(mind.armyNeed || 0, need);
      if (!plan.est) plan.est = Math.max(0, need - blocPower(state, k.id, 0.4)) * 6; // ~6 gold of recruits and upkeep per point of power
      return ratio >= CONQUEST.armyRatio;
    }
    case 'allies': {
      // a strong defender of theirs would join: look for a friend first, or go anyway when we still hold 1.3x
      const defs = defendersOf(state, plan.target).filter((d) => d !== k.id);
      let theirs = estimateBloc(state, k, plan.target, s.err, 0.7); for (const d of defs) theirs += estimatePower(state, k, d, s.err) * 0.3;
      if (blocPower(state, k.id, 0.4) / Math.max(1, theirs) >= 1.1) return true;
      const friend = state.kingdoms.find((x) => x.alive && x.id !== k.id && x.id !== plan.target && !alliesOf(state, k.id).includes(x.id) && dims(state, x.id, plan.target).hostility > 20 && canPropose(state, k.id, x.id, 'alliance').ok);
      if (friend && evaluateProposal(state, k.id, friend.id, 'alliance').accept) { const r = propose(state, k.id, friend.id, 'alliance', {}, rng); if (r.ok && r.accepted) { promise(state, k, friend.id, 'alliance'); decide(state, k, mind, 'chancellor', `Allied with ${friend.name} against ${T.short}.`, 'Securing allies before the war.'); } }
      return false;
    }
    case 'declare': {
      if (s.atWar) return false;
      if (!canDeclareWar(state, k.id, plan.target).ok) return false;
      if (ad.horizon <= 1 && ratio < CONQUEST.armyRatio) return false; // easy: no build-up, waits for the moment
      if (mind.pers.honour >= 1.2 && bestCasusBelli(state, k.id, plan.target, 'conquest').type === 'none') return false;
      // buy iron and food for the campaign first (about two months)
      if (!plan.supplied) { buySupplies(state, k, mind, s, rng); plan.supplied = state.day + 45; return false; }
      if (state.day < plan.supplied) return false;
      if (seasonOf(state.day) === 'winter' && ['arctic', 'cold'].includes(state.provinces[k.capital]?.climate)) return false;
      const w = declarePlanned(state, k, mind, plan, ratio);
      if (w) { plan.stage = 'war'; plan.war = w.id; mind.shock = 'war declared'; }
      return false;
    }
  }
  return false;
}
function buySupplies(state, k, mind, s, rng) {
  let room = transportCap(state, k) - k.marketTrades.buy - k.marketTrades.sell;
  const armyFood = (k.stats.armyUpkeep?.food || 0) * 120 + (k.stats.foodUse || 0) * 30;
  const needs = { food: Math.min(k.storage * 0.8, armyFood), iron: Math.min(k.storage * 0.5, 600 + (k.stats.soldiers || 0) * 0.4) };
  for (const g of ['iron', 'food']) {
    if (room <= 100) break;
    const price = Math.max(0.05, state.market.goods[g].price * 1.2);
    const q = Math.min(room, Math.round(needs[g] - k.res[g]), Math.floor(Math.max(0, k.res.gold - goldReserve(k)) / price));
    if (q > 100 && spend(mind, 'treasurer', q * price) && trade(state, k, g, q, rng).ok) { room -= q; decide(state, k, mind, 'treasurer', `Bought ${q} ${g} for the coming campaign.`, 'War preparations.'); }
  }
}
function declarePlanned(state, k, mind, plan, ratio) {
  const T = state.kingdoms[plan.target];
  const cbs = casusBelli(state, k.id, plan.target);
  const goal = plan.goal !== 'reclaim' && ((mind.pers.honour > 1.2 && T.provinces.length <= 4) || (cbs.some((c) => c.type === 'subjugation') && !cbs.some((c) => ['claim', 'reconquest'].includes(c.type)) && mind.pers.honour > 1)) ? 'subjugation' : 'conquest';
  const cb = bestCasusBelli(state, k.id, plan.target, goal);
  const why = `${plan.goal === 'avenge' ? 'Vengeance' : plan.goal === 'reclaim' ? 'Retaking our lost land' : 'Conquest'}: our forces ${ratio.toFixed(1)}x theirs; casus belli ${cb.type}; relations ${opinion(state, k.id, plan.target)}.`;
  const before = warsOf(state, k.id).map((w) => w.id);
  const newWar = () => { const w = warsOf(state, k.id).find((x) => !before.includes(x.id)) || null; if (w) w.aiGoal = { [k.id]: plan.goal }; return w; };
  if (goal === 'conquest' && (mind.pers.piety >= 1.1 || (state.holySites || []).some((h) => h.faith === k.religion && h.holder === plan.target)) && aiMaybeHolyWar(state, k, plan.target)) {
    aiUse(state, k, 'holy_war'); aiUse(state, k, 'war_declared'); aiUse(state, k, 'war_declared_with_cb');
    decide(state, k, mind, 'marshal', `Proclaimed a holy war against ${T.name}.`, why); return newWar();
  }
  const f = federationOf(state, k.id);
  if (f && f.leader === k.id && goal === 'conquest') { const fr = federationWar(state, k, plan.target); if (fr.ok) { aiUse(state, k, 'federation_war'); aiUse(state, k, 'war_declared'); aiUse(state, k, cb.type === 'none' ? 'war_declared_no_cb' : 'war_declared_with_cb'); decide(state, k, mind, 'marshal', `Led the ${f.name} to war against ${T.name}.`, why); return newWar(); } }
  const r = declareWar(state, k.id, plan.target, goal);
  if (!r.ok) return null;
  aiUse(state, k, 'war_declared'); aiUse(state, k, cb.type === 'none' ? 'war_declared_no_cb' : 'war_declared_with_cb');
  r.war.aiGoal = { [k.id]: plan.goal };
  decide(state, k, mind, 'marshal', `Declared war on ${T.name}.`, why);
  return r.war;
}
/** The war a plan started: when it ends, judge it (land gained = success, else a lesson). */
function warStage(state, k, mind, plan) {
  const w = state.wars.find((x) => x.id === plan.war);
  if (w && w.active) return;
  const T = state.kingdoms[plan.target];
  const gained = k.provinces.length - plan.mineStart;
  mind.plans = mind.plans.filter((p) => p !== plan);
  mind.goals = mind.goals.filter((g) => !(g.type === plan.goal && g.target === plan.target));
  const stats = mind.stats || (mind.stats = { goalsDone: 0, goalsFailed: 0 });
  if (gained > 0 || !T?.alive) { stats.goalsDone++; goalTally(mind, plan.goal, 0); decide(state, k, mind, 'goal', `Goal achieved: ${plan.goal}${T ? ' ' + T.short : ''}.`, `${gained} provinces gained.`); }
  else { stats.goalsFailed++; goalTally(mind, plan.goal, 1); learn(state, k, plan.target, plan.goal, 'The war gained nothing.'); decide(state, k, mind, 'goal', `Goal failed: ${plan.goal}${T ? ' ' + T.short : ''}.`, 'The war gained nothing.'); }
  mind.shock = mind.shock || 'war ended';
}

// ---------------------------------------------------------------- alliances
function allianceStep(state, k, mind, plan, step, s, ad, rng) {
  if (alliesOf(state, k.id).length >= 2) return true;
  const pick = () => state.kingdoms.filter((x) => x.alive && x.id !== k.id && !s.enemies.includes(x.id) && !alliesOf(state, k.id).includes(x.id) && x.id !== s.worst && canPropose(state, k.id, x.id, 'alliance').ok)
    .map((x) => ({ x, v: trustOf(state, k, x.id) + opinion(state, k.id, x.id) + (s.worst != null && dims(state, x.id, s.worst).hostility > 15 ? 25 : 0) + (bordering(state, k, x) ? 5 : 0) + militaryPower(state, x.id) / Math.max(1, s.power) * 10 }))
    .sort((a, b) => b.v - a.v || a.x.id - b.x.id)[0];
  if (step === 'find') { const c = pick(); if (!c || c.v < 0) return false; plan.partner = c.x.id; return true; }
  if (step === 'sign') {
    const P = state.kingdoms[plan.partner];
    if (!P?.alive || !canPropose(state, k.id, P.id, 'alliance').ok) { plan.i = 0; return false; }
    const type = evaluateProposal(state, k.id, P.id, 'alliance').accept ? 'alliance' : (!hasTreaty(state, 'defensive_pact', k.id, P.id) && canPropose(state, k.id, P.id, 'defensive_pact').ok && evaluateProposal(state, k.id, P.id, 'defensive_pact').accept ? 'defensive_pact' : null);
    if (!type) { const c = pick(); plan.partner = c && c.x.id !== plan.partner ? c.x.id : null; if (plan.partner == null) plan.i = 0; return false; }
    const r = propose(state, k.id, P.id, type, {}, rng);
    if (r.ok && r.accepted) { promise(state, k, P.id, type); decide(state, k, mind, 'chancellor', `${type === 'alliance' ? 'Allied with' : 'Signed a defensive pact with'} ${P.name}.`, plan.goal === 'alliances' ? 'Building alliances.' : 'Common threat.'); return true; }
    return false;
  }
  return false;
}

// ---------------------------------------------------------------- contain a rival (coalitions)
function containStep(state, k, mind, plan, step, s, ad, rng) {
  const D = state.kingdoms[plan.target]; if (!D?.alive) return true;
  if (!coalitionWorthy(state, D)) return true;
  const co = coalitionAgainst(state, D.id);
  if (!co) {
    const partner = state.kingdoms.find((x) => x.alive && x.id !== k.id && x.id !== D.id && !alliesOf(state, x.id).includes(D.id) && (bordering(state, x, D) || dims(state, x.id, D.id).hostility > 20) && evaluateProposal(state, k.id, x.id, 'coalition', { target: D.id }).accept);
    if (partner && propose(state, k.id, partner.id, 'coalition', { target: D.id }, rng).ok) { aiUse(state, k, 'coalition_join'); decide(state, k, mind, 'chancellor', `Formed a coalition against ${D.name}.`, `${D.short} has grown too powerful.`); }
    return false;
  }
  if (!co.members.includes(k.id)) {
    co.members.push(k.id); aiUse(state, k, 'coalition_join');
    chronicle(state, 'coalition', `${k.name} joined the coalition against ${D.name}.`, [k.id, D.id], 2);
    decide(state, k, mind, 'chancellor', `Joined the coalition against ${D.name}.`, 'Balance of power.');
    return false;
  }
  if (co.leader === k.id || !state.kingdoms[co.leader]?.alive) {
    co.leader = k.id;
    let sum = 0; for (const m of co.members) sum += militaryPower(state, m);
    if (sum > estimateBloc(state, k, D.id, s.err) * 1.25 && !co.members.some((m) => warsOf(state, m).some((w) => w.att.includes(D.id) || w.def.includes(D.id))) && !s.atWar) {
      const r = declareWar(state, k.id, D.id, 'coalition', { name: `Coalition War against ${D.short}`, coalition: co.id });
      if (r.ok) {
        for (const m of co.members) {
          if (m === k.id) continue;
          if (!state.kingdoms[m].isPlayer) { if (!r.war.att.includes(m) && !r.war.def.includes(m)) r.war.att.push(m); }
          else state.pending.push({ id: state.nextId++, type: 'call_to_arms', war: r.war.id, side: 'att', from: k.id, day: state.day });
        }
        aiUse(state, k, 'war_declared'); aiUse(state, k, 'war_declared_with_cb');
        r.war.aiGoal = { [k.id]: 'contain' };
        decide(state, k, mind, 'marshal', `Led the coalition to war against ${D.name}.`, 'Combined strength exceeds theirs.');
        mind.shock = 'war declared';
      }
    }
  }
  return false;
}
