// Layered kingdom AI. Every kingdom (and the player when "auto-manage" is on) runs:
//   strategic layer  -> assess situation, pick a mode (develop / militarize / war / recover / expand) with reasons
//   economic layer   -> taxes, construction, research, market, government, expansion
//   military layer   -> recruitment, army organisation, campaigns, defence, peace-making
//   diplomatic layer -> treaties, marriages, coalitions, federations, vassalisation, espionage
//   internal layer   -> governors, generals, stability management
// It uses exactly the same action functions and rules as the player. Difficulty changes decision quality only.
import { commonwealthReady } from '../nobles/houses.js';
import { devLog } from '../dev/log.js';
import { seasonOf } from '../world/seasons.js';
import { aiMaybeHolyWar, holySiteTargetBonus } from '../faith/faith.js';
import { ZEAL } from '../data/faiths.js';
import { perceivedPower, perceivedBloc, hasFreshIntel } from './intel.js';
import { navalAI, transportTick, planSeaInvasion } from './naval.js';
import { recruitPool, isNobleUnit } from '../economy/strata.js';
import { BUILDINGS } from '../data/buildings.js';
import { TECHS, TECH_IDS } from '../data/techs.js';
import { UNITS } from '../data/units.js';
import { PERSONALITIES, DIFFICULTY, GOVERNMENTS, TAX_LEVELS, GOV_CHANGE } from '../data/politics.js';
import { TERRAIN } from '../data/terrain.js';
import { clamp, hasRes, DAYS_PER_YEAR } from '../core/util.js';
import { lvl, isCapital, overextension, garrisonSize, ECON, distance } from '../economy/economy.js';
import { hurryCost, hurryConstruction, canBuild, queueBuilding } from '../economy/construction.js';
import { canResearch, startResearch } from '../economy/research.js';
import { trade, priceFor, transportCap } from '../economy/market.js';
import { canRecruit, recruit, armiesOf, mergeArmies, orderMove, findPath, pathHops, createArmy, assignGeneral, toGarrison, trainingCapacity, estimateDays, armiesAt, hostile } from '../military/armies.js';
import { strength, unitCount } from '../military/combat.js';
import { fortressStats, TRAIN_BUILDING, trainBuildingOf } from '../data/units.js';
import { warsOf, isAtWar, declareWar, canDeclareWar, computeWarScore, sideOf, makePeace, evaluatePeace, enemiesOf, leaveWar, peaceCost } from '../diplomacy/wars.js';
import { propose, militaryPower, blocPower, averagePower, evaluateProposal, threatsOf, canPropose, marriageCandidates } from '../diplomacy/actions.js';
import { coalitionWorthy, coalitionCanEnd } from '../diplomacy/standing.js';
import { federationWar } from '../diplomacy/subjects.js';
import { bestCasusBelli, casusBelli } from '../diplomacy/casusbelli.js';
import { alliesOf, hasTreaty, findTreaty, overlordOf, vassalsOf, coalitionAgainst, federationOf, breakTreaty, treatiesOf } from '../diplomacy/treaties.js';
import { dims, opinion, rel } from '../diplomacy/relations.js';
import { activity, notify, chronicle } from '../events/history.js';
import { availableForPost, isAdult } from '../dynasty/characters.js';
import { canAnnex, annex, canColonize, colonize, bordersProvince } from '../territory/expansion.js';
import { recruitSpy, sendMission, MISSIONS, spyCapacity, SPY_COST } from '../intel/espionage.js';
import { networksAI, agentsAssigned } from '../intel/networks.js';
import { bordering, neighborsOf, provinceValue } from '../sim/newgame.js';

export function diffParams(state) { return DIFFICULTY[state.settings.difficulty] || DIFFICULTY.normal; }
const W = (k) => PERSONALITIES[k.personality] || PERSONALITIES.diplomat;

/** Entry point: called daily for every AI kingdom; acts on staggered intervals. */
export function aiTick(state, k, rng) {
  if (!k.alive || (k.isPlayer && !k.autoManage)) return;
  const dp = diffParams(state);
  const interval = state.settings.intervals.aiEval || dp.evalInterval;
  const phase = (state.day + k.id * 7) % interval;
  if (phase === 0) {
    const ctx = assess(state, k, dp, rng);
    strategic(state, k, ctx, dp, rng);
    economic(state, k, ctx, dp, rng);
    military(state, k, ctx, dp, rng);
    navalAI(state, k, ctx, dp, rng);
    internal(state, k, ctx, dp, rng);
  }
  // armies on campaign re-target more often (every 3 days) for responsiveness
  else if (k.ai?.mode === 'war' && (state.day + k.id) % 3 === 0) { const ctx = assess(state, k, dp, rng, true); campaign(state, k, ctx, dp, rng); }
  if ((state.day + k.id * 11) % (state.settings.intervals.diplomacy || 30) === 0) { const ctx = assess(state, k, dp, rng); diplomatic(state, k, ctx, dp, rng); }
  transportTick(state, k, rng); // 1.1: armies crossing water with the fleet (daily, cheap)
}

// ---------------------------------------------------------------- assessment
function assess(state, k, dp, rng, light = false) {
  const ctx = {};
  ctx.power = militaryPower(state, k.id);
  ctx.bloc = blocPower(state, k.id);
  ctx.wars = warsOf(state, k.id);
  ctx.enemies = enemiesOf(state, k.id);
  ctx.income = k.lastNet?.gold ?? 0;
  ctx.grossGold = k.stats.prod?.gold ?? 0;
  ctx.foodNet = k.lastNet?.food ?? 0;
  if (light) return ctx;
  ctx.neighbors = neighborsOf(state, k);
  // threat: estimated power of hostile/strong neighbours (noisy on lower difficulty)
  let threat = 0, worst = null, worstVal = 0;
  for (const n of new Set([...ctx.neighbors, ...ctx.enemies])) {
    // 1.1: judged from own vision, spy reports or rumour (not the truth); difficulty adds a little noise on top
    const est = perceivedPower(state, k.id, n) * (1 + (rng.next() - 0.5) * (1 - dp.threatAccuracy));
    const d = dims(state, k.id, n), d2 = dims(state, n, k.id);
    const hostileF = ctx.enemies.includes(n) ? 1 : clamp((d.hostility + d2.hostility) / 120 + 0.15 - d.trust / 200, 0.05, 1);
    const allied = alliesOf(state, k.id).includes(n) ? 0.1 : 1;
    const t = est * hostileF * allied;
    threat += t; if (t > worstVal) { worstVal = t; worst = n; }
  }
  ctx.threat = threat / Math.max(1, ctx.bloc);
  ctx.worstThreat = worst;
  ctx.crowded = k.provinces.some((pid) => { const p = state.provinces[pid]; return p.stats && p.pop > p.stats.housing * 0.85; });
  ctx.unemployed = (k.stats.unemployed || 0) / Math.max(1, k.stats.labor || 1);
  ctx.soldiers = k.stats.soldiers || 0;
  return ctx;
}

// ---------------------------------------------------------------- strategic layer
function strategic(state, k, ctx, dp, rng) {
  const P = W(k);
  let mode = 'develop', reason = 'No pressing threats; developing the economy.';
  if (ctx.wars.length) { mode = 'war'; reason = `At war with ${ctx.enemies.map((e) => state.kingdoms[e].short).join(', ')}.`; }
  else if (k.warExhaustion > 40 || k.stability < 25 || (k.res.gold < 0)) {
    mode = 'recover';
    reason = k.res.gold < 0 ? 'Treasury in debt; cutting costs.' : k.stability < 25 ? 'Stability is dangerously low.' : 'Exhausted by war; rebuilding.';
  }
  else if (ctx.threat > 0.9 * (2 - P.riskTolerance * 0.5)) { mode = 'militarize'; reason = `Threatened by ${state.kingdoms[ctx.worstThreat]?.short || 'neighbours'}; raising troops.`; }
  else if (P.expansion > 1.4 || P.colonize > 1.4) { mode = 'expand'; reason = 'Seeking new land through colonisation and annexation.'; }
  const prev = k.ai?.mode;
  k.ai = { ...(k.ai || {}), mode, reason, since: prev === mode ? k.ai.since : state.day };
  k.aiStrategy = { mode, reason };
  ctx.mode = mode;
  if (prev !== mode) activity(state, k.id, `Strategy: ${modeName(mode)}.`, reason);
}
export const modeName = (m) => ({ develop: 'developing its economy', militarize: 'militarising', war: 'waging war', recover: 'recovering', expand: 'expanding its territory' }[m] || m);

