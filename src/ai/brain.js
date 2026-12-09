// 1.4.6 AI 3 "The Reckoner" (docs/DESIGN_AI_3.md). One brain for every AI realm (and the player's realm on auto):
// every option is priced in crowns by the Rule Model, which calls the game's own formulas.
//   Daily:   execution (armies, peace talks every 15 days, garrisons, fleets)        ai/war.js
//   Monthly: Home Front guard, Exchequer (spend by worth per crown), court levers,    ai/strategy.js guard,
//            the plan's monthly step (declare when ready, coalitions, freedom)       ai/exchequer.js, ai/court.js
//   Yearly:  Strategy (price every plan; army target; war chest), or at a shock      ai/strategy.js
// Difficulty changes only the quality of thinking (estimate error, review rhythm, coordination). Never resources.
// Twelve knobs (data/ai.js KNOBS) are the only tuned numbers; duel runs may give half the realms a candidate set.
import { DIFFICULTY, PERSONALITIES } from '../data/politics.js';
import { AI_DIFFICULTY, KNOBS, KNOB_IDS, KNOB_RANGES, TIME_BUDGET } from '../data/ai.js';
import { DAYS_PER_YEAR, aiControlled, clamp } from '../core/util.js';
import { warsOf } from '../diplomacy/wars.js';
import { refreshPersonality, revoltLimitOf, minOddsOf } from './personality.js';
import { emptyMemory, bondsMonthly } from './memory.js';
import { exchequer, ledger } from './exchequer.js';
import { strategy, strategyMonthly, guard } from './strategy.js';
import { courtMonthly } from './court.js';
import { campaign, peace, organiseArmies, defendHome, transportTick } from './war.js';
import { decide } from './explain.js';

export function diffParams(state) {
  const d = state.settings?.difficulty || 'normal';
  return { ...(DIFFICULTY[d] || DIFFICULTY.normal), ...(AI_DIFFICULTY[d] || AI_DIFFICULTY.normal) };
}
/** The knobs a realm thinks with: the shipped set, or in a duel run the candidate set for odd/even realms. */
export function knobsFor(state, k) {
  const duel = state.settings?.aiDuel;
  const base = { ...KNOBS, ...(state.settings?.aiKnobs || {}) };
  const set = duel && (k.id % 2 === (duel.side ?? 1)) ? { ...base, ...duel.candidate } : base;
  for (const id of KNOB_IDS) set[id] = clamp(set[id], KNOB_RANGES[id][0], KNOB_RANGES[id][1]);
  return set;
}

/** Create (or repair) the realm's mind. Old saves and newly risen realms start here. */
export function ensureMind(state, k) {
  if (k.mind?.v === 3) return k.mind;
  const ad = state.diffParams || diffParams(state);
  k.tradition = k.tradition || k.personality || 'diplomat';
  k.mind = {
    v: 3, pers: null, rulerId: null, knobs: knobsFor(state, k), duel: !!(state.settings?.aiDuel && k.id % 2 === (state.settings.aiDuel.side ?? 1)),
    plan: { type: 'develop', target: null, worth: 0, why: 'Grow the realm in peace.', since: state.day }, candidates: [], prospects: {},
    memory: emptyMemory(), log: [], stats: { warsDeclared: 0, aimsMet: 0, aimsFailed: 0, plansDropped: 0, guardHeld: 0, guardBreachDeclared: 0 },
    nextExchequer: state.day + ((k.id * 7) % Math.max(1, ad.exchequerDays)), nextStrategy: state.day + ((k.id * 11) % 60),
    atWar: false, sig: null, shock: 'first thought', rho: 1, armyTarget: 0, warChest: 0,
  };
  return k.mind;
}

