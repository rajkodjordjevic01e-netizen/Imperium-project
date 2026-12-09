// 1.4.6 Reckoner: the court (design section 6.2, "houses"). The noble houses are priced like everything else: a house's
// loyalty is worth the civil war it would start (its baronies and a war at home) and the yield its barons skim while
// disloyal. Gifts, dowries and the Royal Court are bought by the Exchequer when that worth beats their gold; the free
// levers (council seats, titles, prison, private wars, the King's Peace, the succession law) are set here monthly.
import { HOUSES as H, COUNCIL, LEGIT, COURT, DOWRIES, giftLoyalty, SUCCESSION_LAWS } from '../data/nobles.js';
import { PRIVATE_WAR as PW } from '../data/diplo.js';
import { clamp } from '../core/util.js';
import {
  housesOf, headOf, baronies, housePower, houseLoyalty, councilSeats, giftHouse, grantTitle, arrangeMarriage, marriageCandidatesFor,
  imprison, release, setCourtSpend, lawOf, canChangeLaw, changeLaw, isDisloyal,
} from '../nobles/houses.js';
import { privateWarsOf, grudge, forbidPrivateWar, arbitratePrivateWar, brokerMarriage, setKingsPeace, usurperPlotMult } from '../nobles/privatewars.js';
import { findHeir, isAdult, age } from '../dynasty/characters.js';
import { aiUse } from '../dev/usage.js';
import { provinceYield } from './model.js';
import { decide } from './explain.js';

const RISK_MONTHS = 36; // how far ahead a conspiracy is feared

/** Yield of a house's baronies (crowns a month). */
const houseYield = (state, k, h) => baronies(state, h).reduce((s, p) => s + (p.stats ? provinceYield(state, k, p) : 0), 0);
/** Chance that the house rises within three years at loyalty `loy` (the game's conspiracy rule, not a guess). */
export function houseRevoltChance(state, k, h, loy = h.loyalty, consp = h.conspiracy || 0) {
  if (h.imprisoned || loy >= H.conspiracyAt) return 0;
  const rate = (H.conspiracyAt - loy) * H.conspiracyRate * ((k.legitimacy ?? 60) < LEGIT.low ? 2 : 1) * (headOf(state, h)?.traits.includes('ambitious') ? 1.5 : 1) * usurperPlotMult(state, h, k);
  return clamp(RISK_MONTHS * rate / Math.max(1, 100 - consp), 0, 1);
}
/** Expected cost (crowns) of a house at a given loyalty: its rising, and the skim and lost levies of a disloyal baron. */
function houseCost(state, k, h, loy, L) {
  const y = houseYield(state, k, h);
  const rising = y * L.A * 0.6 + L.inc * 3; // its baronies secede and a civil war follows
  const skim = loy < H.disloyal ? y * 0.1 * L.A * (1 - loy / H.disloyal) : 0;
  return houseRevoltChance(state, k, h, loy) * rising + skim;
}
/** Worth of `dl` more loyalty for a house (fading gifts count at 60% over the horizon). */
export const loyaltyWorth = (state, k, h, dl, L, keep = 0.6) => houseCost(state, k, h, h.loyalty, L) - houseCost(state, k, h, h.loyalty + dl * keep, L);

