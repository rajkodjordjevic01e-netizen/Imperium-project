// 1.4.6 Reckoner: Strategy (design section 6.1 and 6.3) and the Home Front guard (section 7).
// Yearly (and at a shock) the realm prices its plans: develop (worth 0, the baseline), conquer a neighbour (now, or
// after raising the army it can afford), contain a dominant power with a coalition, break free from an overlord.
// A war is worth   p x gains - (1 - p) x losses - costs   with p = 1 / (1 + R^-3) from the blocs, gains the richest
// provinces the odds can take, and costs the campaign's upkeep, casualties, the exhaustion's toll on the home provinces
// (the Rule Model), the casus belli's honour, threat and legitimacy, and broken treaties, all times the realm's
// marginal return on gold (rho). A plan is declared only when it is worth more than zero, the odds clear the ruler's
// minimum, and the Home Front guard holds. Rajko's rule sits above the sums: sworn friends and old friends without a
// grievance are never targets (memory.js mayTurnOn).
import { ECON } from '../data/balance.js';
import { CB, CB_RULES, HONOR, COALITION, VASSAL_TYPES, VASSALS } from '../data/diplo.js';
import { UNITS } from '../data/units.js';
import { clamp, DAYS_PER_YEAR } from '../core/util.js';
import { canDeclareWar, declareWar, warsOf, isAtWar, callToArms } from '../diplomacy/wars.js';
import { isGreatPower } from '../diplomacy/standing.js';
import { opinion } from '../diplomacy/relations.js';
import { bestCasusBelli, casusBelli } from '../diplomacy/casusbelli.js';
import { alliesOf, coalitionAgainst, overlordOf, findTreaty, coalitionsOf } from '../diplomacy/treaties.js';
import { areRivals, rivalOf } from '../diplomacy/rivals.js';
import { LIMITS, RIVAL } from '../data/diplo.js';
import { coalitionWorthy } from '../diplomacy/standing.js';
import { militaryPower, evaluateProposal, propose } from '../diplomacy/actions.js';
import { canHolyWar, declareHolyWar, holyWarCost } from '../faith/faith.js';
import { neighborsOf } from '../sim/newgame.js';
import { tributeRate, vassalTreaty } from '../diplomacy/subjects.js';
import { chronicle } from '../events/history.js';
import { aiUse } from '../dev/usage.js';
import { agentsOn, netOf, NET_MISSIONS } from '../intel/networks.js';
import { provinceYield, upkeepMonth, homeFront, income } from './model.js';
import { estimateBloc, estimatePower, perceivedBloc, fieldPower, perceivedField, perceivedFieldBloc, noise } from './perception.js';
import { strength } from '../military/combat.js';
import { mayTurnOn, oldFriend, lostLand } from './memory.js';
import { odds, dangerOf, threatCost, exposure, oddsCalibration } from './security.js';
import { gloryOf, minOddsOf, revoltLimitOf } from './personality.js';
import { ledger, perSoldierMonth, powerPerSoldier, affordableSoldiers, raisableMen } from './exchequer.js';
import { decide, planLabel } from './explain.js';

const MAX_TARGETS = 6;
const planType = (t) => (t === 'conquest' ? 'prepare' : t);
/** Odds needed for a war: the ruler's minimum. R that gives odds p: R = (1/p - 1)^(-1/3). */
export const ratioFor = (p) => Math.pow(1 / clamp(p, 0.05, 0.98) - 1, -1 / 3);

/** Home Front at a given extra exhaustion, cached for one review. */
function hf(state, k, mind, extra) {
  const key = Math.round(extra / 5) * 5;
  const c = mind._hfc || (mind._hfc = {});
  return c[key] || (c[key] = homeFront(state, k, { exhaustion: key }));
}

/**
 * The worth of a war on t (crowns), with the realm's army at `power` (default: as it is). Returns null when the rules
 * or Rajko's friendship rule forbid it.
 */
