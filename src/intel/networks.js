// 1.4 espionage depth (docs/DESIGN_1_4.md section 8): spy networks per target (0-100), the spymaster, the new
// network missions and counter-espionage. Agents are the existing spies: assigning one to a target builds a network.
import { clamp, DAYS_PER_YEAR } from '../core/util.js';
import { SPY_NET, HONOR, CB_RULES } from '../data/diplo.js';
import { courtOf, isAdult } from '../dynasty/characters.js';
import { addClaim } from '../diplomacy/casusbelli.js';
import { addHonor } from '../diplomacy/standing.js';
import { remember, adjust } from '../diplomacy/relations.js';
import { federationOf } from '../diplomacy/treaties.js';
import { chronicle, notify } from '../events/history.js';
import { housesOf, addGrievance } from '../nobles/houses.js';
import { addGrudge } from '../nobles/privatewars.js';

export const NET_MISSIONS = SPY_NET.missions;
export const isNetMission = (type) => !!NET_MISSIONS[type];

// ---------- spymaster ----------
export function spymasterOf(state, k) {
  const c = k.spymaster != null ? state.chars[k.spymaster] : null;
  if (c && c.alive && c.kingdomId === k.id && c.id !== k.rulerId) return c;
  // auto-appoint the court's best schemer
  const best = courtOf(state, k).filter((x) => x.alive && x.id !== k.rulerId && isAdult(state, x)).sort((a, b) => b.skills.intrigue - a.skills.intrigue || a.id - b.id)[0];
  k.spymaster = best?.id ?? null;
  return best || null;
}
export function setSpymaster(state, k, cid) {
  const c = state.chars[cid];
  if (!c?.alive || c.kingdomId !== k.id || c.id === k.rulerId || !isAdult(state, c)) return { ok: false, reason: 'Choose an adult courtier.' };
  k.spymaster = cid; return { ok: true };
}
export const spymasterSkill = (state, k) => spymasterOf(state, k)?.skills.intrigue || 0;
/** Mission success bonus from the spymaster: +3% per Intrigue point. */
export const spymasterBonus = (state, k) => spymasterSkill(state, k) * SPY_NET.spymasterPerSkill;

// ---------- networks ----------
export const netOf = (k, t) => k.spyNet?.[t] || 0;
export const agentsOn = (k, t) => k.spyAssign?.[t] || 0;
export const agentsAssigned = (k) => Object.values(k.spyAssign || {}).reduce((a, b) => a + b, 0);
/** Move `n` agents (total) onto target t; agents come from and return to the free spy pool. */
export function assignAgents(state, k, t, n) {
  if (t === k.id || !state.kingdoms[t]?.alive) return { ok: false, reason: 'Invalid target.' };
  n = Math.max(0, n | 0); const cur = agentsOn(k, t);
  if (n - cur > k.spies) return { ok: false, reason: `Only ${k.spies} free spies.` };
  k.spies -= n - cur; k.spyAssign = k.spyAssign || {};
  if (n) k.spyAssign[t] = n; else delete k.spyAssign[t];
  return { ok: true };
}
const loseNet = (k, t, v) => { k.spyNet = k.spyNet || {}; k.spyNet[t] = Math.max(0, netOf(k, t) - v); };

