// 1.4.6 Reckoner: the Exchequer (design section 6.2). Monthly: every spend and lever is listed with its worth in
// crowns (from the Rule Model where the game has a formula for it), and the realm takes options from the best worth
// per crown down until keeping the gold is worth more. No budget shares, no fixed reserve.
import { BUILDINGS, BUILDING_IDS } from '../data/buildings.js';
import { TECHS, TECH_IDS } from '../data/techs.js';
import { TAX_LEVELS, GOVERNMENTS } from '../data/politics.js';
import { UNITS, trainBuildingOf } from '../data/units.js';
import { SHIPS } from '../data/ships.js';
import { ECON, HAPPY, STAB } from '../data/balance.js';
import { clamp, hasRes } from '../core/util.js';
import { computeMods } from '../core/modifiers.js';
import { lvl, isCapital, overextension, unrestStep } from '../economy/economy.js';
import { canBuild, queueBuilding, hurryCost, hurryConstruction } from '../economy/construction.js';
import { canResearch, startResearch, researchRates } from '../economy/research.js';
import { canHoldFestival, holdFestival, festivalActive } from '../economy/festival.js';
import { canChangeGovernment, changeGovernment } from '../economy/government.js';
import { realmPrice } from '../economy/realmmarket.js';
import { quote, trade, transportCap } from '../economy/market.js';
import { Rng } from '../core/rng.js';
const rngOf = (state, k) => new Rng(`food:${state.seed}:${k.id}:${state.day}`);
import { gloryOf } from './personality.js';
import { recruitPool, isNobleUnit } from '../economy/strata.js';
import { isAutonomous, investOf, setInvest, provinceGoldMonth, INVEST_MAX } from '../territory/autonomy.js';
import { canTakeCrown, takeCrown, crownPrice } from '../territory/crown.js';
import { canAnnex, annex, canColonize, colonize } from '../territory/expansion.js';
import { acceptedSlots, isAccepted, acceptCulture, canAcceptCulture } from '../culture/culture.js';
import { CULTURES } from '../data/cultures.js';
import { canRecruit, recruit, armiesOf, dismissUnits, trainingCapacity, drawPool, armyCaps, fromGarrison } from '../military/armies.js';
import { REVOLT } from '../territory/rebellion.js';
import { strength, unitCount } from '../military/combat.js';
import { militaryPower } from '../diplomacy/actions.js';
import { fleetsOf, capacity, fleetPower, canBuildShips, buildShips } from '../naval/fleets.js';
import { isAtWar } from '../diplomacy/wars.js';
import { aiUse } from '../dev/usage.js';
import { income, upkeepMonth, annuity, growthAnnuity, provinceYield, elasticity, whatIf, revoltChance, homeFront, goldPrice, stabilityTarget } from './model.js';
import { horizonOf, greedOf, tasteOf } from './personality.js';
import { decide } from './explain.js';
import { fieldPower } from './perception.js';
import { fieldPerSoldier } from './strategy.js';
import { diplomacyOptions } from './diplomacy.js';
import { courtOptions } from './court.js';

// ---------------------------------------------------------------- helpers
const matWorth = (k, cost) => { let v = cost?.gold || 0; for (const r of ['food', 'wood', 'stone', 'iron']) v += (cost?.[r] || 0) * realmPrice(k, r); return v; };
/** Context for one month's sums. */
export function ledger(state, k, mind, knobs) {
  const H = horizonOf(mind.pers), r = knobs.discount;
  const L = { H, r, A: annuity(H, r), GA: growthAnnuity(H, r), inc: income(k), up: upkeepMonth(k), gp: goldPrice(k, mind, knobs), greed: greedOf(mind.pers), knobs };
  L.revoltLoss = (p) => provinceYield(state, k, p) * L.A * 0.6 + L.inc * 2; // a lost province, and the civil war that follows
  // the ruler's tastes (design section 10): crowns per point, scaled with the realm so a point means the same to all
  const scale = Math.max(1, L.inc / 3000), w = mind.pers || {};
  L.prestige = knobs.prestige * scale * tasteOf(w.aggression);
  L.honour = knobs.honour * scale * tasteOf(w.honour);
  L.piety = knobs.piety * scale * tasteOf(w.piety) / 10;
  L.legit = L.inc * 0.3;
  return L;
}
/** Worth (crowns) of a province's steady state moving from `a` to `b` (two whatIf results). */
export function stateWorth(state, k, p, a, b, L) {
  const dy = (b.yield - a.yield) * L.A * L.greed;
  const eps = elasticity(k, p);
  const dg = (b.growth - a.growth) * a.yield * eps * L.GA;
  const P0 = revoltChance(p, a.unrestRate), P1 = revoltChance(p, b.unrestRate);
  const dr = (P0 - P1) * L.revoltLoss(p);
  return dy + dg + dr;
}

