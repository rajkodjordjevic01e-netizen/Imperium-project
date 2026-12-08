// 1.4.5 AI action specs for diplomacy (Chancellor): treaties, marriages, gifts, vassals, Great Power actions,
// coronations and coalitions. Alliances for a goal and coalitions against a rival also run as plans (ai/plans.js).
import { GREAT_POWER, PRESTIGE } from '../data/diplo.js';
import { canPropose, propose, evaluateProposal, militaryPower, threatsOf } from './actions.js';
import { alliesOf, hasTreaty, findTreaty, breakTreaty, federationOf, coalitionsOf, vassalsOf } from './treaties.js';
import { warsOf, sideOf } from './wars.js';
import { opinion } from './relations.js';
import { coalitionCanEnd } from './standing.js';
import { canGpAction, gpAction, canCoronation, coronation } from './greatpowers.js';
import { isGreatPower, powerScore } from './standing.js';
import { vassalTreaty, tributeRate, vtypeOf, changeTribute, demandWard, canIntegrate, startIntegration } from './subjects.js';
import { VASSAL_TYPES } from '../data/diplo.js';
import { canCrown, crown } from '../culture/ranks.js';
import { releaseVassal } from '../territory/expansion.js';
import { neighborsOf, bordering } from '../sim/newgame.js';
import { aiUse } from '../dev/usage.js';
import { knows } from '../ai/perception.js';
import { trustOf } from '../ai/memory.js';

const sit = (mind) => mind.sit || {};
const GA = GREAT_POWER.actions;
/** Realms worth talking to: known, not at war with us, best opinion first (at most 8). */
function partners(state, k, mind) {
  const s = sit(mind); const enemies = s.enemies || [];
  return state.kingdoms.filter((x) => x.alive && x.id !== k.id && x.id >= 0 && !enemies.includes(x.id) && knows(state, k, x.id))
    .map((x) => ({ id: x.id, v: opinion(state, k.id, x.id) + trustOf(state, k, x.id) * 0.5 + (bordering(state, k, x) ? 5 : 0) }))
    .sort((a, b) => b.v - a.v || a.id - b.id).slice(0, 8).map((x) => x.id);
}
const accepts = (state, k, t, type, data = {}) => evaluateProposal(state, k.id, t, type, data).score > -5;
const powerShare = (state, k, t) => Math.min(40, militaryPower(state, t) / Math.max(1, militaryPower(state, k.id)) * 100);
const proposal = (type, label, effect, extra = {}) => ({
  id: 'propose_' + type, system: 'diplomacy', minister: 'chancellor', label,
  targets: (state, k, mind) => partners(state, k, mind),
  can: (state, k, t) => { const c = canPropose(state, k.id, t, type); if (!c.ok) return c; if (state.kingdoms[t].isPlayer && state.pending.some((p) => p.from === k.id)) return { ok: false }; return accepts(state, k, t, type) ? { ok: true } : { ok: false }; },
  cost: () => ({}),
  effect,
  do: (state, k, t, c, rng) => { const r = propose(state, k.id, t, type, {}, rng); return { ok: r.ok && (r.accepted || r.pending), ...r }; },
  explain: (state, k, t) => `${label}: ${state.kingdoms[t].name}.`,
  ...extra,
});

