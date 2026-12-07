import { isRivalOf } from '../dynasty/kin.js';
import { PERSONALITIES } from '../data/politics.js';
import { aiUse } from '../dev/usage.js';
// 1.3 Nobles & Realm: noble houses (one family model with the dynasty), barons, council, demands, conspiracies,
// gifts, marriages, titles, imprisonment and exile, the Royal Court, active legitimacy, succession laws and
// Commonwealth elections. Numbers in src/data/nobles.js. The AI plays by the same rules (aiNoblesMonthly).
import { HOUSES as H, COUNCIL, BARONS as B, FOCUS, LEGIT, COURT, giftLoyalty, DOWRIES, SUCCESSION_LAWS, LAW_CHANGE, COMMONWEALTH } from '../data/nobles.js';
import { createChar, isAdult, age, marry, findHeir } from '../dynasty/characters.js';
import { dynastyName } from '../world/names.js';
import { chronicle, notify, activity } from '../events/history.js';
import { canBuild } from '../economy/construction.js';
import { spawnRebellion } from '../territory/rebellion.js';
import { clamp, DAYS_PER_YEAR, aiControlled } from '../core/util.js';

const VALUE = { gold: 1, wood: 0.7, stone: 0.9, iron: 1.4, food: 0.5 };
const alive = (state) => state.kingdoms.filter((k) => k.alive);
import { kingsPeaceLoyalty, usurperPlotMult } from './privatewars.js';
export const housesOf = (state, k) => Object.values(state.houses || {}).filter((h) => h.kingdomId === k.id && !h.gone);
export const houseOf = (state, id) => (id != null ? state.houses?.[id] : null);
export const headOf = (state, h) => state.chars[h.headId];
export const isLoyal = (h) => h.loyalty >= H.loyal;
export const isDisloyal = (h) => h.loyalty < H.disloyal;
export const membersOf = (state, h) => Object.values(state.chars).filter((c) => c.alive && c.house === h.id);

// ---------------------------------------------------------------- creation
export function createHouse(state, rng, k, head = null) {
  const id = 'h' + state.nextId++;
  const name = head?.dynasty || dynastyName(rng, k.culture);
  if (!head) head = createChar(state, rng, { culture: k.culture, gender: (rng.chance(0.8), 'm'), dynasty: name, kingdomId: k.id, born: state.day - rng.int(25, 55) * DAYS_PER_YEAR, noble: true });
  const h = { id, kingdomId: k.id, name, headId: head.id, renown: rng.int(10, 40), specialty: rng.pick(H.specialties), goal: rng.pick(H.goals),
    loyalty: 55, gifts: [], grievances: [], seat: false, title: null, imprisoned: false, conspiracy: 0, demand: null, wealth: 0, loyalSince: null, founded: state.day, feud: false, marriage: null };
  (state.houses = state.houses || {})[id] = h;
  head.house = id; head.spec = h.specialty; head.noble = true;
  // a spouse and a child or two make a real family (kept small: only characters who matter are simulated)
  if (state.genesisOpen && isAdult(state, head) && rng.chance(0.7)) { // 1.4.2: families are only invented at world creation
    const sp = createChar(state, rng, { culture: k.culture, gender: head.gender === 'm' ? 'f' : 'm', dynasty: dynastyName(rng, k.culture), kingdomId: k.id, born: head.born + rng.int(-5, 5) * DAYS_PER_YEAR, noble: true });
    marry(state, head, sp); sp.house = id; sp.spec = h.specialty;
    for (let i = 0; i < rng.int(0, 2); i++) { const a = Math.max(0, age(state, head) - rng.int(20, 32)); const kid = createChar(state, rng, { culture: k.culture, gender: rng.chance(0.5) ? 'm' : 'f', dynasty: name, kingdomId: k.id, born: state.day - a * DAYS_PER_YEAR, father: head.gender === 'm' ? head.id : sp.id, mother: head.gender === 'm' ? sp.id : head.id, noble: true }); kid.house = id; kid.spec = h.specialty; }
  }
  return h;
}
/** Heraldic colour of a house: stable hash of its name (no RNG, so world generation is unchanged). */
const HOUSE_COLORS = ['#7a2e2e', '#2e4f7a', '#3d6b35', '#7a6a2e', '#5a2e7a', '#2e7a72', '#8a4a1f', '#4a4a4a', '#9a3d6b', '#1f5a8a'];
export function houseColor(h) { let x = 0; for (const ch of (h?.name || '') + (h?.id || '')) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return HOUSE_COLORS[x % HOUSE_COLORS.length]; }
export const houseTarget = (k) => clamp(H.min + Math.floor(k.provinces.length / H.perProvinces), H.min, H.max);
/** World generation / old saves: give every realm its houses (existing court nobles become house heads) and baronies. */
export function initHouses(state, rng, k) {
  if (k.tribal) return;
  const nobles = Object.values(state.chars).filter((c) => c.alive && c.kingdomId === k.id && c.noble && c.dynasty !== k.dynasty && !c.house && isAdult(state, c) && c.spouse == null);
  // 1.4.2 persistence: after world creation a realm's houses come only from nobles who already exist
  while (housesOf(state, k).length < houseTarget(k) && (state.genesisOpen || nobles.length)) createHouse(state, rng, k, nobles.shift() || null);
  assignBaronies(state, k);
}
/** Provinces without a baron (other than the capital and direct rule) go to the least loyal house, which pleases it. */
export function assignBaronies(state, k) {
  const hs = housesOf(state, k).filter((h) => !h.imprisoned); if (!hs.length) return;
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    if (pid === k.capital) { p.baron = null; p.direct = true; continue; }
    if (p.direct || (p.baron && houseOf(state, p.baron)?.kingdomId === k.id && !houseOf(state, p.baron).gone)) continue;
    const h = hs.slice().sort((a, b) => a.loyalty - b.loyalty || baronies(state, a).length - baronies(state, b).length)[0];
    p.baron = h.id; p.direct = false; p.focus = p.focus || defaultFocus(state, k, p, h);
    addGift(state, h, B.grantGift, 'granted land');
  }
}
function defaultFocus(state, k, p, h) {
  if (h?.specialty === 'mercantile') return 'economy';
  if (h?.specialty === 'martial') return 'military';
  if (h?.specialty === 'pious') return 'faith';
  return (p.buildings?.farm || 0) < 3 ? 'growth' : 'economy';
}
export const baronies = (state, h) => state.provinces.filter((p) => p.baron === h.id && p.owner === h.kingdomId);