// ---------------------------------------------------------------- taxes (a lever, not a purchase)
// 1.4.6.3: the realm manages happiness, not only the tax take. Every band is judged under STRESS: the war exhaustion the
// realm should expect (what its last wars cost it, or what the planned war will cost, never less than now) lowers
// happiness by the game's own HAPPY.warExhaustion per point and pulls realm stability down through STAB.warExhaustion
// and the average happiness. A raise must leave the province content (unrest does not grow below happiness 30) and the
// realm stable (unrest grows everywhere below stability 35) under that stress; when the stressed realm would fall below
// the stability line, the provinces whose relief costs the fewest crowns per point of stability pay less. Lost growth
// is priced past the planning horizon too: the people a tax drives away are missing from every later year's yield.
const CONTENT = 30, STABLE = 35;        // the game's lines (unrestStep): unrest grows below them
const MARGIN_H = 3, MARGIN_S = 2;       // a small cushion above each line
const EX_PRIOR = 25;                    // expected peak exhaustion of a realm that has not fought a war yet
/** War exhaustion the realm should plan its taxes for (a level 0-100). */
export function expectedExhaustion(state, k, mind) {
  const cur = k.warExhaustion || 0, peak = mind.exPeak ?? EX_PRIOR, plan = mind.plan;
  if (mind.atWar) return clamp(Math.max(cur + 5, peak), 0, 100);
  if (plan && (plan.type === 'prepare' || plan.type === 'war')) return clamp(Math.max(cur + (plan.ex || 0), peak), 0, 100); // lower taxes ahead of the war
  return clamp(Math.max(cur, peak * clamp(mind.threat || 0, 0.25, 1)), 0, 100); // a war may come to us
}
/** Learn what wars cost: the peak exhaustion of each war, averaged over the last few. */
function learnExhaustion(k, mind) {
  const cur = k.warExhaustion || 0;
  if (mind.atWar) { // the peak, and how fast it climbs a month (war.js prices a month more of war with it)
    mind.exWar = Math.max(mind.exWar || 0, cur);
    if (mind.exLast != null) mind.exRate = (mind.exRate ?? 1) * 0.7 + Math.max(0, cur - mind.exLast) * 0.3;
    mind.exLast = cur; return;
  }
  mind.exLast = null;
  if (mind.exWar > 0) { mind.exPeak = mind.exPeak == null ? mind.exWar : mind.exPeak * 0.6 + mind.exWar * 0.4; mind.exWar = 0; }
}
/** Each province's tax band, judged monthly toward the best steady state under the stress test above. */
export function setTaxes(state, k, mind, L) {
  learnExhaustion(k, mind);
  const limit = mind.revoltLimit;
  const E = expectedExhaustion(state, k, mind), free = HAPPY.warExhaustionFree || 0;
  const dE = Math.max(0, Math.max(0, E - free) - Math.max(0, (k.warExhaustion || 0) - free)); // only weariness above the free line hurts
  const dHapE = dE * HAPPY.warExhaustion;
  // stressed stability target at the current bands: the game's own stability rule with exhaustion E and the stressed
  // average happiness; stability drifts toward it (a realm already below it climbs only half way over the horizon)
  const stab0 = stabilityTarget(state, k, { warExhaustion: E }) - dHapE * STAB.happiness;
  let S = k.stability > stab0 ? stab0 : (k.stability + stab0) / 2;
  const GT = L.GA + (L.H / 12) * L.A / Math.pow(1 + L.r, L.H); // growth: inside the horizon, plus the people still missing after it
  const rows = []; let popAll = 0;
  for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (p.controller !== k.id || !p.stats) continue;
    const cur = p.taxOverride ?? k.taxLevel;
    rows.push({ p, cur, best: cur }); popAll += p.pop || 0;
  }
  if (!rows.length) return 0;
  const hapOf = (r, b) => (r.base?.happy ?? r.p.happiness) + TAX_LEVELS[b].happy - TAX_LEVELS[r.cur].happy;
  const sShare = (r) => STAB.happiness * (r.p.pop || 0) / Math.max(1, popAll); // stability points per point of this province's happiness
  const stressP = (r, b, Sx) => { // chance of a rising within 24 months under stress at band b
    const h = hapOf(r, b) - dHapE;
    return revoltChance(r.p, unrestStep(state, r.p, k, r.p.unrest || 0, h, Sx) - (r.p.unrest || 0));
  };
  const eps = new Map(); const epsOf = (p) => (eps.has(p.id) ? eps.get(p.id) : (eps.set(p.id, elasticity(k, p)), eps.get(p.id)));
  const worthOf = (r, alt) => // crowns: tax take (at the price of gold) + growth (past the horizon) + stressed revolt risk
    (alt.yield - r.base.yield) * L.A * L.greed * Math.min(1, L.gp) + (alt.growth - r.base.growth) * r.base.yield * epsOf(r.p) * GT
    + (stressP(r, r.cur, S) - stressP(r, alt.band, S)) * L.revoltLoss(r.p);
  const at = (r, b) => (r.alt[b] || (r.alt[b] = { ...whatIf(state, k, r.p, () => { const o = r.p.taxOverride; r.p.taxOverride = b; return () => { r.p.taxOverride = o; }; }), band: b }));
  // 1) each province: the best band one step either way (several steps down when it is near revolt, now or under stress)
  for (const r of rows) {
    const { p, cur } = r;
    r.base = { ...whatIf(state, k, p), band: cur }; r.alt = { [cur]: r.base };
    const hot = revoltChance(p, r.base.unrestRate) > limit || stressP(r, cur, S) > limit;
    const steps = hot ? [...Array(cur).keys()].reverse() : [cur - 1, cur + 1];
    let bw = 0;
    for (const b of steps) {
      if (b < 0 || b >= TAX_LEVELS.length) continue;
      if (b > cur) { // a raise must leave the province content and the realm stable under stress
        if (hapOf(r, b) - dHapE < CONTENT + MARGIN_H) continue;
        if (S - (TAX_LEVELS[cur].happy - TAX_LEVELS[b].happy) * sShare(r) < STABLE + MARGIN_S) continue;
        if (revoltChance(p, at(r, b).unrestRate) > limit * 0.5) continue; // never squeeze a province toward revolt
      }
      const w = worthOf(r, at(r, b));
      if (w > bw + L.inc * 0.02) { bw = w; r.best = b; } // a change must be worth something (no monthly flip-flops)
    }
    S += (TAX_LEVELS[r.best].happy - TAX_LEVELS[cur].happy) * sShare(r);
  }
  // 2) the realm: below the stability line under stress, relieve the provinces that buy stability cheapest, as long as
  // relief can reach the line at all (if it cannot, only the end of the war helps; the bands stay as judged)
  const reach = S + rows.reduce((s, r) => s + (TAX_LEVELS[0].happy - TAX_LEVELS[r.best].happy) * sShare(r), 0);
  let guard = rows.length * TAX_LEVELS.length;
  while (S < STABLE + MARGIN_S && reach >= STABLE && guard-- > 0) {
    let pick = null, pc = Infinity;
    for (const r of rows) {
      if (r.best <= 0) continue;
      const gain = (TAX_LEVELS[r.best - 1].happy - TAX_LEVELS[r.best].happy) * sShare(r); if (gain <= 0) continue;
      const cost = Math.max(0, at(r, r.best).yield - at(r, r.best - 1).yield) / gain;
      if (cost < pc) { pc = cost; pick = r; }
    }
    if (!pick) break;
    S += (TAX_LEVELS[pick.best - 1].happy - TAX_LEVELS[pick.best].happy) * sShare(pick); pick.best--;
  }
  mind.taxStress = { E: Math.round(E), S: Math.round(S) };
  const levels = {}; let changed = 0;
  for (const r of rows) { levels[r.p.id] = r.best; if (r.best !== r.cur) changed++; }
  // realm default = the most common band; provinces that differ keep an override
  const count = {}; for (const pid in levels) count[levels[pid]] = (count[levels[pid]] || 0) + 1;
  const mode = +Object.entries(count).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  if (Number.isFinite(mode)) {
    if (k.taxLevel !== mode) decide(state, k, mind, 'treasury', `Set taxes to ${TAX_LEVELS[mode].name}.`, mode < k.taxLevel && dE > 0 ? `Easing the burden: we must expect war weariness of ${Math.round(E)}.` : 'The best yield the people will bear.', { quiet: true });
    k.taxLevel = mode;
    for (const pid in levels) { const p = state.provinces[pid]; p.taxOverride = levels[pid] === mode ? null : levels[pid]; }
  }
  return changed;
}

