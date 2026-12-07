import { kinAvenge } from '../dynasty/kin.js';
import { addHonor } from '../diplomacy/standing.js';
import { HONOR } from '../data/diplo.js';
// Prisoners of war (patch 1.1, approved by Rajko). After every battle between kingdoms, auto-resolved or manual,
// 10-25% of the loser's dead were in fact taken prisoner (more when the winner's cavalry rode down the fleeing,
// and every man of a surrounded block that surrendered). The victor decides: Release, Recruit or Execute.
// An enemy general who survived a rout may be captured: Ransom, keep as Hostage, or Execute. See DECISION_LOG D-040.
import { UNITS } from '../data/units.js';
import { unitCount } from './combat.js';
import { armyCaps } from './armies.js';
import { isNobleUnit } from '../economy/strata.js';
import { remember, adjust } from '../diplomacy/relations.js';
import { chronicle, notify, activity } from '../events/history.js';
import { warsOf, sideOf } from '../diplomacy/wars.js';

export const PRISONERS = { minShare: 0.1, maxShare: 0.25, pursuitBonus: 0.05, recruitShare: 0.2, returnDays: 90, executeMorale: 5, ransomBase: 400, ransomPerSkill: 120 };

/** Work out who was captured; mutates res (res.prisoners, res.generalCaptured). */
export function takePrisoners(state, res, att, def, aK, dK, rng) {
  const lost = res.winner === 'attacker' ? 'defender' : 'attacker';
  const loserK = lost === 'attacker' ? aK : dK, winnerK = lost === 'attacker' ? dK : aK;
  if (loserK == null || winnerK == null || loserK < 0 || winnerK < 0) return null;
  const side = res[lost];
  const winSide = res[lost === 'attacker' ? 'defender' : 'attacker'];
  let cav = 0; for (const t in winSide.survivors || {}) if (UNITS[t]?.cls === 'cavalry') cav += winSide.survivors[t];
  const share = PRISONERS.minShare + rng.next() * (PRISONERS.maxShare - PRISONERS.minShare) + (cav > 200 ? PRISONERS.pursuitBonus : 0);
  const sur = res.surrendered ? res.surrendered[lost === 'attacker' ? 0 : 1] : {};
  const units = {};
  for (const t in side.losses || {}) {
    if (UNITS[t]?.noRecruit || UNITS[t]?.cls === 'siege') continue;
    const n = Math.min(side.losses[t], Math.floor((side.losses[t] - (sur[t] || 0)) * share + (sur[t] || 0)));
    if (n > 0) units[t] = n;
  }
  const total = unitCount(units);
  // a general who lived through the rout may be taken
  let general = null;
  const losers = lost === 'attacker' ? att : def;
  if (!res.generalSlain) {
    const g = losers.map((a) => a.general).find((id) => id != null && state.chars[id]?.alive);
    if (g != null && rng.chance(cav > 300 ? 0.3 : 0.15)) general = g;
  }
  if (!total && general == null) return null;
  res.prisoners = { units, total, from: loserK, by: winnerK };
  if (general != null) res.generalCaptured = general;
  return res.prisoners;
}

/** AI choice by personality (approved): conquerors execute or recruit, diplomats release, merchants ransom. */
export function aiPrisonerChoice(state, k, pr) {
  const p = k.personality;
  const soldiers = p === 'conqueror' ? (pr.total > 400 ? 'execute' : 'recruit') : p === 'diplomat' ? 'release' : p === 'expansionist' || p === 'defender' ? 'recruit' : 'release';
  const general = pr.general == null ? null : p === 'merchant' ? 'ransom' : p === 'conqueror' ? 'hostage' : p === 'manipulator' ? 'hostage' : 'ransom';
  return { soldiers, general };
}