// ---------------------------------------------------------------- economic layer
// 1.1: upkeep is charged monthly, so the working reserve covers what is already due plus next month
export function goldReserve(k) { return Math.max(200, ((k.stats.armyUpkeep?.gold || 0) + (k.stats.maintenance || 0)) * 30 + (k.upkeepDue || 0)); }
/** Approved spending rule: keep ~6 months of expenses, invest everything above it. */
export function goldSurplus(k) { const monthly = ((k.stats.armyUpkeep?.gold || 0) + (k.stats.maintenance || 0)) * 30; return k.res.gold - Math.max(3000, monthly * 6) - (k.upkeepDue || 0); }
function economic(state, k, ctx, dp, rng) {
  const P = W(k);
  // taxes: protect happiness, fund the treasury
  const happy = k.stats.happiness || 50;
  const unrest = k.provinces.some((pid) => state.provinces[pid].unrest > 50);
  let tl = k.taxLevel;
  if ((happy < 45 || unrest) && tl > 0) tl--;
  else if (happy > 70 && ctx.income < 20 && tl < 4) tl++;
  else if (ctx.mode === 'war' && happy > 60 && tl < 4) tl++;
  else if (happy > 85 && tl < 3) tl++;
  if (tl !== k.taxLevel) { activity(state, k.id, `Set taxes to ${TAX_LEVELS[tl].name}.`, tl > k.taxLevel ? 'Needs more gold.' : 'Easing the burden on unhappy subjects.'); k.taxLevel = tl; }
  // market: sell surplus near storage cap, buy critical shortages
  marketAI(state, k, ctx, rng);
  // construction
  const surplus = goldSurplus(k);
  // 1.1 gold sink: a rich treasury pays workmen overtime to finish projects early
  if (surplus > 0) {
    let budget = surplus * 0.5;
    for (const pid of k.provinces) {
      const p = state.provinces[pid];
      if (!p.queue.length) continue;
      const c = hurryCost(state, k, p);
      if (c > 0 && c < budget && p.queue[0].left > 3) {
        const r = hurryConstruction(state, k, p);
        if (r.ok) budget -= c;
      }
    }
  }
  const builds = Math.min(3 * k.provinces.length, Math.round(1 + dp.econEfficiency * 2 + Math.floor(Math.max(0, k.res.gold) / 3000) + Math.max(0, surplus) / 15000));
  for (let i = 0; i < builds; i++) {
    const choice = chooseBuilding(state, k, ctx, dp, rng);
    if (!choice) { if (i === 0) k.aiBuiltOut = state.day; break; } // nothing left worth building (level cap): see military()
    if (i === 0) k.aiBuiltOut = 0;
    const r = queueBuilding(state, k, state.provinces[choice.pid], choice.b);
    if (!r.ok) break;
    if (choice.score > 2.5 || rng.chance(0.15)) activity(state, k.id, `Building ${BUILDINGS[choice.b].name} ${r.level} in ${state.provinces[choice.pid].name}.`, choice.why);
  }
  // research
  for (const track of ['civil', 'military']) {
    if (k.research[track]) continue;
    const t = chooseTech(state, k, ctx, track, dp, rng);
    if (t) { const r = startResearch(state, k, t); if (r.ok && rng.chance(0.3)) activity(state, k.id, `Researching ${TECHS[t].name} ${r.level}.`, `${TECHS[t].desc}`); }
  }
  // government reform
  if (state.day - k.govChanged > GOV_CHANGE.cooldownDays && k.stability > 55 && rng.chance(0.2)) {
    const pref = { merchant: 'merchant_republic', diplomat: 'imperial_administration', conqueror: 'absolute_monarchy', defender: 'feudal_monarchy', manipulator: 'absolute_monarchy', expansionist: 'imperial_administration' }[k.personality];
    const cw = (k.personality === 'merchant' || k.personality === 'diplomat') && k.stability > 70 && k.res.gold > 20000 ? ['commonwealth'] : [];
    for (const g of [...cw, pref, 'imperial_administration', 'absolute_monarchy']) {
      if (!g || g === k.government) continue;
      if (govRequirementsMet(state, k, g) && k.res.gold > GOV_CHANGE.cost.gold * 2) {
        changeGovernment(state, k, g);
        activity(state, k.id, `Reformed the government into a ${GOVERNMENTS[g].name}.`, GOVERNMENTS[g].desc);
        break;
      }
    }
  }
  // peaceful expansion
  if (ctx.mode !== 'war' && ctx.mode !== 'recover') expansionAI(state, k, ctx, dp, rng);
}
export function govRequirementsMet(state, k, g) {
  if (GOVERNMENTS[g].tribesOnly && !k.tribal) return false; // 1.2: only settled tribes and hordes (roadmap 1.4/1.7)
  const req = GOVERNMENTS[g].req; if (!req) return true;
  for (const t in req.techs || {}) if ((k.techs[t] || 0) < req.techs[t]) return false;
  for (const b in req.buildings || {}) if (lvl(state.provinces[k.capital], b) < req.buildings[b]) return false;
  if (req.loyalHouses && !commonwealthReady(state, k)) return false; // 1.3
  return true;
}
export function changeGovernment(state, k, g) {
  if (!govRequirementsMet(state, k, g)) return { ok: false, reason: 'Requirements not met.' };
  if (state.day - k.govChanged < GOV_CHANGE.cooldownDays) return { ok: false, reason: `Reforms are possible once every ${GOV_CHANGE.cooldownDays / DAYS_PER_YEAR} years.` };
  if (k.res.gold < GOV_CHANGE.cost.gold) return { ok: false, reason: `Requires ${GOV_CHANGE.cost.gold} gold.` };
  k.res.gold -= GOV_CHANGE.cost.gold; k.government = g; k.modsDirty = true; k.govChanged = state.day; k.stability = Math.max(0, k.stability - GOV_CHANGE.stabilityHit);
  chronicle(state, 'government', `${k.name} became a ${GOVERNMENTS[g].name}.`, [k.id], 3);
  return { ok: true };
}
function marketAI(state, k, ctx, rng) {
  const cap = k.storage; let room = transportCap(state, k) - k.marketTrades.buy - k.marketTrades.sell;
  for (const g of ['wood', 'stone', 'iron', 'food']) {
    if (room <= 0) break;
    if (k.res[g] > cap * 0.9) { const q = Math.min(room, Math.round(k.res[g] - cap * 0.7)); if (q > 50) { const r = trade(state, k, g, -q, rng); if (r.ok) room -= q; } }
  }
  // respond to prices: sell stockpiles of goods the market is paying well for
  for (const g of ['wood', 'stone', 'iron', 'food']) {
    if (room <= 100) break;
    const d = state.market.goods[g]; const base = { food: 0.5, wood: 0.7, stone: 0.9, iron: 1.4 }[g];
    const keep = g === 'food' ? (k.stats.foodUse || 0) * 60 : 4000;
    if (d.price > base * 1.4 && k.res[g] > keep + 500) {
      const q = Math.min(room, Math.round((k.res[g] - keep) * 0.5), 3000);
      if (q > 100) {
        const r = trade(state, k, g, -q, rng);
        if (r.ok) room -= q;
      }
    }
  }
  if (k.res.food < 200 && ctx.foodNet < 0 && k.res.gold > 500 && room > 0) {
    const q = Math.min(room, Math.round(-ctx.foodNet * 30), 2000);
    if (q > 50) {
      const r = trade(state, k, 'food', q, rng);
      if (r.ok) activity(state, k.id, `Bought ${q} food on the market.`, 'Food shortage.');
    }
  }
  // rich in gold but short of building materials: buy them (keeps gold circulating, uses market liquidity)
  if (k.res.gold > goldReserve(k) * 3 + 2000) for (const g of ['wood', 'stone', 'iron']) {
    if (room <= 100) break;
    if (k.res[g] < Math.min(k.storage * 0.3, 4000)) {
      const q = Math.min(room, 1500, Math.round(k.storage * 0.4 - k.res[g]));
      if (q > 100) {
        const r = trade(state, k, g, q, rng);
        if (r.ok) room -= q;
      }
    }
  }
  // 1.1 spending rule: gold above ~6 months of expenses buys building materials up to 60% of storage
  const surplus = goldSurplus(k);
  if (surplus > 0) for (const g of ['stone', 'wood', 'iron']) {
    if (room <= 100) break;
    const want = Math.round(k.storage * 0.6 - k.res[g]); if (want < 200) continue;
    const price = state.market.goods[g].price; if (price > { wood: 0.7, stone: 0.9, iron: 1.4 }[g] * 1.5) continue; // never chase a scarce good
    const q = Math.min(room, want, Math.floor(surplus / 3 / Math.max(0.05, price * 1.15)));
    if (q > 100) { const r = trade(state, k, g, q, rng); if (r.ok) room -= q; }
  }
  // a war chest of iron for armies
  if (ctx.mode === 'militarize' || ctx.mode === 'war') if (k.res.iron < 300 && k.res.gold > 1500 && room > 300) trade(state, k, 'iron', 300, rng);
}
function chooseBuilding(state, k, ctx, dp, rng) {
  const P = W(k); const reserve = goldReserve(k); const rich = goldSurplus(k) > 0;
  const alts = state._dev ? [] : null; // developer mode: scored alternatives
  const fortNeed = ctx.threat > 0.6 || P.defense > 1.4;
  const milBuild = ctx.mode === 'militarize' || ctx.mode === 'war' || P.military > 1.3;
  const storageTight = ['wood', 'stone', 'iron'].some((r) => k.res[r] > k.storage * 0.85);
  const scarce = (r) => (k.res[r] < 400 ? 1.6 : k.res[r] < 1500 ? 1.2 : 0.9);
  let best = null;
  for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (p.controller !== k.id || p.queue.length >= (rich ? 3 : 2)) continue;
    const e = p.stats; if (!e) continue;
    const cap = isCapital(state, p);
    const t = TERRAIN[p.terrain];
    const freeLabor = e.labor - e.jobs;
    const border = p.neighbors.some((n) => { const o = state.provinces[n.id].owner; return o !== null && o !== k.id; });
    for (const b in BUILDINGS) {
      const d = BUILDINGS[b]; const L = lvl(p, b) + p.queue.filter((q) => q.b === b).length;
      if (L >= d.max + (cap ? 1 : 0)) continue; // 1.1 level cap: 10, capital 11
      if (d.capitalOnly && !cap) continue; if (d.coastal && !p.coastal) continue;
      let need = 0, why = '';
      switch (b) {
        case 'farm': need = (ctx.foodNet < 0 ? 3 : ctx.foodNet < (k.stats.foodUse || 0) * 0.1 ? 1.2 : k.res.food > k.storage * 0.7 ? 0 : 0.15) * (freeLabor > 100 ? 1.2 : 0.6) * t.food;
        why = ctx.foodNet < 0 ? 'Food deficit.' : 'More food for a growing population.';
        break;
        case 'harbor': need = (ctx.foodNet < 0 ? 2.2 : 0.4) * P.trade; why = 'Fishing and trade.'; break;
        case 'lumber_mill': need = (freeLabor > 100 ? 1.4 : 0.3) * t.wood * scarce('wood'); why = 'Unemployed workers; timber needed.'; break;
        case 'quarry': need = (freeLabor > 100 ? 1.3 : 0.3) * t.stone * scarce('stone'); why = 'Stone for walls and buildings.'; break;
        case 'iron_mine': need = (freeLabor > 100 ? 1.3 : 0.3) * t.iron * scarce('iron') * (0.7 + P.military * 0.4); why = 'Iron for weapons.'; break;
        case 'houses': need = p.pop > e.housing * 0.85 ? 2.2 : p.pop > e.housing * 0.7 ? 0.8 : 0.1; why = 'Overcrowding.'; break;
        case 'warehouse': need = storageTight ? (k.res.gold > 5000 ? 0.6 : 2.0) / (L >= 3 ? 3 : 1) : 0.05; why = 'Storage nearly full.'; if (!cap && L >= 2) need *= 0.3; break;
        case 'market': need = (cap ? 1 : 0.5) * P.trade * (freeLabor > 50 ? 1.1 : 0.7); why = 'Commerce and trade capacity.'; break;
        case 'guildhall': need = L < 3 && p.pop > 8000 ? 0.8 * P.economy : 0.1; why = 'A guild for the main product.'; break;
        case 'town_hall': need = (overextension(state, k) > 0 ? 2 : 0.3) + (p.happiness < 50 ? 0.6 : 0);
        why = overextension(state, k) > 0 ? 'Overextended administration.' : 'Better governance.';
        break;
        case 'roads': need = 0.15 + (border && milBuild ? 0.3 : 0); why = 'Faster movement.'; break;
        case 'university': need = (cap ? 1.1 : 0.4) * P.research * (L < 3 ? 1.4 : 0.8); why = 'Faster research.'; break;
        case 'academy': need = 0.8 * P.milResearch * (L < 2 ? 1.5 : 0.7); why = 'Military research.'; break;
        case 'barracks': need = cap || L > 0 ? (milBuild ? 1.4 : 0.35) * (L < 3 ? 1.3 : 0.6) : 0.05; why = 'Train and upgrade infantry.'; break;
        case 'archery_range': need = cap ? (milBuild ? 1.0 : 0.3) * (L < 3 ? 1.2 : 0.5) : 0.02; why = 'Train archers.'; break;
        case 'stables': need = cap ? (milBuild ? 0.9 : 0.2) * (P.aggression > 1 ? 1.3 : 0.8) * (L < 3 ? 1 : 0.4) : 0.02; why = 'Train cavalry.'; break;
        case 'siege_workshop': need = cap ? (P.aggression > 1 || ctx.mode === 'war' ? 0.8 : 0.1) * (L < 4 ? 1 : 0.3) : 0.01; why = 'Siege engines for conquest.'; break;
        case 'training_grounds': need = cap && milBuild ? 0.4 : 0.02; why = 'Better trained troops.'; break;
        case 'fortress': need = (cap ? 1.1 : border ? 0.9 : 0.2) * (fortNeed ? 2 : 0.6) * P.defense * (L < 3 ? 1.3 : L < 6 ? 0.8 : 0.4);
        why = border ? 'Fortifying the border.' : 'Securing the realm.';
        break;
        case 'temple': need = (p.happiness < 50 ? 1.6 : 0.3) + (p.religion !== k.religion ? 1 : 0) + 0.3 * (ZEAL[k.personality] ?? 1); // 1.2: piety
        why = p.religion !== k.religion ? 'Converting a foreign-faith province.' : 'Unhappy population.';
        break;
        case 'palace': need = 0.5 + (overextension(state, k) > 0 ? 1 : 0); why = 'Court and administration.'; break;
        case 'embassy': need = 0.6 * P.diplomacy; why = 'Better relations and more envoys.'; break;
        case 'spy_guild': need = 0.4 * P.espionage; why = 'Espionage and counter-espionage.'; break;
      }
      if (need <= 0.05) continue;
      const c = canBuild(state, k, p, b); if (!c.ok) continue;
      if ((k.res.gold - (c.cost.gold || 0)) < reserve && need < 2) continue;
      const costG = (c.cost.gold || 0) + (c.cost.wood || 0) * 0.7 + (c.cost.stone || 0) * 0.9 + (c.cost.iron || 0) * 1.4;
      const affordability = 1 / (1 + costG / Math.max(300, ctx.grossGold * 40));
      const score = need * affordability * (P.economy * (BUILDINGS[b].cat === 'economy' ? 1 : 0.8)) * (1 + (rng.next() - 0.5) * 2 * dp.noise);
      if (!best || score > best.score) best = { pid, b, score, why };
      if (alts) alts.push([b, state.provinces[pid].name, Math.round(score * 100) / 100]);
    }
  }
  if (alts) devLog(state, { k: k.id, kind: 'build', choice: best && best.score > 0.08 ? `${best.b} in ${state.provinces[best.pid].name}` : 'nothing', why: best?.why, alternatives: alts.sort((x, y) => y[2] - x[2]).slice(0, 5) });
  return best && best.score > 0.08 ? best : null;
}
function chooseTech(state, k, ctx, track, dp, rng) {
  const P = W(k); const best = { normal: null, gp: null }; const alts = state._dev ? [] : null;
  for (const t of TECH_IDS) {
    const d = TECHS[t]; if (d.track !== track) continue;
    const c = canResearch(state, k, t); if (!c.ok) continue;
    let w = { economy: P.economy, military: P.milResearch, admin: 1, intel: (P.espionage + P.diplomacy) / 2 }[d.cat] || 1;
    if (t === 'agriculture' && ctx.foodNet < 0) w *= 2;
    if (t === 'centralization' && overextension(state, k) > 0) w *= 2.5;
    if (t === 'colonization' && P.colonize > 1.2) w *= 1.8;
    if (t === 'trade' && P.trade > 1.4) w *= 1.6;
    if ((t === 'espionage' || t === 'counter_espionage') && P.espionage > 1.4) w *= 1.6;
    if (t === 'fortification' && P.defense > 1.4) w *= 1.5;
    if (['siege_engineering', 'smithing', 'armor', 'heavy_cavalry', 'plate_armor'].includes(t) && P.aggression > 1.3) w *= 1.3;
    if (ctx.mode === 'war' && d.cat === 'military') w *= 1.3;
    const level = c.level;
    const costG = (c.cost.gold || 0) + (c.cost.iron || 0) + (c.cost.wood || 0) * 0.7 + (c.cost.food || 0) * 0.5 + (c.cost.stone || 0) * 0.8;
    if (k.res.gold - (c.cost.gold || 0) < goldReserve(k)) continue;
    const score = w / Math.sqrt(level) / (1 + costG / Math.max(300, ctx.grossGold * 30)) * (1 + (rng.next() - 0.5) * 2 * dp.noise);
    // gunpowder techs lock a research track for decades: start them only when nothing else is left (1.1 pacing)
    const slot = d.gp ? 'gp' : 'normal';
    if (!best[slot] || score > best[slot].score) best[slot] = { t, score };
    if (alts) alts.push([t, Math.round(score * 1000) / 1000]);
  }
  if (alts && alts.length) devLog(state, { k: k.id, kind: 'research-' + track, choice: (best.normal || best.gp)?.t, why: best.normal ? 'best scored normal tech' : 'only gunpowder left', alternatives: alts.sort((x, y) => y[1] - x[1]).slice(0, 5) });
  return (best.normal || best.gp)?.t || null;
}
function expansionAI(state, k, ctx, dp, rng) {
  const P = W(k);
  if (k.provinces.length >= k.mods.adminCapTotal + 2) return;
  // annex free cities nearby
  if (rng.chance(0.3 * P.expansion)) {
    for (const p of state.provinces) {
      if (p.type !== 'independent') continue;
      const c = canAnnex(state, k, p);
      if (c.ok && k.res.gold - c.cost.gold > goldReserve(k) * 2) { annex(state, k, p); activity(state, k.id, `Annexed the free city of ${p.name}.`, 'Peaceful expansion.'); return; }
    }
  }
  // colonise wilderness
  if (rng.chance(0.35 * P.colonize)) {
    const cands = state.provinces.filter((p) => p.type === 'wild' && p.owner === null && p.neighbors.some((n) => state.provinces[n.id].owner === k.id));
    cands.sort((a, b) => provinceValue(b) - provinceValue(a));
    for (const p of cands.slice(0, 3)) {
      const c = canColonize(state, k, p);
      if (c.ok) {
        colonize(state, k, p);
        activity(state, k.id, `Sent settlers to colonise ${p.name}.`, 'Claiming fertile wilderness.');
        return;
      }
    }
  }
}