// ---------------------------------------------------------------- loyalty (one formula, approved)
/**
 * Shared loyalty formula used by houses (barons) and vassals: attitude, power ratio, culture and faith match, gifts and
 * grievances. Returns { value 0-100, parts: [[label, v]] }.
 */
export function loyaltyFormula({ base = 50, attitude = 0, powerShare = 0, fairShare = 0, cultureMatch = true, faithMatch = true, gifts = 0, grievances = 0, extra = [] }) {
  const parts = [['Base', base]];
  if (attitude) parts.push(['Attitude', attitude]);
  const pr = powerShare > fairShare ? -Math.min(25, (powerShare - fairShare) * 80) : 0; if (pr) parts.push(['Too powerful to obey', pr]);
  parts.push(cultureMatch ? ['Same culture', 5] : ['Different culture', -10]);
  parts.push(faithMatch ? ['Same faith', 5] : ['Different faith', -10]);
  if (gifts) parts.push(['Gifts and favours', gifts]);
  if (grievances) parts.push(['Grievances', grievances]);
  for (const e of extra) if (e[1]) parts.push(e);
  const value = clamp(Math.round(parts.reduce((s, [, v]) => s + v, 0)), 0, 100);
  return { value, parts };
}
const fade = (state, list) => list.filter((g) => g.until > state.day).reduce((s, g) => s + g.v * (g.until - state.day) / Math.max(1, g.until - g.from), 0);
export function addGift(state, h, v, why) { h.gifts.push({ v, from: state.day, until: state.day + H.grievanceDays, why }); }
export function addGrievance(state, h, v, why) { h.grievances.push({ v: -Math.abs(v), from: state.day, until: state.day + H.grievanceDays, why }); }
/** Share of the realm's nobles living in a house's baronies (its power). */
export function housePower(state, h, k) {
  let mine = 0, all = 0;
  for (const pid of k.provinces) { const p = state.provinces[pid]; const n = p.nobles || 0; all += n; if (p.baron === h.id) mine += n; }
  return all > 0 ? mine / all : 0;
}
export function houseLoyalty(state, h) {
  const k = state.kingdoms[h.kingdomId]; const head = headOf(state, h);
  const ruler = state.chars[k.rulerId];
  let traits = 0; for (const t of head?.traits || []) traits += t === 'loyal' ? 15 : t === 'ambitious' ? -12 : t === 'greedy' ? -6 : 0;
  const n = Math.max(1, housesOf(state, k).length);
  const direct = k.provinces.filter((pid) => pid !== k.capital && state.provinces[pid].direct).length;
  return loyaltyFormula({
    base: 42, attitude: traits + (ruler?.traits.includes('charismatic') ? 5 : 0) - (ruler?.traits.includes('cruel') ? 5 : 0),
    powerShare: housePower(state, h, k), fairShare: 1.5 / n, cultureMatch: !head || head.culture === k.culture || (k.acceptedCultures || []).includes(head.culture),
    faithMatch: true, gifts: Math.round(fade(state, h.gifts)), grievances: Math.round(fade(state, h.grievances)),
    extra: [['Clan tradition (Drevan)', Math.round(k.mods?.houseLoyalty || 0)], ['Council seat', h.seat ? COUNCIL.loyalty : 0], ['Title', h.title ? 5 : 0], ['Marriage to the crown', h.marriage ? h.marriage.bonus : 0],
      ['Legitimacy of the crown', Math.round((k.legitimacy - 60) * 0.2)], ['Royal Court', Math.round((k.courtSpend || 0) * COURT.loyaltyPerPct)],
      ['Feud with the crown', h.feud ? -20 : 0], ['Head is the ruler\'s rival', head && ruler && (isRivalOf(state, head, ruler) || isRivalOf(state, ruler, head)) ? -10 : 0], ['Imprisoned head', h.imprisoned ? -30 : 0], ['Crown rules land directly', -Math.min(15, direct * 3)],
      ['Landless', baronies(state, h).length ? 0 : -10], ['Commonwealth', k.government === 'commonwealth' ? -5 : 0], ["King's Peace", kingsPeaceLoyalty(k)]],
  });
}