/** Apply the decision. army: the winner's army id (recruits join it), may be null. */
export function resolvePrisoners(state, pr, choice, rng) {
  const W = state.kingdoms[pr.by], L = state.kingdoms[pr.from];
  if (!W?.alive) return;
  const out = [];
  const send = (units) => { if (!L?.alive || !unitCount(units)) return; (state.prisonerReturns || (state.prisonerReturns = [])).push({ k: L.id, units, day: state.day + PRISONERS.returnDays }); };
  if (choice.soldiers === 'release') {
    send(pr.units);
    addHonor(state, W, HONOR.releasePrisoners); if (L?.alive) { adjust(state, L.id, W.id, { trust: 5, hostility: -4 }); }
    out.push(`released ${pr.total} prisoners`);
  } else if (choice.soldiers === 'recruit') {
    const join = {}, back = {};
    for (const t in pr.units) {
      if (isNobleUnit(t) || UNITS[t].gunpowder) {
        back[t] = pr.units[t];
        continue;
      }
      const n = Math.floor(pr.units[t] * PRISONERS.recruitShare);
      if (n) join[t] = n;
      if (pr.units[t] - n) back[t] = pr.units[t] - n;
    }
    const a = pr.army != null ? state.armies[pr.army] : null;
    // turncoats join the winning army up to its size cap (1.1 integration fix); the rest man the capital's walls
    let room = a && a.owner === W.id ? Math.max(0, armyCaps(state, W).size - unitCount(a.units)) : 0;
    const capP = state.provinces[W.capital];
    for (const t in join) {
      const n = Math.min(room, join[t]); room -= n;
      if (n > 0) a.units[t] = (a.units[t] || 0) + n;
      if (join[t] - n > 0 && capP) capP.garrison[t] = (capP.garrison[t] || 0) + join[t] - n;
    }
    if (a && a.owner === W.id && unitCount(join) > 0) { a.morale = Math.max(10, (a.morale ?? 100) - 10); a.turncoats = { until: state.day + 360 }; }
    send(back);
    out.push(`pressed ${unitCount(join)} prisoners into service and let ${unitCount(back)} go home`);
  } else if (choice.soldiers === 'execute') {
    addHonor(state, W, HONOR.executePrisoners, 'executed prisoners');
    for (const k of state.kingdoms) if (k.alive && k.id !== W.id) adjust(state, k.id, W.id, { trust: -3, fear: 4 });
    if (L?.alive) {
      remember(state, L.id, W.id, 'executed_prisoners');
      for (const k of state.kingdoms) if (k.alive && k.id !== W.id && k.id !== L.id && k.religion === L.religion) adjust(state, k.id, W.id, { trust: -4, hostility: 6 });
    }
    if (pr.army != null && state.armies[pr.army]) state.armies[pr.army].bloodied = true; // +5 morale next battle
    out.push(`put ${pr.total} prisoners to the sword`);
  }
  if (pr.general != null) {
    const c = state.chars[pr.general];
    if (c?.alive) {
      if (choice.general === 'ransom' && L?.alive) {
        const gold = Math.round(PRISONERS.ransomBase + PRISONERS.ransomPerSkill * (c.skills.martial || 0));
        const paid = Math.min(Math.max(0, L.res.gold), gold); L.res.gold -= paid; W.res.gold += paid;
        out.push(`ransomed ${c.name} for ${paid} gold`);
      } else if (choice.general === 'hostage' && L?.alive) {
        c.captive = { by: W.id, day: state.day }; c.post = null; for (const a of Object.values(state.armies)) if (a.general === c.id) a.general = null;
        (state.hostages || (state.hostages = [])).push({ char: c.id, by: W.id, from: L.id, day: state.day });
        for (const w of warsOf(state, W.id)) { const sw = sideOf(w, W.id), sl = sideOf(w, L.id); if (sw && sl && sw !== sl) w.points[sw] += 10; }
        out.push(`holds ${c.name} hostage`);
      } else if (choice.general === 'execute') {
        kinAvenge(state, c, state.chars[W.rulerId]); // 1.4.2 Rival bond
        c.alive = false; c.died = state.day; c.deathCause = 'executed'; state.deathQueue = state.deathQueue || []; state.deathQueue.push(c.id);
        if (L?.alive) { L.legitimacy = Math.max(0, L.legitimacy - 10); remember(state, L.id, W.id, 'assassination'); }
        addHonor(state, W, HONOR.executeGeneral, 'executed a captured general');
        for (const k of state.kingdoms) if (k.alive && k.id !== W.id) adjust(state, k.id, W.id, { trust: -6 });
        out.push(`executed the captured general ${c.name}`);
      }
    }
  }
  if (out.length) {
    const text = `${W.name} ${out.join(' and ')} after the battle${L ? ' against ' + L.name : ''}.`;
    chronicle(state, 'prisoners', text, [W.id, L?.id].filter((x) => x != null), choice.soldiers === 'execute' || choice.general === 'execute' ? 2 : 1);
    if (L?.isPlayer) notify(state, text, choice.soldiers === 'execute' ? 'bad' : 'info', 'military');
    if (!W.isPlayer) activity(state, W.id, text, 'Prisoners of war.');
  }
}

/** Monthly: released prisoners reach home; hostages are freed once their captors are at peace with their realm. */
export function prisonersMonthly(state) {
  if (state.prisonerReturns?.length) {
    const keep = [];
    for (const r of state.prisonerReturns) {
      const K = state.kingdoms[r.k];
      if (!K?.alive) continue;
      if (state.day < r.day) { keep.push(r); continue; }
      const cap = state.provinces[K.capital]; if (cap) for (const t in r.units) cap.garrison[t] = (cap.garrison[t] || 0) + r.units[t];
      if (K.isPlayer) notify(state, `${unitCount(r.units)} of our men, released by the enemy, have come home to ${cap?.name}.`, 'info', 'military');
    }
    state.prisonerReturns = keep;
  }
  if (state.hostages?.length) {
    state.hostages = state.hostages.filter((h) => {
      const c = state.chars[h.char];
      if (!c?.alive || !state.kingdoms[h.from]?.alive) { if (c) c.captive = null; return false; }
      const atWar = state.wars.some((w) => w.active && ((w.att.includes(h.by) && w.def.includes(h.from)) || (w.def.includes(h.by) && w.att.includes(h.from))));
      if (atWar) return true;
      c.captive = null; chronicle(state, 'prisoners', `${c.name} was released by ${state.kingdoms[h.by]?.name} with the peace.`, [h.by, h.from], 1);
      return false;
    });
  }
}
