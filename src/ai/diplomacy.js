import { FED } from '../data/diplo.js';
import { UNITS } from '../data/units.js';
import { areRivals } from '../diplomacy/rivals.js';
import { LIMITS } from '../data/diplo.js';
// 1.4.6 Reckoner: diplomacy options for the Exchequer (design section 6.2). Each treaty, demand and Great Power action
// is priced in crowns: security by the danger it removes (ai/security.js), trade by the game's trade formula, vassals
// by their tribute, prestige and honour at the ruler's prices. A sworn treaty also costs the conquest it rules out,
// because Rajko's rule forbids turning on sworn friends.
// The friendship rule is enforced here too: an alliance is only ever ended after relations collapsed for a year or
// the ally broke faith first (ai/memory.js mayBreakAlliance).
import { TRADE } from '../data/balance.js';
import { GREAT_POWER, PRESTIGE, VASSAL_TYPES, VASSALS, HONOR, TRIBES as TB } from '../data/diplo.js';
import { clamp, DAYS_PER_YEAR } from '../core/util.js';
import { canPropose, propose, evaluateProposal, militaryPower } from '../diplomacy/actions.js';
import { alliesOf, hasTreaty, findTreaty, breakTreaty, federationOf, coalitionsOf, vassalsOf, overlordOf, treatiesOf } from '../diplomacy/treaties.js';
import { warsOf } from '../diplomacy/wars.js';
import { opinion } from '../diplomacy/relations.js';
import { coalitionCanEnd, isGreatPower, powerScore } from '../diplomacy/standing.js';
import { canGpAction, gpAction, canCoronation, coronation } from '../diplomacy/greatpowers.js';
import { vassalTreaty, tributeRate, vtypeOf, changeTribute, demandWard, canIntegrate, startIntegration } from '../diplomacy/subjects.js';
import { canCrown, crown } from '../culture/ranks.js';
import { releaseVassal } from '../territory/expansion.js';
import { neighborsOf, bordering } from '../sim/newgame.js';
import { giftTribe, horseTrade, marryTribe, canMarryTribe, canAnnexTribe, annexTribe, canHireWarband, hireWarband, payRaid, goodwill } from '../territory/tribes.js';
import { aiUse } from '../dev/usage.js';
import { knows, perceivedPower } from './perception.js';
import { mayBreakAlliance, mayTurnOn } from './memory.js';
import { dangerOf, threatCost, conquestOption } from './security.js';
import { gloryOf } from './personality.js';
import { intrigueOptions } from './intrigue.js';
import { faithOptions } from './faith.js';

const GA = GREAT_POWER.actions;
/** The realm's receivers judge every proposal by the game's own acceptance rule (with the Reckoner's interest term). */
const accepts = (state, k, t, type, data = {}) => evaluateProposal(state, k.id, t, type, data).score > 0;
/** Realms worth talking to: known, alive, not at war with us; nearest and friendliest first (at most 10). */
function partners(state, k, mind) {
  const enemies = new Set(warsOf(state, k.id).flatMap((w) => (w.att.includes(k.id) ? w.def : w.att)));
  const near = new Set(neighborsOf(state, k));
  return state.kingdoms.filter((x) => x.alive && x.id !== k.id && x.id >= 0 && !enemies.has(x.id) && knows(state, k, x.id))
    .map((x) => ({ id: x.id, v: opinion(state, k.id, x.id) + (near.has(x.id) ? 30 : 0) + Math.min(30, militaryPower(state, x.id) / Math.max(1, militaryPower(state, k.id)) * 10) }))
    .sort((a, b) => b.v - a.v || a.id - b.id).slice(0, 10).map((x) => x.id);
}