// ---------------------------------------------------------------- barons
export function directSlots(state, k) {
  const cap = state.provinces[k.capital]; let th = 0; for (const pid of k.provinces) th += state.provinces[pid].buildings.town_hall || 0;
  return Math.floor(B.directSlotsBase + (cap?.buildings.palace || 0) * B.directPerPalace + th * B.directPerTownHall);
}
export const directUsed = (state, k) => k.provinces.filter((pid) => pid !== k.capital && state.provinces[pid].direct).length;
/** Share of a baron province's yield the crown receives (1 for the capital and direct rule). */
export function crownShare(state, p) {
  if (!p.baron || p.direct) return 1;
  const h = houseOf(state, p.baron); if (!h) return 1;
  const skim = B.skimMax * clamp((H.loyal - h.loyalty) / (H.loyal - 10), 0, 1);
  return 1 - B.withheld - skim;
}
export function canTakeDirect(state, k, p) {
  if (p.owner !== k.id) return { ok: false, reason: 'Not your province.' };
  if (p.id === k.capital || p.direct) return { ok: false, reason: 'Already under direct rule.' };
  if (directUsed(state, k) >= directSlots(state, k)) return { ok: false, reason: `All ${directSlots(state, k)} direct-rule slots are used (1, +1 per 3 Palace levels, +1 per 5 Town Hall levels).` };
  return { ok: true };
}
export function takeDirectRule(state, k, p) {
  const c = canTakeDirect(state, k, p); if (!c.ok) return c;
  const h = houseOf(state, p.baron); if (h) addGrievance(state, h, -B.directGrievance, `lost ${p.name}`);
  p.baron = null; p.direct = true; return { ok: true };
}
export function grantProvince(state, k, p, hid) {
  const h = houseOf(state, hid); if (!h || h.kingdomId !== k.id || p.owner !== k.id || p.id === k.capital) return { ok: false, reason: 'Cannot grant this province.' };
  const old = houseOf(state, p.baron); if (old && old !== h) addGrievance(state, old, 10, `lost ${p.name}`);
  p.baron = h.id; p.direct = false; p.focus = p.focus || defaultFocus(state, k, p, h); addGift(state, h, B.grantGift, `granted ${p.name}`);
  return { ok: true };
}
export function setFocus(state, k, p, f) { if (!FOCUS[f] || p.owner !== k.id) return { ok: false, reason: 'Invalid focus.' }; p.focus = f; return { ok: true }; }
/** Noble recruits a baron province will provide (house levies): loyal 100%, neutral 60%, disloyal none. */
export function levyFactor(state, p) {
  if (!p.baron || p.direct) return 1; const h = houseOf(state, p.baron); if (!h) return 1;
  return isLoyal(h) ? B.levyLoyal : isDisloyal(h) ? B.levyDisloyal : B.levyNeutral;
}
/** Monthly: each baron invests his purse (the withheld 10%) in a building that fits the province focus. */
function baronBuild(state, k, p) {
  const h = houseOf(state, p.baron); if (!h || p.queue.length >= 2) return;
  const list = (FOCUS[p.focus] || FOCUS.economy).builds.slice();
  if (h.specialty === 'mercantile' && !list.includes('market')) list.unshift('market');
  let best = null;
  for (const b of list) {
    const c = canBuild(state, k, p, b);
    if (!c.ok && !/Not enough resources|debt/.test(c.reason)) continue;
    let v = 0; for (const r in c.cost) v += (c.cost[r] || 0) * (VALUE[r] || 1);
    const score = (p.buildings[b] || 0) + list.indexOf(b) * 0.5;
    if (!best || score < best.score) best = { b, c, v, score };
  }
  if (!best || (p.purse || 0) < best.v) return;
  p.purse -= best.v;
  p.queue.push({ b: best.b, level: best.c.level, days: best.c.days, left: best.c.days, cost: {}, baron: best.v });
}