// ---------------------------------------------------------------- purchases (taken by the Exchequer)
export function courtOptions(state, k, mind, L) {
  const out = [];
  const hs = housesOf(state, k).filter((h) => !h.imprisoned); if (!hs.length) return out;
  for (const h of hs) {
    // a gift: the size with the best worth per crown
    let best = null;
    for (const g of [500, 2000, 5000]) { const w = loyaltyWorth(state, k, h, giftLoyalty(g), L); if (w > 0 && (!best || w / g > best.w / best.g)) best = { g, w }; }
    if (best) out.push({ id: 'gift_house', label: `Gift ${best.g} crowns to ${h.name}`, worth: best.w, cost: best.g, gold: best.g, area: 'court', act: () => { const r = giftHouse(state, k, h, best.g); if (r.ok) aiUse(state, k, 'house_gift'); return r; } });
    // a marriage lasts while the couple lives (counted in full)
    if (!h.marriage && marriageCandidatesFor(state, k, h)) {
      let bm = null;
      DOWRIES.forEach((d, i) => { const w = loyaltyWorth(state, k, h, [10, 15, 20][i], L, 1); if (w > 0 && (!bm || w / d > bm.w / bm.d)) bm = { d, w }; });
      if (bm) out.push({ id: 'house_marriage', label: `Marry into ${h.name}`, worth: bm.w, cost: bm.d, gold: bm.d, area: 'court', act: () => { const r = arrangeMarriage(state, k, h, bm.d); if (r.ok) aiUse(state, k, 'house_marriage'); return r; } });
    }
  }
  // feuds: a crown-brokered marriage before two houses go to war (their baronies would burn)
  for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) {
    const a = hs[i], b = hs[j]; if (grudge(a, b) < PW.threshold - 12 || (k.kingsPeace && (k.legitimacy ?? 0) >= PW.kingsPeaceLegit)) continue;
    const w = (houseYield(state, k, a) + houseYield(state, k, b)) * PW.devastation * 18;
    out.push({ id: 'feud_marriage', label: `Broker a marriage between ${a.name} and ${b.name}`, worth: w, cost: 1000, gold: 1000, area: 'court', act: () => { const r = brokerMarriage(state, k, a, b); if (r?.ok !== false) aiUse(state, k, 'feud_marriage'); return { ok: r?.ok !== false }; } });
  }
  return out;
}

