import { openBooks } from '../economy/coin.js';
import { loyaltyFormula } from '../nobles/houses.js';
// Rebellions, separatism, civil wars and vassal independence. Rebels become real kingdoms (with rulers, armies and
// provinces) so they use every normal system; they can win their war, be crushed, or survive as new realms.
import { clamp } from '../core/util.js';
import { chronicle, activity } from '../events/history.js';
import { declareWar, transferProvince, isAtWar, warsOf } from '../diplomacy/wars.js';
import { createNoble, createChar, findLeader } from '../dynasty/characters.js';
import { computeMods } from '../core/modifiers.js';
import { recomputeKingdom, lvl, garrisonSize } from '../economy/economy.js';
import { rel } from '../diplomacy/relations.js';
import { overlordOf, vassalsOf } from '../diplomacy/treaties.js';
import { strength, unitCount } from '../military/combat.js';
import { armyCaps } from '../military/armies.js';
import { initRank } from '../culture/ranks.js';
import { peasants } from '../economy/strata.js';
import { kingdomName } from '../world/names.js';
import { PERSONALITY_IDS } from '../data/politics.js';
import { generateFlag, flagKey } from '../data/flags.js';

export const MAX_KINGDOMS = 120;

export function newKingdom(state, rng, { culture, religion, provinces, ruler, name, personality, parent, leaderFrom }) {
  const id = state.kingdoms.length;
  const used = new Set(state.kingdoms.map((k) => k.short));
  const nm = name ? { name, short: name.replace(/^.* of /, '') } : kingdomName(rng, culture, used);
  const P = state.kingdoms[parent];
  const k = {
    id, name: nm.name, short: nm.short, nameFixed: !!name, isPlayer: false, alive: true, capital: provinces[0], culture, religion,
    government: P?.government === 'merchant_republic' || P?.government === 'theocracy' ? 'feudal_monarchy' : (P?.government || 'feudal_monarchy'), govChanged: state.day,
    personality: personality || rng.pick(PERSONALITY_IDS), color: `hsl(${Math.round((id * 137.508) % 360)}, 50%, ${38 + (id % 4) * 7}%)`,
    res: { food: 800, wood: 500, stone: 400, iron: 300, gold: 800 }, techs: { ...(P?.techs || {}) }, research: { civil: null, military: null }, researchQueue: [],
    taxLevel: 2, provinces: [], stability: 45, legitimacy: 40, warExhaustion: 0, prestige: 0, honor: 50, threat: 0, spies: 1, spyMissions: [], overlord: null, liberty: 0,
    rulerId: null, dynasty: null, regent: null, modifiers: [], mods: {}, activity: [], aiMemory: { goals: [], lastEval: -1 }, stats: {}, founded: state.day,
    knownKingdoms: {}, marketTrades: { buy: 0, sell: 0 }, wars: 0, battlesWon: 0, battlesLost: 0, rebelOf: parent ?? null, autoManage: false, armyCounter: 1, foodShortageDays: 0,
  };
  k.flag = generateFlag(state.seed, id, new Set(state.kingdoms.map((o) => o.flag && flagKey(o.flag))));
  state.kingdoms.push(k);
  openBooks(state, k); // 1.4.5.3: its starting purse is counted
  // 1.4.2 persistence: the leader is an existing character (local governor, a member of a local baron's house, a
  // disaffected noble of the old court); a new one is made only if the world has nobody left (counted in stats)
  const src = state.kingdoms[parent ?? leaderFrom];
  const local = provinces.map((pid) => state.provinces[pid]).flatMap((p) => [state.chars[p.governor], ...Object.values(state.chars).filter((c) => p.baron && c.alive && c.house === p.baron)]);
  const leader = ruler || findLeader(state, src, local, culture) || createNoble(state, rng, k);
  if (leader.post?.type === 'governor') { const gp = state.provinces[leader.post.pid]; if (gp?.governor === leader.id) gp.governor = null; }
  if (leader.post?.type === 'general') { const a = state.armies[leader.post.army]; if (a?.general === leader.id) a.general = null; }
  leader.kingdomId = id; leader.post = { type: 'ruler' };
  if (leader.post?.type === 'governor') leader.post = { type: 'ruler' };
  k.rulerId = leader.id; k.dynasty = leader.dynasty;
  // bring spouse and children along
  if (leader.spouse != null && state.chars[leader.spouse]?.alive) state.chars[leader.spouse].kingdomId = id;
  for (const cid of leader.children) { const ch = state.chars[cid]; if (ch?.alive && !ch.post) ch.kingdomId = id; }
  for (const pid of provinces) transferProvince(state, state.provinces[pid], id, 'rebellion');
  k.capital = provinces[0];
  k.mods = computeMods(state, k);
  initRank(state, k); // 1.4.2: new realms start at the rank their size allows
  // relations: parent hates the rebels; same faith alignment with others
  if (parent != null) { rel(state, parent, id).hostility = 60; rel(state, id, parent).hostility = 60; }
  recomputeKingdom(state, k);
  return k;
}
/** Raise rebel levies from the population of the provinces (they are real soldiers taken from real people) */
function raiseLevies(state, k, rng) {
  let total = {};
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    const n = Math.round(peasants(p) * 0.05); // levies are peasants (1.4.5 fix: nobles could exceed the population)
    p.pop -= n;
    const u = { militia: Math.round(n * 0.5), spearman: Math.round(n * 0.35), archer: Math.round(n * 0.15) };
    for (const t in p.garrison) { const g = Math.round(p.garrison[t] * 0.5); u[t] = (u[t] || 0) + g; p.garrison[t] -= g; }
    for (const t in u) total[t] = (total[t] || 0) + u[t];
  }
  // 1.3.1: rebel hosts obey the rebel realm's army caps (size and count); men beyond them stay in the capital garrison
  const caps = armyCaps(state, k);
  let left = unitCount(total), made = null;
  const types = Object.keys(total).filter((t) => total[t] > 0);
  for (let i = 0; i < caps.count && left > 0; i++) {
    const take = Math.min(caps.size, left), share = take / left, units = {};
    for (const t of types) { const n = Math.min(total[t], Math.round(total[t] * share)); if (n > 0) { units[t] = n; total[t] -= n; } }
    left = unitCount(total);
    const a = { id: state.nextId++, owner: k.id, name: i ? 'Second Rebel Host' : 'Rebel Host', units, loc: k.capital, path: [], progress: 0, general: i ? null : k.rulerId, morale: 110, formation: 'balanced', stance: 'attack', task: null, supply: 1, home: k.capital, created: state.day };
    state.armies[a.id] = a; made = made || a;
  }
  const cap = state.provinces[k.capital];
  for (const t of types) if (total[t] > 0) cap.garrison[t] = (cap.garrison[t] || 0) + total[t];
  return made;
}
/**
 * kind: 'succession' (a claimant takes provinces and fights for the crown), 'separatist' (unhappy provinces secede),
 * 'peasant' (one province revolts).
 */