// ---------------------------------------------------------------- council, gifts, titles, marriages, prison, exile
export const councilSeats = (state, k) => clamp(Math.floor(COUNCIL.base + (state.provinces[k.capital]?.buildings.palace || 0) * COUNCIL.perPalace), COUNCIL.base, COUNCIL.max);
export function setSeat(state, k, h, on) {
  if (on && housesOf(state, k).filter((x) => x.seat).length >= councilSeats(state, k)) return { ok: false, reason: `The council has ${councilSeats(state, k)} seats (3 + 1 per 2 Palace levels).` };
  if (on && h.imprisoned) return { ok: false, reason: 'Their head is in prison.' };
  if (!on && h.seat) addGrievance(state, h, 8, 'dismissed from the council');
  h.seat = !!on; k.modsDirty = true; return { ok: true };
}
export function giftHouse(state, k, h, gold) {
  if (k.res.gold < gold) return { ok: false, reason: `Needs ${gold} gold.` };
  k.res.gold -= gold; addGift(state, h, giftLoyalty(gold), 'gift'); h.renown = Math.min(100, h.renown + 1); h.wealth += gold;
  return { ok: true };
}
export function grantTitle(state, k, h) {
  if (h.title) return { ok: false, reason: 'They already hold a title.' };
  if (housesOf(state, k).filter((x) => x.title).length >= Math.ceil(housesOf(state, k).length / 2)) return { ok: false, reason: 'At most half the houses can hold titles.' };
  h.title = 'Count'; h.renown = Math.min(100, h.renown + 5); return { ok: true };
}
export function revokeTitle(state, k, h) { if (!h.title) return { ok: false }; h.title = null; addGrievance(state, h, 12, 'title revoked'); return { ok: true }; }
/** Unmarried adults of the ruling dynasty (the ruler included) whose marriage the crown arranges. */
export const marriageableKin = (state, k) => Object.values(state.chars).filter((c) => c.alive && c.kingdomId === k.id && c.dynasty === k.dynasty && c.spouse == null && isAdult(state, c) && !c.captive);
/**
 * 1.4.2 dynasty autonomy: the crown picks its own relative (relId); the house chooses which of its members to offer
 * (the unmarried adult of the opposite sex closest in age).
 */
export function marriageCandidatesFor(state, k, h, relId = null) {
  const royals = marriageableKin(state, k).filter((c) => relId != null ? c.id === relId : c.id !== k.rulerId);
  const theirs = membersOf(state, h).filter((c) => c.spouse == null && isAdult(state, c) && !c.captive);
  for (const a of royals) { const b = theirs.filter((x) => x.gender !== a.gender).sort((x, y) => Math.abs(x.born - a.born) - Math.abs(y.born - a.born))[0]; if (b) return [a, b]; }
  return null;
}
export function arrangeMarriage(state, k, h, dowry, relId = null) {
  const pair = marriageCandidatesFor(state, k, h, relId); if (!pair) return { ok: false, reason: 'No unmarried adult pair between your dynasty and this house.' };
  if (!DOWRIES.includes(dowry)) dowry = DOWRIES[0];
  if (k.res.gold < dowry) return { ok: false, reason: `Needs a dowry of ${dowry} gold.` };
  k.res.gold -= dowry; marry(state, pair[0], pair[1]);
  const i = DOWRIES.indexOf(dowry); h.marriage = { a: pair[0].id, b: pair[1].id, bonus: [10, 15, 20][i] }; h.renown = Math.min(100, h.renown + [3, 5, 8][i]); h.feud = false;
  chronicle(state, 'marriage', `${pair[0].name} of ${k.name} married ${pair[1].name} of ${h.name}.`, [k.id], 1);
  return { ok: true };
}
export function imprison(state, k, h) {
  if (h.imprisoned) return { ok: false, reason: 'Already imprisoned.' };
  h.imprisoned = true; h.conspiracy = 0; h.seat = false; h.feud = true; k.modsDirty = true;
  for (const o of housesOf(state, k)) if (o !== h) addGrievance(state, o, 4, `the arrest of ${h.name}`);
  chronicle(state, 'nobles', `${k.name} threw the head of ${h.name} into prison.`, [k.id], 1);
  return { ok: true };
}
export function release(state, k, h) { if (!h.imprisoned) return { ok: false }; h.imprisoned = false; return { ok: true }; }
export function exile(state, k, h) {
  if (housesOf(state, k).length <= 1) return { ok: false, reason: 'You cannot exile your last noble house.' };
  h.gone = true; h.seat = false;
  for (const p of baronies(state, h)) { p.baron = null; p.direct = false; }
  for (const c of membersOf(state, h)) { c.kingdomId = null; c.post = null; }
  k.legitimacy = Math.max(0, k.legitimacy - 5);
  for (const o of housesOf(state, k)) addGrievance(state, o, 10, `the exile of ${h.name}`);
  assignBaronies(state, k); k.modsDirty = true;
  chronicle(state, 'nobles', `${k.name} exiled ${h.name}; its lands passed to other houses.`, [k.id], 2);
  return { ok: true };
}
export function setCourtSpend(state, k, pct) { k.courtSpend = pct <= 0 ? 0 : clamp(Math.round(pct), COURT.minPct, COURT.maxPct); return { ok: true }; }
export const courtCost = (k) => Math.round((k.stats?.prod?.gold || 0) * 30 * (k.courtSpend || 0) / 100);

