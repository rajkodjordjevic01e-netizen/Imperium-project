// 1.4.5 AI action specs for intrigue (Spymaster). Dishonourable missions carry an honour cost in the AI's own
// accounting (weighed by the ruler's honour), so the scrupulous rarely use them and schemers often do.
import { MISSIONS, SPY_COST, recruitSpy, sendMission, spyCapacity, successChance } from './espionage.js';
import { NET_MISSIONS, agentsOn, agentsAssigned, assignAgents, canNetMission } from './networks.js';
import { hasFreshIntel } from '../ai/perception.js';
import { aiUse } from '../dev/usage.js';

const sit = (mind) => mind.sit || {};
/** Who the Spymaster watches: worst threat, enemies, plan targets, and anyone forging claims against us. */
function rivals(state, k, mind) {
  const s = sit(mind); const out = [];
  const add = (t) => { if (t != null && t !== k.id && state.kingdoms[t]?.alive && !out.includes(t)) out.push(t); };
  for (const p of mind.plans || []) add(p.target);
  for (const e of s.enemies || []) add(e);
  if ((s.threat ?? 0) > 0.6) add(s.worst);
  for (const g of mind.goals || []) if (['contain', 'avenge', 'conquer', 'reclaim', 'secure'].includes(g.type)) add(g.target);
  const forger = (state.claims || []).find((c) => c.target === k.id && c.fabricated && c.until > state.day)?.holder; add(forger);
  return out.slice(0, 3);
}
const isRival = (mind, t) => (mind.plans || []).some((p) => p.target === t) || (sit(mind).enemies || []).includes(t);
// value of hurting the target: more against enemies and war targets
const harm = (mind, t, base) => base * (isRival(mind, t) ? 1.5 : 0.6);
const HONOUR = { incite: 3, sabotage: 2, steal_tech: 2, assassinate: 15, fabricate_claim: 3, bribe_baron: 2, stir_feud: 2, steal_vault: 4, sabotage_roads: 2, false_intel: 1, poison_wells: 12, expose_fabrication: 0 };
const EFFECT = {
  incite: (s, k, t, m) => ({ safety: harm(m, t, 1.5) }),
  sabotage: (s, k, t, m) => ({ safety: harm(m, t, 1) }),
  steal_tech: (s, k, t, m) => ({ knowledge: 3 }),
  assassinate: (s, k, t, m) => ({ safety: harm(m, t, 3), standing: -2 }),
  bribe_baron: (s, k, t, m) => ({ safety: harm(m, t, 1.2) }),
  stir_feud: (s, k, t, m) => ({ safety: harm(m, t, 1.2) }),
  steal_vault: (s, k, t) => ({ wealth: 2 }),
  sabotage_roads: (s, k, t, m) => ({ safety: harm(m, t, 0.8) }),
  false_intel: (s, k, t, m) => ({ safety: harm(m, t, 2) }),
  poison_wells: (s, k, t, m) => ({ safety: harm(m, t, 2.5) }),
  expose_fabrication: (s, k, t) => ((s.claims || []).some((c) => c.holder === t && c.target === k.id && c.fabricated && c.until > s.day) ? { safety: 5, standing: 3 } : null),
};
// Missions that harm a realm: only against enemies at war and targets of our own plans; the unscrupulous also
// against the worst threat. One harmful mission of a kind per half year.
const HARMFUL = new Set(['incite', 'sabotage', 'assassinate', 'bribe_baron', 'stir_feud', 'sabotage_roads', 'poison_wells', 'steal_vault']);
// stirring revolt, poison and murder: only rulers of little honour stoop to them
const VILE = new Set(['incite', 'poison_wells', 'assassinate']);
const harmTargets = (state, k, mind) => rivals(state, k, mind).filter((t) => isRival(mind, t) || ((mind.pers?.honour ?? 1) < 0.8 && t === sit(mind).worst && (sit(mind).threat ?? 0) > 0.8));
const MISSION_ACTIONS = Object.keys(EFFECT).map((type) => ({
  id: 'spy_' + type, system: 'intrigue', minister: 'spymaster', label: MISSIONS[type]?.name || type,
  cooldownDays: type === 'incite' || type === 'poison_wells' || type === 'assassinate' ? 365 : HARMFUL.has(type) ? 180 : type === 'false_intel' ? 365 : 0,
  targets: (state, k, mind) => (k.spies >= (MISSIONS[type]?.spies || 9) && !(VILE.has(type) && (mind.pers?.honour ?? 1) >= 1) ? (HARMFUL.has(type) ? harmTargets(state, k, mind) : rivals(state, k, mind)) : []),
  can: (state, k, t) => {
    const m = MISSIONS[type]; if (!m) return { ok: false };
    if (k.spyMissions.some((x) => x.target === t && x.type === type)) return { ok: false };
    if (NET_MISSIONS[type]) { const c = canNetMission(state, k, t, type); if (!c.ok) return c; }
    if (type === 'fabricate_claim') return { ok: false }; // forged claims belong to a conquest plan
    return { ok: k.spies >= m.spies, cost: { gold: m.gold || 0 } };
  },
  cost: (state, k, t, c) => ({ ...c.cost, honour: HONOUR[type] || 0 }),
  effect: (state, k, t, mind) => { const e = EFFECT[type](state, k, t, mind); if (!e) return null; const p = successChance(state, k, t, type, MISSIONS[type].spies); for (const v in e) e[v] *= p; return e; },
  risk: (state, k, t) => ({ p: 1 - successChance(state, k, t, type, MISSIONS[type].spies), loss: { bonds: 15 + HONOUR[type] * 2 } }),
  do: (state, k, t) => sendMission(state, k, t, type, MISSIONS[type].spies),
  explain: (state, k, t) => `Sent spies to ${state.kingdoms[t].name} (${MISSIONS[type].name}).`,
}));