export function spawnRebellion(state, parent, kind, rng, opts = {}) {
  if (state.kingdoms.filter((k) => k.alive).length >= MAX_KINGDOMS) return null;
  const P = parent;
  let provs;
  if (opts.provinces) provs = opts.provinces;
  else {
    const cands = P.provinces.filter((pid) => pid !== P.capital && state.provinces[pid].controller === P.id).map((pid) => state.provinces[pid]);
    cands.sort((a, b) => a.happiness - b.happiness || a.id - b.id);
    const n = kind === 'succession' ? Math.max(1, Math.floor(P.provinces.length * rng.float(0.25, 0.45))) : kind === 'separatist' ? Math.max(1, Math.min(4, cands.filter((p) => p.happiness < 30).length)) : 1;
    // contiguous: start from the unhappiest and grow through neighbours
    const pick = [];
    if (cands.length) {
      pick.push(cands[0].id);
      while (pick.length < n) {
        const next = cands.find((p) => !pick.includes(p.id) && p.neighbors.some((x) => pick.includes(x.id)));
        if (!next) break; pick.push(next.id);
      }
    }
    provs = pick;
  }
  if (!provs.length || provs.length >= P.provinces.length) return null;
  const leader = opts.leader || null;
  if (leader) { leader.post = null; for (const t of ['governor']) void t; }
  const p0 = state.provinces[provs[0]];
  const k = newKingdom(state, rng, { culture: p0.culture, religion: p0.religion, provinces: provs, ruler: leader, parent: P.id, personality: kind === 'succession' ? 'conqueror' : 'defender', name: kind === 'peasant' ? `Free Commune of ${p0.name}` : null });
  raiseLevies(state, k, rng);
  const goal = 'civil_war';
  const w = declareWar(state, k.id, P.id, goal, { name: kind === 'succession' ? `${P.short} War of Succession` : kind === 'separatist' ? `${p0.name} Secession` : `${p0.name} Uprising` });
  const txt = kind === 'succession' ? `${leader ? leader.name : 'A pretender'} claimed the throne of ${P.name}; ${provs.length} provinces rose in civil war as ${k.name}.`
    : kind === 'separatist' ? `${provs.length} provinces of ${P.name} declared independence as ${k.name}.` : `Peasants of ${p0.name} rose against ${P.name}.`;
  chronicle(state, 'rebellion', txt, [P.id, k.id], 3, { war: w.war?.id });
  P.stability = Math.max(0, P.stability - 10);
  // foreign intervention: rivals of the parent may back the rebels
  for (const o of state.kingdoms) {
    if (!o.alive || o.id === P.id || o.id === k.id || o.isPlayer) continue;
    const r = rel(state, o.id, P.id);
    if (r.hostility > 45 && rng.chance(0.4) && w.war && !isAtWar(state, o.id, P.id)) {
      w.war.att.push(o.id);
      chronicle(state, 'intervention', `${o.name} intervened in support of the rebels against ${P.name}.`, [o.id, P.id], 3);
      break;
    }
  }
  return k;
}