// ---------------------------------------------------------------- demands and conspiracies
const DEMANDS = {
  seat: { text: (h) => `${h.name} demands a seat on the council.`, ok: (state, k, h) => !h.seat },
  gold: { text: (h, d) => `${h.name} demands ${d.gold} gold for its services.`, ok: () => true },
  title: { text: (h) => `${h.name} demands a title.`, ok: (state, k, h) => !h.title },
  land: { text: (h, d, state) => `${h.name} demands the province of ${state.provinces[d.pid]?.name}.`, ok: (state, k, h, d) => d.pid != null },
};
function makeDemand(state, k, h, rng) {
  const kinds = h.goal === 'land' ? ['land', 'gold'] : h.goal === 'office' ? ['seat', 'title'] : h.goal === 'wealth' ? ['gold', 'title'] : ['seat', 'gold'];
  const kind = rng.pick(kinds);
  const d = { kind, until: state.day + H.demandDays };
  if (kind === 'gold') d.gold = Math.round(clamp((k.stats?.prod?.gold || 0) * 30 * 0.5, 500, 5000) / 100) * 100;
  if (kind === 'land') { const p = k.provinces.map((pid) => state.provinces[pid]).filter((q) => q.id !== k.capital && q.baron !== h.id).sort((a, b) => b.pop - a.pop)[0]; d.pid = p?.id ?? null; }
  if (!DEMANDS[kind].ok(state, k, h, d)) return;
  h.demand = d;
  if (!aiControlled(k)) state.pending.push({ id: state.nextId++, type: 'house_demand', house: h.id, day: state.day, text: DEMANDS[kind].text(h, d, state) });
  else { answerDemand(state, k, h, aiAcceptsDemand(state, k, h, d)); aiUse(state, k, 'house_demand_answered'); }
}
function aiAcceptsDemand(state, k, h, d) {
  if (d.kind === 'gold') return k.res.gold > d.gold * 4 || isDisloyal(h);
  if (d.kind === 'seat') return housesOf(state, k).filter((x) => x.seat).length < councilSeats(state, k);
  if (d.kind === 'land') return isDisloyal(h) && d.pid != null;
  return true;
}
export function canAnswerDemand(state, k, h, accept) {
  const d = h.demand; if (!d) return { ok: false, reason: 'No demand.' };
  if (!accept) return { ok: true };
  if (d.kind === 'gold' && k.res.gold < d.gold) return { ok: false, reason: `Needs ${d.gold} gold.` };
  if (d.kind === 'seat' && housesOf(state, k).filter((x) => x.seat).length >= councilSeats(state, k)) return { ok: false, reason: 'No free council seat (dismiss someone first).' };
  if (d.kind === 'title' && housesOf(state, k).filter((x) => x.title).length >= Math.ceil(housesOf(state, k).length / 2)) return { ok: false, reason: 'No title left to grant.' };
  return { ok: true };
}
export function answerDemand(state, k, h, accept) {
  const d = h.demand; if (!d) return { ok: false, reason: 'No demand.' };
  const c = canAnswerDemand(state, k, h, accept); if (!c.ok) accept = false;
  if (accept) {
    if (d.kind === 'gold') { k.res.gold -= d.gold; h.wealth += d.gold; }
    if (d.kind === 'seat') h.seat = true;
    if (d.kind === 'title') h.title = 'Count';
    if (d.kind === 'land' && d.pid != null) grantProvince(state, k, state.provinces[d.pid], h.id);
    addGift(state, h, 8, 'demand met'); k.modsDirty = true;
  } else addGrievance(state, h, -H.refuseGrievance, 'demand refused');
  h.demand = null; state.pending = state.pending.filter((p) => !(p.type === 'house_demand' && p.house === h.id));
  return { ok: true, accepted: accept };
}
function conspiracyMonthly(state, k, h, rng) {
  if (h.imprisoned || h.loyalty >= H.conspiracyAt) { h.conspiracy = Math.max(0, (h.conspiracy || 0) - 2); return; }
  h.conspiracy = (h.conspiracy || 0) + (H.conspiracyAt - h.loyalty) * H.conspiracyRate * (k.legitimacy < LEGIT.low ? 2 : 1) * (headOf(state, h)?.traits.includes('ambitious') ? 1.5 : 1) * usurperPlotMult(state, h, k);
  if (h.conspiracy >= 100) revolt(state, k, h, rng, 'conspiracy');
}
/** A conspiracy or pretender rises: the disloyal houses' baronies secede in a civil war led by the house head. */
function revolt(state, k, h, rng, why) {
  const plotters = housesOf(state, k).filter((x) => x === h || (isDisloyal(x) && !x.imprisoned));
  const provs = plotters.flatMap((x) => baronies(state, x).map((p) => p.id)).filter((pid) => pid !== k.capital && state.provinces[pid].controller === k.id);
  for (const x of plotters) x.conspiracy = 0;
  if (!provs.length || provs.length >= k.provinces.length) { k.stability = Math.max(0, k.stability - 10); return null; }
  const leader = headOf(state, h); if (leader) { leader.post = null; leader.kingdomId = k.id; }
  const r = spawnRebellion(state, k, 'succession', rng, { leader, provinces: provs });
  if (r) {
    state.nobleRevolts = (state.nobleRevolts || 0) + 1;
    for (const x of plotters) { x.kingdomId = r.id; for (const c of membersOf(state, x)) c.kingdomId = r.id; }
    chronicle(state, 'nobles', `${why === 'pretender' ? 'A pretender' : 'A conspiracy'} of ${h.name}${plotters.length > 1 ? ` and ${plotters.length - 1} other houses` : ''} rose against ${k.name}.`, [k.id, r.id], 3);
  }
  return r;
}