export const INTEL_AI_ACTIONS = [
  {
    id: 'recruit_spy', system: 'intrigue', minister: 'spymaster', label: 'Recruit a spy', targets: () => [null],
    can: (state, k) => {
      const want = Math.min(spyCapacity(state, k), 1 + rivals(state, k, k.mind).length * 2 + ((k.mind?.pers?.honour ?? 1) < 0.9 ? 2 : 0));
      if (k.spies + agentsAssigned(k) + k.spyMissions.reduce((s, m) => s + m.spies, 0) >= want) return { ok: false };
      return { ok: k.res.gold >= SPY_COST.gold, cost: { gold: SPY_COST.gold } };
    },
    cost: () => ({ gold: SPY_COST.gold }),
    effect: (state, k) => ({ safety: 1.5 }),
    do: (state, k) => recruitSpy(state, k),
    explain: () => 'Recruited a spy.',
  },
  {
    id: 'scout', system: 'intrigue', minister: 'spymaster', label: 'Scout armies',
    targets: (state, k, mind) => rivals(state, k, mind).filter((t) => !hasFreshIntel(state, k.id, t) && !k.spyMissions.some((m) => m.target === t && m.type === 'scout_military')),
    can: (state, k) => ({ ok: k.spies >= MISSIONS.scout_military.spies }),
    cost: () => ({}),
    effect: (state, k, t, mind) => ({ safety: isRival(mind, t) ? 4 : 2 }),
    do: (state, k, t) => sendMission(state, k, t, 'scout_military', MISSIONS.scout_military.spies),
    explain: (state, k, t) => `Sent scouts into ${state.kingdoms[t].name}.`,
  },
  {
    id: 'spy_network', system: 'intrigue', minister: 'spymaster', label: 'Build a spy network',
    targets: (state, k, mind) => rivals(state, k, mind).slice(0, 2),
    can: (state, k, t) => { const want = (k.mind?.pers?.honour ?? 1) < 0.9 ? 2 : 1; const have = agentsOn(k, t); return have < want && k.spies > 1 ? { ok: true, n: Math.min(want, have + k.spies - 1) } : { ok: false }; },
    cost: () => ({}),
    effect: (state, k, t, mind) => ({ safety: isRival(mind, t) ? 2 : 1 }),
    do: (state, k, t, c) => { const r = assignAgents(state, k, t, c.n); if (r.ok) aiUse(state, k, 'agents_assigned'); return r; },
    explain: (state, k, t) => `Agents set on ${state.kingdoms[t].name}.`,
  },
  ...MISSION_ACTIONS,
];