/** 1.4.6: monthly chance that a province at 100+ unrest rises (halved by a garrison over 3% of its people). The AI
 *  reads the same rule to forecast revolts. */
export const REVOLT = { unrest: 100, monthly: 0.35, garrisonShare: 0.03, suppressed: 0.5 };
export function revoltOdds(p) { return REVOLT.monthly * (garrisonSize(p) > p.pop * REVOLT.garrisonShare ? REVOLT.suppressed : 1); }
/** Monthly: provinces with very high unrest revolt; vassals weigh independence */
export function rebellionMonthly(state, rng) {
  for (const K of state.kingdoms) {
    if (!K.alive) continue;
    // provinces held peacefully become core lands of the realm (1.1: after 5 years, 10 for foreign cultures)
    for (const pid of K.provinces) {
      const q = state.provinces[pid];
      if (!q.coreOf.includes(K.id) && q.controller === K.id && state.day - q.conqueredDay > (q.culture === K.culture ? 1800 : 3600)) q.coreOf.push(K.id);
    } // 1.1: integration in 5 years (10 for foreign cultures)
    const hot = K.provinces.map((pid) => state.provinces[pid]).filter((p) => p.unrest >= REVOLT.unrest && p.controller === K.id);
    if (hot.length) {
      const p = hot[0];
      const suppress = garrisonSize(p) > p.pop * 0.03 ? 0.5 : 1;
      if (rng.chance(revoltOdds(p))) {
        const sep = hot.length >= 2 && K.provinces.length >= 5;
        spawnRebellion(state, K, sep ? 'separatist' : 'peasant', rng);
        for (const h of hot) h.unrest = 40;
      } else if (suppress < 1) { p.unrest = 70; p.happiness = Math.max(0, p.happiness - 3); chronicle(state, 'unrest', `The garrison of ${p.name} put down riots.`, [K.id], 1); }
    }
  }
  // 1.4: vassal liberty and risings moved to diplomacy/subjects.js (vassalsMonthly)
}
function armyUnits(state, kid) { const u = {}; for (const id in state.armies) { const a = state.armies[id]; if (a.owner === kid) for (const t in a.units) u[t] = (u[t] || 0) + a.units[t]; } return u; }
export { armyUnits };