/** Monthly: networks grow with agents (faster with a skilled spymaster) and fade without; counter-espionage. */
export function networksMonthly(state, rng) {
  for (const k of state.kingdoms) {
    if (!k.alive || k.id < 0) continue;
    k.spyNet = k.spyNet || {};
    for (const t of Object.keys(k.spyAssign || {})) if (!state.kingdoms[t]?.alive) { k.spies += k.spyAssign[t]; delete k.spyAssign[t]; }
    const grow = SPY_NET.perSpyMonth * (1 + spymasterBonus(state, k) * 3); // a skill-10 spymaster nearly doubles growth
    for (const t of new Set([...Object.keys(k.spyNet), ...Object.keys(k.spyAssign || {})])) {
      const n = agentsOn(k, t);
      k.spyNet[t] = clamp(netOf(k, t) + (n ? grow * n : -SPY_NET.decayMonth), 0, SPY_NET.maxNet);
      if (!k.spyNet[t] && !n) delete k.spyNet[t];
      if (n) counterEspionage(state, k, state.kingdoms[t], rng);
    }
    // rival spymasters with deep networks may turn ours
    const sm = spymasterOf(state, k);
    if (sm) for (const R of state.kingdoms) {
      if (!R.alive || R.id === k.id || netOf(R, k.id) < 60 || spymasterSkill(state, R) <= sm.skills.intrigue) continue;
      if (rng.chance(0.01)) {
        for (const t of Object.keys(k.spyNet)) k.spyNet[t] *= 0.7;
        R.spyNet[k.id] = Math.min(100, netOf(R, k.id) + 20);
        k.spymaster = null;
        if (k.isPlayer) notify(state, `Your spymaster ${sm.name} was turned by ${R.name}. Your networks are compromised.`, 'warning', 'spy');
        break;
      }
    }
  }
}
/** Each month an assigned agent risks capture: executed, turned (the victim's network on us grows) or traded back. */
function counterEspionage(state, k, T, rng) {
  const def = 0.01 + 0.004 * ((T.mods?.spyDef || 0) + (T.personality === 'defender' ? 3 : 0)) + 0.002 * spymasterSkill(state, T);
  const risk = clamp(def * agentsOn(k, T.id) * (1 - spymasterBonus(state, k)), 0, 0.3);
  if (!rng.chance(risk)) return;
  const [lo, hi] = SPY_NET.caughtLoss; loseNet(k, T.id, lo + rng.int(0, hi - lo));
  const fate = rng.pick(['executed', 'turned', 'traded']);
  if (fate !== 'traded') { k.spyAssign[T.id]--; if (!k.spyAssign[T.id]) delete k.spyAssign[T.id]; } // a traded agent comes home to his post
  if (fate === 'turned') { T.spyNet = T.spyNet || {}; T.spyNet[k.id] = Math.min(100, netOf(T, k.id) + 15); }
  remember(state, T.id, k.id, 'spy_caught', 0.5);
  if (k.isPlayer) notify(state, `One of your agents in ${T.name} was caught and ${fate === 'turned' ? 'turned against you' : fate}.`, 'warning', 'spy');
  if (T.isPlayer) notify(state, `Counter-espionage caught an agent of ${k.name}; he was ${fate}.`, 'info', 'spy');
}

// ---------- network missions ----------
export function canNetMission(state, k, t, type) {
  const m = NET_MISSIONS[type]; const T = state.kingdoms[t];
  if (!m || !T?.alive || t === k.id) return { ok: false, reason: 'Invalid mission.' };
  if (netOf(k, t) < m.net) return { ok: false, reason: `Needs a network of ${m.net} in ${T.short || T.name} (you have ${Math.floor(netOf(k, t))}).` };
  if (m.gold && k.res.gold < m.gold) return { ok: false, reason: `Needs ${m.gold} gold.` };
  if (type === 'steal_vault' && !(federationOf(state, t)?.vault?.gold > 0)) return { ok: false, reason: 'They have no federation vault to rob.' };
  if (type === 'bribe_baron' || type === 'stir_feud') { const hs = housesOf(state, T); if (hs.length < (type === 'stir_feud' ? 2 : 1)) return { ok: false, reason: 'They have no noble houses to work on.' }; }
  if (type === 'expose_fabrication' && !(state.claims || []).some((c) => c.holder === t && c.target === k.id && c.fabricated && c.until > state.day)) return { ok: false, reason: 'They hold no forged claim against you that we know of.' };
  if (type === 'sabotage_roads' && !T.provinces.some((pid) => (state.provinces[pid].buildings.roads || 0) > 0)) return { ok: false, reason: 'They have no roads.' };
  return { ok: true };
}
export const missionDays = (m, seed = 0) => (Array.isArray(m.days) ? m.days[0] + (seed % (m.days[1] - m.days[0] + 1)) : m.days);
/** Paid when the mission is sent: the network cost and any gold. */
export function payNetMission(state, k, t, type) { const m = NET_MISSIONS[type]; loseNet(k, t, m.cost); if (m.gold) k.res.gold -= m.gold; }
/** Chance bonus from a deep network and the spymaster. */
export const netChanceBonus = (state, k, t, type) => spymasterBonus(state, k) + Math.max(0, netOf(k, t) - NET_MISSIONS[type].net) / 200;

