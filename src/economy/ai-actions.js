// 1.4.5 AI action specs for the economy (Treasurer and Steward). Each wraps the existing rule check and action.
// Effects are estimates in the AI's value units (data/ai.js): permanent percent gains or one-off points.
import { BUILDINGS, BUILDING_IDS } from '../data/buildings.js';
import { TECHS, TECH_IDS } from '../data/techs.js';
import { TAX_LEVELS, GOVERNMENTS } from '../data/politics.js';
import { ROLES } from '../data/balance.js';
import { TAX_POLICY } from '../data/ai.js';
import { lvl, isCapital, overextension } from './economy.js';
import { canBuild, queueBuilding, hurryCost, hurryConstruction } from './construction.js';
import { canResearch, startResearch, researchRates } from './research.js';
import { festivalCost, festivalActive, holdFestival } from './festival.js';
import { canChangeGovernment, changeGovernment } from './government.js';
import { isAutonomous } from '../territory/autonomy.js';
import { canAnnex, annex, canColonize, colonize } from '../territory/expansion.js';
import { acceptedSlots, isAccepted, acceptCulture, canAcceptCulture } from '../culture/culture.js';
import { provinceValue } from '../sim/newgame.js';
import { TERRAIN } from '../data/terrain.js';
import { SHIPS } from '../data/ships.js';
import { aiUse } from '../dev/usage.js';

const realmValue = (state, k) => { let v = 0; for (const pid of k.provinces) v += state.provinces[pid].stats?.value || 0; return Math.max(1, v); };
const sit = (mind) => mind.sit || {};
const goalOn = (mind, type) => (mind.goals || []).some((g) => g.type === type);

// ---------------------------------------------------------------- Treasurer: taxes and festivals
export function taxCeiling(k, mind) {
  const s = sit(mind);
  if (s.atWar) return TAX_POLICY.base + TAX_POLICY.warMaxAboveBase;
  if (k.res.gold < 0 || goalOn(mind, 'recover') || s.treasuryMonths < 2) return TAX_POLICY.base + TAX_POLICY.needGoldMaxAboveBase;
  // 1.4.5.3 (D-133): a treasury above a year of upkeep in peace is coin taken out of the people's hands for nothing;
  // the treasurer collects one step less until it is spent down
  if (s.treasuryMonths > TAX_POLICY.hoardMonths && k.res.gold > 0) return TAX_POLICY.base + TAX_POLICY.peacefulMaxAboveBase - 1;
  return TAX_POLICY.base + TAX_POLICY.peacefulMaxAboveBase;
}
const happyOf = (k) => k.stats?.happiness ?? 60;
const unrestAny = (state, k) => k.provinces.some((pid) => (state.provinces[pid].unrest || 0) > 50);
const taxDelta = (k, from, to) => (TAX_LEVELS[to].share - TAX_LEVELS[from].share) / TAX_LEVELS[from].share * 100;