/** Cheap daily signature: a change means a shock (Strategy runs at once). */
function shockCheck(state, k, mind) {
  const wars = warsOf(state, k.id);
  const sig = `${k.rulerId}|${wars.map((w) => w.id).join(',')}|${k.res.gold < 0 ? 1 : 0}|${k.capital}`;
  if (mind.sig != null && sig !== mind.sig) {
    const [r0, w0] = mind.sig.split('|');
    mind.shock = mind.shock || (String(k.rulerId) !== r0 ? 'new ruler' : wars.map((w) => w.id).join(',') !== w0 ? 'war' : k.res.gold < 0 ? 'debt' : 'capital');
  }
  mind.sig = sig;
  mind.atWar = wars.length > 0;
  if (mind.atWar && mind.plan?.type !== 'war') {
    const mine = wars.find((w) => w.aiGoal?.[k.id]);
    mind.plan = mine ? { type: 'war', target: mine.attLeader === k.id ? mine.defLeader : mine.attLeader, worth: mind.plan?.worth || 0, why: 'Win the war.', since: state.day, war: mine.id, aim: mine.aiAim?.[k.id]?.provinces || [] }
      : { type: 'defend', target: null, worth: 0, why: 'We are at war.', since: state.day };
  } else if (!mind.atWar && ['war', 'defend'].includes(mind.plan?.type)) mind.plan = { type: 'develop', target: null, worth: 0, why: 'Recover and grow.', since: state.day };
  return wars;
}

/** Daily for one realm: shocks and execution. */
export function aiTick(state, k, rng) {
  if (!k.alive || !aiControlled(k)) return;
  const mind = ensureMind(state, k);
  const ad = state.diffParams || diffParams(state);
  shockCheck(state, k, mind);
  if (mind.atWar && (state.day + k.id) % 3 === 0) campaign(state, k, mind, ad, rng);
  if (mind.atWar && (state.day + k.id) % 15 === 0 && mind.knobs) peace(state, k, mind, ad, rng);
  if ((state.day + k.id) % 10 === 0) organiseArmies(state, k, mind, ad, rng);
  if (!mind.atWar && (state.day + k.id) % 5 === 0) defendHome(state, k);
  transportTick(state, k);
}

/** Daily for the world: every realm's execution, then due reviews up to the work cap (shocks first, then by id). */
export function aiDay(state, rng) {
  const ad = state.diffParams || diffParams(state);
  const due = [];
  let alive = 0;
  for (const k of state.kingdoms) {
    if (!k.alive) continue; alive++;
    if (!aiControlled(k)) continue;
    aiTick(state, k, rng);
    const m = k.mind; if (m && (m.shock || m.nextExchequer <= state.day)) due.push(k);
  }
  const cap = Math.max(TIME_BUDGET.reviewsPerDayMin, Math.ceil(alive * TIME_BUDGET.reviewsSpread / Math.max(1, ad.exchequerDays)));
  due.sort((a, b) => (b.mind.shock ? 1 : 0) - (a.mind.shock ? 1 : 0) || a.mind.nextExchequer - b.mind.nextExchequer || a.id - b.id);
  const st = state.stats || (state.stats = { yearly: [] });
  st.aiReviews = (st.aiReviews || 0) + Math.min(cap, due.length);
  st.aiDeferred = (st.aiDeferred || 0) + Math.max(0, due.length - cap);
  for (const k of due.slice(0, cap)) review(state, k, ad, rng);
}

/** The monthly thinking of one realm (Strategy too when it is due or a shock happened). */
export function review(state, k, ad = diffParams(state), rng = null) {
  const mind = ensureMind(state, k);
  const knobs = mind.knobs || (mind.knobs = knobsFor(state, k));
  const shock = mind.shock; mind.shock = null;
  if (refreshPersonality(state, k, mind) && mind.log.length) decide(state, k, mind, 'strategy', 'A new ruler weighs the realm\'s aims.', `Temperament: ${PERSONALITIES[k.personality]?.name || k.personality}.`, { quiet: true });
  mind.revoltLimit = revoltLimitOf(mind.pers, knobs);
  mind.minOdds = minOddsOf(mind.pers, knobs);
  bondsMonthly(state, k);
  guard(state, k, mind);
  if (shock || state.day >= mind.nextStrategy) {
    strategy(state, k, mind, knobs, ad, rng);
    mind.nextStrategy = state.day + ad.strategyDays;
  }
  exchequer(state, k, mind, knobs, rng);
  courtMonthly(state, k, mind, ledger(state, k, mind, knobs));
  strategyMonthly(state, k, mind, knobs, ad, rng);
  mind.nextExchequer = state.day + ad.exchequerDays;
  mind.lastReview = state.day;
  mind._hfc = null; mind._base = null;
}
void DAYS_PER_YEAR;
