// 1.4.7 chosen rivals (Rajko 2026-12-09): the AI names its own rival, priced in crowns.
//   gain: war score against a rival counts 20% more, so the rivalry is worth a fifth of the war it plans (or expects)
//         against them; a neighbour of like power is the war most likely to come.
//   cost: -30 opinion closes treaties with them; a realm it likes costs more to turn into a rival than one it already dislikes.
// It names the best candidate as soon as one is worth it, and at the latest when the grace runs out (the monthly
// legitimacy and prestige loss is always worse). A named rival is changed only when the strategy turns on another enemy.
import { RIVAL } from '../data/diplo.js';
import { DAYS_PER_YEAR } from '../core/util.js';
import { neighborsOf } from '../sim/newgame.js';
import { opinion } from '../diplomacy/relations.js';
import { militaryPower } from '../diplomacy/actions.js';
import { rivalOf, canChooseRival, setRival, pickRival, rivalGraceLeft } from '../diplomacy/rivals.js';
import { ledger } from './exchequer.js';
import { decide } from './explain.js';
import { aiUse } from '../dev/usage.js';

/** Crowns the rivalry with t is worth to k (positive: worth naming). */
export function rivalWorth(state, k, t, L, plan) {
  const T = state.kingdoms[t]; if (!T?.alive) return -Infinity;
  const inc = Math.max(1, L.inc);
  const neighbour = neighborsOf(state, k).includes(t);
  const ratio = Math.max(1, militaryPower(state, t)) / Math.max(1, militaryPower(state, k.id));
  const likeness = Math.exp(-Math.abs(Math.log(ratio))); // 1 at equal power, 0.37 at 2.7x either way
  // the war it plans against them: a fifth more war score on its worth; otherwise the war a neighbour may bring
  const planned = plan && plan.target === t && ['prepare', 'war'].includes(plan.type) ? Math.max(0, plan.worth || 0) * (RIVAL.warScore - 1) : 0;
  const expected = inc * 3 * likeness * (neighbour ? 1 : 0.35);
  const o = opinion(state, k.id, t);
  const cost = inc * Math.max(0, o + 10) / 10; // a friend of +40 costs five months' income; a foe nothing
  return planned + expected - cost;
}

export function aiRivalMonthly(state, k) {
  const mind = k.mind; if (!mind?.knobs) { // no mind yet (first days): the default choice when the grace runs out
    if (rivalOf(state, k.id) == null && rivalGraceLeft(state, k) <= 0) { const t = pickRival(state, k); if (t != null) setRival(state, k, t); }
    return;
  }
  const cur = rivalOf(state, k.id);
  const plan = mind.plan;
  if (cur != null) {
    // change only when the strategy has turned on another main enemy and the ten-year lock allows it
    if (!(plan && ['prepare', 'war'].includes(plan.type) && plan.target != null && plan.target !== cur)) return;
    if (state.day - (k.rivalSince ?? -1e9) < RIVAL.changeYears * DAYS_PER_YEAR) return;
    if (!canChooseRival(state, k, plan.target).ok) return;
    const L = ledger(state, k, mind, mind.knobs);
    if (rivalWorth(state, k, plan.target, L, plan) <= rivalWorth(state, k, cur, L, plan) + L.inc) return;
    setRival(state, k, plan.target, '(a new main enemy)'); aiUse(state, k, 'rival_changed');
    decide(state, k, mind, 'strategy', `Named ${state.kingdoms[plan.target].name} our rival.`, 'Our war plans turn on them now.', { quiet: true });
    return;
  }
  const L = ledger(state, k, mind, mind.knobs);
  const pool = new Set(neighborsOf(state, k).filter((t) => t >= 0));
  if (plan?.target != null && plan.target >= 0) pool.add(plan.target);
  if (!pool.size) { const t = pickRival(state, k); if (t != null) pool.add(t); }
  let best = null, bw = -Infinity;
  for (const t of pool) {
    if (!canChooseRival(state, k, t).ok) continue;
    const w = rivalWorth(state, k, t, L, plan);
    if (w > bw || (w === bw && t < best)) { bw = w; best = t; }
  }
  if (best == null) return;
  if (bw <= 0 && rivalGraceLeft(state, k) > 31) return; // nobody worth it yet: wait, but not past the grace
  setRival(state, k, best); aiUse(state, k, 'rival_named');
  decide(state, k, mind, 'strategy', `Named ${state.kingdoms[best].name} our rival.`, bw > 0 ? 'The war most likely to come is with them.' : 'A crown without a rival loses standing.', { quiet: true });
}