const TREASURER = [
  {
    id: 'tax_down', system: 'economy', minister: 'treasurer', label: 'Lower taxes', targets: () => [null],
    can: (state, k) => ({ ok: k.taxLevel > 0 && (k.taxLevel > taxCeiling(k, k.mind) || happyOf(k) < TAX_POLICY.lowerBelowHappy || unrestAny(state, k)) }),
    cost: () => ({}),
    effect: (state, k, t, mind) => {
      const over = k.taxLevel > taxCeiling(k, mind);
      const happyGain = TAX_LEVELS[k.taxLevel - 1].happy - TAX_LEVELS[k.taxLevel].happy;
      return { wealth: taxDelta(k, k.taxLevel, k.taxLevel - 1) * (over ? 0.4 : 1), stability: happyGain * (happyOf(k) < TAX_POLICY.lowerBelowHappy || unrestAny(state, k) ? 1.2 : 0.3) + (over ? 8 : 0) };
    },
    do: (state, k) => { k.taxLevel--; return { ok: true }; },
    explain: (state, k) => `Set taxes to ${TAX_LEVELS[k.taxLevel].name}.`,
  },
  {
    id: 'tax_up', system: 'economy', minister: 'treasurer', label: 'Raise taxes', targets: () => [null],
    can: (state, k) => ({ ok: k.taxLevel < TAX_LEVELS.length - 1 && k.taxLevel < taxCeiling(k, k.mind) && (happyOf(k) >= TAX_POLICY.raiseHappyMin || (k.res.gold < 0 && happyOf(k) >= 40)) && !unrestAny(state, k) }),
    cost: () => ({}),
    effect: (state, k, t, mind) => ({ wealth: taxDelta(k, k.taxLevel, k.taxLevel + 1) * (sit(mind).treasuryMonths < 3 || sit(mind).atWar ? 1 : 0.5), stability: TAX_LEVELS[k.taxLevel + 1].happy - TAX_LEVELS[k.taxLevel].happy }),
    do: (state, k) => { k.taxLevel++; return { ok: true }; },
    explain: (state, k) => `Set taxes to ${TAX_LEVELS[k.taxLevel].name}.`,
  },
  {
    id: 'festival', system: 'economy', minister: 'treasurer', label: 'Royal festival', targets: () => [null],
    can: (state, k) => { if (festivalActive(state, k)) return { ok: false }; const c = festivalCost(k); return { ok: k.res.gold >= c, cost: { gold: c } }; },
    effect: (state, k) => ({ stability: 10 * (happyOf(k) < 55 ? 1.6 : happyOf(k) < 70 ? 0.8 : 0.35) }),
    do: (state, k) => { const r = holdFestival(state, k); if (r.ok) aiUse(state, k, 'festival'); return r; },
    explain: () => 'Proclaimed a year of festivals.',
  },
  {
    id: 'hurry_build', system: 'economy', minister: 'treasurer', label: 'Hurry construction', maxPerReview: 2,
    targets: (state, k) => k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.queue.length && p.queue[0].left > 3 && !isAutonomous(k, p)).map((p) => p.id),
    can: (state, k, pid) => { const p = state.provinces[pid]; const c = hurryCost(state, k, p); return { ok: c > 0 && k.res.gold >= c, cost: { gold: c } }; },
    effect: (state, k, pid, mind) => { const q = state.provinces[pid].queue[0]; const v = (q.cost.gold || 0) + (q.cost.wood || 0) * 0.7 + (q.cost.stone || 0) * 0.9 + (q.cost.iron || 0) * 1.4; return { wealth: v / Math.max(30, (k.stats?.prod?.gold || 0) * 30) * q.left / 30 * 0.8 * (sit(mind).treasuryMonths > 12 ? 1.5 : 0.6) }; },
    do: (state, k, pid) => { const r = hurryConstruction(state, k, state.provinces[pid]); if (r.ok) aiUse(state, k, 'hurry_build'); return r; },
    explain: (state, k, pid) => `Paid to finish the works in ${state.provinces[pid].name} early.`,
  },
];