// ---------------------------------------------------------------- buildings
const CLASS_SHARE = { infantry: 0.5, ranged: 0.28, cavalry: 0.17 };
const unitPower = (u, k) => strength({ [u]: 1 }, k.mods);
const perUpkeep = (u, k) => unitPower(u, k) / Math.max(0.001, UNITS[u].upkeep?.gold || 0.01);
/** How much better u is than cur: half power per upkeep (gold), half power per soldier (manpower and army caps). */
const upgradeGain = (k, u, cur) => (cur ? 0.5 * (perUpkeep(u, k) / perUpkeep(cur, k) - 1) + 0.5 * (unitPower(u, k) / unitPower(cur, k) - 1) : 1);
/** Worth of a technology level that unlocks better units where the buildings already stand. */
function techUnlockWorth(state, k, L, t) {
  const lv = (k.techs[t] || 0) + 1, armyUp = Math.max((k.stats?.armyUpkeep?.gold || 0) * 30, L.inc * 0.15);
  let w = 0;
  for (const u in UNITS) {
    const d = UNITS[u]; if (d.req?.t?.[t] !== lv || !CLASS_SHARE[d.cls]) continue;
    const gain = upgradeGain(k, u, bestTrained(state, k, d.cls)); if (gain <= 0) continue;
    const built = k.provinces.some((pid) => Object.entries(d.req.b || {}).every(([bb, l]) => (state.provinces[pid].buildings[bb] || 0) >= l));
    w += armyUp * CLASS_SHARE[d.cls] * Math.min(gain, 1) * L.A * 0.5 * (built ? 1 : 0.5);
  }
  return w;
}
/** Best unit of a class the realm can train anywhere now (by power per upkeep). */
function bestTrained(state, k, cls) {
  let best = null;
  for (const u in UNITS) {
    const d = UNITS[u]; if (d.cls !== cls || !d.req?.b) continue;
    if (Object.entries(d.req.t || {}).some(([t, l]) => (k.techs[t] || 0) < l)) continue;
    if (!k.provinces.some((pid) => Object.entries(d.req.b).every(([bb, l]) => (state.provinces[pid].buildings[bb] || 0) >= l))) continue;
    if (!best || perUpkeep(u, k) > perUpkeep(best, k)) best = u;
  }
  return best;
}
/**
 * A training building's next level may unlock a better unit (pikemen, men-at-arms, crossbowmen, knights): the same army
 * upkeep then buys more power. Worth: the class's share of army upkeep x the gain in power per upkeep, over the horizon.
 * Only the realm's best-equipped seat of that building counts (one place to train them is enough); a missing technology
 * halves it (the research follows).
 */
function unlockWorth(state, k, mind, L, p, b) {
  const next = (p.buildings[b] || 0) + 1;
  if (k.provinces.some((pid) => pid !== p.id && (state.provinces[pid].buildings[b] || 0) >= next)) return 0;
  const armyUp = Math.max((k.stats?.armyUpkeep?.gold || 0) * 30, L.inc * 0.15);
  let w = 0;
  for (const u in UNITS) {
    const d = UNITS[u]; if (d.req?.b?.[b] !== next || !CLASS_SHARE[d.cls]) continue;
    const cur = bestTrained(state, k, d.cls);
    const gain = upgradeGain(k, u, cur);
    if (gain <= 0) continue;
    const techOk = Object.entries(d.req.t || {}).every(([t, l]) => (k.techs[t] || 0) >= l);
    w += armyUp * CLASS_SHARE[d.cls] * Math.min(gain, 1) * L.A * 0.5 * (techOk ? 1 : 0.5);
  }
  return w;
}
const RESEARCH_B = { university: 'civil', academy: 'military' };
const FREE_GARRISON = 300; // "Each level keeps 300 free garrison troops" (buildings.js text, freegarrison.js)
function buildingWorth(state, k, mind, p, b, L) {
  const base = mind._base?.[p.id] || (mind._base[p.id] = whatIf(state, k, p));
  const alt = whatIf(state, k, p, () => { const o = p.buildings[b] || 0; p.buildings[b] = o + 1; return () => { if (o) p.buildings[b] = o; else delete p.buildings[b]; }; });
  let w = stateWorth(state, k, p, base, alt, L);
  const d = BUILDINGS[b];
  if (RESEARCH_B[b]) { const tr = RESEARCH_B[b]; const per = (b === 'academy' ? 2.25 : 1.5) * (p.id === k.capital ? 1 : 0.5); w += per * 30 * L.A * (mind.ptValue?.[tr] || 0); }
  if (d.train || b === 'fortress') {
    const solM = (UNITS.spearman?.upkeep?.gold || 0.01) * 30 * ECON.garrisonUpkeepMult;
    if (d.train && (p.buildings[b] || 0) < 10) w += FREE_GARRISON * solM * L.A * (mind.threat > 0.3 ? 1 : 0.4);
    if (d.train && mind.armyGap > 0 && p.id === k.capital) w += Math.min(mind.armyGap, 100) * 8 * 0.5;
    if (d.train) w += unlockWorth(state, k, mind, L, p, b);
  }
  if (b === 'fortress') w += provinceYield(state, k, p) * L.A * 0.03 * Math.min(2, mind.threat || 0) * (isCapital(state, p) ? 2 : 1);
  if (b === 'warehouse') {
    for (const g of ['food', 'wood', 'stone', 'iron']) if ((k.res[g] || 0) >= k.storage * 0.85) w += Math.min(d.storage || 0, Math.max(0, (k.stats?.prod?.[g] || 0) * 30)) * realmPrice(k, g) * 0.3 * 12;
  }
  if (b === 'palace') { const ox = overextension(state, k); w += (ox > 0 ? L.inc * 3 : L.inc * 0.3) + (mind.armyAtCap ? L.inc * 2 : 0); }
  if (b === 'embassy') w += L.inc * (mind.wantsFriends ? 1.5 : 0.3);
  if (b === 'spy_guild') w += (mind.spyWant > (mind.spyCap || 0) ? L.inc * 1 : 0);
  if (b === 'harbor' && mind.overseas) w += L.inc * 2;
  if (b === 'siege_workshop' && (mind.plan?.type === 'prepare' || mind.plan?.type === 'conquest')) w += L.inc * 1;
  return w;
}
function buildingOptions(state, k, mind, L) {
  const out = [];
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    if (isAutonomous(k, p) || p.controller !== k.id || p.queue.length >= 2) continue;
    for (const b of BUILDING_IDS) {
      const c = canBuild(state, k, p, b);
      if (!c.ok) continue;
      const cost = matWorth(k, c.cost) + (c.buy?.gold || 0);
      const upW = (c.cost.gold || 0) * ECON.maintenance * L.A; // upkeep: 2% of the gold price a month, for the horizon
      const w = buildingWorth(state, k, mind, p, b, L) - upW;
      if (w <= 0) continue;
      out.push({ id: 'build', label: `Build ${BUILDINGS[b].name} ${c.level} in ${p.name}`, worth: w, cost, gold: (c.cost.gold || 0) + (c.buy?.gold || 0), quiet: w < cost * 2,
        act: () => queueBuilding(state, k, p, b, { steward: true }) });
    }
  }
  return out;
}