// ---------------------------------------------------------------- legitimacy (active, approved)
export function legitimacyBreakdown(state, k) {
  const out = []; const add = (l, v) => { if (Math.abs(v) >= 0.005) out.push([l, Math.round(v * 100) / 100]); };
  const hs = housesOf(state, k), cap = state.provinces[k.capital];
  add('Palace', (cap?.buildings.palace || 0) * LEGIT.perPalace);
  add('Loyal houses', hs.filter(isLoyal).length * LEGIT.perLoyalHouse);
  add('Disloyal houses', hs.filter(isDisloyal).length * LEGIT.perDisloyalHouse);
  const same = k.provinces.filter((pid) => state.provinces[pid].religion === k.religion).length / Math.max(1, k.provinces.length);
  add('Faith of the people above 80%', same > 0.8 ? LEGIT.faithShare : 0);
  const elected = k.government === 'commonwealth' || k.succession === 'elective';
  const ruler = state.chars[k.rulerId], heir = findHeir(state, k).heir;
  if (!elected) {
    add('Ruler of 40+ with an adult heir', ruler && age(state, ruler) >= 40 && heir && isAdult(state, heir) ? LEGIT.adultHeir : 0);
    add('No heir', heir ? 0 : LEGIT.noHeir);
    add('Regency', k.regent != null ? LEGIT.regency : 0);
  }
  add('Royal Court', (k.courtSpend || 0) * LEGIT.courtPerPct);
  add('Charismatic ruler', ruler?.traits.includes('charismatic') ? 0.1 : 0);
  add('The crown must keep earning it', -((k.legitimacy ?? 60) - 50) * LEGIT.regression);
  return out;
}
export function legitimacyEvent(state, k, delta, why) {
  if (!k) return; k.legitimacy = clamp((k.legitimacy ?? 60) + delta, 0, 100);
  if (k.isPlayer && Math.abs(delta) >= 5) notify(state, `Legitimacy ${delta > 0 ? '+' : ''}${delta}: ${why}.`, delta > 0 ? 'info' : 'bad', 'realm');
}
/** Stability and tax effects of legitimacy, read by the stability breakdown and modifiers. */
export function legitimacyEffects(k) {
  const L = k.legitimacy ?? 60;
  if (L >= LEGIT.high) return { stability: 2, tax: 0.05, label: 'Unquestioned crown' };
  if (L < LEGIT.low) return { stability: L < LEGIT.crisis ? -4 : -2, tax: 0, label: L < LEGIT.crisis ? 'Crown in crisis' : 'Doubted crown' };
  return { stability: 0, tax: 0, label: '' };
}

// ---------------------------------------------------------------- succession laws and Commonwealth
export function lawOf(k) { return k.succession || (k.government === 'commonwealth' ? 'elective' : k.tribal ? 'tanistry' : k.government === 'theocracy' ? 'elective' : 'primogeniture'); }
export function canChangeLaw(state, k, law) {
  const L = SUCCESSION_LAWS[law]; if (!L) return { ok: false, reason: 'Unknown law.' };
  if (lawOf(k) === law) return { ok: false, reason: 'Already your law.' };
  if (L.tribalOnly && !k.tribal) return { ok: false, reason: 'Tanistry is for tribal realms.' };
  if (k.government === 'commonwealth') return { ok: false, reason: 'The Commonwealth always elects its leader.' };
  if (state.day - (k.lawChanged ?? -1e9) < LAW_CHANGE.cooldownDays) return { ok: false, reason: 'Succession can change once every 10 years.' };
  return { ok: true };
}
export function changeLaw(state, k, law) {
  const c = canChangeLaw(state, k, law); if (!c.ok) return c;
  k.succession = law; k.lawChanged = state.day; legitimacyEvent(state, k, LAW_CHANGE.legitimacy, 'new succession law'); k.stability = Math.max(0, k.stability + LAW_CHANGE.stability);
  return { ok: true };
}
/** Elective law: houses vote by loyalty and renown for a candidate (adult dynasty members and house heads). */
export function election(state, k, excludeId = null) {
  const hs = housesOf(state, k).filter((h) => !h.imprisoned);
  const cands = Object.values(state.chars).filter((c) => c.alive && c.id !== excludeId && c.kingdomId === k.id && isAdult(state, c) && !c.captive && (c.dynasty === k.dynasty || hs.some((h) => h.headId === c.id)));
  if (!cands.length) return null;
  const votes = new Map();
  for (const h of hs) {
    const w = 1 + h.renown / 25;
    // a loyal house votes for the crown's candidate (best of the dynasty), a disloyal one for its own head
    const pick = h.loyalty >= 50 || h.headId === excludeId ? cands.filter((c) => c.dynasty === k.dynasty).sort((a, b) => b.skills.admin + b.skills.diplomacy - a.skills.admin - a.skills.diplomacy || a.id - b.id)[0] : state.chars[h.headId];
    const c = pick || cands[0]; votes.set(c.id, (votes.get(c.id) || 0) + w);
  }
  const total = [...votes.values()].reduce((a, b) => a + b, 0) || 1;
  const [id, v] = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] || [cands[0].id, 1];
  return { heir: state.chars[id], share: v / total };
}
export function commonwealthReady(state, k) {
  const hs = housesOf(state, k).filter((h) => isLoyal(h) && h.loyalSince != null && state.day - h.loyalSince >= COMMONWEALTH.loyalDays);
  return hs.length >= COMMONWEALTH.loyalHouses;
}