const PROPOSALS = [
  proposal('alliance', 'Alliance', (state, k, t, mind) => {
    if (alliesOf(state, k.id).length >= 3) return null;
    const shared = threatsOf(state, k.id).some((x) => threatsOf(state, t).includes(x));
    return { safety: powerShare(state, k, t) * (shared ? 0.5 : 0.25), bonds: 15 };
  }, { risk: (state, k, t) => ({ p: Math.min(0.9, warsOf(state, t).length * 0.35 + 0.1), loss: { strength: 4, wealth: 2 } }) }),
  proposal('defensive_pact', 'Defensive pact', (state, k, t) => (hasTreaty(state, 'alliance', k.id, t) ? null : { safety: powerShare(state, k, t) * 0.2 * (bordering(state, k, state.kingdoms[t]) ? 1.5 : 1), bonds: 8 })),
  proposal('trade', 'Trade agreement', (state, k) => ({ wealth: 2.5 / Math.sqrt(1 + state.treaties.filter((x) => x.type === 'trade' && (x.a === k.id || x.b === k.id)).length), bonds: 5 })),
  proposal('marriage', 'Royal marriage', (state, k, t) => (hasTreaty(state, 'marriage', k.id, t) ? null : { bonds: 20, standing: 2, safety: powerShare(state, k, t) * 0.05 })),
  proposal('federation', 'Federation', (state, k, t, mind) => (federationOf(state, t) || (federationOf(state, k.id) && federationOf(state, k.id).leader !== k.id) || opinion(state, k.id, t) < 40 ? null : { bonds: 12, safety: powerShare(state, k, t) * 0.2, standing: 3 * mind.pers.honour })),
  {
    id: 'propose_nap', system: 'diplomacy', minister: 'chancellor', label: 'Non-aggression pact',
    targets: (state, k, mind) => threatsOf(state, k.id).filter((t) => !(sit(mind).enemies || []).includes(t)),
    can: (state, k, t) => { const c = canPropose(state, k.id, t, 'nap'); if (!c.ok) return c; return militaryPower(state, t) > militaryPower(state, k.id) * 1.3 && accepts(state, k, t, 'nap') ? { ok: true } : { ok: false }; },
    cost: () => ({}),
    effect: (state, k, t) => ({ safety: Math.min(30, powerShare(state, k, t) * 0.4) }),
    do: (state, k, t, c, rng) => { const r = propose(state, k.id, t, 'nap', {}, rng); return { ok: r.ok && (r.accepted || r.pending) }; },
    explain: (state, k, t) => `Non-aggression pact with ${state.kingdoms[t].name}.`,
  },
  {
    id: 'gift', system: 'diplomacy', minister: 'chancellor', label: 'Send a gift',
    targets: (state, k, mind) => partners(state, k, mind).slice(0, 3),
    can: (state, k) => ({ ok: k.res.gold > 4000, cost: { gold: 300 } }),
    cost: () => ({ gold: 300 }),
    effect: (state, k, t, mind) => ({ bonds: (mind.plans || []).some((p) => p.partner === t) || alliesOf(state, k.id).includes(t) ? 12 : 6 }),
    do: (state, k, t, c, rng) => propose(state, k.id, t, 'gift', { gold: 300 }, rng),
    explain: (state, k, t) => `Sent gifts to ${state.kingdoms[t].name}.`,
    cooldownDays: 180,
  },
  {
    id: 'demand_vassalage', system: 'diplomacy', minister: 'chancellor', label: 'Demand vassalage',
    targets: (state, k, mind) => (sit(mind).atWar ? [] : (sit(mind).neighbors || []).filter((n) => !state.kingdoms[n].isPlayer)),
    can: (state, k, t) => { const c = canPropose(state, k.id, t, 'vassalize'); if (!c.ok) return c; return militaryPower(state, k.id) > militaryPower(state, t) * 3 && accepts(state, k, t, 'vassalize') ? { ok: true } : { ok: false }; },
    cost: () => ({ prestige: PRESTIGE.demandVassal || 10 }),
    effect: (state, k, t) => ({ land: state.kingdoms[t].provinces.length / Math.max(1, k.provinces.length) * 40, standing: 5 }),
    do: (state, k, t, c, rng) => { const r = propose(state, k.id, t, 'vassalize', {}, rng); return { ok: r.ok && r.accepted }; },
    explain: (state, k, t) => `${state.kingdoms[t].name} submitted as a vassal.`,
  },
  {
    id: 'break_alliance', system: 'diplomacy', minister: 'chancellor', label: 'Break an alliance',
    targets: (state, k) => alliesOf(state, k.id).filter((a) => opinion(state, k.id, a) < -40),
    can: (state, k, t) => ({ ok: !!findTreaty(state, 'alliance', k.id, t) }),
    cost: () => ({ honour: 10 }),
    effect: (state, k, t) => ({ safety: warsOf(state, t).length ? 4 : 0.5, bonds: -opinion(state, k.id, t) * 0.15 }),
    do: (state, k, t) => { breakTreaty(state, findTreaty(state, 'alliance', k.id, t), k.id, 'after relations collapsed'); return { ok: true }; },
    explain: (state, k, t) => `Broke the alliance with ${state.kingdoms[t].name}.`,
  },
  {
    id: 'leave_coalition', system: 'diplomacy', minister: 'chancellor', label: 'Leave a coalition',
    targets: (state, k) => coalitionsOf(state, k.id).filter((c) => !state.kingdoms[c.target]?.alive || coalitionCanEnd(state, state.kingdoms[c.target])).map((c) => c.target),
    can: () => ({ ok: true }),
    cost: () => ({}),
    effect: () => ({ bonds: 2, safety: 1 }),
    do: (state, k, t) => {
      const co = state.coalitions.find((c) => c.target === t && c.members.includes(k.id)); if (!co) return { ok: false };
      co.members = co.members.filter((m) => m !== k.id);
      if (co.members.length < 2) state.coalitions = state.coalitions.filter((c) => c !== co);
      return { ok: true };
    },
    explain: (state, k, t) => `Left the coalition against ${state.kingdoms[t]?.name || 'a fallen realm'}.`,
  },
];