/** Effects of a successful network mission. Returns the report text. */
export function applyNetMission(state, k, T, m, rng) {
  // conditions may have changed while the agents worked (houses gone, vault emptied, roads destroyed)
  const none = (why) => `Our agents in ${T.name} found nothing to do: ${why}.`;
  const border = T.provinces.filter((pid) => pid !== T.capital && state.provinces[pid].neighbors.some((n) => state.provinces[n.id].owner === k.id));
  switch (m.type) {
    case 'fabricate_claim': {
      const pid = (border.length ? border : T.provinces.filter((x) => x !== T.capital))[0] ?? T.provinces[0];
      addClaim(state, k.id, T.id, 'claim', { provinces: [pid], why: 'forged documents', fabricated: true });
      return `Our forgers produced a claim on ${state.provinces[pid].name} (${T.name}).`;
    }
    case 'bribe_baron': {
      if (!housesOf(state, T).length) return none('no noble houses');
      const h = rng.pick(housesOf(state, T)); addGrievance(state, h, 15, 'bribed by foreign agents');
      return `${h.name} of ${T.name} took our gold and turns against its king.`;
    }
    case 'stir_feud': {
      const hs = housesOf(state, T); if (hs.length < 2) return none('too few noble houses'); const a = rng.pick(hs); const b = rng.pick(hs.filter((x) => x !== a));
      addGrudge(state, a, b, 20);
      return `Our agents turned ${a.name} and ${b.name} of ${T.name} against each other.`;
    }
    case 'steal_vault': {
      const f = federationOf(state, T.id); if (!f?.vault?.gold) return none('no vault to rob'); const g = Math.round((f.vault.gold || 0) * 0.05);
      f.vault.gold -= g; k.res.gold += g;
      return `Our thieves took ${g} gold from the vault of the ${f.name}.`;
    }
    case 'sabotage_roads': {
      if (!T.provinces.some((pid) => (state.provinces[pid].buildings.roads || 0) > 0)) return none('no roads left');
      const p = state.provinces[T.provinces.filter((pid) => (state.provinces[pid].buildings.roads || 0) > 0).sort((a, b) => (state.provinces[b].buildings.roads || 0) - (state.provinces[a].buildings.roads || 0))[0]];
      p.buildings.roads--; T.modsDirty = true;
      return `Saboteurs wrecked the roads of ${p.name} (${T.name}).`;
    }
    case 'expose_fabrication': {
      const forged = (state.claims || []).filter((c) => c.holder === T.id && c.target === k.id && c.fabricated);
      state.claims = state.claims.filter((c) => !forged.includes(c));
      addHonor(state, T, HONOR.breakSevere, 'caught forging claims');
      addClaim(state, k.id, T.id, 'retribution', { why: 'forged a claim against us' });
      for (const o of state.kingdoms) if (o.alive && o.id !== T.id) adjust(state, o.id, T.id, { hostility: -CB_RULES.exposureRelations * 0.1 });
      chronicle(state, 'intrigue', `${k.name} exposed claims forged by ${T.name}.`, [k.id, T.id], 2);
      return `We exposed ${forged.length} forged claim(s) of ${T.name}; they are void.`;
    }
    case 'false_intel': {
      T.falseIntel = { about: k.id, mult: m.dir === 'weak' ? 0.7 : 1.3, until: state.day + DAYS_PER_YEAR };
      return `${T.name} now believes our armies are ${m.dir === 'weak' ? 'weaker' : 'stronger'} than they are.`;
    }
    case 'poison_wells': {
      const p = state.provinces[(border.length ? border : T.provinces)[0]];
      p.pop = Math.round(p.pop * 0.97); p.unrest = Math.min(150, (p.unrest || 0) + 30); p.happiness = Math.max(0, (p.happiness || 50) - 15);
      T.res.food = Math.max(0, (T.res.food || 0) * 0.9);
      return `The wells of ${p.name} (${T.name}) are fouled; sickness and hunger spread.`;
    }
  }
  return '';
}
/** An exposed network mission: the network suffers and the victim gains a Retribution casus belli. */
export function exposeNetMission(state, k, T, m, rng) {
  const [lo, hi] = SPY_NET.caughtLoss; loseNet(k, T.id, lo + rng.int(0, hi - lo));
  addClaim(state, T.id, k.id, 'retribution', { why: `caught plotting (${NET_MISSIONS[m.type].name.toLowerCase()})` });
  if (m.type === 'poison_wells') {
    addHonor(state, k, HONOR.breakSevere, 'poisoned wells');
    for (const o of state.kingdoms) if (o.alive && o.id !== k.id) adjust(state, o.id, k.id, { hostility: 10 });
    chronicle(state, 'intrigue', `Agents of ${k.name} were caught poisoning wells in ${T.name}.`, [k.id, T.id], 3);
  }
  if (m.type === 'fabricate_claim' && state.claims) state.claims = state.claims.filter((c) => !(c.holder === k.id && c.target === T.id && c.fabricated && c.day >= state.day - 1));
}
/** Perceived-army multiplier from planted false intelligence. */
export function falseIntelMult(state, obs, target) {
  const f = state.kingdoms[obs]?.falseIntel;
  return f && f.about === target && f.until > state.day ? f.mult : 1;
}