/** Expected cost of being called into an ally's wars over the horizon. */
function drag(state, k, t, L) {
  const wars = warsOf(state, t).length;
  const yearlyWarChance = clamp(0.15 + wars * 0.3, 0, 0.9);
  return yearlyWarChance * (L.H / 12) * L.inc * 1.2;
}
/** Trade agreement income the game would pay us (treaties.js treatyTick), per month. */
function tradeGain(state, k, t) {
  const A = k, B = state.kingdoms[t];
  const base = Math.sqrt(Math.max(1, A.stats?.prod?.gold || 1) * Math.max(1, B.stats?.prod?.gold || 1)) * TRADE.base;
  const pa = state.provinces[A.capital], pb = state.provinces[B.capital]; if (!pa || !pb) return 0;
  const df = Math.max(0.3, 1 - Math.hypot(pa.cx - pb.cx, pa.cy - pb.cy) / 300);
  const n = state.treaties.filter((x) => x.type === 'trade' && (x.a === k.id || x.b === k.id)).length;
  // with n agreements each pays n^-0.5: the new one adds f(n+1) - f(n) of the total
  const tot = (m) => (m <= 0 ? 0 : m * Math.pow(m, -TRADE.diminish));
  const share = tot(n + 1) - tot(n);
  return base * df * (1 + (k.mods.trade || 0)) * share * 30;
}