export function warValue(state, k, mind, L, t, ad, { power = null, coalition = null, holy = null, noForge = false } = {}) {
  const T = state.kingdoms[t];
  if (!T?.alive || t === k.id || t < 0) return null;
  if (!coalition && !mayTurnOn(state, k, t)) return null;
  const c = canDeclareWar(state, k.id, t); if (!c.ok) return null;
  const breaks = c.breaks || [];
  if (breaks.some((b) => b.type === 'truce') && oldFriend(state, k, t)) return null; // never break a truce with friends
  const err = ad.estErr || 0;
  // the casus belli it would use, and whether a holy war is cheaper
  const cb = coalition ? { type: 'coalition', provinces: [] } : bestCasusBelli(state, k.id, t);
  const cbd = CB[cb.type] || CB.none;
  const canHoly = holy !== false && !coalition && canHolyWar(state, k, t).ok && (k.piety || 0) >= holyWarCost(state, k);
  // blocs: ours (allies at 0.6), theirs (allies at 0.6, or all of them without a cause), a coalition against us joins
  // the attack is carried by field armies (ours and our allies'); the defence has its garrisons and walls too
  const ownField = fieldPower(state, k.id);
  let mine = perceivedFieldBloc(state, k.id, k.id) - ownField + ((power ?? null) != null ? power : ownField);
  if (coalition) for (const m of coalition.members) if (m !== k.id) mine += perceivedField(state, k.id, m) * 0.8;
  // theirs: the field armies that can meet ours (the target's, its allies' and vassals'), plus the garrisons of the
  // provinces we would have to besiege; garrisons elsewhere in their realms never take the field (militaryPower counts
  // a garrison at half its strength: it holds walls, it does not march)
  const nearT = new Set(); for (const pid of k.provinces) for (const nb of state.provinces[pid].neighbors) nearT.add(nb.id);
  // a province whose walls hold more than half the army we bring cannot be taken in a campaign: not a war aim
  const takeable = (q) => strength(q.garrison || {}, T.mods || {}) < mine * 0.5;
  const wanted = T.provinces.map((pid) => state.provinces[pid]).filter((q) => q.stats && (nearT.has(q.id) || q.coastal) && takeable(q))
    .sort((a, b) => provinceYield(state, k, b) - provinceYield(state, k, a) || a.id - b.id).slice(0, 4);
  // the walls we must take hold at full strength behind them; the rest of their garrisons send part of their men to
  // relieve a siege (a third)
  const wallsAll = Math.max(0, militaryPower(state, t) - fieldPower(state, t)) * 2; // militaryPower counts garrisons at half
  const wallsNear = wanted.reduce((sum, q) => sum + strength(q.garrison || {}, T.mods || {}), 0);
  const walls = wallsNear + Math.max(0, wallsAll - wallsNear) / 3;
  let theirs = (perceivedFieldBloc(state, k.id, t, cb.type === 'none' ? 0.8 : 0.5) + walls) * (1 + noise(state, 'estb', k.id, t, 30) * err);
  const co = coalitionAgainst(state, k.id); if (co) for (const m of co.members) if (m !== t) theirs += perceivedField(state, k.id, m) * 0.5;
  if (process.env.DBGS && state.day > +process.env.DBGS) console.log('THEIRS', k.short, t, 'mine', Math.round(mine), 'fieldBloc', Math.round(perceivedFieldBloc(state, k.id, t, cb.type === 'none' ? 1 : 0.6)), 'tField', Math.round(fieldPower(state, t)), 'wallsNear', Math.round(wallsNear), 'wallsAll', Math.round(wallsAll), 'allies', alliesOf(state, t).length);
  // opportunism: a foe already at war has its armies elsewhere
  const busy = warsOf(state, t).filter((w) => !(w.att.includes(k.id) || w.def.includes(k.id))).length;
  theirs /= 1 + L.knobs.opportunism * (ad.opportunism ?? 1) * busy;
  const myWars = warsOf(state, k.id).length;
  if (myWars) mine *= 0.6 / myWars; // our armies are busy too
  const R = mine / Math.max(1, theirs);
  const p = odds(R) * oddsCalibration(state); // what such odds have really won so far
  // gains: the richest provinces the odds can take, nearest first (claims and lost land count in full)
  const n = clamp(Math.round((R - 0.8) * 3), 1, 4);
  const lost = new Set(lostLand(state, k).map((q) => q.id));
  const near = new Set(); for (const pid of k.provinces) for (const nb of state.provinces[pid].neighbors) near.add(nb.id);
  const cands = T.provinces.map((pid) => state.provinces[pid]).filter((q) => q.stats && (near.has(q.id) || q.coastal) && takeable(q))
    .map((q) => {
      const same = q.culture === k.culture || (k.acceptedCultures || []).includes(q.culture);
      const f = lost.has(q.id) || cb.provinces?.includes(q.id) ? 0.75 : same ? 0.6 : 0.45;
      return { pid: q.id, v: provinceYield(state, k, q) * f * (near.has(q.id) ? 1 : 0.6) };
    }).sort((a, b) => b.v - a.v || a.pid - b.pid).slice(0, Math.min(n, Math.max(1, T.provinces.length - 1)));
  if (!cands.length) return null;
  const glory = gloryOf(mind.pers, L.knobs);
  const termsMult = cb.type === 'none' ? 1 / CB_RULES.noneMult : 1; // everything costs double without a cause: fewer provinces
  let gains = cands.reduce((s, x) => s + x.v, 0) * L.A * (1 + glory) * (cb.type === 'none' ? 0.6 + 0.4 * termsMult : 1);
  if (areRivals(state, k.id, t)) gains *= RIVAL.warScore; // 1.4.6: war score against a rival counts more, so the same war buys more
  if (coalition) gains = gains * 0.5 + (dangerOf(state, k, L)(0) - dangerOf(state, k, L)(0, t)) * 0.8; // containment is worth the danger it lifts
  // the campaign: months, upkeep, casualties, exhaustion on the home front
  const M = 10 + 8 / Math.max(0.5, R);
  // a bigger army (a war prepared by raising one) costs its own upkeep in the field
  const armyUpM = (k.stats?.armyUpkeep?.gold || 0) * 30;
  // the campaign's extra cost falls on the army alone (armies away from home cost x1.2, ECON.campaignUpkeepMult; the
  // 0.3 is supply and wear), never on the buildings' upkeep
  const up = armyUpM * (power != null && ownField > 1 ? Math.max(1, power / ownField) : 1);
  const overseas = !neighborsOf(state, k).includes(t);
  const campaign = up * (ECON.campaignUpkeepMult - 1 + 0.3) * M * (overseas ? 1.3 : 1); // ships and a longer road
  const soldiers = (k.stats?.soldiers || 0) * (power != null && ownField > 1 ? Math.max(1, power / ownField) : 1);
  const casualties = soldiers * (0.12 + 0.18 * (1 - p)) * (UNITS.spearman?.cost?.gold || 9) * (k.priceLevel || 1) * 1.5;
  const holyMult = canHoly ? 0.5 : 1;
  const ex = clamp((0.012 * 30 * M + (1 - p) * 0.06 * 0.3 * 30 * M) * holyMult + 3, 0, 60);
  const H = hf(state, k, mind, ex);
  const home = H.lostYield * M + H.provinces.reduce((s, x) => s + x.P * L.revoltLoss(state.provinces[x.pid]), 0) * 0.5;
  // the cause: honour, threat (coalitions), legitimacy; treaties broken by declaring
  let standing = -Math.min(0, cbd.honor) * L.honour + threatCost(k, cbd.threat, L, state) + (cb.type === 'none' ? Math.abs(CB_RULES.noneLegitimacy) * L.legit : 0);
  for (const b of breaks) standing += Math.abs(['truce', 'alliance', 'marriage', 'nap'].includes(b.type) ? HONOR.breakSevere : HONOR.breakTreaty) * L.honour + L.inc * 1.5;
  if (canHoly) standing = Math.max(0, standing - L.inc) + holyWarCost(state, k) * L.piety;
  // losing: they take ours
  const lose = exposure(state, k, t, L) + L.inc * 2;
  // a crown spent on the war: what it could buy in the Exchequer (rho, but only for as many crowns as the blocked option
  // needs; past it the next crowns buy about a crown), at the price of gold (idle gold above the corruption line is cheap)
  const spend = campaign + casualties;
  const rhoEff = 1 + ((mind.rho || 1) - 1) * Math.min(1, (mind.rhoGold || 0) / Math.max(1, spend));
  const rho = rhoEff * Math.min(1, L.gp);
  const costs = spend * rho + home + standing;
  let value = p * gains - (1 - p) * lose - costs;
  // without a cause, spies can forge a claim first: the war then costs no legitimacy and takes full terms, but comes
  // nine months later and the forgery may be exposed (honour)
  let forge = false;
  if (cb.type === 'none' && !coalition && !canHoly && !noForge) {
    const gainsF = gains / (0.6 + 0.4 * termsMult);
    const standingF = standing - (-Math.min(0, cbd.honor) * L.honour + threatCost(k, cbd.threat, L, state) + Math.abs(CB_RULES.noneLegitimacy) * L.legit) + threatCost(k, CB.claim.threat, L, state);
    const forgeCost = L.inc * 1.5 + CB_RULES.fabricateExposure * Math.abs(HONOR.exposedFabrication) * L.honour;
    const vf = (p * gainsF - (1 - p) * lose - (costs - standing + standingF)) / Math.pow(1 + L.r, 9) - forgeCost;
    if (vf > value) { value = vf; forge = true; }
  }
  const limit = mind.revoltLimit ?? revoltLimitOf(mind.pers, L.knobs);
  return { t, value, forge, p, R, gains, costs, lose, parts: { campaign: Math.round(campaign), casualties: Math.round(casualties), home: Math.round(home), standing: Math.round(standing) }, months: M, cb: cb.type, holy: canHoly, provinces: cands.map((x) => x.pid), guard: H.worst <= limit, worst: H.worst, ex };
}

