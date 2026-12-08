// 1.4.5 AI action specs for the army and navy (Marshal). The Marshal sizes the army from the active goals, the
// perceived threat and the upkeep budget; a conquest plan raises the target to 1.3x the enemy's estimated bloc.
import { UNITS, trainBuildingOf } from '../data/units.js';
import { SHIPS } from '../data/ships.js';
import { BUDGET } from '../data/ai.js';
import { clamp, hasRes } from '../core/util.js';
import { lvl } from '../economy/economy.js';
import { recruitPool, isNobleUnit } from '../economy/strata.js';
import { canRecruit, recruit, armiesOf, dismissUnits, trainingCapacity, drawPool } from './armies.js';
import { unitCount } from './combat.js';
import { militaryPower } from '../diplomacy/actions.js';
import { fleetsOf, capacity, fleetPower, canBuildShips, buildShips } from '../naval/fleets.js';
import { isAtWar } from '../diplomacy/wars.js';
import { aiUse } from '../dev/usage.js';
import { valueWeights, monthlyIncome } from '../ai/registry.js';
import { valueFactor } from '../ai/personality.js';

const sit = (mind) => mind.sit || {};
const goalOn = (mind, type) => (mind.goals || []).some((g) => g.type === type);
const recruiting = (state, k) => { let n = 0; for (const pid of k.provinces) for (const q of state.provinces[pid].recruitQueue) n += q.count; return n; };
const perSoldierDay = (k) => 0.017 * (1 + (k.mods?.upkeep || 0));

/** Soldiers the Marshal wants: from goals (strength, safety x threat), capped by the upkeep budget and population. */
export function armyTarget(state, k, mind) {
  const W = valueWeights(mind), s = sit(mind);
  // a standing army is normal: about a fifth of income at peace, more with martial goals, threats, a martial ruler
  const need = W.strength + W.safety * Math.min(2, (s.threat ?? 0.5) + 0.3);
  let share = clamp((0.15 + 0.12 * need) * valueFactor(mind.pers || {}, 'strength'), 0.1, 0.55) + (s.atWar ? 0.12 : 0);
  const gross = monthlyIncome(k) / 30;
  // recurring costs stay within 70% of income: buildings first, then the army
  const room = Math.max(0, gross * BUDGET.upkeepShare - (k.stats?.maintenance || 0));
  const budgetSoldiers = Math.min(gross * share, room) / perSoldierDay(k);
  const popCap = (k.stats?.pop || 0) * (0.06 + 0.03 * (mind.pers?.aggression ?? 1));
  let target = Math.min(budgetSoldiers, popCap);
  if (mind.armyNeed) { // a plan needs a bigger army: convert power to soldiers at our current power per soldier
    const per = militaryPower(state, k.id) / Math.max(1, (k.stats?.soldiers || 0) + (k.stats?.garrison || 0) * 0.5);
    target = Math.max(target, Math.min(popCap, room / perSoldierDay(k), mind.armyNeed / Math.max(0.5, per)));
  }
  return Math.round(target);
}
export const currentArmy = (state, k) => (k.stats?.soldiers || 0) + (k.stats?.garrison || 0) * 0.5 + recruiting(state, k);