// ---------------------------------------------------------------- crowns and Great Power actions
const CROWNS = [
  {
    id: 'rank_coronation', system: 'politics', minister: 'chancellor', label: 'Coronation to a higher rank', targets: () => [null],
    can: (state, k) => canCrown(state, k),
    cost: (state, k, t, c) => ({ gold: c.gold || 0, prestige: (c.prestige || 0) * 0.3 }),
    effect: (state, k, t, mind, c) => ({ standing: c.kind === 'confirm' ? 40 : 30, stability: 5 }),
    do: (state, k) => { const r = crown(state, k); if (r.ok) aiUse(state, k, 'rank_coronation'); return r; },
    explain: () => 'Held a coronation.',
  },
  {
    id: 'coronation', system: 'politics', minister: 'chancellor', label: 'Grand coronation', targets: () => [null],
    can: (state, k) => ((k.legitimacy ?? 100) < 70 && !canCrown(state, k).ok ? canCoronation(state, k) : { ok: false }),
    cost: () => ({ prestige: (PRESTIGE.coronation || 20) * 0.3 }),
    effect: (state, k) => ({ stability: (70 - (k.legitimacy ?? 70)) * 0.4, standing: 2 }),
    do: (state, k) => { const r = coronation(state, k); if (r.ok) aiUse(state, k, 'coronation'); return r; },
    explain: () => 'Held a grand coronation.',
  },
];
const gpTargets = {
  demand_tribute: (state, k) => neighborsOf(state, k).filter((n) => !alliesOf(state, k.id).includes(n)),
  sphere: (state, k) => neighborsOf(state, k),
  guarantee: (state, k) => (state.treaties.filter((t) => t.type === 'guarantee' && t.a === k.id).length >= 3 ? [] : neighborsOf(state, k).filter((n) => state.wars.some((w) => w.active && w.def.includes(n)) && powerScore(state, n) < powerScore(state, k.id) * 0.5)),
  enforce_peace: (state, k) => state.wars.filter((x) => x.active && !sideOf(x, k.id) && x.goal !== 'civil_war' && state.day - x.start > 180 && [x.attLeader, x.defLeader].some((l) => isGreatPower(state, l))).map((w) => w.id),
  congress: (state, k) => state.wars.filter((x) => x.active && state.day - x.start > 365).map((w) => w.id),
  arbitrate: (state, k) => Object.keys(state.incidents || {}).filter((key) => state.incidents[key].length >= 2).map((key) => key).filter((key) => !key.split(':').map(Number).includes(k.id)),
};
const gpData = (act, t) => (act === 'arbitrate' ? [Number(String(t).split(':')[0]), { other: Number(String(t).split(':')[1]) }] : [t, {}]);
const GP_EFFECT = {
  demand_tribute: (state, k, t) => ({ wealth: Math.min(6, (state.kingdoms[t].stats?.prod?.gold || 0) / Math.max(1, k.stats?.prod?.gold || 1) * 7), standing: 2, bonds: -8 }),
  sphere: () => ({ standing: 4, safety: 1.5, land: 0.5 }),
  guarantee: () => ({ standing: 3, bonds: 10 }),
  enforce_peace: () => ({ standing: 5, safety: 1 }),
  congress: () => ({ standing: 6, bonds: 4 }),
  arbitrate: () => ({ standing: 3, bonds: 5 }),
};
const GP_ACTIONS = Object.keys(GP_EFFECT).map((act) => ({
  id: 'gp_' + act, system: 'diplomacy', minister: 'chancellor', label: GA[act].name,
  targets: (state, k) => (isGreatPower(state, k.id) && (k.prestige || 0) >= GA[act].prestige + 10 ? gpTargets[act](state, k) : []),
  can: (state, k, t) => { const [tt, data] = gpData(act, t); return canGpAction(state, k.id, act, tt, data); },
  cost: () => ({ prestige: GA[act].prestige * 0.3 }),
  effect: (state, k, t) => GP_EFFECT[act](state, k, gpData(act, t)[0]),
  do: (state, k, t, c, rng) => { const [tt, data] = gpData(act, t); const r = gpAction(state, k.id, act, tt, data, rng); if (r.ok) { aiUse(state, k, 'gp_action'); aiUse(state, k, 'gp_' + act); } return r; },
  explain: () => `${GA[act].name}.`,
}));