// ---------------------------------------------------------------- free levers (monthly)
/** Worth of a house's specialty on the council (its bonus to the realm). */
function specialtyWorth(state, k, mind, h, L) {
  const b = COUNCIL.bonus[h.specialty] || {};
  let w = 0;
  if (b.tax) w += L.inc * b.tax * L.A;
  if (b.civilResearch) w += L.inc * 0.3 * b.civilResearch * L.A;
  if (b.infAtt) w += (mind.atWar || mind.plan?.type === 'prepare' ? L.inc * 0.5 : L.inc * 0.05) * L.A * 0.06;
  if (b.stability) w += L.inc * 0.02 * L.A;
  if (b.spyAtt) w += L.inc * 0.01 * L.A;
  return w;
}
export function courtMonthly(state, k, mind, L) {
  const hs = housesOf(state, k); if (!hs.length) return;
  // council: a seat is worth the house's specialty and the loyalty it holds. A seated house keeps its seat unless a
  // candidate is clearly worth more than what the dismissal costs (its seat's loyalty and a grievance of 8).
  const seats = councilSeats(state, k);
  const free = hs.filter((h) => !h.imprisoned);
  const seated = free.filter((h) => h.seat);
  const keep = (h) => specialtyWorth(state, k, mind, h, L) + (houseCost(state, k, h, h.loyalty - COUNCIL.loyalty - 8 * 0.6, L) - houseCost(state, k, h, h.loyalty, L));
  const gain = (h) => specialtyWorth(state, k, mind, h, L) + loyaltyWorth(state, k, h, COUNCIL.loyalty, L, 1);
  const cands = free.filter((h) => !h.seat).map((h) => ({ h, w: gain(h) })).sort((a, b) => b.w - a.w || (a.h.id < b.h.id ? -1 : 1));
  for (const c of cands) {
    if (seated.length < seats) { c.h.seat = true; seated.push(c.h); k.modsDirty = true; continue; }
    const worst = seated.map((h) => ({ h, w: keep(h) })).sort((a, b) => a.w - b.w)[0];
    if (worst && c.w > worst.w * 1.5 + L.inc * 0.5) {
      worst.h.seat = false; worst.h.grievances.push({ v: -8, from: state.day, until: state.day + H.grievanceDays, why: 'dismissed from the council' });
      c.h.seat = true; seated.splice(seated.indexOf(worst.h), 1, c.h); k.modsDirty = true;
      decide(state, k, mind, 'court', `Gave ${worst.h.name}'s council seat to ${c.h.name}.`, 'Their counsel is worth more.', { quiet: true });
    }
    break; // one change a month at most
  }
  // titles cost nothing: grant them where loyalty is worth most
  const titled = hs.filter((h) => h.title).length;
  if (titled < Math.ceil(hs.length / 2)) {
    const c = hs.filter((h) => !h.title && !h.imprisoned).map((h) => ({ h, w: loyaltyWorth(state, k, h, 5, L, 1) + 1 })).sort((a, b) => b.w - a.w || (a.h.id < b.h.id ? -1 : 1))[0];
    if (c && grantTitle(state, k, c.h).ok) aiUse(state, k, 'title_granted');
  }
  // conspirators: arrest (other houses take a grievance of 4) or let the Exchequer buy them off, whichever costs less
  for (const h of hs) {
    if (h.imprisoned || (h.conspiracy || 0) < 50) continue;
    const others = hs.filter((o) => o !== h && !o.imprisoned);
    const arrestCost = others.reduce((s, o) => s + (houseCost(state, k, o, o.loyalty - 4 * 0.6, L) - houseCost(state, k, o, o.loyalty, L)), 0) + houseYield(state, k, h) * 0.1 * L.A;
    const buyCost = 5000 * L.gp + houseCost(state, k, h, h.loyalty + 15 * 0.6, L);
    if (arrestCost < buyCost || k.res.gold < 5000) { if (imprison(state, k, h).ok) { aiUse(state, k, 'house_imprisoned'); decide(state, k, mind, 'court', `Threw the head of ${h.name} into prison.`, `A conspiracy was close to rising (${Math.round(h.conspiracy)}%).`); } }
  }
  // release a prisoner once the house would not plot again on release
  for (const h of hs) {
    if (!h.imprisoned) continue;
    h.imprisoned = false; const loy = houseLoyalty(state, h); h.imprisoned = true;
    if (loy >= H.conspiracyAt + 5 && release(state, k, h).ok) aiUse(state, k, 'house_released');
  }
  // Royal Court spending (a lever): the level whose loyalty and legitimacy are worth more than its share of income
  if ((state.day + k.id * 3) % 360 < 31) {
    let best = k.courtSpend || 0, bw = -Infinity;
    for (const pct of [0, COURT.minPct, 5, 7, COURT.maxPct]) {
      const dl = (pct - (k.courtSpend || 0)) * COURT.loyaltyPerPct;
      let w = 0; for (const h of hs) if (!h.imprisoned) w += houseCost(state, k, h, h.loyalty, L) - houseCost(state, k, h, h.loyalty + dl, L);
      const legit = (k.legitimacy ?? 60) + (pct - (k.courtSpend || 0)) * LEGIT.courtPerPct / LEGIT.regression;
      w += legitimacyWorth(k, legit, L) - legitimacyWorth(k, k.legitimacy ?? 60, L);
      w -= (pct - (k.courtSpend || 0)) / 100 * L.inc * L.A * L.gp;
      if (w > bw + 1e-6) { bw = w; best = pct; }
    }
    if (best !== (k.courtSpend || 0)) { setCourtSpend(state, k, best); decide(state, k, mind, 'court', `Set the Royal Court to ${best}% of income.`, 'Loyalty and legitimacy are worth that much.', { quiet: true }); }
  }
  privateWarCrown(state, k, mind, L);
  successionLaw(state, k, mind);
  baronFocus(state, k, mind);
}
/** Legitimacy priced by its effects: pretenders under 30, doubled plotting under 50, the tax bonus at 80+. */
function legitimacyWorth(k, legit, L) {
  let w = 0;
  if (legit < LEGIT.crisis) w -= L.inc * 6 * LEGIT.pretenderChance * 36;
  if (legit < LEGIT.low) w -= L.inc * 4;
  if (legit >= LEGIT.high) w += L.inc * 0.05 * L.A;
  return w;
}
/** Private wars between houses: forbid when legitimacy allows (free), else arbitrate when the burning costs more. */
function privateWarCrown(state, k, mind, L) {
  for (const w of privateWarsOf(state, k)) {
    if (w.crown !== 'allow') continue;
    const A = state.houses[w.a], B = state.houses[w.b];
    const burn = (houseYield(state, k, A) + houseYield(state, k, B)) * PW.devastation * 12;
    if ((k.legitimacy ?? 0) >= PW.forbidLegit) { forbidPrivateWar(state, k, w.id); aiUse(state, k, 'private_war_forbid'); continue; }
    const lose = A.renown >= B.renown ? B : A;
    if ((k.prestige || 0) >= PW.arbitratePrestige + 5 && burn > loyaltyWorth(state, k, lose, 10, L)) { arbitratePrivateWar(state, k, w.id); aiUse(state, k, 'private_war_arbitrate'); continue; }
    w.crown = 'allowed'; aiUse(state, k, 'private_war_allow');
  }
  // the King's Peace: -5 loyalty for every house against the private wars it prevents
  if ((state.day + k.id) % 360 < 31 && hs2(state, k).length >= 4) {
    const hs = hs2(state, k);
    const hot = hs.flatMap((a, i) => hs.slice(i + 1).map((b) => [a, b])).filter(([a, b]) => grudge(a, b) >= PW.threshold - 15);
    const gain = hot.reduce((s, [a, b]) => s + (houseYield(state, k, a) + houseYield(state, k, b)) * PW.devastation * 12, 0);
    const cost = hs.reduce((s, h) => s + houseCost(state, k, h, h.loyalty + (k.kingsPeace ? 5 : -5), L) - houseCost(state, k, h, h.loyalty, L), 0);
    const on = (k.legitimacy ?? 0) >= PW.kingsPeaceLegit && gain > Math.abs(cost) * 1.2;
    if (on !== !!k.kingsPeace) { setKingsPeace(state, k, on); aiUse(state, k, 'kings_peace'); }
  }
}
const hs2 = (state, k) => housesOf(state, k).filter((h) => !h.imprisoned);
/** The succession law: a weak heir and loyal houses favour an election; a young heir and an old ruler, seniority. */
function successionLaw(state, k, mind) {
  if ((state.day + k.id * 11) % 3600 >= 31 || k.tribal || k.government === 'commonwealth') return;
  const law = lawOf(k), heir = findHeir(state, k), ruler = state.chars[k.rulerId];
  const hs = housesOf(state, k);
  const weak = !heir || !isAdult(state, heir) || (heir.skills.admin + heir.skills.diplomacy + heir.skills.martial) < 10;
  const loyal = hs.length ? hs.filter((h) => h.loyalty >= 50).length / hs.length : 0;
  let want = null;
  if (law === 'primogeniture' && weak && loyal >= 0.6) want = 'elective';
  else if (law === 'primogeniture' && heir && !isAdult(state, heir) && ruler && age(state, ruler) >= 55) want = 'seniority';
  else if (law !== 'primogeniture' && heir && isAdult(state, heir) && !weak && loyal < 0.4) want = 'primogeniture';
  if (want && canChangeLaw(state, k, want).ok && changeLaw(state, k, want).ok) { aiUse(state, k, 'succession_law'); decide(state, k, mind, 'court', `Changed the succession law to ${SUCCESSION_LAWS[want]?.name || want}.`, weak ? 'The heir is weak.' : 'Secure the line.'); }
}
/** Barons' focus: faith where the people hold another creed, military on the front of a planned war, else economy. */
function baronFocus(state, k, mind) {
  if ((state.day + k.id) % 180 >= 31) return;
  const front = new Set();
  const T = mind.plan?.target != null ? state.kingdoms[mind.plan.target] : null;
  if (T && ['prepare', 'conquest', 'war'].includes(mind.plan.type)) for (const pid of k.provinces) if (state.provinces[pid].neighbors.some((n) => state.provinces[n.id].owner === T.id)) front.add(pid);
  for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (pid === k.capital || p.focusSetByPlayer) continue;
    const want = p.religion !== k.religion ? 'faith' : front.has(pid) ? 'military' : (p.stats?.foodRatio ?? 1) < 0.9 ? 'growth' : 'economy';
    if (p.focus !== want) { p.focus = want; p.focusSetByAi = true; }
  }
}
/** A house demands something: accept when the loyalty it buys is worth more than what it costs. */
export function answerHouseDemand(state, k, h, d, L) {
  if (d.kind === 'gold') return k.res.gold > d.gold * 1.5 && loyaltyWorth(state, k, h, 8 - H.refuseGrievance, L) > d.gold * L.gp;
  if (d.kind === 'seat') return housesOf(state, k).filter((x) => x.seat).length < councilSeats(state, k);
  if (d.kind === 'title') return true;
  if (d.kind === 'land') { const p = state.provinces[d.pid]; return !!p && isDisloyal(h) && loyaltyWorth(state, k, h, 8 - H.refuseGrievance, L) > (p.stats ? provinceYield(state, k, p) * 0.1 * L.A : 0); }
  return true;
}