// ---------------------------------------------------------------- military layer
function bestUnit(state, k, p, cls) {
  const order = { infantry: ['man_at_arms', 'swordsman', 'pikeman', 'spearman', 'militia'], ranged: ['handgunner', 'crossbowman', 'archer'], cavalry: ['knight', 'pistoleer', 'light_cavalry'], siege: ['cannon', 'trebuchet', 'catapult', 'ram'] }[cls];
  for (const u of order) {
    if (isNobleUnit(u) && recruitPool(p, u) < 40) continue;
    const c = canRecruit(state, k, p, u, 1);
    if (c.ok || (c.reason && c.reason.startsWith('Not enough resources'))) return u;
  }
  return null;
}
function military(state, k, ctx, dp, rng) {
  const P = W(k);
  // target size from an upkeep budget: share of gross gold that may go to the army
  let share = 0.18 + 0.14 * P.military + (ctx.mode === 'militarize' ? 0.15 : 0) + (ctx.mode === 'war' ? 0.2 : 0) - (ctx.mode === 'recover' ? 0.15 : 0);
  // rich realms keep bigger armies: the surplus above the 6-month reserve raises the budget (capped by army caps)
  share += clamp(goldSurplus(k) / Math.max(1, ctx.grossGold * DAYS_PER_YEAR), 0, 0.15);
  // 1.1 level cap: a realm with nothing left to build puts more of its surplus into the army (still capped below)
  if (k.aiBuiltOut && state.day - k.aiBuiltOut < 90) share += clamp(goldSurplus(k) / Math.max(1, ctx.grossGold * 180), 0, 0.1);
  share = clamp(share, 0.1, 0.75);
  const perSoldier = 0.017 * (1 + (k.mods.upkeep || 0));
  const budgetSoldiers = (ctx.grossGold * share) / perSoldier;
  const popCap = (k.stats.pop || 0) * (0.07 + 0.035 * P.military);
  const target = Math.min(budgetSoldiers, popCap);
  const current = ctx.soldiers + (k.stats.garrison || 0) * 0.5 + recruitingCount(state, k);
  ctx.armyTarget = target;
  if (current < target * 0.95 && k.res.gold > goldReserve(k) * 0.5 && ctx.mode !== 'recover') {
    const deficit = target - current;
    const recruitProv = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.controller === k.id && lvl(p, 'barracks') > 0).sort((a, b) => lvl(b, 'barracks') - lvl(a, 'barracks'));
    const mix = { infantry: 0.5, ranged: 0.28, cavalry: 0.17 * (P.aggression > 1 ? 1.3 : 1), siege: ctx.mode === 'war' || P.aggression > 1.3 ? 0.05 : 0 };
    let made = 0;
    for (const p of recruitProv) {
      for (const cls in mix) {
        const u = bestUnit(state, k, p, cls); if (!u) continue;
        const cap = trainingCapacity(p, trainBuildingOf(u));
        const inQ = p.recruitQueue.filter((q) => trainBuildingOf(q.type) === trainBuildingOf(u)).reduce((s, q) => s + q.count, 0);
        let n = Math.floor(Math.min(cap - inQ, deficit * mix[cls] / Math.max(1, UNITS[u].pop), recruitPool(p, u) / Math.max(1, UNITS[u].pop)));
        // limit by resources
        while (n > 5 && !hasRes(k.res, Object.fromEntries(Object.entries(UNITS[u].cost).map(([r, v]) => [r, v * n * (1 + (k.mods.recruitCost || 0))])))) n = Math.floor(n / 2);
        if (n > 5) { const r = recruit(state, k, p, u, n); if (r.ok) made += n; }
      }
      if (made >= deficit) break;
    }
    if (made > 0 && rng.chance(0.4)) activity(state, k.id, `Recruiting ${made} soldiers.`, ctx.mode === 'war' ? 'Reinforcing the war effort.' : ctx.mode === 'militarize' ? `Threatened by ${state.kingdoms[ctx.worstThreat]?.short || 'rivals'}.` : 'Maintaining the army.');
  } else if (current > target * 1.5 && ctx.mode !== 'war' && (k.res.gold < 0 || ctx.income < 0)) {
    // demobilise part of the largest idle army
    const idle = landArmies(state, k.id).filter((a) => !a.path.length && !a.task && state.provinces[a.loc].owner === k.id).sort((a, b) => unitCount(b.units) - unitCount(a.units))[0];
    if (idle) { for (const t in idle.units) idle.units[t] = Math.floor(idle.units[t] * 0.75); activity(state, k.id, 'Demobilised part of the army.', 'Upkeep exceeds income.'); }
  }
  organiseArmies(state, k, ctx, dp, rng);
  garrisonAI(state, k, ctx);
  if (ctx.mode === 'war') { campaign(state, k, ctx, dp, rng); peaceAI(state, k, ctx, dp, rng); }
  else { considerWar(state, k, ctx, dp, rng); warPreparation(state, k, ctx, dp, rng); defendHome(state, k, ctx); }
}
const landArmies = (state, kid) => armiesOf(state, kid).filter((a) => a.embarked == null && !a.transport);
function recruitingCount(state, k) { let n = 0; for (const pid of k.provinces) for (const q of state.provinces[pid].recruitQueue) n += q.count; return n; }
function organiseArmies(state, k, ctx, dp, rng) {
  // merge idle armies at the same location (coordination quality = difficulty)
  const arms = landArmies(state, k.id);
  const byLoc = new Map();
  for (const a of arms) if (!a.path.length && a.siegeOf == null) { if (!byLoc.has(a.loc)) byLoc.set(a.loc, []); byLoc.get(a.loc).push(a); }
  for (const list of byLoc.values()) if (list.length > 1 && rng.chance(dp.coordination)) {
    list.sort((a, b) => unitCount(b.units) - unitCount(a.units));
    for (const o of list.slice(1)) mergeArmies(state, list[0], o);
  }
  // small idle armies away from capital regroup at the capital in peacetime
  if (ctx.mode !== 'war') for (const a of landArmies(state, k.id)) if (!a.path.length && !a.task && a.loc !== k.capital && unitCount(a.units) < 400 && state.provinces[a.loc].owner === k.id && rng.chance(dp.coordination * 0.5)) orderMove(state, a, k.capital);
  // generals: assign best available martial characters to the largest armies
  const free = availableForPost(state, k).filter((c) => c.id !== k.rulerId).sort((a, b) => b.skills.martial - a.skills.martial);
  for (const a of armiesOf(state, k.id).sort((x, y) => unitCount(y.units) - unitCount(x.units))) {
    if (a.general != null && state.chars[a.general]?.alive) continue;
    const c = free.shift(); if (!c || unitCount(a.units) < 300) break;
    assignGeneral(state, a, c.id);
  }
}
function garrisonAI(state, k, ctx) {
  // keep minimum garrisons in fortified border provinces/capital using idle field troops there
  for (const a of landArmies(state, k.id)) {
    if (a.path.length || a.task) continue;
    const p = state.provinces[a.loc]; if (p.owner !== k.id || !lvl(p, 'fortress')) continue;
    const cap = fortressStats(lvl(p, 'fortress')).garrisonCap;
    const want = Math.min(cap * (isCapital(state, p) ? 0.6 : 0.35), cap) - garrisonSize(p);
    if (want > 50 && unitCount(a.units) > want * 3) {
      const units = {}; let left = want;
      for (const t of ['archer', 'crossbowman', 'spearman', 'pikeman', 'militia']) {
        const n = Math.min(a.units[t] || 0, Math.floor(left));
        if (n > 0) {
          units[t] = n;
          left -= n;
        }
        if (left <= 0) break;
      }
      if (Object.keys(units).length) toGarrison(state, a, units);
    }
  }
}
function defendHome(state, k, ctx) {
  // barbarian raiders or rebels inside our land: intercept with the main army if strong enough
  for (const id in state.armies) {
    const e = state.armies[id]; if (e.owner === k.id) continue;
    const p = state.provinces[e.loc]; if (p.owner !== k.id || !hostile(state, k.id, e.owner)) continue;
    const es = strength(e.units, {});
    const mine = landArmies(state, k.id).filter((a) => !a.path.length || a.task?.type === 'defend').sort((a, b) => strength(b.units, k.mods) - strength(a.units, k.mods))[0];
    if (mine && strength(mine.units, k.mods) > es * 1.2 && mine.task?.type !== 'defend') { orderMove(state, mine, e.loc, { type: 'defend', target: e.loc }); }
  }
}
/** War campaigns: pick objectives for each army */
function campaign(state, k, ctx, dp, rng) {
  const enemies = ctx.enemies; if (!enemies.length) return;
  const arms = landArmies(state, k.id).filter((a) => unitCount(a.units) > 0);
  const P = W(k);
  // 1) defend: enemy armies besieging or sitting in our provinces
  const threats = Object.values(state.armies).filter((e) => enemies.includes(e.owner) && state.provinces[e.loc].owner === k.id);
  const assigned = new Set();
  for (const e of threats) {
    const es = strength(e.units, state.kingdoms[e.owner]?.mods || {});
    const cands = arms.filter((a) => !assigned.has(a.id) && strength(a.units, k.mods) > es * (1.1 - 0.2 * P.riskTolerance) && unitCount(a.units) > 200);
    const hl = (a) => { const h = pathHops(state, k.id, a.loc)[e.loc]; return h < 0 ? 99 : h; };
    cands.sort((a, b) => hl(a) - hl(b));
    const a = cands[0]; if (!a) continue;
    assigned.add(a.id);
    if (a.task?.target !== e.loc) {
      const r = orderMove(state, a, e.loc, { type: 'defend', target: e.loc });
      if (r.ok && rng.chance(0.3)) activity(state, k.id, `${a.name} marches to relieve ${state.provinces[e.loc].name}.`, 'Enemy army in our territory.');
    }
  }
  // 2) offense: strongest free army goes after the best enemy province
  const free = arms.filter((a) => !assigned.has(a.id) && unitCount(a.units) >= 300).sort((a, b) => strength(b.units, k.mods) - strength(a.units, k.mods));
  for (const a of free.slice(0, 1 + Math.round(dp.coordination * 2))) {
    if (a.siegeOf != null) continue; // keep sieging
    if (a.task?.type === 'attack' && a.path.length) continue;
    const myStr = strength(a.units, k.mods, { siege: true });
    let best = null;
    const hops = pathHops(state, k.id, a.loc);
    const myAllies = alliesOf(state, k.id);
    for (const eid of enemies) {
      const E = state.kingdoms[eid]; if (!E?.alive) continue;
      for (const pid of E.provinces) {
        const p = state.provinces[pid]; if (p.controller === k.id || myAllies.includes(p.controller)) continue;
        const plen = hops[pid]; if (plen < 0) continue; const path = { length: plen };
        const fl = lvl(p, 'fortress');
        const defStr = strength(p.garrison, E.mods) * (1 + 0.12 * fl) * 1.5 + armiesAt(state, pid).filter((x) => x.owner === eid).reduce((s, x) => s + strength(x.units, E.mods), 0);
        if (defStr > myStr * (0.6 + 0.25 * P.riskTolerance)) continue;
        const val = provinceValue(p) * (E.capital === pid ? 2 : 1) * (p.pass ? 1.3 : 1);
        const score = val / (1 + path.length * 0.5) / (1 + defStr / Math.max(1, myStr)) * (1 + (rng.next() - 0.5) * dp.noise);
        if (!best || score > best.score) best = { pid, score };
      }
    }
    if (best) {
      const r = orderMove(state, a, best.pid, { type: 'attack', target: best.pid });
      a.stance = 'attack';
      if (r.ok && rng.chance(0.35)) activity(state, k.id, `${a.name} marches on ${state.provinces[best.pid].name}.`, 'Seizing enemy land.');
    }
    else if (planSeaInvasion(state, k, a, enemies, rng)) { /* 1.1: no land route to any target: cross by sea */ }
    else if (P.aggression > 1 && rng.chance(0.3)) {
      // raid instead: pillage a reachable weakly defended enemy province
      const tgt = enemies.flatMap((e) => state.kingdoms[e].provinces).map((pid) => state.provinces[pid]).find((p) => state.day - p.lastPillage > 60 && pathHops(state, k.id, a.loc)[p.id] > 0);
      if (tgt) orderMove(state, a, tgt.id, { type: 'pillage', target: tgt.id });
    }
  }
}
/** AI as war leader proposes peace when it makes sense; non-leaders leave hopeless wars */
function peaceAI(state, k, ctx, dp, rng) {
  for (const w of ctx.wars) {
    computeWarScore(state, w);
    const side = sideOf(w, k.id); const leader = side === 'att' ? w.attLeader : w.defLeader;
    const enemyLeader = side === 'att' ? w.defLeader : w.attLeader;
    const myScore = side === 'att' ? w.score : -w.score;
    const years = (state.day - w.start) / DAYS_PER_YEAR;
    if (k.id !== leader) { if (k.warExhaustion > 70 && myScore < 0 && rng.chance(0.3)) { leaveWar(state, w, k.id); activity(state, k.id, `Left the ${w.name}.`, 'Exhausted and losing.'); } continue; }
    if (years < 0.25) continue;
    const E = state.kingdoms[enemyLeader];
    let terms = null;
    const covered = (pid) => (side === 'att' && w.cb?.provinces?.includes(pid) ? 1 : 0); // 1.4: claimed land first (cheaper)
    const conq = W(k).aggression > 1.4; // 1.1: conquerors cash in gains early instead of fighting to collapse
    if (myScore >= (conq ? 15 : 25)) {
      // demand provinces we occupy from the enemy leader (as many as the score allows)
      const occ = E.provinces.filter((pid) => state.provinces[pid].controller === k.id || w[side].includes(state.provinces[pid].controller)).sort((a, b) => (covered(b) - covered(a)) || provinceValue(state.provinces[b]) - provinceValue(state.provinces[a]));
      const pick = []; let cost = 0;
      for (const pid of occ) { const c = peaceCost(state, w, { type: 'cede', provinces: [pid] }); if (cost + c <= myScore + 10) { pick.push(pid); cost += c; } }
      if (pick.length && pick.length < E.provinces.length) terms = { type: 'cede', provinces: pick, winner: side };
      else if (pick.length === E.provinces.length && E.provinces.length <= 2 && myScore > 70) terms = { type: 'cede', provinces: pick, winner: side };
      else if (myScore >= 60 && E.provinces.length <= 4 && W(k).diplomacy >= 1 && vassalsOf(state, k.id).length < 2 + (k.mods.vassals || 0)) terms = { type: 'vassalize', winner: side };
      else if (myScore >= 30) terms = { type: 'tribute', gold: Math.round(Math.max(30, (E.stats.prod?.gold || 50) * 5)), winner: side };
      if (w.goal === 'independence' && side === 'att') terms = { type: 'independence', winner: side };
    } else if (myScore <= -30 || k.warExhaustion > (conq ? 40 : 55) || (years > (conq ? 2 : 3) && Math.abs(myScore) < 15)) {
      // offer to lose something small, or white peace
      const mine = k.provinces.filter((pid) => w[side === 'att' ? 'def' : 'att'].includes(state.provinces[pid].controller));
      if (w.goal === 'independence' && side === 'def' && myScore <= -40) terms = { type: 'independence', winner: side === 'att' ? 'def' : 'att' };
      else if (mine.length && myScore <= -30 && mine.length < k.provinces.length) terms = { type: 'cede', provinces: mine.slice(0, Math.max(1, Math.floor(-myScore / 25))), winner: side === 'att' ? 'def' : 'att' };
      else terms = { type: 'white' };
    }
    if (!terms) continue;
    if (E.isPlayer && !E.autoManage) {
      if (!state.pending.some((p) => p.type === 'proposal' && p.kind === 'peace' && p.data.war === w.id)) {
        state.pending.push({ id: state.nextId++, type: 'proposal', kind: 'peace', from: k.id, data: { war: w.id, terms }, day: state.day });
        notify(state, `${k.name} offers peace: ${describeTerms(state, terms)}.`, 'diplomacy', 'proposal');
      }
      continue;
    }
    const s = evaluatePeace(state, w, enemyLeader, terms) + (rng.next() - 0.5) * 20 * (1 - dp.diploReason);
    if (s > 0) { makePeace(state, w, terms); activity(state, k.id, `Made peace: ${describeTerms(state, terms)}.`, `War score ${w.score}.`); }
  }
}
export function describeTerms(state, t) {
  if (t.type === 'white') return 'white peace (status quo)';
  if (t.type === 'cede') return `cede ${t.provinces.map((p) => state.provinces[p].name).join(', ')}`;
  if (t.type === 'vassalize') return 'loser becomes a vassal';
  if (t.type === 'tribute') return `tribute of ${t.gold} gold/month for 5 years`;
  if (t.type === 'independence') return 'independence for the vassal';
  return t.type;
}
/** Decide whether to start a war */
function considerWar(state, k, ctx, dp, rng) {
  if (state.day < DAYS_PER_YEAR || ctx.mode === 'recover' || overlordOf(state, k.id) !== null) return;
  if (state.day - (k.lastPeace ?? -9999) < DAYS_PER_YEAR * (2 - W(k).aggression * 0.5)) return;
  const P = W(k);
  const aggression = P.aggression * dp.aggressionMult * (state.settings.aggression ?? 1) * (1 + (state.preset.aggressionBonus || 0));
  if (rng.next() > 0.07 * aggression) return;
  if (k.res.gold < goldReserve(k) || ctx.soldiers < 500) return;
  let best = null;
  const cands = new Set(ctx.neighbors);
  for (const t of cands) {
    const T = state.kingdoms[t]; if (!T?.alive || T.id === k.id) continue;
    const can = canDeclareWar(state, k.id, t); if (!can.ok) continue;
    const breaks = can.breaks || [];
    if (breaks.some((b) => b.type === 'alliance' || b.type === 'marriage') && P.honor > 0.7) continue;
    if (breaks.some((b) => b.type === 'truce' || b.type === 'nap') && P.honor > 0.5) continue;
    const myBloc = blocPower(state, k.id, 0.4);
    let theirBloc = perceivedBloc(state, k.id, t, 0.7);
    // coalition partners against us would join
    const co = coalitionAgainst(state, k.id); if (co) for (const m of co.members) if (m !== t) theirBloc += perceivedPower(state, k.id, m) * 0.5;
    const ratio = myBloc / theirBloc;
    const d = dims(state, k.id, t);
    const borderVal = T.provinces.filter((pid) => bordersProvince(state, k, state.provinces[pid])).reduce((s, pid) => s + provinceValue(state.provinces[pid]), 0);
    let score = (ratio - 1.4) * 40 * aggression + d.hostility * 0.4 - d.trust * 0.3 + borderVal * 2 + (warsOf(state, t).length ? 15 : 0) + (T.stability < 30 ? 10 : 0) + holySiteTargetBonus(state, k, t) - ((T.deterUntil || 0) > state.day ? 30 : 0) - k.warExhaustion - breaks.length * 25 * P.honor - (T.isPlayer ? 0 : 0);
    // 1.4 casus belli: honourable realms never fight without one; others pay for it in the score
    const cb = bestCasusBelli(state, k.id, t, 'conquest');
    if (cb.type === 'none') { if (P.honor >= 1.2 || (k.honor ?? 50) < 30) continue; score -= 30 * P.honor + ((k.threat || 0) > 10 ? 15 : 0); }
    else if (cb.type === 'claim' || cb.type === 'reconquest') score += 10;
    if (aggression > 1.4) score += Math.min(40, (ratio - 2) * 15) + (T.stability < 40 ? 10 : 0) + (warsOf(state, t).length ? 10 : 0); // 1.1: conquerors pick weak, distracted prey
    score *= dp.planning + (1 - dp.planning) * rng.next();
    // without a fresh spy report the AI wants a clearer edge (1.1: AI uses its own intel)
    const sure = hasFreshIntel(state, k.id, t);
    if (ratio < (sure ? 1.3 : 1.6)) { if (!sure && ratio >= 1.15) k.aiScout = { t, day: state.day }; continue; }
    // 1.1: a realm across the water can only be fought with a fleet: needs a harbor, and the crossing costs effort
    const myLands = new Set(k.provinces.map((pid) => state.provinces[pid].landmass));
    if (T.provinces.every((pid) => !myLands.has(state.provinces[pid].landmass))) {
      if (!k.provinces.some((pid) => state.provinces[pid].coastal && (state.provinces[pid].buildings.harbor || 0) > 0)) continue;
      score -= 15;
    }
    if (!best || score > best.score) best = { t, score, ratio };
  }
  if (best && best.score > 40) {
    // 1.1: plan the war first and stock up on iron and food on the market for ~2 months, then strike
    if (!k.warPlan || k.warPlan.target !== best.t) {
      k.warPlan = { target: best.t, day: state.day + 45 + Math.floor(rng.next() * 30), ratio: best.ratio };
      activity(state, k.id, `Preparing for war against ${state.kingdoms[best.t].name}.`, 'Buying iron and food for the campaign.');
    }
  }
}
/** Pre-war preparations (approved): buy supplies before planned wars, then declare when ready. */
function warPreparation(state, k, ctx, dp, rng) {
  const plan = k.warPlan; if (!plan) return;
  const T = state.kingdoms[plan.target];
  if (!T?.alive || ctx.mode === 'recover' || !canDeclareWar(state, k.id, plan.target).ok) { k.warPlan = null; return; }
  let room = transportCap(state, k) - k.marketTrades.buy - k.marketTrades.sell;
  const armyFood = (k.stats.armyUpkeep?.food || 0) * 120 + (k.stats.foodUse || 0) * 30;
  const needs = { food: Math.min(k.storage * 0.8, armyFood), iron: Math.min(k.storage * 0.5, 600 + ctx.soldiers * 0.4) };
  for (const g of ['iron', 'food']) {
    if (room <= 100) break;
    const q = Math.min(room, Math.round(needs[g] - k.res[g]), Math.floor(Math.max(0, k.res.gold - goldReserve(k)) / Math.max(0.05, state.market.goods[g].price * 1.2)));
    if (q > 100) { const r = trade(state, k, g, q, rng); if (r.ok) { room -= q; if (rng.chance(0.4)) activity(state, k.id, `Bought ${q} ${g} for the coming campaign.`, 'War preparations.'); } }
  }
  if (state.day < plan.day) return;
  // 1.1 seasons: northern realms do not open a campaign in winter
  if (seasonOf(state.day) === 'winter' && ['arctic', 'cold'].includes(state.provinces[k.capital]?.climate)) { plan.day = state.day + 30; return; }
  k.warPlan = null;
  const cbs = casusBelli(state, k.id, plan.target);
  const goal = (W(k).diplomacy > 1.4 && T.provinces.length <= 4) || (cbs.some((c) => c.type === 'subjugation') && !cbs.some((c) => ['claim', 'reconquest'].includes(c.type)) && W(k).diplomacy > 1) ? 'subjugation' : 'conquest';
  if (W(k).honor >= 1.2 && bestCasusBelli(state, k.id, plan.target, goal).type === 'none') return; // 1.4: lost its reason
  if (goal === 'conquest' && aiMaybeHolyWar(state, k, plan.target)) return; // 1.2: zealous realms proclaim a holy war instead
  { const f = federationOf(state, k.id); if (f && f.leader === k.id && goal === 'conquest') { const fr = federationWar(state, k, plan.target); if (fr.ok) { activity(state, k.id, `Led the ${f.name} to war against ${T.name}.`, 'The council voted for war.'); return; } } } // 1.4
  const r = declareWar(state, k.id, plan.target, goal);
  if (r.ok) activity(state, k.id, `Declared war on ${T.name}.`, `Our forces are ${plan.ratio.toFixed(1)}× theirs; border land is valuable; relations ${opinion(state, k.id, plan.target)}.`);
}

