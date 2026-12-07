// 1.4.2 staged war plans (review items 2 and 8). A realm that wants a war no longer gives up when it lacks a casus
// belli, and no longer declares the moment the numbers look good. A plan moves through stages:
//   claim    -> no casus belli yet: put agents on the target, grow the network, forge a claim (or wait for one)
//   prepare  -> casus belli in hand: buy iron and food for about two months, then declare
// and is re-assessed every AI evaluation. It is cancelled when the target dies, the odds turn (ratio < 1.1), the realm
// must recover, it lost its reason, or the plan runs past PLAN.timeoutDays. Personalities weight the choice to forge
// claims instead of locking it out; honourable realms never declare without a casus belli.
import { PERSONALITIES } from '../data/politics.js';
import { SPY_NET } from '../data/diplo.js';
import { DAYS_PER_YEAR } from '../core/util.js';
import { seasonOf } from '../world/seasons.js';
import { aiMaybeHolyWar, holySiteTargetBonus } from '../faith/faith.js';
import { perceivedPower, perceivedBloc, hasFreshIntel } from './intel.js';
import { trade, transportCap } from '../economy/market.js';
import { warsOf, declareWar, canDeclareWar } from '../diplomacy/wars.js';
import { blocPower } from '../diplomacy/actions.js';
import { federationWar } from '../diplomacy/subjects.js';
import { bestCasusBelli, casusBelli } from '../diplomacy/casusbelli.js';
import { overlordOf, coalitionAgainst, federationOf } from '../diplomacy/treaties.js';
import { dims, opinion } from '../diplomacy/relations.js';
import { activity } from '../events/history.js';
import { bordersProvince } from '../territory/expansion.js';
import { provinceValue } from '../sim/newgame.js';
import { recruitSpy, sendMission, spyCapacity, SPY_COST } from '../intel/espionage.js';
import { assignAgents, agentsOn, netOf, canNetMission } from '../intel/networks.js';
import { aiUse } from '../dev/usage.js';
import { goldReserve } from './ai.js';

export const PLAN = {
  timeoutDays: 30 * 30,   // a plan older than ~30 months is dropped
  cancelRatio: 1.1,       // perceived bloc ratio below this cancels
  prepDays: [45, 75],     // supply buying before declaring
  claimAgents: 2,         // agents put on a target to forge a claim
  claimScoreCost: 10,     // a plan that must forge a claim first is slower, so it must be a bit more attractive
};
/** How readily each personality forges a claim instead of fighting without one (weights, not lockouts). */
export const FORGE_WEIGHT = { conqueror: 1, manipulator: 1, expansionist: 0.8, merchant: 0.4, defender: 0.3, diplomat: 0.2 };
const W = (k) => PERSONALITIES[k.personality] || PERSONALITIES.diplomat;