// ---------------------------------------------------------------- whom the realm can reach
/** Land neighbours first, then the rival and the four nearest realms by capital (a sea invasion reaches the coast). */
export function reachable(state, k) {
  const out = neighborsOf(state, k).filter((t) => state.kingdoms[t]?.alive && t >= 0);
  const r = rivalOf(state, k.id); if (r != null && !out.includes(r)) out.push(r);
  const c = state.provinces[k.capital];
  if (c && k.provinces.some((pid) => state.provinces[pid].coastal)) {
    const far = state.kingdoms.filter((x) => x.alive && x.id >= 0 && x.id !== k.id && !out.includes(x.id) && state.provinces[x.capital] && x.provinces.some((pid) => state.provinces[pid].coastal))
      .map((x) => ({ id: x.id, d: Math.hypot(state.provinces[x.capital].cx - c.cx, state.provinces[x.capital].cy - c.cy) }))
      .sort((a, b) => a.d - b.d || a.id - b.id).slice(0, 4).map((x) => x.id);
    out.push(...far);
  }
  return out.slice(0, 12);
}

// ---------------------------------------------------------------- the army the realm wants
/** Power that minimises danger plus the upkeep of holding it (and a war's need, when preparing one). */
/** Field strength per soldier (a fresh estimate from the realm's units when it has almost no field army). */
export function fieldPerSoldier(state, k) {
  let n = 0; for (const id in state.armies) { const a = state.armies[id]; if (a.owner === k.id) for (const t in a.units) n += a.units[t]; }
  return n > 200 ? fieldPower(state, k.id) / n : Math.max(0.1, powerPerSoldier(state, k));
}
function armyTarget(state, k, mind, L, D, warNeed = 0) {
  const pw = fieldPower(state, k.id), pps = Math.max(0.1, fieldPerSoldier(state, k)), spm = perSoldierMonth(state, k);
  const unitGold = (UNITS.spearman?.cost?.gold || 9) * (k.priceLevel || 1);
  // the army the realm can keep: upkeep within income, plus a treasury above six months spread over two years (gold
  // that would only leak to corruption keeps soldiers instead), and no more than it can raise in a year
  const hoard = Math.max(0, k.res.gold - 6 * L.inc) / 24;
  const cap = Math.min(affordableSoldiers(state, k, L) + hoard / Math.max(0.001, spm), (k.stats?.soldiers || 0) + raisableMen(state, k, L, 12)) * pps;
  let best = pw, bc = Infinity;
  const base = Math.max(pw, pps * 1500);
  for (const f of [0.4, 0.6, 0.8, 1, 1.15, 1.3, 1.6, 2, 3, 4, 6]) {
    const P = Math.min(base * f, cap);
    const c = D(P - pw) + (P / pps) * spm * L.A * L.gp * 0.5 + Math.max(0, P - pw) / pps * unitGold * L.gp;
    if (c < bc) { bc = c; best = P; }
  }
  mind.armyWorth = Math.max(0, D(0) - D(best - pw));
  return Math.max(best, Math.min(warNeed, cap));
}