function bestUnit(state, k, p, cls) {
  const order = { infantry: ['man_at_arms', 'swordsman', 'pikeman', 'spearman', 'militia'], ranged: ['handgunner', 'crossbowman', 'archer'], cavalry: ['knight', 'pistoleer', 'light_cavalry'], siege: ['cannon', 'trebuchet', 'catapult', 'ram'] }[cls];
  for (const u of order) {
    if (isNobleUnit(u) && recruitPool(p, u) < 40) continue;
    const c = canRecruit(state, k, p, u, 1);
    if (c.ok || (c.reason && c.reason.startsWith('Not enough resources'))) return u;
  }
  return null;
}
/** Recruit up to `deficit` men across the training provinces; returns { made, gold }. */
export function recruitToward(state, k, mind, deficit, goldCap) {
  const recruitProv = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.controller === k.id && lvl(p, 'barracks') > 0).sort((a, b) => lvl(b, 'barracks') - lvl(a, 'barracks') || a.id - b.id);
  const aggr = mind.pers?.aggression ?? 1;
  const mix = { infantry: 0.5, ranged: 0.28, cavalry: 0.17 * (aggr > 1.1 ? 1.3 : 1), siege: sit(mind).atWar || goalOn(mind, 'conquer') || aggr > 1.3 ? 0.05 : 0 };
  let made = 0, gold = 0;
  for (const p of recruitProv) {
    for (const cls in mix) {
      if (!mix[cls]) continue;
      const u = bestUnit(state, k, p, cls); if (!u) continue;
      const cap = trainingCapacity(p, trainBuildingOf(u));
      const inQ = p.recruitQueue.filter((q) => trainBuildingOf(q.type) === trainBuildingOf(u)).reduce((s, q) => s + q.count, 0);
      const from = [p.id, ...k.provinces.filter((id) => id !== p.id && state.provinces[id].controller === k.id).sort((a, b) => recruitPool(state.provinces[b], u) - recruitPool(state.provinces[a], u) || a - b).slice(0, 3)];
      const unitGold = (UNITS[u].cost.gold || 0) * (1 + (k.mods.recruitCost || 0));
      let n = Math.floor(Math.min(cap - inQ, deficit * mix[cls] / Math.max(1, UNITS[u].pop), drawPool(state, k, p, u, from) / Math.max(1, UNITS[u].pop), (goldCap - gold) / Math.max(1, unitGold)));
      while (n > 5 && !hasRes(k.res, Object.fromEntries(Object.entries(UNITS[u].cost).map(([r, v]) => [r, v * n * (1 + (k.mods.recruitCost || 0))])))) n = Math.floor(n / 2);
      if (n > 5) { const r = recruit(state, k, p, u, n, 'army', from); if (r.ok) { made += n; gold += n * unitGold; aiUse(state, k, 'recruit'); } }
    }
    if (made >= deficit) break;
  }
  return { made, gold };
}

const landArmies = (state, kid) => armiesOf(state, kid).filter((a) => a.embarked == null && !a.transport);