/** Pick a war target and start a plan (called on the military layer's evaluation). */
export function considerWar(state, k, ctx, dp, rng) {
  if (state.day < DAYS_PER_YEAR || ctx.mode === 'recover' || overlordOf(state, k.id) !== null) return;
  if (k.warPlan) return; // one plan at a time; warPreparation re-assesses it
  if (state.day - (k.lastPeace ?? -9999) < DAYS_PER_YEAR * (2 - W(k).aggression * 0.5)) return;
  const P = W(k);
  const aggression = P.aggression * dp.aggressionMult * (state.settings.aggression ?? 1) * (1 + (state.preset.aggressionBonus || 0));
  if (rng.next() > 0.07 * aggression) return;
  if (k.res.gold < goldReserve(k) || ctx.soldiers < 500) return;
  let best = null;
  for (const t of new Set(ctx.neighbors)) {
    const T = state.kingdoms[t]; if (!T?.alive || T.id === k.id) continue;
    const can = canDeclareWar(state, k.id, t);
    const sphereOnly = !can.ok && /sphere/.test(can.reason || ''); // a forged claim opens a sphere target
    if (!can.ok && !sphereOnly) continue;
    const breaks = can.breaks || [];
    if (breaks.some((b) => b.type === 'alliance' || b.type === 'marriage') && P.honor > 0.7) continue;
    if (breaks.some((b) => b.type === 'truce' || b.type === 'nap') && P.honor > 0.5) continue;
    const ratio = ratioAgainst(state, k, t);
    const d = dims(state, k.id, t);
    const borderVal = T.provinces.filter((pid) => bordersProvince(state, k, state.provinces[pid])).reduce((s, pid) => s + provinceValue(state.provinces[pid]), 0);
    let score = (ratio - 1.4) * 40 * aggression + d.hostility * 0.4 - d.trust * 0.3 + borderVal * 2 + (warsOf(state, t).length ? 15 : 0)
      + (T.stability < 30 ? 10 : 0) + holySiteTargetBonus(state, k, t) - ((T.deterUntil || 0) > state.day ? 30 : 0) - k.warExhaustion - breaks.length * 25 * P.honor;
    // casus belli: with one, a bonus for claims; without, either plan to forge one (weighted by personality, always for
    // the honourable) or accept the no-CB penalty (never for the honourable or for realms whose honour is already low)
    const cb = bestCasusBelli(state, k.id, t, 'conquest');
    let stage = 'prepare';
    if (cb.type === 'none') {
      const honourable = P.honor >= 1.2 || (k.honor ?? 50) < 30;
      if (sphereOnly || honourable || rng.next() < (FORGE_WEIGHT[k.personality] ?? 0.5)) { stage = 'claim'; score -= PLAN.claimScoreCost; }
      else score -= 30 * P.honor + ((k.threat || 0) > 10 ? 15 : 0);
    } else if (cb.type === 'claim' || cb.type === 'reconquest') score += 10;
    if (aggression > 1.4) score += Math.min(40, (ratio - 2) * 15) + (T.stability < 40 ? 10 : 0) + (warsOf(state, t).length ? 10 : 0); // conquerors pick weak, distracted prey
    score *= dp.planning + (1 - dp.planning) * rng.next();
    const sure = hasFreshIntel(state, k.id, t); // without a fresh spy report the AI wants a clearer edge
    if (ratio < (sure ? 1.3 : 1.6)) { if (!sure && ratio >= 1.15) k.aiScout = { t, day: state.day }; continue; }
    const myLands = new Set(k.provinces.map((pid) => state.provinces[pid].landmass)); // across water needs a harbour
    if (T.provinces.every((pid) => !myLands.has(state.provinces[pid].landmass))) {
      if (!k.provinces.some((pid) => state.provinces[pid].coastal && (state.provinces[pid].buildings.harbor || 0) > 0)) continue;
      score -= 15;
    }
    if (!best || score > best.score) best = { t, score, ratio, stage };
  }
  if (!best || best.score <= 40) return;
  const T = state.kingdoms[best.t];
  k.warPlan = { target: best.t, stage: best.stage, start: state.day, ratio: best.ratio, day: best.stage === 'prepare' ? prepDay(state, rng) : null };
  aiUse(state, k, 'war_plan');
  if (best.stage === 'claim') { aiUse(state, k, 'war_plan_claim_stage'); activity(state, k.id, `Seeking a claim on ${T.name}.`, 'Agents are sent to find, or forge, a lawful reason for war.'); }
  else activity(state, k.id, `Preparing for war against ${T.name}.`, 'Buying iron and food for the campaign.');
}
const prepDay = (state, rng) => state.day + PLAN.prepDays[0] + Math.floor(rng.next() * (PLAN.prepDays[1] - PLAN.prepDays[0]));
function ratioAgainst(state, k, t) {
  const myBloc = blocPower(state, k.id, 0.4);
  let theirBloc = perceivedBloc(state, k.id, t, 0.7);
  const co = coalitionAgainst(state, k.id); // coalition partners against us would join
  if (co) for (const m of co.members) if (m !== t) theirBloc += perceivedPower(state, k.id, m) * 0.5;
  return myBloc / Math.max(1, theirBloc);
}
function cancel(state, k, why) {
  const T = state.kingdoms[k.warPlan.target];
  activity(state, k.id, `Abandoned the war plan against ${T?.name || 'a vanished realm'}.`, why);
  aiUse(state, k, 'war_plan_cancelled');
  k.warPlan = null; k.lastPlanCancel = state.day;
}