export function diplomacyOptions(state, k, mind, L, rng) {
  const out = [];
  if (k.isPlayer && !k.autoManage) return out;
  const D = dangerOf(state, k, L);
  const d0 = D(0);
  const glory = gloryOf(mind.pers, L.knobs);
  const forgone = (m, t) => conquestOption(state, k, t, L, glory);
  mind.danger = Math.round(d0);
  const vassal = overlordOf(state, k.id) !== null;
  const allies = alliesOf(state, k.id);
  const prop = (type, t, worth, label, extra = {}) => {
    if (!(worth > 0)) return;
    out.push({ id: 'propose_' + type, label, worth, cost: extra.cost || 0, gold: extra.gold || 0, area: 'diplomacy', lever: true, quiet: false, ...extra,
      act: () => {
        if (!canPropose(state, k.id, t, type, extra.data || {}).ok) return { ok: false };
        if (state.kingdoms[t].isPlayer && state.pending.some((p) => p.from === k.id && p.kind === type)) return { ok: false };
        if (!state.kingdoms[t].isPlayer && !accepts(state, k, t, type, extra.data || {})) return { ok: false };
        const r = propose(state, k.id, t, type, extra.data || {}, rng); return { ok: !!(r.ok && (r.accepted || r.pending)) };
      } });
  };
  for (const t of partners(state, k, mind)) {
    const T = state.kingdoms[t];
    const pw = perceivedPower(state, k.id, t);
    // alliance: the danger an ally's power removes, less its wars we would be drawn into and the conquest it rules out
    if (areRivals(state, k.id, t)) continue; // 1.4.6: no treaty with a rival
    if (!vassal && !allies.includes(t) && allies.length < LIMITS.allies && overlordOf(state, t) === null) {
      const w = d0 - D(pw * 0.6, t) - drag(state, k, t, L) - forgone(mind, t) + (mind.plan?.target != null && hasCommonFoe(state, t, mind.plan.target) ? L.inc * 2 : 0);
      prop('alliance', t, w, `Alliance with ${T.name}`);
    }
    if (!vassal && !allies.includes(t) && !hasTreaty(state, 'defensive_pact', k.id, t)) {
      // a pact partner is off-limits under the friendship rule: it gives up the war on them as an alliance does
      const w = (d0 - D(pw * 0.4, t)) - drag(state, k, t, L) * 0.3 - forgone(mind, t);
      prop('defensive_pact', t, w, `Defensive pact with ${T.name}`);
    }
    // a non-aggression pact with a dangerous neighbour: its hazard on us is gone for ten years
    if (!hasTreaty(state, 'nap', k.id, t) && D.rows.some((r) => r.t === t)) {
      const w = (d0 - D(0, t)) * 0.8 - forgone(mind, t) * 1.5;
      prop('nap', t, w, `Non-aggression pact with ${T.name}`);
    }
    if ((k.techs.trade || 0) >= 2 && !hasTreaty(state, 'trade', k.id, t)) prop('trade', t, tradeGain(state, k, t) * L.A * 0.8, `Trade agreement with ${T.name}`);
    if (!hasTreaty(state, 'marriage', k.id, t)) {
      // a royal marriage: +3 happiness everywhere once, a bond that eases future treaties, and no war on them after
      const w = L.inc * 0.3 + (opinion(state, k.id, t) > 0 ? L.inc * 0.2 : 0) + (d0 - D(pw * 0.1, t)) - forgone(mind, t);
      prop('marriage', t, w, `Royal marriage with ${T.name}`);
    }
    // 1.4.7: any member may invite; a federation may also be founded by two realms at +50 opinion of each other
    if ((allies.includes(t) || (opinion(state, k.id, t) >= FED.foundOpinion && opinion(state, t, k.id) >= FED.foundOpinion)) && !federationOf(state, t) && opinion(state, k.id, t) >= 40) {
      prop('federation', t, (d0 - D(pw * 0.3, t)) + L.inc, `Federation with ${T.name}`);
    }
    // vassalage from a far weaker neighbour: its tribute and half its power, for the prestige it costs
    if (!vassal && bordering(state, k, T) && pw * 3 < militaryPower(state, k.id) && !T.isPlayer && mayTurnOn(state, k, t)) {
      const tribute = (T.stats?.prod?.gold || 0) * 30 * VASSAL_TYPES.feudal.rate;
      const w = tribute * L.A + (d0 - D(pw * 0.7)) - PRESTIGE.demandVassal * L.prestige;
      prop('vassalize', t, w, `Demand that ${T.name} submit`);
    }
  }
  // gifts: push a valuable alliance over the line (trust +gold/100, at most 10)
  const best = out.filter((o) => o.id === 'propose_alliance').sort((a, b) => b.worth - a.worth)[0];
  if (best) {
    const t = +Object.keys(state.kingdoms).find((i) => best.label.endsWith(state.kingdoms[i].name));
    const ev = Number.isFinite(t) ? evaluateProposal(state, k.id, t, 'alliance').score : 0;
    if (Number.isFinite(t) && ev < 0 && ev > -25) {
      const gold = clamp(Math.round(L.inc * 0.25 / 100) * 100, 300, 3000);
      out.push({ id: 'gift', label: `Send gifts to ${state.kingdoms[t].name}`, worth: best.worth * Math.min(1, (gold / 100) * 0.6 / -ev) * 0.5, cost: gold, gold, area: 'diplomacy',
        act: () => propose(state, k.id, t, 'gift', { gold }, rng) });
    }
  }
  // ending an alliance: only by Rajko's rule (collapse for a year, or they broke faith first), and when it pays
  for (const t of allies) {
    const ok = mayBreakAlliance(state, k, t); if (!ok.ok) continue;
    const tr = findTreaty(state, 'alliance', k.id, t); if (!tr) continue;
    const w = drag(state, k, t, L) - Math.max(0, D(-perceivedPower(state, k.id, t) * 0.6) - d0) - Math.abs(HONOR.breakSevere) * L.honour * (ok.why.startsWith('They broke') ? 0.3 : 1);
    if (w > 0) out.push({ id: 'break_alliance', label: `End the alliance with ${state.kingdoms[t].name}`, worth: w, cost: 0, gold: 0, lever: true, area: 'diplomacy', quiet: false,
      act: () => { breakTreaty(state, tr, k.id, ok.why.startsWith('They broke') ? 'after they broke faith' : 'after relations collapsed'); aiUse(state, k, 'alliance_broken'); return { ok: true }; } });
  }
  // coalitions whose target is no longer a danger
  for (const co of coalitionsOf(state, k.id)) {
    const T = state.kingdoms[co.target];
    if (T?.alive && !coalitionCanEnd(state, T)) continue;
    out.push({ id: 'leave_coalition', label: `Leave the coalition against ${T?.name || 'a fallen realm'}`, worth: 1, cost: 0, gold: 0, lever: true, area: 'diplomacy',
      act: () => { co.members = co.members.filter((m) => m !== k.id); if (co.members.length < 2) state.coalitions = state.coalitions.filter((c) => c !== co); return { ok: true }; } });
  }
  crowns(state, k, mind, L, out);
  greatPower(state, k, mind, L, D, d0, out, rng);
  vassals(state, k, mind, L, out);
  tribes(state, k, mind, L, out);
  out.push(...intrigueOptions(state, k, mind, L, rng), ...faithOptions(state, k, mind, L, rng));
  return out;
}
function hasCommonFoe(state, t, target) {
  return opinion(state, t, target) < -20 || warsOf(state, t).some((w) => w.att.includes(target) || w.def.includes(target));
}

