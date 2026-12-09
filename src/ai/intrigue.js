// 1.4.6 Reckoner: intrigue options. Spies are bought when a mission needs them; each mission is worth its effect in
// crowns times its success chance, less the cost of being caught (honour, relations) at the ruler's prices. Harm is only
// done to realms we are fighting or are about to fight (the plan's target), and to those plotting against us; the
// vilest missions (poison, murder, stirring revolt) need a ruler of little honour, and are priced in honour anyway.
import { MISSIONS, SPY_COST, recruitSpy, sendMission, spyCapacity, successChance } from '../intel/espionage.js';
import { NET_MISSIONS, agentsOn, agentsAssigned, assignAgents, canNetMission, netOf } from '../intel/networks.js';
import { HONOR } from '../data/diplo.js';
import { warsOf } from '../diplomacy/wars.js';
import { federationOf } from '../diplomacy/treaties.js';
import { hasFreshIntel } from './perception.js';
import { aiUse } from '../dev/usage.js';

/** Who the realm works against: enemies at war, the plan's target, and anyone forging claims on us. */
function rivals(state, k, mind) {
  const out = [];
  const add = (t) => { if (t != null && t !== k.id && t >= 0 && state.kingdoms[t]?.alive && !out.includes(t)) out.push(t); };
  for (const w of warsOf(state, k.id)) for (const e of (w.att.includes(k.id) ? w.def : w.att)) add(e);
  if (['prepare', 'conquest', 'war', 'coalition', 'freedom'].includes(mind.plan?.type)) add(mind.plan.target);
  for (const c of state.claims || []) if (c.target === k.id && c.fabricated && c.until > state.day) add(c.holder);
  return out.slice(0, 3);
}
const yieldOf = (T) => Math.max(30, (T.stats?.prod?.gold || 0) * 30);

export function intrigueOptions(state, k, mind, L) {
  const out = [];
  const R = rivals(state, k, mind);
  const busy = k.spies + agentsAssigned(k) + k.spyMissions.reduce((s, m) => s + m.spies, 0);
  // spies: as many as the rivals' missions and networks need
  const want = Math.min(spyCapacity(state, k), R.length ? 2 + R.length * 3 : 1);
  if (busy < want && k.res.gold >= SPY_COST.gold) out.push({ id: 'recruit_spy', label: 'Recruit a spy', worth: mind.plan?.forge && k.spies < 3 ? L.inc * 2 : R.length ? L.inc * 0.15 : SPY_COST.gold * 1.2, cost: SPY_COST.gold, gold: SPY_COST.gold, area: 'intrigue', act: () => recruitSpy(state, k) });
  const honourP = (n) => n * L.honour;
  for (const t of R) {
    const T = state.kingdoms[t];
    const atWar = warsOf(state, k.id).some((w) => w.att.includes(t) || w.def.includes(t));
    const stake = atWar || mind.plan?.target === t ? 1 : 0.4; // harm to a realm we fight is worth more to us
    // scouts before and during a war: the war sums run on our estimate of their armies
    if (!hasFreshIntel(state, k.id, t) && !k.spyMissions.some((m) => m.target === t && m.type === 'scout_military') && k.spies >= 1)
      out.push({ id: 'scout', label: `Scout the armies of ${T.name}`, worth: L.inc * 0.5 * stake, cost: 0, gold: 0, lever: true, area: 'intrigue', act: () => sendMission(state, k, t, 'scout_military', 1) });
    // a network on the plan's target (agents grow it monthly)
    if (agentsOn(k, t) < 2 && k.spies > 1 && stake >= 1 && !(mind.plan?.forge && netOf(k, t) >= (NET_MISSIONS.fabricate_claim?.net || 30))) out.push({ id: 'agents', label: `Set agents on ${T.name}`, worth: L.inc * (mind.plan?.forge && mind.plan.target === t ? 3 : 0.3), cost: 0, gold: 0, lever: true, area: 'intrigue', act: () => { const r = assignAgents(state, k, t, Math.min(2, agentsOn(k, t) + k.spies - 1)); if (r.ok) aiUse(state, k, 'agents_assigned'); return r; } });
    const mission = (type, effect, honour = 0, vile = false) => {
      const m = MISSIONS[type]; if (!m || k.spies < m.spies) return;
      if (vile && (mind.pers?.honour ?? 1) >= 1) return;
      if (k.spyMissions.some((x) => x.target === t && x.type === type)) return;
      if (NET_MISSIONS[type] && !canNetMission(state, k, t, type).ok) return;
      const p = successChance(state, k, t, type, m.spies);
      const caught = (p * 0.08 + (1 - p) * 0.5);
      const w = p * effect - caught * (honourP(honour) + (atWar ? 0 : L.inc * 0.5)) - (NET_MISSIONS[type]?.gold || 0);
      if (w > 0) out.push({ id: 'spy_' + type, label: `Spy mission: ${m.name} in ${T.name}`, worth: w, cost: NET_MISSIONS[type]?.gold || 0, gold: NET_MISSIONS[type]?.gold || 0, area: 'intrigue', act: () => sendMission(state, k, t, type, m.spies) });
    };
    const Y = yieldOf(T);
    // a casus belli for the planned war: a forged claim saves the no-cause costs (honour 15, threat 10, legitimacy 10)
    // the network is deep enough to forge: recall agents so two spies can do it (the network fades only slowly)
    const fab = NET_MISSIONS.fabricate_claim;
    if (mind.plan?.type === 'prepare' && mind.plan.target === t && mind.plan.cb === 'none' && fab && netOf(k, t) >= fab.net + 2 && k.spies < 2 && agentsOn(k, t) > 0 && !k.spyMissions.some((m) => m.type === 'fabricate_claim'))
      out.push({ id: 'recall_agents', label: `Recall agents from ${T.name} to forge a claim`, worth: L.inc * 3, cost: 0, gold: 0, lever: true, area: 'intrigue', act: () => assignAgents(state, k, t, Math.max(0, agentsOn(k, t) - (2 - k.spies))) });
    if (mind.plan?.type === 'prepare' && mind.plan.target === t && mind.plan.cb === 'none') mission('fabricate_claim', Math.abs(HONOR.noCb) * L.honour + L.inc * 4, 3);
    mission('sabotage', Y * 0.6 * stake, 2);
    mission('steal_tech', L.inc * 2, 2);
    mission('incite', Y * 0.4 * stake, 3, true);
    mission('bribe_baron', Y * 0.3 * stake, 2);
    mission('stir_feud', Y * 0.3 * stake, 2);
    mission('sabotage_roads', Y * 0.2 * stake, 2);
    if (atWar) mission('poison_wells', Y * 0.8, Math.abs(HONOR.exposedPoison), true);
    if (stake >= 1 && mind.plan?.type !== 'develop') mission('false_intel', L.inc * 1.5, 1);
    if (federationOf(state, t)?.vault?.gold > 0) mission('steal_vault', federationOf(state, t).vault.gold * 0.05, 4);
    if ((state.claims || []).some((c) => c.holder === t && c.target === k.id && c.fabricated && c.until > state.day)) mission('expose_fabrication', L.inc * 3, 0);
    void netOf;
  }
  return out;
}