// ---------------------------------------------------------------- diplomatic layer
function diplomatic(state, k, ctx, dp, rng) {
  const P = W(k);
  const alive = state.kingdoms.filter((x) => x.alive && x.id !== k.id);
  const myAllies = alliesOf(state, k.id);
  const threats = threatsOf(state, k.id);
  const tries = Math.round(1 + P.diplomacy * 1.5);
  let done = 0;
  // 1) coalitions against a dominant power
  coalitionAI(state, k, ctx, dp, rng);
  // 2) seek allies against threats / pacts with friendly neighbours
  const friends = alive.filter((x) => !isAtWar(state, k.id, x.id) && !threats.includes(x.id)).map((x) => ({ x, op: opinion(state, k.id, x.id) + (x.religion === k.religion ? 5 : 0) })).sort((a, b) => b.op - a.op);
  for (const { x, op } of friends) {
    if (done >= tries) break;
    if (op < 5) break;
    const T = x.id;
    const shared = threats.some((t) => threatsOf(state, T).includes(t));
    let type = null;
    if (shared && !hasTreaty(state, 'alliance', k.id, T) && myAllies.length < 3) type = 'alliance';
    else if (!hasTreaty(state, 'defensive_pact', k.id, T) && !hasTreaty(state, 'alliance', k.id, T) && P.defense > 1.2 && bordering(state, k, x)) type = 'defensive_pact';
    else if (!hasTreaty(state, 'trade', k.id, T) && (k.techs.trade || 0) >= 2 && P.trade > 0.9) type = 'trade';
    else if (!hasTreaty(state, 'alliance', k.id, T) && P.diplomacy > 1.5 && op > 30 && myAllies.length < 3) type = 'alliance';
    else if (P.diplomacy > 1.3 && marriageCandidates(state, k.id, T) && rng.chance(0.4) && !hasTreaty(state, 'marriage', k.id, T)) type = 'marriage';
    else if (P.diplomacy > 1.5 && hasTreaty(state, 'alliance', k.id, T) && !federationOf(state, T) && (federationOf(state, k.id) === null || federationOf(state, k.id).leader === k.id) && op > 40) type = 'federation';
    if (!type) continue;
    if (!canPropose(state, k.id, T, type).ok) continue;
    if (x.isPlayer && !x.autoManage && state.pending.filter((p) => p.from === k.id).length) continue;
    const r = propose(state, k.id, T, type, {}, rng);
    done++;
    if (r.ok && r.accepted) activity(state, k.id, `${({ alliance: 'Allied with', defensive_pact: 'Signed a defensive pact with', trade: 'Opened trade with', marriage: 'Arranged a royal marriage with', federation: 'Brought into federation:' })[type]} ${x.name}.`, shared ? 'Common threat.' : 'Good relations.');
    else if (r.ok && r.pending) activity(state, k.id, `Sent a proposal (${type.replace('_', ' ')}) to ${x.name}.`, 'Seeking closer ties.');
  }
  // 3) non-aggression with a threatening stronger neighbour
  for (const t of threats) {
    if (isAtWar(state, k.id, t) || hasTreaty(state, 'nap', k.id, t) || !canPropose(state, k.id, t, 'nap').ok) continue;
    if (perceivedPower(state, k.id, t) > ctx.power * 1.3 && rng.chance(0.5)) {
      const r = propose(state, k.id, t, 'nap', {}, rng);
      if (r.accepted) activity(state, k.id, `Signed a non-aggression pact with ${state.kingdoms[t].name}.`, 'Buying time against a stronger neighbour.');
      break;
    }
  }
  // 4) gifts to the most useful potential ally when rich
  if (k.res.gold > 4000 && P.diplomacy > 1.1 && rng.chance(0.3) && friends.length) {
    const x = friends[0].x;
    propose(state, k.id, x.id, 'gift', { gold: 300 }, rng);
    activity(state, k.id, `Sent gifts to ${x.name}.`, 'Courting an ally.');
  }
  // 5) intimidate tiny neighbours into vassalage / tribute (strong, ambitious realms)
  if ((P.aggression > 1 || P.diplomacy > 1.4) && ctx.mode !== 'war' && rng.chance(0.4)) {
    for (const n of ctx.neighbors) {
      const T = state.kingdoms[n]; if (!T.alive || T.isPlayer && rng.chance(0.5)) continue;
      if (militaryPower(state, k.id) > perceivedBloc(state, k.id, n) * 3 && canPropose(state, k.id, n, 'vassalize').ok) {
        const r = propose(state, k.id, n, 'vassalize', {}, rng);
        if (r.accepted) { activity(state, k.id, `${T.name} submitted as a vassal.`, 'Overwhelming strength.'); break; }
      }
    }
  }
  // 6) break alliances with kingdoms we've come to despise
  for (const a of myAllies) if (opinion(state, k.id, a) < -40 && rng.chance(0.3 * (2 - P.honor))) {
    const t = findTreaty(state, 'alliance', k.id, a);
    if (t) {
      breakTreaty(state, t, k.id, 'after relations collapsed');
      activity(state, k.id, `Broke the alliance with ${state.kingdoms[a].name}.`, 'Relations collapsed.');
    }
  }
  // 7) espionage
  espionageAI(state, k, ctx, dp, rng);
}
function coalitionAI(state, k, ctx, dp, rng) {
  const totalProv = state.provinces.filter((p) => p.owner !== null).length;
  for (const D of state.kingdoms) {
    if (!D.alive || D.id === k.id) continue;
    const co = coalitionAgainst(state, D.id);
    // 1.4 (approved): one trigger: threat 15+ with 8% of world power, or 12% of world power alone
    const dom = coalitionWorthy(state, D);
    if (!dom) {
      if (co && co.members.includes(k.id) && coalitionCanEnd(state, D) && rng.chance(0.2)) {
        co.members = co.members.filter((m) => m !== k.id);
        if (co.members.length < 2) state.coalitions = state.coalitions.filter((c) => c !== co);
        activity(state, k.id, `Left the coalition against ${D.name}.`, 'No longer a menace.');
      }
      continue;
    }
    if (alliesOf(state, k.id).includes(D.id) || overlordOf(state, k.id) === D.id) continue;
    const d = dims(state, k.id, D.id);
    const worried = bordering(state, k, D) || d.fear > 20 || d.hostility > 30 || isAtWar(state, k.id, D.id);
    if (!worried) continue;
    if (!co) {
      // found one by inviting another worried kingdom
      const partner = state.kingdoms.find((x) => x.alive && x.id !== k.id && x.id !== D.id && !alliesOf(state, x.id).includes(D.id) && (bordering(state, x, D) || dims(state, x.id, D.id).hostility > 20) && evaluateProposal(state, k.id, x.id, 'coalition', { target: D.id }).accept);
      if (partner) { propose(state, k.id, partner.id, 'coalition', { target: D.id }, rng); activity(state, k.id, `Formed a coalition against ${D.name}.`, `${D.short} has grown too powerful.`); }
    } else if (!co.members.includes(k.id)) {
      co.members.push(k.id);
      chronicle(state, 'coalition', `${k.name} joined the coalition against ${D.name}.`, [k.id, D.id], 2);
      activity(state, k.id, `Joined the coalition against ${D.name}.`, 'Balance of power.');
    } else if (co.leader === k.id || !state.kingdoms[co.leader]?.alive) {
      co.leader = k.id;
      // coalition war when strong enough
      let sum = 0; for (const m of co.members) sum += militaryPower(state, m);
      if (sum > blocPower(state, D.id) * 1.25 && !co.members.some((m) => isAtWar(state, m, D.id)) && rng.chance(0.5)) {
        const r = declareWar(state, k.id, D.id, 'coalition', { name: `Coalition War against ${D.short}`, coalition: co.id });
        if (r.ok) { for (const m of co.members) if (m !== k.id && !state.kingdoms[m].isPlayer) { const w = r.war; if (!w.att.includes(m) && !w.def.includes(m)) { w.att.push(m); } } else if (m !== k.id) state.pending.push({ id: state.nextId++, type: 'call_to_arms', war: r.war.id, side: 'att', from: k.id, day: state.day });
          activity(state, k.id, `Led the coalition to war against ${D.name}.`, 'Combined strength exceeds theirs.'); }
      }
    }
  }
}
function espionageAI(state, k, ctx, dp, rng) {
  const P = W(k);
  // 1.1: every realm with spies scouts a rival it is weighing up for war (or its worst threat) when its report is stale
  const want = [k.aiScout && state.day - k.aiScout.day < 120 ? k.aiScout.t : null, k.warPlan?.target, (ctx.threat || 0) > 0.8 ? ctx.worstThreat : null].find((t) => t != null && state.kingdoms[t]?.alive && !hasFreshIntel(state, k.id, t) && !k.spyMissions.some((m) => m.target === t && m.type === 'scout_military'));
  if (want != null) {
    if (k.spies < 1 && k.res.gold > goldReserve(k) + SPY_COST.gold && k.spies < spyCapacity(state, k)) recruitSpy(state, k);
    if (k.spies >= MISSIONS.scout_military.spies) {
      const r = sendMission(state, k, want, 'scout_military', MISSIONS.scout_military.spies);
      if (r.ok && rng.chance(0.5)) activity(state, k.id, `Sent scouts into ${state.kingdoms[want].name}.`, 'We need to know their strength.');
      return;
    }
  }
  // 1.4: networks on the main rival and personality missions (fabricate, false intel, vault theft, exposure, bribes)
  const rival = k.warPlan?.target ?? ctx.worstThreat ?? ctx.enemies?.[0];
  if (rival != null && state.day - (k.lastNetAI ?? -99) >= 30) {
    k.lastNetAI = state.day;
    if (k.spies + agentsAssigned(k) < 3 && k.res.gold > goldReserve(k) + SPY_COST.gold) recruitSpy(state, k);
    const done = networksAI(state, k, rival, rng, sendMission);
    if (done) activity(state, k.id, `Spies at work in ${state.kingdoms[rival].name} (${MISSIONS[done].name}).`, 'A network pays off.');
  }
  if (P.espionage < 0.9 && ctx.mode !== 'war') return;
  if (k.spies < 2 && k.res.gold > 800 && k.spies < spyCapacity(state, k)) recruitSpy(state, k);
  if (k.spies < 1) return;
  const targets = [...ctx.enemies, ...(ctx.worstThreat != null ? [ctx.worstThreat] : [])];
  if (!targets.length) return;
  const t = targets[0];
  let type = 'scout_military';
  if (P.espionage > 1.5) type = rng.pick(['incite', 'sabotage', 'scout_military', 'steal_tech', ...(P.honor < 0.6 ? ['assassinate'] : [])]);
  if (k.spies >= MISSIONS[type].spies) {
    const r = sendMission(state, k, t, type, MISSIONS[type].spies);
    if (r.ok) activity(state, k.id, `Sent spies to ${state.kingdoms[t].name} (${MISSIONS[type].name}).`, 'Intelligence on a rival.');
  }
}

