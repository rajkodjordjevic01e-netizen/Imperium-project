// @ts-check
// 1.4.2 Crown Lands (Rajko 2026-12-07): a few provinces besides the capital that the crown rules by hand (p.direct).
// Limited slots, contiguous with the capital, taking land from a house costs loyalty and a year of the province's
// income, and every government names and shapes them differently (data/nobles.js CROWN).
import { CROWN } from '../data/nobles.js';
import { housesOf, houseOf, addGrievance, addGift, grantProvince, isLoyal } from '../nobles/houses.js';
import { rankOf } from '../culture/ranks.js';
import { provinceGoldMonth } from './autonomy.js';
import { aiControlled, DAYS_PER_YEAR } from '../core/util.js';
import { chronicle } from '../events/history.js';
import { aiUse } from '../dev/usage.js';

export const crownGov = (k) => CROWN.govs[k.government] || { name: 'Crown Lands', slots: 0 };
export const crownName = (k) => crownGov(k).name;
export const isCrownLand = (k, p) => !!k && p.owner === k.id && p.id !== k.capital && !!p.direct;
export const crownLands = (state, k) => k.provinces.map((id) => state.provinces[id]).filter((p) => isCrownLand(k, p));

/** Slots for crown lands besides the capital, with the reasons (for the tooltip). */
export function crownSlotRows(state, k) {
  const pal = state.provinces[k.capital]?.buildings?.palace || 0, cen = k.techs?.centralization || 0, bur = k.techs?.bureaucracy || 0, g = crownGov(k);
  const rows = [['Base', CROWN.base], ['Palace levels', CROWN.palace.filter((x) => pal >= x).length], ['Realm rank', CROWN.rank[rankOf(k)] || 0],
    ['Centralization', CROWN.centralization.filter((x) => cen >= x).length], [g.name, g.slots || 0]];
  if (g.bureaucracy) rows.push(['Bureaucracy', g.bureaucracy.filter((x) => bur >= x).length]);
  return rows;
}
export const crownSlots = (state, k) => Math.max(0, crownSlotRows(state, k).reduce((a, [, v]) => a + v, 0));
/** Admin capacity the crown lands use. */
export const crownAdmin = (state, k) => crownLands(state, k).length * CROWN.adminPer * (crownGov(k).adminMult || 1);
/** Price of taking a province into the crown lands: gold (or piety under a Theocracy). */
export function crownPrice(state, k, p) {
  const gold = Math.round(provinceGoldMonth(p) * CROWN.incomeMonths * (p.baron ? 1 : 1));
  return crownGov(k).pietyCost ? { piety: Math.round(gold / 5) } : { gold };
}
export function canTakeCrown(state, k, p) {
  if (p.owner !== k.id || p.controller !== k.id) return { ok: false, reason: 'You must hold this province.' };
  if (p.id === k.capital || p.direct) return { ok: false, reason: 'Already ruled by the crown.' };
  if (k.tribal && !crownGov(k).name) return { ok: false, reason: 'Not available.' };
  const used = crownLands(state, k).length, slots = crownSlots(state, k);
  if (used >= slots) return { ok: false, reason: `All ${slots} ${crownName(k)} slots are used.` };
  const near = p.neighbors.some((n) => !n.sea && (n.id === k.capital || isCrownLand(k, state.provinces[n.id])));
  if (!near) return { ok: false, reason: `${crownName(k)} must border the capital or other crown land.` };
  const g = crownGov(k);
  if (g.tradeOnly && !p.coastal && !(p.buildings?.roads > 0)) return { ok: false, reason: 'Only coastal provinces or provinces with roads can be Signoria holdings.' };
  if (g.councilVote && p.baron) {
    const seated = housesOf(state, k).filter((h) => h.seat);
    if (seated.length && seated.filter((h) => h.loyalty >= 50 && h.id !== p.baron).length * 2 < seated.length) return { ok: false, reason: 'The council will not vote to take land from a house (needs half the councillors loyal).' };
  }
  const price = crownPrice(state, k, p);
  if (price.gold && k.res.gold < price.gold) return { ok: false, reason: `Costs ${price.gold} gold (a year of the province's income).` };
  if (price.piety && (k.piety || 0) < price.piety) return { ok: false, reason: `Costs ${price.piety} piety.` };
  return { ok: true, price };
}
export function takeCrown(state, k, p) {
  const c = canTakeCrown(state, k, p); if (!c.ok) return c;
  if (c.price.gold) k.res.gold -= c.price.gold; if (c.price.piety) k.piety -= c.price.piety;
  const h = houseOf(state, p.baron), mult = crownGov(k).takeMult || 1;
  if (h) {
    addGrievance(state, h, CROWN.takeGrievance * mult, `lost ${p.name} to the crown`);
    for (const o of housesOf(state, k)) if (o !== h) addGrievance(state, o, CROWN.othersGrievance * mult, `the crown seized ${p.name}`);
  }
  p.baron = null; p.direct = true;
  chronicle(state, 'crown', `${p.name} became part of the ${crownName(k)} of ${k.name}.`, [k.id], 1);
  return { ok: true, msg: `${p.name} is now ${crownName(k)}.` };
}
/** Give crown land back to a house (+15 loyalty). */
export function releaseCrown(state, k, p, hid) {
  if (!isCrownLand(k, p)) return { ok: false, reason: 'Not crown land.' };
  const h = houseOf(state, hid) || housesOf(state, k).filter((x) => !x.imprisoned).sort((a, b) => a.loyalty - b.loyalty)[0];
  if (!h) { p.direct = false; return { ok: true, msg: `${p.name} passes to a crown governor.` }; }
  const r = grantProvince(state, k, p, h.id); if (!r.ok) return r;
  addGift(state, h, CROWN.grantLoyalty, `granted ${p.name} from the crown`);
  return { ok: true, msg: `${p.name} granted to ${h.name}.` };
}
/** Province yield multipliers of crown land by government: { all, gold, tax }. */
export function crownYield(state, k, p) {
  if (!isCrownLand(k, p)) return null;
  const g = crownGov(k);
  return { all: 1 + (g.yield || 0), gold: 1 + (g.market || 0), tax: 1 + (g.tax || 0) };
}
/** Monthly: surplus crown land returns to houses over a year; absolute domains breed resentment; AI takes land. */
export function crownMonthly(state, rng) {
  for (const k of state.kingdoms) {
    if (!k.alive) continue;
    const lands = crownLands(state, k), slots = crownSlots(state, k), g = crownGov(k);
    // over the slots (new government, lost Palace): one returns every month or so (a grant, so the house is grateful)
    if (lands.length > slots && rng.chance(Math.min(1, (lands.length - slots) / 12 * 3))) {
      const p = lands.sort((a, b) => a.pop - b.pop)[0]; const r = releaseCrown(state, k, p, null);
      if (r.ok) chronicle(state, 'crown', `${p.name} was returned from the ${crownName(k)}: ${r.msg}`, [k.id], 0);
    }
    if (g.resentShare && lands.length + 1 > k.provinces.length * g.resentShare) for (const h of housesOf(state, k)) addGrievance(state, h, 1, 'the crown domain is too large');
    if (g.piety && lands.length) k.piety = (k.piety || 0) + g.piety * lands.length;
    if (aiControlled(k) && (state.day + k.id * 7) % 60 < 31) aiCrown(state, k);
  }
}
function aiCrown(state, k) {
  const want = k.government === 'absolute_monarchy' ? 1 : k.government === 'feudal_monarchy' ? 0.34 : 0.6;
  const used = crownLands(state, k).length, slots = crownSlots(state, k);
  if (used >= Math.floor(slots * want)) return;
  const cands = k.provinces.map((id) => state.provinces[id]).filter((p) => canTakeCrown(state, k, p).ok)
    .filter((p) => !p.baron || !isLoyal(houseOf(state, p.baron)) || k.government === 'absolute_monarchy')
    .sort((a, b) => b.pop - a.pop);
  const p = cands[0]; if (!p) return;
  const price = crownPrice(state, k, p);
  if (price.gold && k.res.gold < price.gold * 3) return; // only when it is cheap for the treasury
  if (takeCrown(state, k, p).ok) aiUse(state, k, 'crown_take');
}