// ---------------------------------------------------------------- Steward: buildings
const SECTOR_OF = { farm: 'farm', lumber_mill: 'lumber_mill', quarry: 'quarry', iron_mine: 'iron_mine', market: 'market' };
const sectorValue = (k, p, b) => {
  const e = p.stats; if (!e) return 0;
  if (b === 'market') return e.merchant || 0;
  const res = BUILDINGS[b].produces; return (e.prod?.[res] || 0) * (k.rp?.[res] ?? 1) + (b === 'iron_mine' ? (e.silver || 0) / Math.max(0.05, k.coinFactor ?? 1) : 0); // 1.4.5.3: silver is coin (worth more when coin is scarce)
};
/** Expected effect of one more level of building b in province p (value units). */
export function buildingEffect(state, k, p, b, mind) {
  const s = sit(mind); const RV = realmValue(state, k); const cap = isCapital(state, p);
  const pshare = (p.stats?.value || 0) / RV; const L = lvl(p, b);
  const border = p.neighbors.some((n) => { const o = state.provinces[n.id].owner; return o !== null && o !== k.id; });
  const scarce = (r) => { const st = k.res[r] || 0; const use = Math.max(1, (k.stats?.prod?.[r] || 1) * 30); return st < use ? 1.5 : st > (k.storage || 1e9) * 0.85 ? 0.4 : 1; };
  const foodRatio = k.foodRatio ?? 1;
  const e = {};
  switch (b) {
    case 'farm': e.food = 10 * (sectorValue(k, p, b) / Math.max(1, k.stats?.prod?.food * (k.rp?.food ?? 0.5) || 1)) * (foodRatio < 1.05 ? 1.5 : 0.7); e.wealth = sectorValue(k, p, b) * 0.1 / RV * 100; break;
    case 'lumber_mill': case 'quarry': case 'iron_mine': e.wealth = sectorValue(k, p, b) * 0.18 / RV * 100 * scarce(BUILDINGS[b].produces) + 0.3; if (b === 'iron_mine') e.strength = 0.4; break;
    case 'market': e.wealth = (sectorValue(k, p, b) * 0.08 + (p.stats?.value || 0) * 0.02) / RV * 100 + 0.2; break;
    case 'harbor': e.food = 3 * (foodRatio < 1.05 ? 1.5 : 0.6); e.wealth = pshare * 3; if (s.overseas || goalOn(mind, 'sea')) e.strength = L < SHIPS.heavy.harbor ? 3 : 0.5; break;
    case 'houses': { const fill = p.pop / Math.max(1, p.stats?.housing || 1); e.wealth = (fill > 0.95 ? 2.5 : fill > 0.8 ? 1 : 0.2) * pshare * 4; e.stability = fill > 0.95 ? 1.5 : 0.2; break; }
    case 'warehouse': { const tight = ['food', 'wood', 'stone', 'iron'].some((r) => (k.res[r] || 0) > (k.storage || 1e9) * 0.85); e.wealth = tight ? (L >= 3 && !cap ? 0.5 : 1.8) : 0.05; break; }
    case 'guildhall': { const g = ROLES.guilds; void g; e.wealth = pshare * 100 * 0.06 * (L < 3 ? 1 : 0.6); break; }
    case 'town_hall': e.wealth = pshare * 3; e.stability = (overextension(state, k) > 0 ? 6 : 0.8) + (p.happiness < 50 ? 3 : 0); break;
    case 'roads': e.wealth = pshare * 2; e.strength = border && (s.atWar || s.threat > 0.6) ? 0.8 : 0.1; break;
    case 'university': { const r = researchRates(state, k).civil; e.knowledge = (cap ? 1 : 0.5) * 100 / Math.max(2, r) * (L < 3 ? 0.6 : 0.4); e.stability = 0.5; break; }
    case 'academy': { const r = researchRates(state, k).military; e.knowledge = 1.5 * 100 / Math.max(1.5, r) * 0.25 * (mind.pers?.aggression ?? 1); e.strength = 1; break; }
    case 'barracks': e.strength = (cap || L > 0 ? 2.5 : 0.2) * (L < 3 ? 1.4 : L < 6 ? 0.8 : 0.4); break;
    case 'archery_range': e.strength = cap ? 1.6 * (L < 3 ? 1.3 : 0.5) : 0.1; break;
    case 'stables': e.strength = cap ? 1.4 * (L < 3 ? 1.2 : 0.5) * (mind.pers?.aggression > 1.1 ? 1.3 : 1) : 0.1; break;
    case 'siege_workshop': e.strength = cap ? (mind.pers?.aggression > 1.1 || s.atWar ? 1.2 : 0.3) * (L < 4 ? 1 : 0.3) : 0.05; e.land = cap && goalOn(mind, 'conquer') ? 0.4 : 0; break;
    case 'training_grounds': e.strength = cap ? 0.8 : 0.05; break;
    case 'arsenal': e.strength = cap ? 6 : 0.5; break;
    case 'fortress': e.safety = (cap ? 4 : border ? 3 : 0.5) * (s.threat > 0.6 ? 2 : 0.7) * (L < 3 ? 1.3 : L < 6 ? 0.8 : 0.4); e.wealth = pshare * 1.5; break;
    case 'temple': e.stability = (p.happiness < 50 ? 6 : 1.5) * (L < 4 ? 1 : 0.6); e.faith = (p.religion !== k.religion ? 3 : 0.6) + (L >= 4 && L < 5 ? 1 : 0); break;
    case 'palace': e.stability = 3 + (overextension(state, k) > 0 ? 8 : 0); e.standing = 4; e.land = (mind.pers?.aggression > 1.1 || goalOn(mind, 'expand')) ? 1.5 : 0.3; break;
    case 'embassy': e.bonds = 25; e.standing = 2; break;
    case 'spy_guild': e.safety = 0.8 * (mind.pers?.honour < 0.9 ? 1.5 : 1); break;
  }
  return e;
}
const BUILD_ACTIONS = BUILDING_IDS.map((b) => ({
  id: 'build_' + b, system: 'economy', minister: 'steward', label: `Build ${BUILDINGS[b].name}`, maxPerReview: 2,
  // 1.4.2: only the capital and crown lands are built by the crown; other provinces build from their own funds
  targets: (state, k) => k.provinces.filter((pid) => { const p = state.provinces[pid]; return !isAutonomous(k, p) && p.controller === k.id && p.queue.length < 3; }),
  can: (state, k, pid) => canBuild(state, k, state.provinces[pid], b),
  cost: (state, k, pid, c) => ({ ...c.cost, gold: (c.cost.gold || 0) + (c.buy?.gold || 0), upkeep: (c.cost.gold || 0) * 0.02 }),
  effect: (state, k, pid, mind) => buildingEffect(state, k, state.provinces[pid], b, mind),
  do: (state, k, pid) => queueBuilding(state, k, state.provinces[pid], b, { steward: true }),
  explain: (state, k, pid) => `Building ${BUILDINGS[b].name} ${lvl(state.provinces[pid], b) + state.provinces[pid].queue.filter((q) => q.b === b).length} in ${state.provinces[pid].name}.`,
}));