// ---------------------------------------------------------------- vassals
const vassalT = (state, k, v) => vassalTreaty(state, k.id, v);
const VASSAL_ACTIONS = [
  {
    id: 'vassal_tribute_up', system: 'diplomacy', minister: 'chancellor', label: 'Raise vassal tribute',
    targets: (state, k) => vassalsOf(state, k.id),
    can: (state, k, v) => { const t = vassalT(state, k, v); return { ok: !!t && vtypeOf(t) !== 'march' && (state.kingdoms[v].liberty || 0) < 30 && tributeRate(t) < VASSAL_TYPES[vtypeOf(t)].rate + 0.15 }; },
    cost: () => ({}),
    effect: (state, k, v) => ({ wealth: Math.min(4, (state.kingdoms[v].stats?.prod?.gold || 0) * 0.05 / Math.max(1, k.stats?.prod?.gold || 1) * 100), bonds: -6 }),
    risk: (state, k, v) => ({ p: (state.kingdoms[v].liberty || 0) / 100, loss: { land: 3 } }),
    do: (state, k, v) => { const r = changeTribute(state, k, v, +1); if (r.ok) aiUse(state, k, 'vassal_tribute_set'); return r; },
    explain: (state, k, v) => `Raised the tribute of ${state.kingdoms[v].name}.`, cooldownDays: 365,
  },
  {
    id: 'vassal_tribute_down', system: 'diplomacy', minister: 'chancellor', label: 'Lower vassal tribute',
    targets: (state, k) => vassalsOf(state, k.id),
    can: (state, k, v) => { const t = vassalT(state, k, v); return { ok: !!t && vtypeOf(t) !== 'march' && (state.kingdoms[v].liberty || 0) > 60 && tributeRate(t) > 0 }; },
    cost: () => ({}),
    effect: (state, k, v) => ({ bonds: 8, land: (state.kingdoms[v].liberty || 0) > 75 ? 2 : 0.5, wealth: -1 }),
    do: (state, k, v) => { const r = changeTribute(state, k, v, -1); if (r.ok) aiUse(state, k, 'vassal_tribute_set'); return r; },
    explain: (state, k, v) => `Eased the tribute of ${state.kingdoms[v].name}.`, cooldownDays: 365,
  },
  {
    id: 'vassal_ward', system: 'diplomacy', minister: 'chancellor', label: 'Take a ward',
    targets: (state, k) => vassalsOf(state, k.id).filter((v) => vassalT(state, k, v)?.data.ward == null && (state.kingdoms[v].liberty || 0) < 50),
    can: () => ({ ok: true }),
    cost: () => ({}),
    effect: () => ({ land: 1, bonds: 2 }),
    do: (state, k, v) => { const r = demandWard(state, k, v); if (r.ok) aiUse(state, k, 'vassal_ward'); return r; },
    explain: (state, k, v) => `Took a ward from ${state.kingdoms[v].name}.`, cooldownDays: 365,
  },
  {
    id: 'vassal_integrate', system: 'diplomacy', minister: 'chancellor', label: 'Integrate a vassal',
    targets: (state, k) => vassalsOf(state, k.id),
    can: (state, k, v) => canIntegrate(state, k, v),
    cost: () => ({}),
    effect: (state, k, v) => ({ land: state.kingdoms[v].provinces.length / Math.max(1, k.provinces.length) * 60 }),
    do: (state, k, v) => { const r = startIntegration(state, k, v); if (r.ok) aiUse(state, k, 'vassal_annex_start'); return r; },
    explain: (state, k, v) => `Began integrating ${state.kingdoms[v].name}.`,
  },
  {
    id: 'vassal_release', system: 'diplomacy', minister: 'chancellor', label: 'Release a vassal',
    targets: (state, k) => vassalsOf(state, k.id).filter((v) => (state.kingdoms[v].liberty || 0) > 75 && powerScore(state, v) > powerScore(state, k.id) * 0.35),
    can: () => ({ ok: true }),
    cost: () => ({}),
    effect: (state, k, v, mind) => ({ bonds: 15, safety: 3 * mind.pers.honour, land: -state.kingdoms[v].provinces.length / Math.max(1, k.provinces.length) * 20 }),
    do: (state, k, v) => { const r = releaseVassal(state, k, v); if (r.ok) aiUse(state, k, 'vassal_release'); return r; },
    explain: (state, k, v) => `Released ${state.kingdoms[v].name} from vassalage.`,
  },
];

export const DIPLOMACY_AI_ACTIONS = [...PROPOSALS, ...CROWNS, ...GP_ACTIONS, ...VASSAL_ACTIONS];