// ---------------------------------------------------------------- research: the game's own modifiers, what if
function realmTotals(state, k) {
  let y = 0; for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.stats) y += provinceYield(state, k, p); }
  let pw = 0; for (const id in state.armies) { const a = state.armies[id]; if (a.owner === k.id) pw += strength(a.units, k.mods); }
  for (const pid of k.provinces) pw += strength(state.provinces[pid].garrison, k.mods) * 0.5;
  return { y, pw };
}
function techWorth(state, k, mind, t, L) {
  const before = realmTotals(state, k), hf0 = mind._hf || (mind._hf = homeFront(state, k));
  const mods0 = k.mods, lv = k.techs[t] || 0, stats = new Map();
  k.techs[t] = lv + 1; k.mods = computeMods(state, k);
  let after, hf1;
  try {
    for (const pid of k.provinces) { const p = state.provinces[pid]; stats.set(pid, p.stats); }
    for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.stats) p.stats = undefined; }
    // provinceEconomy needs the stats object only as a cache: recompute with the new modifiers
    for (const pid of k.provinces) { const p = state.provinces[pid]; const s = stats.get(pid); if (s) p.stats = whatIf(state, k, p).e; }
    after = realmTotals(state, k); hf1 = homeFront(state, k);
  } finally {
    for (const pid of k.provinces) state.provinces[pid].stats = stats.get(pid);
    k.techs[t] = lv; if (lv === 0) delete k.techs[t]; k.mods = mods0;
  }
  const armyUp = (k.stats?.armyUpkeep?.gold || 0) * 30;
  let w = (after.y - before.y) * L.A * L.greed;
  if (before.pw > 1) w += (after.pw - before.pw) / before.pw * Math.max(armyUp, L.inc * 0.15) * L.A; // power is worth what it would cost to raise
  w += (hf0.lostYield - hf1.lostYield) * L.A;
  if (TECHS[t].gp || t === 'gunpowder') w += L.inc * 6; // a new arm: cannon and handguns
  w += techUnlockWorth(state, k, L, t); // better units (pikemen, men-at-arms, crossbowmen, knights)
  if (TECHS[t].per?.storage) for (const g of ['food', 'wood', 'stone', 'iron']) if ((k.res[g] || 0) >= k.storage * 0.85) w += L.inc * 0.5;
  if (TECHS[t].per?.colonies || TECHS[t].per?.vassals) w += L.inc * (mind.pers.aggression > 1 ? 1 : 0.5);
  if (TECHS[t].per?.tribute || TECHS[t].per?.peaceTerms) w += L.inc * (mind.plan?.type === 'conquest' ? 1 : 0.3);
  return w;
}
function researchOptions(state, k, mind, L) {
  const out = [], rates = researchRates(state, k);
  mind.ptValue = mind.ptValue || { civil: 0, military: 0 };
  for (const track of ['civil', 'military']) {
    if (k.research[track]) continue;
    let best = null;
    for (const t of TECH_IDS) {
      const d = TECHS[t]; if (d.track !== track) continue;
      const c = canResearch(state, k, t); if (!c.ok) continue;
      // Gunpowder takes decades by itself: a realm that qualifies starts it (rule kept from 1.4.3)
      const w = t === 'gunpowder' ? L.inc * 50 : techWorth(state, k, mind, t, L);
      const months = c.pts / Math.max(0.3, rates[track]) / 30;
      const perMonth = w / Math.max(1, months);
      if (t === 'gunpowder') { best = { t, c, w, perMonth: Infinity, months, rule: true }; break; } // the rule: qualified -> start it
      if (!best || perMonth > best.perMonth) best = { t, c, w, perMonth, months };
    }
    if (!best || best.w <= 0) continue;
    mind.ptValue[track] = best.w / Math.max(1, best.c.pts);
    const cost = matWorth(k, best.c.cost);
    out.push({ id: 'research', label: `Research ${TECHS[best.t].name} ${best.c.level}`, worth: best.w, cost, gold: best.c.cost.gold || 0, quiet: true, priority: !!best.rule, act: () => startResearch(state, k, best.t) });
  }
  return out;
}

