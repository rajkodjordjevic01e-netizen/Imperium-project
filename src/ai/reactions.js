// 1.4.5 Reactions: decisions an AI realm takes on the spot when something happens to it (no budget, no plan),
// read from the ruler's personality and the realm's memory instead of fixed archetype rules.
import { opinion } from '../diplomacy/relations.js';
import { debtTo, repay } from './memory.js';

const P = (k) => k.mind?.pers || { aggression: 1, greed: 1, piety: 1, honour: 1, patience: 1, risk: 1 };

/** Call to arms from an ally or overlord: honour, opinion, enmity toward the foe, a debt of honour, exhaustion. */
export function answerCall(state, K, caller, enemyLeader, wars) {
  const w = P(K);
  const debt = debtTo(state, K, caller);
  const score = 40 * w.honour + opinion(state, K.id, caller) * 0.5 - opinion(state, K.id, enemyLeader) * 0.3 + debt * 25 - wars * 25 - (K.warExhaustion || 0) * 0.5 + (w.aggression - 1) * 15;
  const join = score > 15;
  if (join && debt > 0) repay(state, K, caller);
  return join;
}
/** Prisoners after a won battle: the cruel and ambitious execute or press them, the honourable release, the greedy ransom. */
export function prisonerChoice(state, k, pr) {
  const w = P(k);
  const harsh = w.aggression - w.honour;
  const soldiers = harsh > 0.5 && pr.total > 400 ? 'execute' : w.honour >= 1.2 ? 'release' : harsh > 0 || (k.mind?.sit?.atWar && w.aggression >= 1) ? 'recruit' : 'release';
  const general = pr.general == null ? null : w.greed >= 1.2 ? 'ransom' : harsh > 0.3 || w.honour < 0.8 ? 'hostage' : 'ransom';
  return { soldiers, general };
}