// ---------- AI ----------
// 1.4.2: weights instead of fixed lists, so every personality can use every mission (the honourable rarely use the
// dishonourable ones; poison wells only below honour weight 0.6).
const AI_MISSION_WEIGHTS = {
  conqueror:    { fabricate_claim: 3, false_intel: 2, sabotage_roads: 1.5, bribe_baron: 0.7, stir_feud: 0.7, steal_vault: 0.5, expose_fabrication: 0.5, poison_wells: 0.4 },
  expansionist: { fabricate_claim: 3, sabotage_roads: 1, false_intel: 1, stir_feud: 0.7, bribe_baron: 0.5, expose_fabrication: 0.7, steal_vault: 0.5 },
  defender:     { expose_fabrication: 3, false_intel: 1, sabotage_roads: 0.7, fabricate_claim: 0.2, bribe_baron: 0.2, stir_feud: 0.2, steal_vault: 0.2 },
  merchant:     { steal_vault: 3, expose_fabrication: 1, sabotage_roads: 1, bribe_baron: 0.5, fabricate_claim: 0.4, stir_feud: 0.3, false_intel: 0.5 },
  diplomat:     { expose_fabrication: 3, bribe_baron: 0.5, fabricate_claim: 0.2, stir_feud: 0.2, false_intel: 0.3, steal_vault: 0.2, sabotage_roads: 0.2 },
  manipulator:  { bribe_baron: 3, stir_feud: 3, fabricate_claim: 2, false_intel: 1.5, steal_vault: 1, sabotage_roads: 1, expose_fabrication: 1, poison_wells: 1 },
};
const missionOrder = (k, rng) => Object.entries(AI_MISSION_WEIGHTS[k.personality] || AI_MISSION_WEIGHTS.diplomat)
  .map(([m, w]) => [m, w * (0.4 + rng.next())]).filter(([, w]) => w > 0.35).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
/** Monthly AI: keep agents on its main rival, run personality missions when the network allows. */
export function networksAI(state, k, target, rng, send) {
  if (target == null || !state.kingdoms[target]?.alive) return;
  // a forger in our own court: diplomats and the wary set an agent on whoever forges against us
  const forger = (state.claims || []).find((c) => c.target === k.id && c.fabricated && c.until > state.day)?.holder;
  const t = forger != null && (['diplomat', 'defender'].includes(k.personality) || rng.chance(0.3)) ? forger : target;
  const want = k.personality === 'manipulator' ? 2 : 1;
  if (agentsOn(k, t) < want && k.spies > 1) assignAgents(state, k, t, Math.min(want, agentsOn(k, t) + k.spies - 1));
  for (const type of missionOrder(k, rng)) {
    if (k.spies < NET_MISSIONS[type].spies || !canNetMission(state, k, t, type).ok) continue;
    if (type === 'fabricate_claim' && (state.claims || []).some((c) => c.holder === k.id && c.target === t && c.until > state.day)) continue;
    if (send(state, k, t, type, NET_MISSIONS[type].spies).ok) return type;
  }
  return null;
}