// ---------------------------------------------------------------- internal layer
function internal(state, k, ctx, dp, rng) {
  // appoint governors to the most valuable provinces without one
  const free = availableForPost(state, k).filter((c) => c.id !== k.rulerId && c.loyalty > 30).sort((a, b) => b.skills.admin - a.skills.admin);
  const provs = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.governor == null && p.controller === k.id).sort((a, b) => b.pop - a.pop);
  for (const p of provs) { const c = free.shift(); if (!c) break; appointGovernor(state, k, p, c); }
  // dismiss disloyal governors
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    const g = p.governor != null ? state.chars[p.governor] : null;
    if (g && g.loyalty < 15) {
      g.post = null;
      p.governor = null;
      activity(state, k.id, `Dismissed ${g.name} as governor of ${p.name}.`, 'Disloyal.');
    }
  }
  // per-province tax relief for rebellious provinces
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    if (p.unrest > 60 && p.taxOverride == null) p.taxOverride = 0;
    else if (p.unrest < 10 && p.taxOverride === 0 && p.happiness > 60) p.taxOverride = null;
  }
}
export function appointGovernor(state, k, p, c) {
  if (!c || !c.alive || c.kingdomId !== k.id) return { ok: false, reason: 'Invalid character.' };
  if (!isAdult(state, c)) return { ok: false, reason: 'Governors must be adults.' };
  if (c.post && c.post.type !== 'governor') return { ok: false, reason: `${c.name} already holds a post.` };
  if (p.owner !== k.id) return { ok: false, reason: 'Not your province.' };
  if (c.post?.type === 'governor') { const old = state.provinces[c.post.pid]; if (old) old.governor = null; }
  if (p.governor != null && state.chars[p.governor]) state.chars[p.governor].post = null;
  p.governor = c.id; c.post = { type: 'governor', pid: p.id };
  return { ok: true };
}
export { assess };