// ---------------------------------------------------------------- monthly
export function noblesMonthly(state, rng) {
  for (const k of alive(state)) {
    if (k.tribal) continue;
    if (!housesOf(state, k).length) initHouses(state, rng, k);
    assignBaronies(state, k);
    const hs = housesOf(state, k);
    // heads: a dead head passes to the eldest adult member; an empty house dies out
    for (const h of hs) {
      const head = headOf(state, h);
      if (!head?.alive || head.kingdomId !== k.id) {
        const next = membersOf(state, h).filter((c) => c.kingdomId === k.id).sort((a, b) => a.born - b.born)[0];
        if (next) { h.headId = next.id; h.imprisoned = false; } else { h.gone = true; for (const p of baronies(state, h)) p.baron = null; continue; }
      }
      if (h.marriage && !(state.chars[h.marriage.a]?.alive && state.chars[h.marriage.b]?.alive)) h.marriage = null;
      h.gifts = h.gifts.filter((g) => g.until > state.day); h.grievances = h.grievances.filter((g) => g.until > state.day);
      h.loyalty = houseLoyalty(state, h).value;
      if (!isLoyal(h)) h.loyalSince = null; else if (h.loyalSince == null) h.loyalSince = state.day;
      h.renown = clamp(h.renown + (h.seat ? 0.1 : 0) + (h.title ? 0.05 : 0) - 0.02, 0, 100);
      if (h.demand && h.demand.until < state.day) { if (k.isPlayer) answerDemand(state, k, h, false); else h.demand = null; }
      if (!h.demand && h.loyalty < 70 && rng.chance(H.demandChance * (k.legitimacy >= LEGIT.high ? 0.5 : 1))) makeDemand(state, k, h, rng);
      conspiracyMonthly(state, k, h, rng);
      if (!k.alive) break;
    }
    if (!k.alive) continue;
    // cadet branches: a large house splits when the realm has room for another
    if (hs.length < H.max) { const big = hs.find((h) => membersOf(state, h).length > H.maxMembers); if (big) splitCadet(state, rng, k, big); }
    if (hs.length < houseTarget(k) && rng.chance(0.05)) { // a landed noble without a house founds one (never a stranger)
      const n = Object.values(state.chars).find((c) => c.alive && c.kingdomId === k.id && c.noble && !c.house && c.dynasty !== k.dynasty && isAdult(state, c) && c.gender !== 'f');
      if (n) createHouse(state, rng, k, n);
    }
    for (const pid of k.provinces) state.provinces[pid].levy = levyFactor(state, state.provinces[pid]);
    // barons: purse from the withheld share is accrued in the economy; invest it
    for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.baron && !p.direct && p.controller === k.id) baronBuild(state, k, p); }
    // Royal Court spending (gold sink, approved)
    if (k.courtSpend) { const c = courtCost(k); if (k.res.gold >= c) k.res.gold -= c; else k.courtSpend = 0; }
    // active legitimacy
    const drift = legitimacyBreakdown(state, k).reduce((s, [, v]) => s + v, 0);
    k.legitimacy = clamp((k.legitimacy ?? 60) + drift, 0, 100);
    // pretenders below 30
    if (k.legitimacy < LEGIT.crisis && k.provinces.length >= 3 && rng.chance(LEGIT.pretenderChance)) {
      const h = hs.filter((x) => !x.imprisoned && !x.gone).sort((a, b) => a.loyalty - b.loyalty)[0];
      if (h) revolt(state, k, h, rng, 'pretender');
    }
    if (!k.isPlayer || k.autoManage) aiNoblesMonthly(state, k, rng);
    k.modsDirty = true;
  }
}
function splitCadet(state, rng, k, h) {
  const kids = membersOf(state, h).filter((c) => c.id !== h.headId && isAdult(state, c) && c.dynasty === h.name).sort((a, b) => a.born - b.born);
  const founder = kids[kids.length - 1]; if (!founder) return;
  founder.dynasty = `${h.name} the Younger`.slice(0, 40);
  const nh = createHouse(state, rng, k, founder); nh.renown = Math.round(h.renown / 2); nh.specialty = h.specialty; founder.spec = h.specialty;
  for (const cid of founder.children) { const c = state.chars[cid]; if (c?.alive && c.house === h.id) c.house = nh.id; }
  chronicle(state, 'nobles', `A cadet branch of ${h.name} founded ${nh.name}.`, [k.id], 1);
}
/** Council bonuses from seated houses' specialties and the legitimacy tax bonus, for computeMods. */
export function nobleMods(state, k, put) {
  for (const h of housesOf(state, k)) if (h.seat && !h.imprisoned) for (const key in COUNCIL.bonus[h.specialty] || {}) put(`council: ${h.name}`, key, COUNCIL.bonus[h.specialty][key]);
  const e = legitimacyEffects(k); if (e.tax) put('legitimacy 80+', 'tax', e.tax);
}