// ---------------------------------------------------------------- coronations
function crowns(state, k, mind, L, out) {
  const c = canCrown(state, k);
  if (c.ok) {
    const w = L.inc * 6 + 10 * L.legit - (c.prestige || 0) * L.prestige;
    out.push({ id: 'rank_coronation', label: 'Hold a coronation to a higher rank', worth: w, cost: c.gold || 0, gold: c.gold || 0, area: 'diplomacy', quiet: false,
      act: () => { const r = crown(state, k); if (r.ok) aiUse(state, k, 'rank_coronation'); return r; } });
  } else if ((k.legitimacy ?? 100) < 70) {
    const g = canCoronation(state, k);
    if (g.ok) out.push({ id: 'coronation', label: 'Hold a grand coronation', worth: PRESTIGE.coronationLegit * L.legit * (70 - (k.legitimacy ?? 70)) / 20 - PRESTIGE.coronation * L.prestige, cost: 0, gold: 0, lever: true, area: 'diplomacy',
      act: () => { const r = coronation(state, k); if (r.ok) aiUse(state, k, 'coronation'); return r; } });
  }
}
// ---------------------------------------------------------------- Great Power actions
function greatPower(state, k, mind, L, D, d0, out, rng) {
  if (!isGreatPower(state, k.id)) return;
  const do1 = (act, t, data, worth, label) => {
    const cost = GA[act].prestige * L.prestige + threatCost(k, GA[act].threat || 0, L, state);
    if (worth - cost <= 0 || !canGpAction(state, k.id, act, t, data).ok) return;
    out.push({ id: 'gp_' + act, label, worth: worth - cost, cost: 0, gold: 0, lever: true, area: 'diplomacy', quiet: false,
      act: () => { const r = gpAction(state, k.id, act, t, data, rng); if (r.ok) { aiUse(state, k, 'gp_action'); aiUse(state, k, 'gp_' + act); } return r; } });
  };
  for (const t of neighborsOf(state, k)) {
    const T = state.kingdoms[t]; if (!T?.alive || alliesOf(state, k.id).includes(t)) continue;
    const ratio = powerScore(state, t) / Math.max(1, powerScore(state, k.id));
    if (ratio < GA.demand_tribute.maxRatio && mayTurnOn(state, k, t)) {
      const rate = GA.demand_tribute.rate[0] + (GA.demand_tribute.rate[1] - GA.demand_tribute.rate[0]) * clamp(1 - ratio / GA.demand_tribute.maxRatio, 0, 1);
      do1('demand_tribute', t, {}, (T.stats?.prod?.gold || 0) * 30 * rate * Math.min(L.A, GA.demand_tribute.years * 12) * 0.6, `Demand tribute from ${T.name}`);
    }
    // a sphere: rivals need a casus belli to attack it, a buffer on our border
    do1('sphere', t, {}, L.inc * 1.5, `Draw ${T.name} into our sphere`);
  }
  // guarantee a weak neighbour under attack: a buffer kept alive
  for (const t of neighborsOf(state, k)) {
    if (!state.wars.some((w) => w.active && w.def.includes(t))) continue;
    if (powerScore(state, t) > powerScore(state, k.id) * 0.5) continue;
    do1('guarantee', t, {}, L.inc * 2, `Guarantee ${state.kingdoms[t].name}`);
  }
  void D; void d0;
}
// ---------------------------------------------------------------- vassals
function vassals(state, k, mind, L, out) {
  for (const v of vassalsOf(state, k.id)) {
    const V = state.kingdoms[v], t = vassalTreaty(state, k.id, v); if (!V?.alive || !t) continue;
    const lib = V.liberty || 0, inc = (V.stats?.prod?.gold || 0) * 30;
    // a rising (liberty over 80) costs the vassal's tribute and a war; tribute above the type's rate raises liberty
    const riseCost = inc * tributeRate(t) * L.A + L.inc * 3;
    if (vtypeOf(t) !== 'march' && (state.day - (t.data.tribSet || -1e9)) > DAYS_PER_YEAR) {
      if (lib < 45 && tributeRate(t) < VASSAL_TYPES[vtypeOf(t)].rate + 0.15) {
        const w = inc * 0.05 * L.A - riseCost * clamp((lib + 10 - 50) / 30, 0, 1);
        if (w > 0) out.push({ id: 'vassal_tribute', label: `Raise the tribute of ${V.name}`, worth: w, cost: 0, gold: 0, lever: true, area: 'diplomacy', act: () => { const r = changeTribute(state, k, v, +1); if (r.ok) { t.data.tribSet = state.day; aiUse(state, k, 'vassal_tribute_set'); } return r; } });
      } else if (lib > 65 && tributeRate(t) > 0) {
        const w = riseCost * clamp((lib - 60) / 20, 0, 1) - inc * 0.05 * L.A;
        if (w > 0) out.push({ id: 'vassal_tribute', label: `Ease the tribute of ${V.name}`, worth: w, cost: 0, gold: 0, lever: true, area: 'diplomacy', act: () => { const r = changeTribute(state, k, v, -1); if (r.ok) { t.data.tribSet = state.day; aiUse(state, k, 'vassal_tribute_set'); } return r; } });
      }
    }
    if (t.data.ward == null && lib < 50) out.push({ id: 'vassal_ward', label: `Take a ward from ${V.name}`, worth: L.inc * 0.3, cost: 0, gold: 0, lever: true, area: 'diplomacy', act: () => { const r = demandWard(state, k, v); if (r.ok) aiUse(state, k, 'vassal_ward'); return r; } });
    if (canIntegrate(state, k, v).ok) {
      const y = V.provinces.reduce((s, pid) => s + (state.provinces[pid].stats?.prod?.gold || 0) * 30, 0);
      out.push({ id: 'vassal_integrate', label: `Integrate ${V.name}`, worth: y * L.A * 0.6 - inc * tributeRate(t) * L.A, cost: 0, gold: 0, lever: true, area: 'diplomacy', quiet: false, act: () => { const r = startIntegration(state, k, v); if (r.ok) aiUse(state, k, 'vassal_annex_start'); return r; } });
    }
    // release a vassal that will rise anyway: a friend instead of a war
    if (lib > VASSALS.rebelAbove - 5 && powerScore(state, v) > powerScore(state, k.id) * 0.35) {
      out.push({ id: 'vassal_release', label: `Release ${V.name}`, worth: L.inc * 3 - inc * tributeRate(t) * 12, cost: 0, gold: 0, lever: true, area: 'diplomacy', quiet: false, act: () => { const r = releaseVassal(state, k, v); if (r.ok) aiUse(state, k, 'vassal_release'); return r; } });
    }
  }
}
// ---------------------------------------------------------------- tribes (frontier diplomacy)
function tribes(state, k, mind, L, out) {
  if (!state.tribes?.length || (state.day + k.id) % 60 >= 31) return;
  const mine = new Set(k.provinces);
  for (const t of state.tribes) {
    if (t.settled != null || t.camp == null) continue;
    const camp = state.provinces[t.camp]; if (!camp) continue;
    const near = camp.neighbors.some((n) => mine.has(n.id)) || camp.neighbors.some((n) => state.provinces[n.id].neighbors.some((m) => mine.has(m.id)));
    if (!near) continue;
    const g = goodwill(t, k.id);
    // a raid on us costs about half a month's income; raids stop above goodwill 50 (drifts back 0.5 a month)
    const raidLoss = L.inc * 0.5 * TB.raidChance * Math.min(L.H, 24) * 1.5;
    if (g <= TB.noRaidAbove + 5) out.push({ id: 'tribe_gift', label: `Send gifts to the ${t.name}`, worth: raidLoss * Math.min(1, TB.giftGoodwill / Math.max(1, TB.noRaidAbove + 1 - g)), cost: TB.giftGold, gold: TB.giftGold, area: 'diplomacy', act: () => { const r = giftTribe(state, k, t); if (r.ok) aiUse(state, k, 'tribe_gift'); return r; } });
    if (canMarryTribe(state, k, t).ok) out.push({ id: 'tribe_marry', label: `Marry into the ${t.name}`, worth: raidLoss + L.inc, cost: 0, gold: 0, lever: true, area: 'diplomacy', act: () => { const r = marryTribe(state, k, t); if (r.ok) aiUse(state, k, 'tribe_marry'); return r; } });
    if (canAnnexTribe(state, k, t).ok) out.push({ id: 'tribe_annex', label: `Take the ${t.name} into the realm`, worth: L.inc * 2, cost: 0, gold: 0, lever: true, area: 'diplomacy', quiet: false, act: () => { const r = annexTribe(state, k, t); if (r.ok) aiUse(state, k, 'tribe_annex'); return r; } });
    if (g >= 30 && !(k.horseTrade > state.day) && (mind.atWar || mind.plan?.type === 'prepare')) out.push({ id: 'tribe_horses', label: `Trade for the ${t.name}'s horses`, worth: L.inc * 0.4 * 0.2 * 60 * 0.3, cost: TB.horseTradeCost, gold: TB.horseTradeCost, area: 'diplomacy', act: () => { const r = horseTrade(state, k, t); if (r.ok) aiUse(state, k, 'tribe_horse'); return r; } });
    // a warband: 600 men for a year, priced at what raising and keeping the same men would cost (no muster, no
    // lasting upkeep), wanted while a war is fought or prepared and the army is short of its target
    const warNeed = mind.atWar || mind.plan?.type === 'prepare';
    const raise = TB.hireMen * ((UNITS.spearman?.cost?.gold || 9) * (k.priceLevel || 1) + (mind.soldierMonth || 0.3) * 12);
    const gapShare = Math.min(1, (mind.armyGap || 0) / TB.hireMen);
    if (warNeed && gapShare > 0 && canHireWarband(state, k, t).ok) out.push({ id: 'tribe_hire', label: `Hire a warband of the ${t.name}`, worth: raise * gapShare * (mind.atWar ? 1.3 : 1), cost: TB.hireCost, gold: TB.hireCost, priority: mind.atWar && gapShare >= 1, area: 'war', act: () => { const r = hireWarband(state, k, t, 1); if (r.ok) { aiUse(state, k, 'tribe_hire'); mind.stats.warbandsHired = (mind.stats.warbandsHired || 0) + 1; mind.stats.warbandGold = (mind.stats.warbandGold || 0) + TB.hireCost; } return r; } });
    // goodwill toward a hire: gifts are worth part of the saving when a war wants men and the tribe is not yet willing
    if (warNeed && gapShare > 0 && g < 40 && g + TB.giftGoodwill * 3 >= 40) out.push({ id: 'tribe_gift', label: `Send gifts to the ${t.name} (to hire them)`, worth: Math.max(0, raise * gapShare - TB.hireCost) * TB.giftGoodwill / Math.max(1, 40 - g), cost: TB.giftGold, gold: TB.giftGold, area: 'diplomacy', act: () => { const r = giftTribe(state, k, t); if (r.ok) aiUse(state, k, 'tribe_gift'); return r; } });
    // a paid raid on the realm we are about to attack (a 30% chance it is traced back: retribution)
    const tgt = mind.plan?.type === 'prepare' ? mind.plan.target : null;
    if (tgt != null && state.kingdoms[tgt]?.alive && g >= 20) {
      const T = state.kingdoms[tgt];
      const w = (T.stats?.prod?.gold || 0) * 30 * 0.5 * 0.5 - 0.3 * L.inc * 2;
      out.push({ id: 'tribe_raid', label: `Pay the ${t.name} to raid ${T.name}`, worth: w, cost: TB.raidCost, gold: TB.raidCost, area: 'intrigue', act: () => { const r = payRaid(state, k, t, tgt); if (r.ok) aiUse(state, k, 'tribe_raid'); return r; } });
    }
  }
  void treatiesOf;
}