// ---------------------------------------------------------------- army and fleet
const perSoldierMonth = (state, k) => { const s = (k.stats?.soldiers || 0) + (k.stats?.garrison || 0) * 0.5; return s > 50 ? (k.stats?.armyUpkeep?.gold || 0) * 30 / s : (UNITS.spearman?.upkeep?.gold || 0.01) * 30; };
const powerPerSoldier = (state, k) => { const s = (k.stats?.soldiers || 0) + (k.stats?.garrison || 0) * 0.5; return s > 50 ? militaryPower(state, k.id) / s : 1; };
const recruiting = (state, k) => { let n = 0; for (const pid of k.provinces) for (const q of state.provinces[pid].recruitQueue) n += q.count; return n; };
function bestUnit(state, k, p, cls) {
  const order0 = { infantry: ['man_at_arms', 'swordsman', 'pikeman', 'spearman', 'militia'], ranged: ['handgunner', 'crossbowman', 'archer'], cavalry: ['knight', 'pistoleer', 'light_cavalry'], siege: ['cannon', 'trebuchet', 'catapult', 'ram'] }[cls];
  // the best value first: half power per upkeep, half power per soldier (siege keeps its order)
  const order = cls === 'siege' ? order0 : order0.filter((u) => UNITS[u]).map((u) => ({ u, v: 0.5 * perUpkeep(u, k) / perUpkeep(order0[order0.length - 1], k) + 0.5 * unitPower(u, k) / unitPower(order0[order0.length - 1], k) })).sort((a, b) => b.v - a.v).map((x) => x.u);
  for (const u of order) {
    if (!UNITS[u]) continue;
    if (isNobleUnit(u) && recruitPool(p, u) < 40) continue;
    const c = canRecruit(state, k, p, u, 1);
    if (c.ok || (c.reason && c.reason.startsWith('Not enough resources'))) return u;
  }
  return null;
}
/** Raise up to `men` soldiers across the training provinces within `goldCap`. Returns { made, gold }. */
const CLASS_OF = { man_at_arms: 'infantry', swordsman: 'infantry', pikeman: 'infantry', spearman: 'infantry', militia: 'infantry', handgunner: 'ranged', crossbowman: 'ranged', archer: 'ranged', knight: 'cavalry', pistoleer: 'cavalry', light_cavalry: 'cavalry', cannon: 'siege', trebuchet: 'siege', catapult: 'siege', ram: 'siege' };
const unitClass = (t) => CLASS_OF[t] || 'other';
function recruitToward(state, k, mind, men, goldCap, rng) {
  const provs = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.controller === k.id && lvl(p, 'barracks') > 0).sort((a, b) => lvl(b, 'barracks') - lvl(a, 'barracks') || a.id - b.id);
  const war = mind.plan?.type === 'prepare' || mind.plan?.type === 'conquest' || mind.atWar;
  const target = { infantry: 0.5, ranged: 0.28, cavalry: 0.17, siege: war ? 0.05 : 0 };
  // recruit toward the gap between the army as it stands and the target mix (not the mix itself each month)
  const have = { infantry: 0, ranged: 0, cavalry: 0, siege: 0 }; let tot = 0;
  for (const a of armiesOf(state, k.id)) for (const t in a.units) { const c = unitClass(t); if (c in have) { have[c] += a.units[t]; tot += a.units[t]; } }
  const after = tot + men, mix = {}; let gapSum = 0;
  for (const c in target) { mix[c] = Math.max(0, target[c] * after - have[c]); gapSum += mix[c]; }
  for (const c in mix) mix[c] = gapSum > 0 ? mix[c] / gapSum : target[c];
  let made = 0, gold = 0;
  for (const p of provs) {
    for (const cls in mix) {
      if (!mix[cls]) continue;
      const u = bestUnit(state, k, p, cls); if (!u) continue;
      const cap = trainingCapacity(p, trainBuildingOf(u));
      const inQ = p.recruitQueue.filter((q) => trainBuildingOf(q.type) === trainBuildingOf(u)).reduce((s, q) => s + q.count, 0);
      const from = [p.id, ...k.provinces.filter((id) => id !== p.id && state.provinces[id].controller === k.id).sort((a, b) => recruitPool(state.provinces[b], u) - recruitPool(state.provinces[a], u) || a - b).slice(0, 3)];
      const unitGold = (UNITS[u].cost.gold || 0) * (1 + (k.mods.recruitCost || 0)) * (k.priceLevel || 1);
      let n = Math.floor(Math.min(cap - inQ, men * mix[cls] / Math.max(1, UNITS[u].pop), drawPool(state, k, p, u, from) / Math.max(1, UNITS[u].pop), (goldCap - gold) / Math.max(0.01, unitGold)));
      // short of wood or iron for them: buy the rest on the world market, as a player would (raiders and all)
      if (n > 5 && rng) {
        const c = UNITS[u].cost || {};
        for (const g of ['wood', 'iron', 'stone', 'food']) {
          const miss = Math.ceil((c[g] || 0) * n - (k.res[g] || 0)); if (miss <= 0) continue;
          const q = quote(state, k, g, miss);
          if (q.gold <= goldCap - gold - n * unitGold) { const r = trade(state, k, g, miss, rng); if (r.ok) { gold += r.gold; aiUse(state, k, 'market_buy'); } }
        }
      }
      while (n > 5 && !canRecruit(state, k, p, u, n, from).ok) n = Math.floor(n / 2);
      if (n > 5 && recruit(state, k, p, u, n, 'army', from).ok) { made += n; gold += n * unitGold; aiUse(state, k, 'recruit'); }
    }
    if (made >= men) break;
  }
  return { made, gold };
}
/** Men the realm can really raise in `months`: army caps, the recruit pools of its provinces, and the gold (the
 *  treasury plus the income left over after buildings and the army it keeps). */