// ---------------------------------------------------------------- AI
export function aiNoblesMonthly(state, k, rng) {
  const hs = housesOf(state, k); if (!hs.length) return;
  // council: the most powerful houses, loyal first
  const seats = councilSeats(state, k);
  const want = hs.filter((h) => !h.imprisoned).sort((a, b) => housePower(state, b, k) + b.renown / 200 - housePower(state, a, k) - a.renown / 200 || (a.id < b.id ? -1 : 1)).slice(0, seats);
  for (const h of hs) { const on = want.includes(h); if (h.seat !== on) { h.seat = on; k.modsDirty = true; } }
  // gifts to the least loyal house when rich; marriages now and then
  const worst = hs.filter((h) => !h.imprisoned).sort((a, b) => a.loyalty - b.loyalty)[0];
  if (worst && worst.loyalty < 45 && k.res.gold > 20000) { const g = k.res.gold > 200000 ? 5000 : k.res.gold > 60000 ? 2000 : 500; giftHouse(state, k, worst, g); }
  if (worst && worst.loyalty < 50 && !worst.marriage && rng.chance(0.1) && k.res.gold > 10000) arrangeMarriage(state, k, worst, k.res.gold > 100000 ? 5000 : 2000);
  // conspirators: schemers and the cruel arrest, others buy them off
  for (const h of hs) if (h.conspiracy > 60 && !h.imprisoned) { const r = state.chars[k.rulerId]; if (r && (r.skills.intrigue >= 8 || r.traits.includes('cruel'))) imprison(state, k, h); else giftHouse(state, k, h, Math.min(5000, Math.max(500, Math.floor(k.res.gold / 10)))); }
  for (const h of hs) if (h.imprisoned && rng.chance(0.05)) release(state, k, h);
  // direct rule: the richest provinces up to the slots
  const free = directSlots(state, k) - directUsed(state, k);
  if (free > 0) { const p = k.provinces.map((pid) => state.provinces[pid]).filter((q) => q.id !== k.capital && !q.direct && q.controller === k.id).sort((a, b) => b.pop - a.pop)[0]; if (p && (!p.baron || !isLoyal(houseOf(state, p.baron)))) takeDirectRule(state, k, p); }
  // focus by personality
  const pf = { conqueror: 'military', expansionist: 'growth', merchant: 'economy', diplomat: 'economy', defender: 'military', manipulator: 'economy' }[k.personality] || 'economy';
  for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.baron && !p.focusSetByAi) { p.focus = p.focus === 'faith' ? 'faith' : pf; p.focusSetByAi = true; } }
  // Royal Court by personality (diplomats and defenders spend most)
  const want2 = { diplomat: 6, defender: 5, merchant: 3, manipulator: 4, expansionist: 3, conqueror: 3 }[k.personality] || 3;
  if (k.legitimacy < 60 || k.res.gold > 50000) setCourtSpend(state, k, want2 + (k.legitimacy < 50 ? 3 : 0)); else if (k.legitimacy > 85) setCourtSpend(state, k, 0);
  // 1.4.2: titles reward the loyal and powerful (up to half the houses); schemers and the cruel strip them from plotters
  if (rng.chance(0.2)) {
    const cand = hs.filter((h) => !h.title && !h.imprisoned && h.loyalty >= 55).sort((a, b) => housePower(state, b, k) - housePower(state, a, k))[0];
    if (cand && grantTitle(state, k, cand).ok) aiUse(state, k, 'title_granted');
    const ruler = state.chars[k.rulerId];
    const plotter = hs.find((h) => h.title && h.conspiracy > 50);
    if (plotter && ruler && (ruler.skills.intrigue >= 7 || (PERSONALITIES[k.personality]?.honor ?? 1) < 0.8) && revokeTitle(state, k, plotter).ok) aiUse(state, k, 'title_revoked');
  }
  // 1.4.2: succession law. A weak or missing heir under Primogeniture pushes realms with loyal houses toward Elective
  // (diplomats readily, others less); an old ruler with only child heirs prefers Seniority. Once a decade at most.
  if (rng.chance(0.03) && !k.tribal && k.government !== 'commonwealth') {
    const law = lawOf(k), heir = findHeir(state, k), ruler = state.chars[k.rulerId];
    const weakHeir = !heir || !isAdult(state, heir) || (heir.skills.admin + heir.skills.diplomacy + heir.skills.martial) < 10;
    const loyalShare = hs.length ? hs.filter((h) => h.loyalty >= 50).length / hs.length : 0;
    const P = PERSONALITIES[k.personality] || {};
    let want = null;
    if (law === 'primogeniture' && weakHeir && loyalShare >= 0.6 && rng.chance(0.3 * (P.diplomacy || 1))) want = 'elective';
    else if (law === 'primogeniture' && heir && !isAdult(state, heir) && ruler && age(state, ruler) >= 55) want = 'seniority';
    else if (law !== 'primogeniture' && heir && isAdult(state, heir) && !weakHeir && loyalShare < 0.4) want = 'primogeniture';
    if (want && canChangeLaw(state, k, want).ok && changeLaw(state, k, want).ok) { aiUse(state, k, 'succession_law'); activity(state, k.id, `Changed the succession law to ${SUCCESSION_LAWS[want].name}.`, weakHeir ? 'The heir is weak.' : 'Secure the line.'); }
  }
}