// ---------------------------------------------------------------- yearly review
export function strategy(state, k, mind, knobs, ad, rng) {
  const L = ledger(state, k, mind, knobs);
  mind._hfc = null;
  mind.revoltLimit = revoltLimitOf(mind.pers, knobs);
  mind.minOdds = minOddsOf(mind.pers, knobs);
  const D = dangerOf(state, k, L);
  const vassalOf = overlordOf(state, k.id);
  const cands = [{ type: 'develop', worth: 0, why: 'Grow the realm in peace.' }];
  const prospects = {};
  // conquests: every neighbour we may turn on, now and after raising the army we can afford in two years
  if (vassalOf === null) {
    const pw = fieldPower(state, k.id), pps = Math.max(0.1, fieldPerSoldier(state, k));
    // the army the realm could keep: upkeep within income, plus a treasury above six months spread over two years
    const spm = Math.max(0.001, perSoldierMonth(state, k));
    const hoard = Math.max(0, k.res.gold - 6 * L.inc) / 24;
    const affordable = (affordableSoldiers(state, k, L) + hoard / spm) * pps;
    // and no more than the realm can really raise in a year (caps, recruit pools, gold): a plan on an army that never
    // comes is a plan that is never carried out
    const reach = pw + raisableMen(state, k, L, 12) * pps;
    const sizes = [0.35, 0.65, 1].map((f) => Math.min(affordable, reach) * f).filter((P) => P > pw * 1.1);
    const unitGold = (UNITS.spearman?.cost?.gold || 9) * (k.priceLevel || 1);
    // targets: land neighbours, our rival, and the nearest realms over the sea (coastal provinces in reach)
    const ids = reachable(state, k);
    const rows = [];
    for (const t of ids) {
      const now = warValue(state, k, mind, L, t, ad);
      if (!now) continue;
      let v = now, build = 0;
      for (const P of sizes) {
        const later = warValue(state, k, mind, L, t, ad, { power: P });
        if (!later) continue;
        const extra = (P - pw) / pps;
        // the men cost their muster and half a year's upkeep while they train and march (the war's own months are in
        // its costs; afterwards they go home or stay as the realm's guard)
        const bsum = extra * (unitGold + spm * 6);
        const buildCost = bsum * (1 + ((mind.rho || 1) - 1) * Math.min(1, (mind.rhoGold || 0) / Math.max(1, bsum))) * Math.min(1, L.gp);
        const lv = later.value / Math.pow(1 + L.r, 6) - buildCost; // worth half a year later, less the army raised for it
        if (lv > v.value) { v = { ...later, value: lv }; build = P; }
      }
      prospects[t] = Math.round(v.value);
      if (process.env.DBGS && state.day > +process.env.DBGS) console.log('PROS', state.day, k.short, t, 'val', Math.round(v.value), 'p', v.p.toFixed(2), 'R', v.R.toFixed(2), 'gains', Math.round(v.gains), 'lose', Math.round(v.lose), JSON.stringify(v.parts), 'build', Math.round(build), 'pw', Math.round(pw), 'aff', Math.round(affordable), 'reach', Math.round(reach), 'cb', v.cb, 'forge', v.forge, 'gp', L.gp.toFixed(2), 'inc', Math.round(L.inc));
      rows.push({ v, build });
    }
    rows.sort((a, b) => b.v.value - a.v.value || a.v.t - b.v.t);
    for (const { v, build } of rows.slice(0, MAX_TARGETS)) {
      if (v.value <= 0 || v.p < mind.minOdds * 0.85) continue;
      cands.push({ type: 'conquest', target: v.t, worth: v.value, why: `${Math.round(v.p * 100)}% odds; ${v.provinces.length} provinces worth ${Math.round(v.gains)} crowns.`, power: build || null, cb: v.cb, holy: v.holy, odds: v.p });
    }
  }
  // containment: a dominant power on our list of dangers, with a coalition forming against it
  for (const r of D.rows) {
    const X = state.kingdoms[r.t];
    if (!X?.alive || !coalitionWorthy(state, X) || alliesOf(state, k.id).includes(r.t) || vassalOf === r.t) continue;
    const lift = D(0) - D(0, r.t);
    if (lift > L.inc) cands.push({ type: 'coalition', target: r.t, worth: lift * 0.5, why: `${X.short || X.name} has grown too powerful.` });
  }
  // independence: a vassal weighs its tribute against a war with its overlord
  if (vassalOf !== null) {
    const O = state.kingdoms[vassalOf], tr = vassalTreaty(state, vassalOf, k.id);
    const tribute = L.inc * (tr ? tributeRate(tr) : 0.15);
    const mine = perceivedBloc(state, k.id, k.id), theirs = estimateBloc(state, k, vassalOf, ad.estErr || 0);
    const p = odds(mine / Math.max(1, theirs));
    const w = p * (tribute * L.A + L.inc * 3) - (1 - p) * (L.inc * 6 + exposure(state, k, vassalOf, L)) - upkeepMonth(k) * 0.5 * 14;
    if (w > 0 && (k.liberty || 0) > 50) cands.push({ type: 'freedom', target: vassalOf, worth: w, why: `${Math.round(p * 100)}% odds against ${O.short || O.name}.`, odds: p });
  }
  cands.sort((a, b) => b.worth - a.worth || (a.target ?? -1) - (b.target ?? -1));
  mind.candidates = cands.slice(0, 5).map((c) => ({ label: planLabel(state, c), worth: Math.round(c.worth), why: c.why }));
  mind.prospects = prospects;
  // keep the current plan unless a better one is clearly worth more (a plan changed every year wastes its preparation)
  const cur = mind.plan;
  let pick = cands[0];
  if (cur && cur.type !== 'develop' && !mind.atWar) {
    const same = cands.find((c) => planType(c.type) === cur.type && c.target === cur.target);
    if (same && same.worth >= pick.worth * 0.8) pick = same;
  }
  if (mind.atWar) pick = mind.plan?.type === 'war' ? mind.plan : { type: 'defend', worth: 0, why: 'We are at war.' };
  const changed = !cur || cur.type !== planType(pick.type) || cur.target !== pick.target; // a conquest candidate is a 'prepare' plan
  mind.plan = { type: pick.type === 'conquest' ? 'prepare' : pick.type, target: pick.target ?? null, worth: Math.round(pick.worth), why: pick.why, since: changed ? state.day : (cur?.since ?? state.day), power: pick.power || null, cb: pick.cb || null, holy: !!pick.holy, odds: pick.odds ?? null, ...(changed || !cur ? {} : { ema: cur.ema, noClaim: cur.noClaim, forge: cur.forge }) };
  if (mind.plan.type === 'prepare' && mind.plan.target != null) { mind.plan.type = 'prepare'; }
  if (changed) decide(state, k, mind, 'strategy', `New plan: ${planLabel(state, mind.plan)}.`, `${pick.why} Worth ${Math.round(pick.worth)} crowns.`, { worth: pick.worth, quiet: pick.type === 'develop' });
  // the army: what the dangers call for, and what the planned war needs
  const need = mind.plan.type === 'prepare' && mind.plan.power ? mind.plan.power : 0;
  mind.armyTarget = Math.round(armyTarget(state, k, mind, L, D, need));
  if (mind.plan.type === 'prepare') mind.armyWorth = Math.max(mind.armyWorth || 0, mind.plan.worth * 0.5);
  // war chest: the campaign's extra upkeep, kept while preparing
  mind.warChest = mind.plan.type === 'prepare' ? Math.round((k.stats?.armyUpkeep?.gold || 0) * 30 * (ECON.campaignUpkeepMult - 1 + 0.3) * 12) : 0;
  mind._hfc = null;
  return L;
}

