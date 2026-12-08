// 1.4.6 Reckoner: faith options. Piety is a purse of its own, priced at the ruler's price of piety (knob x piety
// weight); conversion and tolerance are priced by the Rule Model (what the province's happiness, growth and revolt
// odds become). Holy wars are chosen by Strategy as a cheaper casus belli, not here.
import { FAITH as F } from '../data/faiths.js';
import { UNITS } from '../data/units.js';
import {
  canSendMissionaries, sendMissionaries, setTolerance, canFoundLeague, foundLeague, canJoinLeague, joinLeague,
  canExcommunicate, excommunicate, headOfFaith, pietyBreakdown,
} from '../faith/faith.js';
import { holyKnightCap, holyKnightsOf, canRecruit, recruit } from '../military/armies.js';
import { aiUse } from '../dev/usage.js';
import { whatIf } from './model.js';
import { stateWorth } from './exchequer.js';

export function faithOptions(state, k, mind, L) {
  const out = [];
  const piety = k.piety || 0;
  const P = (n) => n * L.piety; // crowns per point of piety
  // missionaries at home: a quarter of a conversion (the province loses its foreign-faith unhappiness when it turns)
  if (!k.tolerant) {
    const home = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.religion !== k.religion && p.stats).sort((a, b) => b.pop - a.pop || a.id - b.id).slice(0, 4);
    for (const p of home) {
      if (!canSendMissionaries(state, k, p).ok) continue;
      const a = whatIf(state, k, p), b = whatIf(state, k, p, () => { const r = p.religion; p.religion = k.religion; return () => { p.religion = r; }; });
      const w = stateWorth(state, k, p, a, b, L) * F.missionaryProgress * (1 + (k.mods?.faithSpread || 0)) - P(F.cost.missionary);
      if (w > 0) out.push({ id: 'missionaries', label: `Send missionaries to ${p.name}`, worth: w, cost: 0, gold: 0, lever: true, area: 'faith', act: () => { const r = sendMissionaries(state, k, p); if (r.ok) aiUse(state, k, 'missionaries'); return r; } });
    }
  }
  // tolerance: compare every province with and without it, and the quarter of piety it costs
  if ((state.day + k.id * 5) % 360 < 31) {
    let w = 0;
    for (const pid of k.provinces) {
      const p = state.provinces[pid]; if (!p.stats || p.religion === k.religion) continue;
      const a = whatIf(state, k, p), b = whatIf(state, k, p, () => { const t = k.tolerant; k.tolerant = !t; return () => { k.tolerant = t; }; });
      w += stateWorth(state, k, p, a, b, L);
    }
    const gross = pietyBreakdown(state, k).reduce((s, [, v]) => s + Math.max(0, v), 0);
    w += (k.tolerant ? 1 : -1) * gross * 0.25 * L.A * L.piety;
    if (w > L.inc * 0.5) out.push({ id: 'tolerance', label: k.tolerant ? 'End the tolerance of other faiths' : 'Proclaim tolerance of other faiths', worth: w, cost: 0, gold: 0, lever: true, area: 'faith', quiet: false, act: () => { const r = setTolerance(state, k, !k.tolerant); if (r.ok) aiUse(state, k, 'tolerance'); return r; } });
  }
  // leagues: members of a faith defend each other in holy wars (security priced like a weak alliance)
  if (canJoinLeague(state, k).ok) out.push({ id: 'join_league', label: 'Join the league of our faith', worth: L.inc * 1.5, cost: 0, gold: 0, lever: true, area: 'faith', quiet: false, act: () => { const r = joinLeague(state, k); if (r.ok) aiUse(state, k, 'join_league'); return r; } });
  else if (canFoundLeague(state, k).ok && piety > F.cost.league * 1.5) out.push({ id: 'found_league', label: 'Found a league of our faith', worth: L.inc * 2 - P(F.cost.league), cost: 0, gold: 0, lever: true, area: 'faith', quiet: false, act: () => { const r = foundLeague(state, k); if (r.ok) aiUse(state, k, 'found_league'); return r; } });
  // excommunicate a realm of our faith that we are fighting or about to fight (its legitimacy and stability fall)
  if (headOfFaith(state, k.religion)?.id === k.id) {
    const t = mind.plan?.target;
    if (t != null && ['prepare', 'war'].includes(mind.plan.type) && canExcommunicate(state, k, t).ok) {
      const T = state.kingdoms[t];
      const w = (T.stats?.prod?.gold || 0) * 30 * 2 + L.inc * 2 - P(F.cost.excommunicate); // a weaker foe, and a holy war becomes possible
      if (w > 0) out.push({ id: 'excommunicate', label: `Excommunicate ${T.name}`, worth: w, cost: 0, gold: 0, lever: true, area: 'faith', quiet: false, act: () => { const r = excommunicate(state, k, t); if (r.ok) aiUse(state, k, 'excommunicate'); return r; } });
    }
  }
  // Holy Order Knights: soldiers paid in piety (worth what the same soldiers would cost in gold)
  if ((mind.armyGap || 0) > 40) {
    const tp = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.controller === k.id && (p.buildings.temple || 0) >= 5).sort((a, b) => b.buildings.temple - a.buildings.temple || a.id - b.id)[0];
    if (tp && UNITS.holy_knight) {
      const gross = pietyBreakdown(state, k).reduce((s, [, v]) => s + Math.max(0, v), 0);
      const room = Math.min(holyKnightCap(state, k) - holyKnightsOf(state, k), Math.floor((gross * 0.5 - (k.holyKnightUpkeep || 0)) / (UNITS.holy_knight.pietyUpkeep * 1.3)), Math.floor((piety - F.cost.holyWar) / UNITS.holy_knight.pietyCost), 160, Math.ceil(mind.armyGap / 3));
      let n = room; while (n >= 40 && !canRecruit(state, k, tp, 'holy_knight', n).ok) n = Math.floor(n / 2);
      if (n >= 40) {
        const gold = Object.entries(UNITS.holy_knight.cost || {}).reduce((s, [r, v]) => s + (r === 'gold' ? v * n : 0), 0);
        const w = n * 3 * (mind.soldierWorth || 30) - P(UNITS.holy_knight.pietyCost * n);
        if (w > 0) out.push({ id: 'holy_knights', label: `Raise ${n} Holy Order Knights`, worth: w, cost: gold, gold, area: 'war', act: () => { const r = recruit(state, k, tp, 'holy_knight', n); if (r.ok) aiUse(state, k, 'holy_knights'); return r; } });
      }
    }
  }
  return out;
}