// ---------------------------------------------------------------- Steward: research
const MOD_VALUE = {
  food: ['food', 100], wood: ['wealth', 20], stone: ['wealth', 20], iron: ['wealth', 25], storage: ['wealth', 6], trade: ['wealth', 30], marketFee: ['wealth', -400],
  speed: ['strength', 15], transport: ['wealth', 4], buildTime: ['wealth', -15], buildCost: ['wealth', -60], popGrowth: ['wealth', 30], mortality: ['stability', -25],
  infAtt: ['strength', 40], rangedAtt: ['strength', 35], cavAtt: ['strength', 30], unitHp: ['strength', 50], antiCav: ['strength', 20], siegeDmg: ['strength', 8], fortHp: ['safety', 30],
  upkeep: ['wealth', -60], supply: ['strength', 4], recover: ['strength', 20], morale: ['strength', 0.8], trainTime: ['strength', -10], flank: ['strength', 30], fleeThreshold: ['strength', -0.6],
  adminCap: ['stability', 4], tax: ['wealth', 100], overextension: ['stability', -40], colonyEff: ['land', 10], stability: ['stability', 6], rebellion: ['stability', -40], housing: ['wealth', 25],
  colonies: ['land', 1.5], colonyRange: ['land', 4], vassals: ['land', 1], tribute: ['wealth', 15], relations: ['bonds', 60], acceptance: ['bonds', 2], peaceTerms: ['land', 15],
  spyAtt: ['safety', 0.4], spyDef: ['safety', 0.6], intelDecay: ['safety', -3], intelAccuracy: ['safety', 10],
};
function techEffect(state, k, t, mind, level) {
  const d = TECHS[t]; const e = {}; const dim = Math.pow(0.85, level - 1);
  for (const m in d.per || {}) { const mv = MOD_VALUE[m]; if (!mv) continue; e[mv[0]] = (e[mv[0]] || 0) + d.per[m] * mv[1] * dim; }
  if (t === 'agriculture' && (k.foodRatio ?? 1) < 1) e.food = (e.food || 0) * 2;
  if (t === 'centralization' && overextension(state, k) > 0) e.stability = (e.stability || 0) * 2.5;
  if (d.gp || t === 'gunpowder') e.strength = (e.strength || 0) + 25;
  if (d.cat === 'military' && Object.keys(e).length === 0) e.strength = 1.5;
  if (d.cat === 'admin' && Object.keys(e).length === 0) e.stability = 3;
  return e;
}
const RESEARCH = ['civil', 'military'].map((track) => ({
  id: 'research_' + track, system: 'research', minister: 'steward', label: `Research (${track})`, picksBest: true, rankBy: 'score',
  targets: (state, k) => (k.research[track] ? [] : TECH_IDS.filter((t) => TECHS[t].track === track && t !== 'gunpowder')),
  can: (state, k, t) => canResearch(state, k, t),
  cost: (state, k, t, c) => c.cost,
  effect: (state, k, t, mind, c) => {
    const e = techEffect(state, k, t, mind, c.level);
    const rate = researchRates(state, k)[track];
    const months = c.pts / Math.max(0.5, rate) / 30;
    const f = 1 / Math.max(1, Math.sqrt(months / 6)); // slow techs are worth less per month of scholars' time
    for (const v in e) e[v] *= f;
    return e;
  },
  do: (state, k, t) => startResearch(state, k, t),
  explain: (state, k, t) => `Researching ${TECHS[t].name} ${(k.techs[t] || 0) + 1}.`,
}));
// 1.4.3 rule kept (D-099): a realm that qualifies for Gunpowder starts it at once (it takes decades by itself).
// A rule, not a choice: it bypasses scoring and the ministers' shares (the research itself still has to be paid).
RESEARCH.push({
  id: 'research_gunpowder', system: 'research', minister: 'steward', label: 'Research Gunpowder', rule: true, minScore: -Infinity,
  targets: (state, k) => (k.research.military || (k.techs.gunpowder || 0) > 0 ? [] : ['gunpowder']),
  can: (state, k, t) => canResearch(state, k, t),
  cost: (state, k, t, c) => c.cost,
  effect: () => ({ strength: 30 }),
  do: (state, k, t) => startResearch(state, k, t),
  explain: () => 'Researching Gunpowder: the realm qualifies, and it takes decades.',
});