export const MILITARY_AI_ACTIONS = [
  {
    id: 'recruit', system: 'military', minister: 'marshal', label: 'Raise troops', targets: () => [null],
    can: (state, k) => {
      const mind = k.mind; const target = armyTarget(state, k, mind), cur = currentArmy(state, k);
      if (cur >= target * 0.95 || k.res.gold <= 0) return { ok: false };
      const deficit = target - cur;
      return { ok: true, deficit, target, cur, cost: { gold: Math.round(deficit * 9), upkeep: deficit * perSoldierDay(k) * 30 } };
    },
    cost: (state, k, t, c) => c.cost,
    effect: (state, k, t, mind, c) => { const s = sit(mind); const pct = c.deficit / Math.max(300, c.cur) * 100; return { strength: pct * 0.8, safety: pct * Math.min(1.5, (s.threat ?? 0.3) + (s.atWar ? 0.8 : 0)) }; },
    do: (state, k, t, c) => { const goldCap = Math.max(200, (k.mind?.budget?.pools?.marshal || 0) + 200); const r = recruitToward(state, k, k.mind, c.deficit, goldCap); for (const p of k.mind.plans || []) if (p.type === 'conquest' && p.stage !== 'war') p.spent += r.gold; return { ok: r.made > 0, made: r.made, gold: r.gold, noSpend: true }; },
    explain: (state, k, t, c) => `Raising troops (army ${Math.round(c.cur)} of ${c.target}).`,
    minScore: -1e9, // the target already balances the budget: fill it whenever the pool allows
  },
  {
    id: 'disband', system: 'military', minister: 'marshal', label: 'Send levies home', targets: () => [null],
    can: (state, k) => {
      const s = sit(k.mind); if (s.atWar) return { ok: false };
      const over = currentArmy(state, k) > armyTarget(state, k, k.mind) * 1.3;
      const poor = k.res.gold < 0 || (k.lastNet?.gold ?? 0) < 0;
      return { ok: over && poor };
    },
    cost: () => ({}),
    effect: (state, k) => ({ wealth: 4, strength: -5 }),
    do: (state, k) => {
      const idle = landArmies(state, k.id).filter((a) => !a.path.length && a.siegeOf == null && !a.warband && state.provinces[a.loc].owner === k.id).sort((a, b) => unitCount(b.units) - unitCount(a.units) || a.id - b.id);
      for (const a of idle) {
        const cut = {}; for (const t of ['militia', 'spearman', 'archer']) if (a.units[t]) cut[t] = Math.ceil(a.units[t] / 2);
        if (unitCount(cut) > 0 && dismissUnits(state, a, cut).ok) { aiUse(state, k, 'army_disband'); return { ok: true }; }
      }
      return { ok: false };
    },
    explain: () => 'Sent levies home to save gold.',
  },
  {
    id: 'build_ships', system: 'naval', minister: 'marshal', label: 'Lay down ships', targets: () => ['heavy', 'medium', 'light'],
    can: (state, k, t) => {
      const yard = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.coastal && p.controller === k.id && lvl(p, 'harbor') >= SHIPS[t].harbor).sort((a, b) => lvl(b, 'harbor') - lvl(a, 'harbor') || a.id - b.id)[0];
      if (!yard) return { ok: false };
      const fleets = fleetsOf(state, k.id), s = sit(k.mind);
      let queued = 0; for (const pid of k.provinces) for (const q of state.provinces[pid].shipQueue || []) queued += q.count * SHIPS[q.type].carry;
      const cap = fleets.reduce((a, f) => a + capacity(f), 0) + queued, power = fleets.reduce((a, f) => a + fleetPower(state, f, null), 0);
      const coasts = k.provinces.filter((pid) => state.provinces[pid].coastal).length;
      const mainArmy = Math.max(0, ...armiesOf(state, k.id).map((a) => unitCount(a.units)));
      const wantCap = s.overseas || goalOn(k.mind, 'sea') ? Math.min(6000, Math.max(1500, mainArmy)) : Math.min(4, Math.ceil(coasts / 2)) * 250;
      let enemyPower = 0; for (const id in state.fleets || {}) { const f = state.fleets[id]; if (f.owner !== k.id && isAtWar(state, k.id, f.owner)) enemyPower += fleetPower(state, f, null); }
      const gap = Math.max((wantCap - cap) / SHIPS[t].carry, (enemyPower * 1.2 - power) / SHIPS[t].att);
      let n = Math.max(0, Math.min(4, Math.ceil(gap)));
      while (n > 0 && !canBuildShips(state, k, yard, t, n).ok) n--;
      if (n <= 0) return { ok: false };
      const c = canBuildShips(state, k, yard, t, n);
      return { ok: true, n, yard: yard.id, cost: { ...(c.cost || { gold: SHIPS[t].cost.gold * n }), upkeep: SHIPS[t].upkeep * n }, want: wantCap, have: cap };
    },
    cost: (state, k, t, c) => c.cost,
    effect: (state, k, t, mind, c) => ({ strength: (c.n * SHIPS[t].carry) / Math.max(250, c.want) * (sit(mind).overseas || goalOn(mind, 'sea') ? 12 : 3) }),
    do: (state, k, t, c) => buildShips(state, k, state.provinces[c.yard], t, c.n),
    explain: (state, k, t, c) => `Laid down ${c.n} ${SHIPS[t].name}${c.n > 1 ? 's' : ''} at ${state.provinces[c.yard].name}.`,
  },
];