export function raisableMen(state, k, L, months = 12) {
  const caps = armyCaps(state, k);
  const capRoom = Math.max(0, caps.size * caps.count - (k.stats?.soldiers || 0));
  let pool = 0; for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.controller === k.id) pool += recruitPool(p, 'spearman'); }
  const spm = Math.max(0.001, perSoldierMonth(state, k));
  const armyUpM = (k.stats?.armyUpkeep?.gold || 0) * 30;
  const left = Math.max(0, L.inc * 0.95 - (k.stats?.maintenance || 0) * 30 - armyUpM);
  const unitGold = (UNITS.spearman?.cost?.gold || 9) * (k.priceLevel || 1);
  const goldMen = (Math.max(0, k.res.gold) + left * months) / (unitGold + spm * months * 0.5);
  return Math.max(0, Math.min(capRoom, pool * 0.8, goldMen));
}
/** Soldiers the realm can keep without sliding into debt: upkeep within income less building upkeep (debt rule). */
export function affordableSoldiers(state, k, L) {
  const free = L.inc * 0.95 - (k.stats?.maintenance || 0) * 30 - (k.mind?.committed || 0);
  return Math.max(0, free / Math.max(0.001, perSoldierMonth(state, k)));
}
function armyOptions(state, k, mind, L, rng) {
  const out = [];
  // the army target is field strength (Strategy): garrisons defend walls but do not march
  const pw = fieldPower(state, k.id), pps = fieldPerSoldier(state, k);
  mind.soldierMonth = perSoldierMonth(state, k); mind.soldierWorth = mind.soldierMonth * 12 * 1.2;
  const queued = recruiting(state, k) * pps;
  const target = mind.armyTarget || 0;
  const gap = target - pw - queued;
  mind.armyGap = Math.max(0, gap / Math.max(0.1, pps));
  const caps = armyCaps(state, k); mind.armyAtCap = (k.stats?.soldiers || 0) >= caps.size * caps.count * 0.9;
  if (gap > pw * 0.03 && k.res.gold > 0) {
    const men = Math.ceil(gap / Math.max(0.1, pps));
    // a month's recruiting: what the treasury can pay now (the rest follows next month)
    const gold = Math.max(100, Math.min(men * 9 * (k.priceLevel || 1), k.res.gold * 0.6));
    out.push({ id: 'recruit', label: `Raise ${men} soldiers`, worth: gold * Math.max(1.2, (mind.armyWorth || 0) / Math.max(1, men * 9 * (k.priceLevel || 1))), cost: gold, gold, quiet: true, // the target was chosen as worth its price: each crown toward it is priority: mind.atWar || mind.plan?.type === 'prepare',
      act: (cap) => { const r = recruitToward(state, k, mind, men, Math.max(200, cap), rng); return { ok: r.made > 0, spent: r.gold }; } });
  }
  // in debt with upkeep above income: troops desert anyway and the debt costs stability; send men home (garrisons
  // beyond what a hot province needs too) until the upkeep fits 80% of income
  const armyUpM = (k.stats?.armyUpkeep?.gold || 0) * 30;
  if (k.res.gold < 0 && L.inc < L.up && armyUpM > 0) {
    out.push({ id: 'cut_army', label: 'Send soldiers home to pay the debts', worth: 1e9, cost: 0, gold: 0, quiet: false, lever: true, priority: true, act: () => {
      const share = clamp(1 - Math.max(0, L.inc * 0.8 - (L.up - armyUpM)) / armyUpM, 0, 1);
      if (share <= 0.05) return { ok: false };
      const hot = new Set(mind.hot || []);
      for (const pid of k.provinces) {
        const p = state.provinces[pid]; if (p.siege || p.controller !== k.id) continue;
        const keep = hot.has(pid) ? p.pop * REVOLT.garrisonShare * 1.1 : 0;
        const tot = unitCount(p.garrison); if (tot <= keep + 10) continue;
        const take = {}; let left = Math.min(tot - keep, tot * share);
        for (const t in p.garrison) { const n = Math.min(p.garrison[t] || 0, Math.floor(left)); if (n > 0) { take[t] = n; left -= n; } }
        if (!Object.keys(take).length) continue;
        const r = fromGarrison(state, k, p, take); if (r.ok) dismissUnits(state, r.army, take);
      }
      for (const a of armiesOf(state, k.id)) {
        if (a.path.length || a.siegeOf != null || a.embarked != null || state.provinces[a.loc].owner !== k.id) continue;
        const cut = {}; for (const t in a.units) if (t !== 'bodyguard' && a.units[t]) cut[t] = Math.ceil(a.units[t] * share);
        if (unitCount(cut) > 0) dismissUnits(state, a, cut);
      }
      aiUse(state, k, 'army_disband');
      return { ok: true };
    } });
  }
  // disband when the army is far above what the realm needs and gold is dear
  if (!mind.atWar && pw > target * 1.35 && L.gp > 1.15) {
    out.push({ id: 'disband', label: 'Send levies home', worth: 1e9, cost: 0, gold: 0, quiet: false, lever: true, act: () => {
      const idle = armiesOf(state, k.id).filter((a) => !a.path.length && a.siegeOf == null && a.warband == null && a.embarked == null && state.provinces[a.loc].owner === k.id).sort((a, b) => unitCount(b.units) - unitCount(a.units) || a.id - b.id);
      for (const a of idle) { const cut = {}; for (const t of ['militia', 'spearman', 'archer']) if (a.units[t]) cut[t] = Math.ceil(a.units[t] / 2); if (unitCount(cut) > 0 && dismissUnits(state, a, cut).ok) { aiUse(state, k, 'army_disband'); return { ok: true }; } }
      return { ok: false };
    } });
  }
  // fleet: carry the main army over the sea when there is overseas work, match enemy fleets at war
  for (const t of ['heavy', 'medium', 'light']) {
    const yard = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.coastal && p.controller === k.id && lvl(p, 'harbor') >= SHIPS[t].harbor).sort((a, b) => lvl(b, 'harbor') - lvl(a, 'harbor') || a.id - b.id)[0];
    if (!yard) continue;
    const fleets = fleetsOf(state, k.id);
    let queuedCap = 0; for (const pid of k.provinces) for (const q of state.provinces[pid].shipQueue || []) queuedCap += q.count * SHIPS[q.type].carry;
    const cap = fleets.reduce((a, f) => a + capacity(f), 0) + queuedCap, fp = fleets.reduce((a, f) => a + fleetPower(state, f, null), 0);
    const mainArmy = Math.max(0, ...armiesOf(state, k.id).map((a) => unitCount(a.units)));
    const wantCap = mind.overseas ? Math.min(6000, Math.max(1500, mainArmy)) : 0;
    let enemy = 0; for (const id in state.fleets || {}) { const f = state.fleets[id]; if (f.owner !== k.id && isAtWar(state, k.id, f.owner)) enemy += fleetPower(state, f, null); }
    let n = Math.max(0, Math.min(4, Math.ceil(Math.max((wantCap - cap) / SHIPS[t].carry, (enemy * 1.2 - fp) / Math.max(1, SHIPS[t].att)))));
    while (n > 0 && !canBuildShips(state, k, yard, t, n).ok) n--;
    if (n <= 0) continue;
    const c = canBuildShips(state, k, yard, t, n);
    const cost = matWorth(k, c.cost || SHIPS[t].cost);
    const w = (mind.overseas ? mind.overseasWorth || L.inc * 4 : 0) + (enemy > fp ? L.inc * 3 : 0) - SHIPS[t].upkeep * n * 30 * L.A * 0.5;
    if (w > 0) out.push({ id: 'ships', label: `Lay down ${n} ${SHIPS[t].name}${n > 1 ? 's' : ''} at ${yard.name}`, worth: w, cost, gold: c.cost?.gold || 0, act: () => buildShips(state, k, yard, t, n) });
    break;
  }
  return out;
}