// ---------------------------------------------------------------- Steward: land, cultures, government
const STEWARD_MISC = [
  {
    id: 'colonize', system: 'territory', minister: 'steward', label: 'Colonise',
    targets: (state, k, mind) => (sit(mind).underCap === false || sit(mind).atWar ? [] : state.provinces.filter((p) => p.type === 'wild' && p.owner === null && p.neighbors.some((n) => state.provinces[n.id].owner === k.id)).sort((a, b) => provinceValue(b) - provinceValue(a) || a.id - b.id).slice(0, 4).map((p) => p.id)),
    can: (state, k, pid) => canColonize(state, k, state.provinces[pid]),
    cost: (state, k, pid, c) => c.cost || {},
    effect: (state, k, pid) => ({ land: provinceValue(state.provinces[pid]) / Math.max(1, k.provinces.reduce((a, x) => a + provinceValue(state.provinces[x]), 0)) * 100 * 0.6 }),
    do: (state, k, pid) => colonize(state, k, state.provinces[pid]),
    explain: (state, k, pid) => `Sent settlers to colonise ${state.provinces[pid].name}.`,
  },
  {
    id: 'annex_city', system: 'territory', minister: 'steward', label: 'Annex a free city',
    targets: (state, k, mind) => (sit(mind).underCap === false || sit(mind).atWar ? [] : state.provinces.filter((p) => p.type === 'independent' && p.neighbors.some((n) => state.provinces[n.id].owner === k.id)).map((p) => p.id)),
    can: (state, k, pid) => canAnnex(state, k, state.provinces[pid]),
    cost: (state, k, pid, c) => c.cost || {},
    effect: (state, k, pid) => ({ land: provinceValue(state.provinces[pid]) / Math.max(1, k.provinces.reduce((a, x) => a + provinceValue(state.provinces[x]), 0)) * 100, wealth: 1 }),
    do: (state, k, pid) => annex(state, k, state.provinces[pid]),
    explain: (state, k, pid) => `Annexed the free city of ${state.provinces[pid].name}.`,
  },
  {
    id: 'accept_culture', system: 'culture', minister: 'steward', label: 'Accept a culture',
    targets: (state, k) => {
      if ((k.acceptedCultures || []).length >= acceptedSlots(state, k)) return [];
      const pop = {}; for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.culture && !isAccepted(k, p.culture)) pop[p.culture] = (pop[p.culture] || 0) + p.pop; }
      return Object.entries(pop).filter(([, n]) => n > 3000).sort((a, b) => b[1] - a[1]).slice(0, 1).map((x) => x[0]);
    },
    can: (state, k, c) => canAcceptCulture(state, k, c),
    cost: () => ({}),
    effect: (state, k, c) => { let n = 0; for (const pid of k.provinces) if (state.provinces[pid].culture === c) n += state.provinces[pid].pop; return { stability: Math.min(12, n / Math.max(1, k.stats?.pop || 1) * 30) }; },
    do: (state, k, c) => { const r = acceptCulture(state, k, c); if (r.ok) aiUse(state, k, 'culture_accepted'); return r; },
    explain: (state, k, c) => `Accepted the ${c} culture.`,
  },
  {
    id: 'government_change', system: 'politics', minister: 'steward', label: 'Reform the government',
    targets: (state, k) => (k.stability > 55 ? Object.keys(GOVERNMENTS).filter((g) => g !== k.government && !GOVERNMENTS[g].tribesOnly) : []),
    can: (state, k, g) => canChangeGovernment(state, k, g),
    cost: (state, k, g, c) => ({ ...c.cost, stability: 25 }),
    effect: (state, k, g, mind) => {
      const m = GOVERNMENTS[g].mods || {}, cur = GOVERNMENTS[k.government]?.mods || {};
      const d = (x) => (m[x] || 0) - (cur[x] || 0);
      return { wealth: d('tax') * 100 + d('trade') * 30, stability: d('stability') * 6 + d('adminCap') * 4, strength: -d('recruitCost') * 30 - d('upkeep') * 40, knowledge: d('civilResearch') * 60, faith: d('templePower') * 10 + (g === 'theocracy' ? mind.pers.piety * 3 : 0) };
    },
    do: (state, k, g) => { const r = changeGovernment(state, k, g); if (r.ok) aiUse(state, k, 'government_change'); return r; },
    explain: (state, k, g) => `Reformed the government into a ${GOVERNMENTS[g].name}.`,
    minScore: 0.5,
  },
];
void TERRAIN; void SECTOR_OF;

export const ECONOMY_AI_ACTIONS = [...TREASURER, ...BUILD_ACTIONS, ...RESEARCH, ...STEWARD_MISC];