/** Advance and re-assess the plan; declare when ready. */
export function warPreparation(state, k, ctx, dp, rng) {
  const plan = k.warPlan; if (!plan) return;
  if (!plan.stage) { plan.stage = 'prepare'; plan.start = plan.start ?? state.day; } // pre-1.4.2 plans
  const T = state.kingdoms[plan.target];
  if (!T?.alive) { k.warPlan = null; return; }
  if (ctx.mode === 'recover') return cancel(state, k, 'The realm must recover first.');
  if (state.day - plan.start > PLAN.timeoutDays) return cancel(state, k, 'The moment has passed.');
  const ratio = ratioAgainst(state, k, plan.target); plan.ratio = ratio;
  if (ratio < PLAN.cancelRatio) return cancel(state, k, `The odds turned (${ratio.toFixed(1)}×).`);
  if (plan.stage === 'claim') return claimStage(state, k, plan, rng);
  if (!canDeclareWar(state, k.id, plan.target).ok) return cancel(state, k, 'War with them is no longer possible.');
  buySupplies(state, k, ctx, rng);
  if (state.day < plan.day) return;
  if (seasonOf(state.day) === 'winter' && ['arctic', 'cold'].includes(state.provinces[k.capital]?.climate)) { plan.day = state.day + 30; return; } // no winter campaigns up north
  declarePlanned(state, k, plan);
}
function claimStage(state, k, plan, rng) {
  const t = plan.target;
  if (bestCasusBelli(state, k.id, t, 'conquest').type !== 'none') { // a claim exists now (forged, inherited or a new grievance)
    plan.stage = 'prepare'; plan.day = prepDay(state, rng);
    activity(state, k.id, `A casus belli against ${state.kingdoms[t].name} is in hand.`, 'Preparing the campaign.');
    return;
  }
  // spies: recruit if short, put agents on the target, then forge once the network allows
  const want = PLAN.claimAgents + 0; const have = agentsOn(k, t);
  if (have < want) {
    if (k.spies < want - have && k.spies < spyCapacity(state, k) && k.res.gold > goldReserve(k) + SPY_COST.gold) recruitSpy(state, k);
    const n = Math.min(want, have + k.spies);
    if (n > have && assignAgents(state, k, t, n).ok) aiUse(state, k, 'agents_assigned');
  }
  if (k.spyMissions.some((m) => m.target === t && m.type === 'fabricate_claim')) return; // forging in progress
  const need = SPY_NET.missions.fabricate_claim.spies;
  if (canNetMission(state, k, t, 'fabricate_claim').ok) {
    if (k.spies < need && k.spies < spyCapacity(state, k) && k.res.gold > goldReserve(k) + SPY_COST.gold) recruitSpy(state, k);
    if (k.spies >= need && sendMission(state, k, t, 'fabricate_claim', need).ok) {
      aiUse(state, k, 'fabricate_claim');
      activity(state, k.id, `Forgers set to work in ${state.kingdoms[t].name}.`, `Network ${Math.floor(netOf(k, t))}.`);
    }
  }
}
function buySupplies(state, k, ctx, rng) {
  let room = transportCap(state, k) - k.marketTrades.buy - k.marketTrades.sell;
  const armyFood = (k.stats.armyUpkeep?.food || 0) * 120 + (k.stats.foodUse || 0) * 30;
  const needs = { food: Math.min(k.storage * 0.8, armyFood), iron: Math.min(k.storage * 0.5, 600 + ctx.soldiers * 0.4) };
  for (const g of ['iron', 'food']) {
    if (room <= 100) break;
    const q = Math.min(room, Math.round(needs[g] - k.res[g]), Math.floor(Math.max(0, k.res.gold - goldReserve(k)) / Math.max(0.05, state.market.goods[g].price * 1.2)));
    if (q > 100) { const r = trade(state, k, g, q, rng); if (r.ok) { room -= q; if (rng.chance(0.4)) activity(state, k.id, `Bought ${q} ${g} for the coming campaign.`, 'War preparations.'); } }
  }
}
function declarePlanned(state, k, plan) {
  const T = state.kingdoms[plan.target];
  k.warPlan = null;
  const cbs = casusBelli(state, k.id, plan.target);
  const goal = (W(k).diplomacy > 1.4 && T.provinces.length <= 4) || (cbs.some((c) => c.type === 'subjugation') && !cbs.some((c) => ['claim', 'reconquest'].includes(c.type)) && W(k).diplomacy > 1) ? 'subjugation' : 'conquest';
  const cb = bestCasusBelli(state, k.id, plan.target, goal);
  if (W(k).honor >= 1.2 && cb.type === 'none') return; // lost its reason
  if (goal === 'conquest' && aiMaybeHolyWar(state, k, plan.target)) { aiUse(state, k, 'holy_war'); return; } // zealous realms proclaim a holy war instead
  const f = federationOf(state, k.id);
  if (f && f.leader === k.id && goal === 'conquest') {
    const fr = federationWar(state, k, plan.target);
    if (fr.ok) { aiUse(state, k, 'federation_war'); activity(state, k.id, `Led the ${f.name} to war against ${T.name}.`, 'The council voted for war.'); return; }
  }
  const r = declareWar(state, k.id, plan.target, goal);
  if (r.ok) {
    aiUse(state, k, 'war_declared'); aiUse(state, k, cb.type === 'none' ? 'war_declared_no_cb' : 'war_declared_with_cb');
    activity(state, k.id, `Declared war on ${T.name}.`, `Our forces are ${plan.ratio.toFixed(1)}× theirs; casus belli: ${cb.type}; relations ${opinion(state, k.id, plan.target)}.`);
  }
}