// ---------------------------------------------------------------- the rest of the steward's levers
/** Median yield of the realm's provinces other than the capital (the capital's when it has no other). */
function typicalYield(state, k) {
  const ys = k.provinces.filter((pid) => pid !== k.capital).map((pid) => provinceYield(state, k, state.provinces[pid])).sort((a, b) => a - b);
  return ys.length ? ys[ys.length >> 1] : provinceYield(state, k, state.provinces[k.capital]) * 0.3;
}
function landOptions(state, k, mind, L) {
  const out = [];
  if (mind.atWar) return out;
  const ox = overextension(state, k);
  for (const p of state.provinces) {
    if (p.owner !== null || !p.neighbors.some((n) => state.provinces[n.id].owner === k.id)) continue;
    if (p.type === 'independent') {
      const c = canAnnex(state, k, p); if (!c.ok) continue;
      const w = (p.stats ? provinceYield(state, k, p) : (p.pop || 1000) * 0.02) * L.A * 0.7 * (1 + gloryOf(mind.pers, L.knobs)) - (ox > 0 ? L.inc * 2 : 0);
      out.push({ id: 'annex', label: `Annex the free city of ${p.name}`, worth: w, cost: matWorth(k, c.cost), gold: c.cost?.gold || 0, act: () => annex(state, k, p) });
    } else if (p.type === 'wild') {
      const c = canColonize(state, k, p); if (!c.ok) continue;
      // a colony grows into a province like ours: half of our typical province's yield over the horizon
      const w = typicalYield(state, k) * L.A * 0.5 * (1 + gloryOf(mind.pers, L.knobs)) - (ox > 0 ? L.inc * 2 : 0);
      out.push({ id: 'colonize', label: `Colonise ${p.name}`, worth: w, cost: matWorth(k, c.cost), gold: c.cost?.gold || 0, act: () => colonize(state, k, p) });
    }
  }
  return out.sort((a, b) => b.worth - a.worth).slice(0, 2);
}
function crownAndFundOptions(state, k, mind, L) {
  const out = [];
  // crown lands: take a province under the crown when its yield gain beats the price
  for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (!canTakeCrown(state, k, p).ok) continue;
    const base = whatIf(state, k, p);
    const alt = whatIf(state, k, p, () => { const d = p.direct, b = p.baron; p.direct = true; p.baron = null; return () => { p.direct = d; p.baron = b; }; });
    const price = crownPrice(state, k, p);
    const w = stateWorth(state, k, p, base, alt, L) - (p.baron ? L.inc * 0.5 : 0); // a house loses its barony: grievance
    if (w > 0) out.push({ id: 'crown', label: `Take ${p.name} under the crown`, worth: w, cost: matWorth(k, price), gold: price.gold || 0, act: () => { const r = takeCrown(state, k, p); if (r.ok) aiUse(state, k, 'crown_take'); return r; } });
  }
  // province funds (investment slider): pay in only while the fund's next building is worth its gold
  if ((state.day + k.id) % 90 < 31) for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (!isAutonomous(k, p) || p.investSetByPlayer) continue;
    const inc = provinceGoldMonth(p); if (inc <= 0) continue;
    let best = 0;
    for (const b of ['market', 'farm', 'houses', 'town_hall', 'temple']) {
      if ((p.buildings[b] || 0) >= BUILDINGS[b].max) continue;
      const c = canBuild(state, k, p, b); const cost = c.cost ? matWorth(k, c.cost) : 0; if (!cost) continue;
      const w = buildingWorth(state, k, mind, p, b, L) - (c.cost.gold || 0) * ECON.maintenance * L.A;
      best = Math.max(best, w / cost);
    }
    const want = best >= L.gp * L.knobs.keepHurdle ? ((p.purse || 0) > inc * 2 ? 0 : best > 2 * L.gp ? INVEST_MAX * 0.75 : 0.5) : 0.1;
    if (Math.abs(investOf(p) - want) > 0.01) setInvest(state, k, p, want);
  }
  return out;
}
function realmLevers(state, k, mind, L) {
  const out = [];
  // festival: +happiness for a year, priced by the Rule Model (growth, revolt risk, output under 50)
  if (!festivalActive(state, k)) {
    const c = canHoldFestival(state, k);
    if (c.ok) {
      let w = 0; const sample = k.provinces.slice(0, 12);
      for (const pid of sample) { const p = state.provinces[pid]; if (!p.stats) continue; const a = whatIf(state, k, p); const b = whatIf(state, k, p, () => { const o = k.mods.happiness || 0; k.mods.happiness = o + 10; return () => { k.mods.happiness = o; }; }); w += stateWorth(state, k, p, a, b, L); }
      w = w * (k.provinces.length / Math.max(1, sample.length)) * (12 / L.H) * 1.5; // a year of it, not the whole horizon
      out.push({ id: 'festival', label: 'Proclaim a year of festivals', worth: w, cost: c.cost, gold: c.cost, act: () => { const r = holdFestival(state, k); if (r.ok) aiUse(state, k, 'festival'); return r; } });
    }
  }
  // 1.4.6.3: famine is the worst blow to happiness (up to -20 stability and the Famine malus in every province): when
  // the granary will run dry within 45 days, buy the shortfall for the next 60 days on the world market before anything
  // else (the realm's workers also shift to the fields: foodTarget below)
  {
    const need = (k.stats?.foodUse || 0) + (k.stats?.armyUpkeep?.food || 0), prod = k.stats?.prod?.food || 0;
    const deficit = need - prod, stock = k.res.food || 0;
    if (deficit > 0 && (k.foodShortageDays > 0 || stock < deficit * 45)) {
      const qty = Math.round(Math.min(deficit * 60 - stock, Math.max(0, transportCap(state, k) - (k.marketTrades?.buy || 0) - (k.marketTrades?.sell || 0)), (k.storage || 0) - stock, (state.market?.goods?.food?.stock || 0) * 0.5));
      if (qty > 0) {
        const q = quote(state, k, 'food', qty);
        out.push({ id: 'food', label: `Buy ${qty} food against famine`, worth: L.inc * 6 + q.gold, cost: q.gold, gold: q.gold, priority: true, quiet: true,
          act: () => { const r = trade(state, k, 'food', qty, rngOf(state, k)); if (r.ok) aiUse(state, k, 'market_buy'); return { ...r, spent: r.gold }; } });
      }
    }
  }
  // hurry the capital's works when gold is cheap
  if (L.gp < 1) for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (isAutonomous(k, p) || !p.queue.length || p.queue[0].left <= 3) continue;
    const c = hurryCost(state, k, p); if (!(c > 0) || k.res.gold < c) continue;
    const q = p.queue[0]; const w = matWorth(k, q.cost) * (q.left / 30) * 0.05 * L.A / 12;
    out.push({ id: 'hurry', label: `Hurry the works in ${p.name}`, worth: w, cost: c, gold: c, quiet: true, act: () => { const r = hurryConstruction(state, k, p); if (r.ok) aiUse(state, k, 'hurry_build'); return r; } });
  }
  // accept the largest foreign culture of the realm (removes its foreign-culture penalty: what if)
  if ((k.acceptedCultures || []).length < acceptedSlots(state, k)) {
    const pop = {}; for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.culture && !isAccepted(k, p.culture)) pop[p.culture] = (pop[p.culture] || 0) + p.pop; }
    const top = Object.entries(pop).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
    if (top && canAcceptCulture(state, k, top[0]).ok) {
      let w = 0;
      for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.culture !== top[0] || !p.stats) continue; const a = whatIf(state, k, p); const b = whatIf(state, k, p, () => { const l = k.acceptedCultures || (k.acceptedCultures = []); l.push(top[0]); return () => { l.pop(); }; }); w += stateWorth(state, k, p, a, b, L); }
      w -= L.inc * 1; // one more admin point
      if (w > 0) out.push({ id: 'culture', label: `Accept the ${CULTURES[top[0]]?.name || top[0]} culture`, worth: w, cost: 0, gold: 0, lever: true, act: () => { const r = acceptCulture(state, k, top[0]); if (r.ok) aiUse(state, k, 'culture_accepted'); return r; } });
    }
  }
  // government: compare the yield and power of the new form's modifiers (what if), minus the year of reform
  if (k.stability > 55 && (state.day + k.id * 13) % 365 < 31) {
    for (const g of Object.keys(GOVERNMENTS)) {
      if (g === k.government || GOVERNMENTS[g].tribesOnly || !canChangeGovernment(state, k, g).ok) continue;
      const mods0 = k.mods, g0 = k.government; let y0 = 0, y1 = 0;
      for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.stats) y0 += provinceYield(state, k, p); }
      k.government = g; k.mods = computeMods(state, k);
      try { for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.stats) y1 += whatIf(state, k, p).yield; } } finally { k.government = g0; k.mods = mods0; }
      const w = (y1 - y0) * L.A - L.inc * 6; // a year of reform unrest (-15 stability)
      if (w > L.inc * 3) { const c = canChangeGovernment(state, k, g); out.push({ id: 'government', label: `Reform into a ${GOVERNMENTS[g].name}`, worth: w, cost: matWorth(k, c.cost), gold: c.cost?.gold || 0, act: () => { const r = changeGovernment(state, k, g); if (r.ok) aiUse(state, k, 'government_change'); return r; } }); }
    }
  }
  return out;
}