// ---------------------------------------------------------------- monthly: the guard, declarations, coalitions
/** The Home Front guard: the worst province's chance of revolt within 24 months, and the realm's stability. */
export function guard(state, k, mind) {
  const H = homeFront(state, k);
  mind.home = { worst: Math.round(H.worst * 1000) / 1000, pid: H.worstP?.id ?? null, stability: Math.round(k.stability) };
  const limit = mind.revoltLimit ?? 0.05;
  mind.guardBreached = H.worst > limit || k.stability < 35 || k.res.gold < 0;
  // the hot provinces get garrisons (war.js) and tax relief (the Exchequer's tax hill-climb sees the same risk)
  mind.hot = H.provinces.filter((x) => x.P > limit).sort((a, b) => b.P - a.P).slice(0, 4).map((x) => x.pid);
  return H;
}

export function strategyMonthly(state, k, mind, knobs, ad, rng) {
  const plan = mind.plan; if (!plan) return;
  if (plan.type === 'prepare') prepareStep(state, k, mind, knobs, ad, rng);
  else if (plan.type === 'coalition') containStep(state, k, mind, knobs, ad, rng);
  else if (plan.type === 'freedom') freedomStep(state, k, mind, knobs, ad);
}
function prepareStep(state, k, mind, knobs, ad, rng) {
  const C = (globalThis.__PREP ||= {}); const cnt = (x) => { C[x] = (C[x] || 0) + 1; };
  const plan = mind.plan, T = state.kingdoms[plan.target];
  const drop = (why) => { mind.stats.plansDropped = (mind.stats.plansDropped || 0) + 1; decide(state, k, mind, 'strategy', `Gave up the plan: ${planLabel(state, plan)}.`, why, { quiet: true }); aiUse(state, k, 'war_plan_cancelled'); mind.plan = { type: 'develop', target: null, worth: 0, why: 'Grow the realm in peace.', since: state.day }; mind.warChest = 0; mind.nextStrategy = state.day + 30; };
  if (!T?.alive) return drop('The target is gone.');
  if (!mayTurnOn(state, k, plan.target)) return drop('They are our friends now.');
  if (mind.atWar) return; // finish the war at hand first
  if (state.day - plan.since > 3 * DAYS_PER_YEAR) return drop('Three years of preparation came to nothing.');
  const L = ledger(state, k, mind, knobs);
  mind._hfc = null;
  // the plan is judged with the army it is raising (the premise of the plan), the declaration with the army in hand
  const pw = fieldPower(state, k.id);
  const premise = plan.power && plan.power > pw ? plan.power : null;
  let v = warValue(state, k, mind, L, plan.target, ad, { holy: plan.holy ? null : false, power: premise });
  mind._hfc = null;
  if (!v) return drop('The war can no longer be declared.');
  if (process.env.DBGP && +process.env.DBGP === k.id) console.log('PREP', state.day, 'since', state.day - plan.since, 'T', plan.target, 'val', Math.round(v.value), 'p', v.p.toFixed(2), 'prem', Math.round(premise || 0), 'pw', Math.round(pw), 'tgt', mind.armyTarget, 'forge', v.forge, 'cb', v.cb, 'gold', Math.round(k.res.gold), 'chest', mind.warChest, 'parts', JSON.stringify(v.parts), 'gp', mind.goldPrice, 'rho', mind.rho);
  plan.odds = v.p; plan.worth = Math.round(v.value);
  plan.ema = plan.ema == null ? v.value : plan.ema * 0.7 + v.value * 0.3; // a month's swing in the estimates does not end a plan
  if (plan.ema <= 0) { cnt('premval<=0'); if (process.env.DBGV) console.log('BAD', state.day, k.short, 'T', plan.target, 'cb', v.cb, 'val', Math.round(v.value), 'p', v.p.toFixed(2), 'R', v.R.toFixed(2), 'gains', Math.round(v.gains), 'lose', Math.round(v.lose), JSON.stringify(v.parts), 'prem', Math.round(premise||0), 'pw', Math.round(pw), 'planWorth', plan.worth, 'rho', mind.rho, 'gp', mind.goldPrice); plan.bad = (plan.bad || 0) + 1; if (plan.bad >= 3) return drop('The war is no longer worth it.'); return; }
  plan.bad = 0;
  // wait for a cause if spies are forging one, for the army, and for the war chest
  if (v.forge) {
    plan.cb = 'none'; plan.forge = true;
    // wait for the forgery only while it can come: a mission under way, or spies set on them early in the plan
    const forging = k.spyMissions.some((m) => m.target === plan.target && m.type === 'fabricate_claim');
    const since = state.day - plan.since;
    const building = agentsOn(k, plan.target) > 0 && netOf(k, plan.target) < (NET_MISSIONS.fabricate_claim?.net || 30) && since < 540;
    if ((forging && since < 900) || building || (k.spies >= 1 && since < 150)) return cnt('forging'); // spies are forging the claim (intrigue.js)
    const bare = warValue(state, k, mind, L, plan.target, ad, { holy: plan.holy ? null : false, noForge: true });
    mind._hfc = null;
    if (!bare || bare.value <= 0) { cnt('bare<=0'); if (!forging && !building) { plan.noClaim = (plan.noClaim || 0) + 1; if (plan.noClaim >= 6) return drop('No claim could be forged, and the war is not worth it without one.'); } return; } // still worth it only with a cause: keep forging until the plan expires
    v = bare;
  }
  const ready = pw >= (mind.armyTarget || 0) * 0.9 || state.day - plan.since > 540;
  if (!ready) return cnt('notready');
  if (premise) { v = warValue(state, k, mind, L, plan.target, ad, { holy: plan.holy ? null : false, noForge: !v.forge }); mind._hfc = null; if (!v || v.value <= 0) return cnt('nowval<=0'); }
  if (v.p < mind.minOdds) return cnt('odds');
  // the war must not run the crown into debt within six months (the sums above already price the gold)
  const netWar = income(k) - upkeepMonth(k) - (k.stats?.armyUpkeep?.gold || 0) * 30 * (ECON.campaignUpkeepMult - 1);
  if (netWar < 0 && k.res.gold < -netWar * 6) return cnt('chest');
  if (!v.guard || mind.guardBreached) { decide(state, k, mind, 'strategy', `Held back the war on ${T.name}.`, `The home front would not bear it (worst province ${Math.round(v.worst * 100)}% revolt risk).`, { quiet: true }); mind.stats.guardHeld = (mind.stats.guardHeld || 0) + 1; return; }
  declare(state, k, mind, T, v, 'conquest');
}
/** Declare the war (a holy war when that is the cheaper cause) and record its aim. */
export function declare(state, k, mind, T, v, aim, opts = {}) {
  const r = v.holy && !opts.coalition ? declareHolyWar(state, k, T.id) : declareWar(state, k.id, T.id, opts.goal || 'conquest', opts);
  if (!r?.ok) return null;
  const w = r.war;
  w.aiGoal = { [k.id]: aim };
  w.aiAim = { [k.id]: { provinces: v.provinces, value: Math.round(v.value), odds: Math.round(v.p * 100) / 100, months: Math.round(v.months) } };
  mind.plan = { type: 'war', target: T.id, worth: Math.round(v.value), why: `${Math.round(v.p * 100)}% odds; ${v.provinces.length} provinces in view.`, since: state.day, war: w.id, aim: v.provinces };
  mind.stats.warsDeclared = (mind.stats.warsDeclared || 0) + 1;
  if (mind.guardBreached) mind.stats.guardBreachDeclared = (mind.stats.guardBreachDeclared || 0) + 1;
  aiUse(state, k, 'war_declared'); aiUse(state, k, v.cb === 'none' ? 'war_declared_no_cb' : 'war_declared_with_cb');
  decide(state, k, mind, 'strategy', `Declared war on ${T.name}${v.holy ? ' (a holy war)' : ''}.`, `${Math.round(v.p * 100)}% odds; worth ${Math.round(v.value)} crowns after all costs.`, { worth: v.value });
  mind.shock = 'war declared';
  return w;
}
function containStep(state, k, mind, knobs, ad, rng) {
  const X = state.kingdoms[mind.plan.target];
  if (!X?.alive || !coalitionWorthy(state, X)) { mind.plan = { type: 'develop', target: null, worth: 0, why: 'Grow the realm in peace.', since: state.day }; return; }
  let co = coalitionAgainst(state, X.id);
  if (!co) {
    // form one: the first realm that fears them too and would accept
    for (const t of state.kingdoms) {
      if (!t.alive || t.id === k.id || t.id === X.id || t.id < 0 || alliesOf(state, t.id).includes(X.id)) continue;
      if (!evaluateProposal(state, k.id, t.id, 'coalition', { target: X.id }).accept) continue;
      const r = propose(state, k.id, t.id, 'coalition', { target: X.id }, rng);
      if (r.ok && r.accepted) { aiUse(state, k, 'coalition_join'); decide(state, k, mind, 'diplomacy', `Formed a coalition against ${X.name}.`, mind.plan.why); }
      break;
    }
    return;
  }
  if (!co.members.includes(k.id) && coalitionsOf(state, k.id).length >= LIMITS.coalitions) return; // 1.4.6: three at most
  if (!co.members.includes(k.id)) {
    co.members.push(k.id); aiUse(state, k, 'coalition_join');
    chronicle(state, 'coalition', `${k.name} joined the coalition against ${X.name}.`, [k.id, X.id], 2);
    decide(state, k, mind, 'diplomacy', `Joined the coalition against ${X.name}.`, mind.plan.why);
    return;
  }
  if (!(co.leader === k.id || !state.kingdoms[co.leader]?.alive) || mind.atWar) return;
  co.leader = k.id;
  if (co.members.some((m) => isAtWar(state, m, X.id))) return;
  const L = ledger(state, k, mind, knobs);
  const v = warValue(state, k, mind, L, X.id, ad, { coalition: co });
  if (!v || v.value <= 0 || v.p < mind.minOdds || !v.guard || mind.guardBreached) return;
  const w = declare(state, k, mind, X, v, 'contain', { goal: 'coalition', coalition: co.id, name: `Coalition War against ${X.short}` });
  if (w) for (const m of co.members) {
    if (m === k.id || w.att.includes(m) || w.def.includes(m)) continue;
    if (!state.kingdoms[m].isPlayer) w.att.push(m);
    else state.pending.push({ id: state.nextId++, type: 'call_to_arms', war: w.id, side: 'att', from: k.id, day: state.day });
  }
}
function freedomStep(state, k, mind, knobs, ad) {
  const O = state.kingdoms[mind.plan.target];
  if (!O?.alive || overlordOf(state, k.id) !== O.id || mind.atWar || mind.guardBreached) return;
  if (state.day - mind.plan.since < 180 || (mind.plan.odds ?? 0) < (mind.minOdds ?? 0.55)) return;
  const r = declareWar(state, k.id, O.id, 'independence', { name: `${k.short} War of Independence` });
  if (r?.ok) { r.war.aiGoal = { [k.id]: 'freedom' }; mind.plan = { type: 'war', target: O.id, worth: mind.plan.worth, why: 'Freedom.', since: state.day, war: r.war.id, aim: [] }; aiUse(state, k, 'independence_war');
    for (const g of state.kingdoms) if (g.alive && g.id !== k.id && g.id !== O.id && isGreatPower(state, g.id) && opinion(state, g.id, O.id) < -20 && !isAtWar(state, g.id, k.id)) { callToArms(state, r.war, g.id, 'att', k.id); break; }
    decide(state, k, mind, 'strategy', `Rose against ${O.name}.`, 'Freedom is worth the war.'); }
}
void HONOR; void COALITION; void VASSAL_TYPES; void VASSALS; void casusBelli; void income; void findTreaty;