// ---------------------------------------------------------------- the month's spending
/**
 * Monthly: set taxes and funds, list every option with its worth, take the best worth per crown until keeping the
 * gold is worth more. Returns the marginal worth per crown of the last thing bought (rho, the realm's opportunity cost).
 */
export function exchequer(state, k, mind, knobs, rng) {
  const L = ledger(state, k, mind, knobs);
  mind.goldPrice = Math.round(L.gp * 100) / 100; mind.horizon = L.H; mind._base = {}; mind._hf = null;
  setTaxes(state, k, mind, L);
  const opts = [
    ...armyOptions(state, k, mind, L, rng), ...buildingOptions(state, k, mind, L), ...researchOptions(state, k, mind, L),
    ...landOptions(state, k, mind, L), ...crownAndFundOptions(state, k, mind, L), ...realmLevers(state, k, mind, L),
    ...diplomacyOptions(state, k, mind, L, rng), ...courtOptions(state, k, mind, L, rng),
  ];
  for (const o of opts) o.ratio = o.cost > 0 ? o.worth / o.cost : (o.worth > 0 ? Infinity : -Infinity);
  opts.sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || b.ratio - a.ratio || b.worth - a.worth || (a.label < b.label ? -1 : 1));
  const floor = (k.upkeepDue || 0) + L.up * 0.25; // this month's bills come first (the debt rule)
  const hurdle = L.gp * knobs.keepHurdle;
  let spent = 0, taken = 0, blocked = null;
  const counts = {};
  for (const o of opts) {
    if (taken >= 12) break;
    if (!o.priority && o.ratio < hurdle) break;
    if ((counts[o.id] || 0) >= (o.id === 'build' ? 3 : 2)) continue;
    const free = k.res.gold - floor;
    if (o.gold > 0 && o.gold > free) { if (!blocked && Number.isFinite(o.ratio) && o.id !== 'recruit') blocked = o; continue; } // the war's own recruits do not make its gold dear
    const r = o.act(Math.max(0, free));
    if (!r?.ok) continue;
    counts[o.id] = (counts[o.id] || 0) + 1; taken++;
    spent += r.spent ?? o.gold ?? 0;
    decide(state, k, mind, o.area || 'steward', o.label + '.', `Worth ${Math.round(o.worth)} crowns for ${Math.round(o.cost)}.`, { worth: o.worth, quiet: o.quiet ?? true });
  }
  // rho: the worth per crown of the best thing the treasury could not pay for (1 when gold is not what holds it back)
  mind.rho = Math.round(clamp(blocked ? blocked.ratio / Math.max(0.5, L.gp) : 1, 1, 3) * 100) / 100;
  mind.rhoGold = blocked ? Math.round(blocked.gold) : 0; // how many crowns that worth applies to (past it, a crown buys about a crown)
  mind.lastSpend = Math.round(spent);
  mind._base = null; mind._hf = null;
  // the worker plan: recruits need idle hands; the famine premium raises the realm's food target
  const days = ((k.stats?.foodUse || 0) + (k.stats?.armyUpkeep?.food || 0)) > 0 ? (k.res.food || 0) / ((k.stats.foodUse || 0) + (k.stats.armyUpkeep?.food || 0)) : 90;
  mind.work = { idle: mind.armyGap > 200 ? 0.14 : mind.atWar ? 0.12 : 0.06 };
  mind.foodTarget = days < 60 ? 1 + 0.05 * knobs.faminePremium + 0.05 : null; // null: the realm's normal plan
  return spent;
}
export { matWorth, affordableSoldiers as soldiersAffordable, perSoldierMonth, powerPerSoldier };
void hasRes; void TAX_LEVELS;
