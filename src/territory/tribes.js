// 1.4 frontier tribes (docs/DESIGN_1_4.md section 10): a fixed set of named, landless tribes created at world
// generation. Each lives in at most one camp (the old barbarian camp mechanics: regrowth, raids), keeps goodwill
// (0-100) with every realm, fights or allies with other tribes, and never spawns at random. A destroyed camp
// scatters the tribe; it rebuilds elsewhere in the wilds. Realms deal with tribes through gifts, warbands, horse
// trade, paid raids, marriage and settlement (the only way a tribe ever gains land: a Tribal March vassal).
import { clamp, DAYS_PER_YEAR } from '../core/util.js';
import { aiUse } from '../dev/usage.js';
import { Rng } from '../core/rng.js';
import { tribeName } from '../world/names.js';
import { TRIBES as T, RETINUE } from '../data/diplo.js';
import { unitCount } from '../military/combat.js';
import { BARBARIAN, armyCaps, holyKnightsOf } from '../military/armies.js';
import { campUnits } from '../sim/newgame.js';
import { lvl } from '../economy/economy.js';
import { addClaim } from '../diplomacy/casusbelli.js';
import { addTreaty, overlordOf } from '../diplomacy/treaties.js';
import { setVassalType } from '../diplomacy/subjects.js';
import { newKingdom } from './rebellion.js';
import { chronicle, notify, activity } from '../events/history.js';

const STEPPE = ['steppe', 'desert', 'tundra', 'taiga', 'hills', 'mountains', 'forest'];
export const tribeOf = (state, id) => (state.tribes || []).find((t) => t.id === id) || null;
export const tribeAt = (state, p) => (p?.camp?.tribe != null ? tribeOf(state, p.camp.tribe) : null);
export const goodwill = (t, kid) => t.goodwill?.[kid] ?? T.goodwillStart;
export function addGoodwill(t, kid, v) { t.goodwill = t.goodwill || {}; t.goodwill[kid] = clamp(goodwill(t, kid) + v, 0, 100); }
const campOf = (state, t) => (t.camp != null ? state.provinces[t.camp] : null);

/**
 * World generation and old saves: the strongest-placed camps (steppe first) become the tribes; every other barbarian
 * camp turns back into wilderness, and its raiding bands join the nearest tribe camp.
 */
export function initTribes(state, size) {
  const n = T.count[size] ?? T.count.medium;
  const camps = state.provinces.filter((p) => p.type === 'barbarian' && p.camp);
  camps.sort((a, b) => STEPPE.indexOf(a.terrain) - STEPPE.indexOf(b.terrain) || b.camp.level - a.camp.level || a.id - b.id);
  state.tribes = [];
  const nameRng = new Rng('tribes:' + state.seed);
  for (const p of camps.slice(0, n)) {
    if (state.day === 0) p.camp.name = tribeName(nameRng, p.camp.kind); // 1.4.2: new worlds name their tribes in the Tarkhai style
    const t = { id: state.tribes.length, name: p.camp.name, kind: p.camp.kind, camp: p.id, goodwill: {}, rel: {}, hired: null, married: null, rebuildAt: null };
    p.camp.tribe = t.id; state.tribes.push(t);
  }
  const keep = new Set(state.tribes.map((t) => t.camp));
  for (const p of camps) if (!keep.has(p.id)) { p.camp = null; p.type = 'wild'; }
  for (const id in state.armies) {
    const a = state.armies[id]; if (a.owner !== BARBARIAN || keep.has(a.home)) continue;
    let best = null, bd = Infinity;
    for (const pid of keep) { const q = state.provinces[pid], h = state.provinces[a.loc]; const d = Math.hypot(q.cx - h.cx, q.cy - h.cy); if (d < bd) { bd = d; best = pid; } }
    if (best == null) delete state.armies[id]; else a.home = best;
  }
  state.campTarget = 0; // tribes never spawn at random
}

/** Retinue cap (pulled forward from 1.5): 40% of the army size cap, +5% per Palace level; Holy Order Knights + warbands. */
export function retinueCap(state, k) { const pal = k.capital != null ? lvl(state.provinces[k.capital], 'palace') : 0; return Math.round(armyCaps(state, k).size * (RETINUE.base + RETINUE.perPalace * pal)); }
export function warbandMen(state, k) { let n = 0; for (const id in state.armies) { const a = state.armies[id]; if (a.owner === k.id && a.warband != null) n += unitCount(a.units); } return n; }
export const retinueUsed = (state, k) => holyKnightsOf(state, k) + warbandMen(state, k);

// ---------------- realm actions toward a tribe
function check(state, k, t, gold) {
  if (!t || !k?.alive) return { ok: false, reason: 'Invalid tribe.' };
  if (gold && k.res.gold < gold) return { ok: false, reason: `Needs ${gold} gold.` };
  return { ok: true };
}
export function giftTribe(state, k, t, gold = T.giftGold, iron = 0) {
  const c = check(state, k, t, gold); if (!c.ok) return c;
  if (iron && (k.res.iron || 0) < iron) return { ok: false, reason: `Needs ${iron} iron.` };
  k.res.gold -= gold; if (iron) k.res.iron -= iron;
  addGoodwill(t, k.id, (gold / T.giftGold) * T.giftGoodwill + iron * T.ironGoodwill);
  return { ok: true, msg: `${t.name}: goodwill ${Math.round(goodwill(t, k.id))}.` };
}
export function canHireWarband(state, k, t) {
  const c = check(state, k, t, T.hireCost); if (!c.ok) return c;
  if (!campOf(state, t)) return { ok: false, reason: 'The tribe is scattered.' };
  if (t.hired && t.hired.until > state.day) return { ok: false, reason: 'Already hired by someone.' };
  if (goodwill(t, k.id) < 40) return { ok: false, reason: 'They do not trust you enough (goodwill 40).' };
  const free = retinueCap(state, k) - retinueUsed(state, k);
  if (free < T.hireMen) return { ok: false, reason: `Retinue cap: ${Math.max(0, free)} of ${retinueCap(state, k)} free (needs ${T.hireMen}).` };
  if (unitCount(campOf(state, t).camp.units) < T.hireMen) return { ok: false, reason: 'Too few warriors in camp.' };
  return { ok: true };
}
export function hireWarband(state, k, t, years = 1) {
  const c = canHireWarband(state, k, t); if (!c.ok) return c;
  const p = campOf(state, t), units = {}; const tot = unitCount(p.camp.units);
  for (const u in p.camp.units) { const n = Math.round(p.camp.units[u] * T.hireMen / tot); units[u] = n; p.camp.units[u] -= n; }
  k.res.gold -= T.hireCost * years;
  const until = state.day + clamp(years, T.hireYears[0], T.hireYears[1]) * DAYS_PER_YEAR;
  const home = k.capital;
  const a = { id: state.nextId++, owner: k.id, name: `${t.name} warband`, units, loc: home, path: [], progress: 0, general: null, morale: 90, formation: 'balanced', stance: 'attack', task: null, supply: 1, home, created: state.day, warband: t.id, warbandUntil: until };
  state.armies[a.id] = a; t.hired = { by: k.id, until, army: a.id };
  addGoodwill(t, k.id, 5);
  chronicle(state, 'tribe', `${k.name} hired a warband of the ${t.name}.`, [k.id], 1);
  return { ok: true, army: a };
}
export function horseTrade(state, k, t) {
  const c = check(state, k, t, T.horseTradeCost); if (!c.ok) return c;
  if (goodwill(t, k.id) < 30) return { ok: false, reason: 'They will not trade with you (goodwill 30).' };
  k.res.gold -= T.horseTradeCost; k.horseTrade = state.day + 5 * DAYS_PER_YEAR; addGoodwill(t, k.id, 3);
  return { ok: true, msg: 'Light Cavalry costs 20% less for 5 years.' };
}
export const horseDiscount = (state, k, type) => (type === 'light_cavalry' && (k.horseTrade || 0) > state.day ? 1 - T.horseDiscount : 1);
export function payRaid(state, k, t, target) {
  const c = check(state, k, t, T.raidCost); if (!c.ok) return c;
  if (!campOf(state, t)) return { ok: false, reason: 'The tribe is scattered.' };
  if (!state.kingdoms[target]?.alive || target === k.id) return { ok: false, reason: 'Invalid target.' };
  k.res.gold -= T.raidCost; t.paidRaid = { by: k.id, target, until: state.day + DAYS_PER_YEAR };
  campOf(state, t).camp.threat = Math.max(campOf(state, t).camp.threat, 90); campOf(state, t).camp.raidCooldown = 0;
  return { ok: true, msg: `The ${t.name} will raid ${state.kingdoms[target].name}.` };
}
export function canMarryTribe(state, k, t) { if (t.married) return { ok: false, reason: 'Their chieftain\'s kin are already married.' }; return check(state, k, t, 0); }
export function marryTribe(state, k, t) {
  const c = canMarryTribe(state, k, t); if (!c.ok) return c;
  t.married = { kid: k.id, day: state.day }; addGoodwill(t, k.id, T.marryGoodwill);
  chronicle(state, 'tribe', `A daughter of the ${t.name}'s chieftain married into the court of ${k.name}.`, [k.id], 1);
  return { ok: true };
}
/** Annexation claim after 10 years of marriage: the camp and its warriors join the realm (the tribe ends). */
export function canAnnexTribe(state, k, t) {
  if (!t.married || t.married.kid !== k.id || state.day - t.married.day < T.marryClaimYears * DAYS_PER_YEAR) return { ok: false, reason: `Needs a marriage with their chieftain's kin ${T.marryClaimYears} years old.` };
  const p = campOf(state, t); if (!p) return { ok: false, reason: 'The tribe is scattered.' };
  if (!p.neighbors.some((n) => state.provinces[n.id].owner === k.id)) return { ok: false, reason: 'Their camp must border your land.' };
  return { ok: true };
}
/** Settle a tribe on one of your frontier provinces: it becomes a Tribal March vassal. */
export function canSettleTribe(state, k, t, pid) {
  const p = state.provinces[pid];
  if (!p || p.owner !== k.id || pid === k.capital) return { ok: false, reason: 'Choose one of your provinces (not the capital).' };
  if (!campOf(state, t)) return { ok: false, reason: 'The tribe is scattered.' };
  if (goodwill(t, k.id) < 50) return { ok: false, reason: 'They need goodwill 50 to settle.' };
  if (!p.neighbors.some((n) => !n.sea && state.provinces[n.id].owner !== k.id)) return { ok: false, reason: 'Must be a frontier province.' };
  if (overlordOf(state, k.id) !== null) return { ok: false, reason: 'A vassal cannot settle tribes.' };
  return { ok: true };
}
export function settleTribe(state, k, t, pid, rng) {
  const c = canSettleTribe(state, k, t, pid); if (!c.ok) return c;
  const camp = campOf(state, t);
  const V = newKingdom(state, rng, { culture: 'tarkhai', religion: k.religion, provinces: [pid], name: `Tribal March of the ${t.name.replace(/^The /, '')}`, personality: 'defender', parent: null, leaderFrom: k.id });
  V.tribal = true; V.government = 'tribal';
  { // 1.4.2: the tribe's people settle among the locals (about 30% Tarkhai)
    const p = state.provinces[pid]; const sh = p.cultures || { [p.culture]: 1 };
    for (const c of Object.keys(sh)) sh[c] *= 0.7; sh.tarkhai = (sh.tarkhai || 0) + 0.3; p.cultures = sh;
  }
  addTreaty(state, 'vassal', k.id, V.id, { rate: 0, since: state.day }); V.overlord = k.id; setVassalType(state, k, V.id, 'march');
  // the camp's warriors become the march's garrison; the camp is left empty
  const g = state.provinces[pid].garrison; for (const u in camp.camp.units) g[u] = (g[u] || 0) + camp.camp.units[u];
  camp.camp = null; camp.type = 'wild'; t.camp = null; t.settled = V.id;
  chronicle(state, 'tribe', `${k.name} settled the ${t.name} at ${state.provinces[pid].name} as a Tribal March.`, [k.id, V.id], 3);
  return { ok: true, vassal: V };
}
export function annexTribe(state, k, t) {
  const c = canAnnexTribe(state, k, t); if (!c.ok) return c;
  const p = campOf(state, t);
  k.res.gold += 0; const units = p.camp.units;
  const g = state.provinces[k.capital].garrison; for (const u in units) g[u] = (g[u] || 0) + Math.round(units[u] * 0.5);
  p.camp = null; p.type = 'wild'; t.camp = null; t.settled = k.id;
  chronicle(state, 'tribe', `The ${t.name} joined ${k.name} through marriage.`, [k.id], 2);
  return { ok: true };
}

// ---------------- monthly
export function tribesMonthly(state, rng) {
  const tribes = (state.tribes || []).filter((t) => t.settled == null);
  for (const t of tribes) {
    // goodwill drifts back toward its start
    for (const kid of Object.keys(t.goodwill || {})) { const g = t.goodwill[kid]; t.goodwill[kid] = g + Math.sign(T.goodwillStart - g) * Math.min(0.5, Math.abs(T.goodwillStart - g)); if (!state.kingdoms[kid]?.alive) delete t.goodwill[kid]; }
    // hired warbands go home when the contract ends
    if (t.hired && t.hired.until <= state.day) {
      const a = state.armies[t.hired.army];
      if (a) { const p = campOf(state, t); if (p) for (const u in a.units) p.camp.units[u] = (p.camp.units[u] || 0) + a.units[u]; delete state.armies[a.id]; }
      t.hired = null;
    }
    // scattered tribes rebuild in the wilds after a while (never a new tribe)
    if (t.camp == null && t.rebuildAt != null && state.day >= t.rebuildAt) rebuild(state, t, rng);
  }
  // tribes feud and ally among themselves: small random walk; at war, both camps bleed
  for (let i = 0; i < tribes.length; i++) for (let j = i + 1; j < tribes.length; j++) {
    const a = tribes[i], b = tribes[j];
    const r = clamp((a.rel[b.id] || 0) + rng.int(-4, 4), -100, 100); a.rel[b.id] = b.rel[a.id] = r;
    if (r < -50) for (const t of [a, b]) { const p = campOf(state, t); if (p) for (const u in p.camp.units) p.camp.units[u] = Math.round(p.camp.units[u] * 0.98); }
  }
}
function rebuild(state, t, rng) {
  const wild = state.provinces.filter((p) => p.type === 'wild' && p.owner === null && !p.camp && !p.neighbors.some((n) => state.provinces[n.id].owner !== null));
  if (!wild.length) { t.rebuildAt = state.day + T.rebuildDays; return; }
  wild.sort((a, b) => STEPPE.indexOf(a.terrain) - STEPPE.indexOf(b.terrain));
  const p = wild[Math.min(wild.length - 1, rng.int(0, Math.min(5, wild.length - 1)))];
  p.type = 'barbarian'; p.camp = { kind: t.kind, name: t.name, level: 1, threat: 0, raidCooldown: 180, loot: { gold: 0 }, tribe: t.id };
  p.camp.units = campUnits(p.camp, rng, 0.5);
  t.camp = p.id; t.rebuildAt = null;
  chronicle(state, 'tribe', `The ${t.name} raised a new camp at ${p.name}.`, [], 1);
}
/** A destroyed camp scatters its tribe; the destroyer is hated. */
export function scatterTribe(state, p, by) {
  const t = tribeAt(state, p); if (!t) return;
  t.camp = null; t.rebuildAt = state.day + T.rebuildDays;
  if (by != null && by >= 0) t.goodwill[by] = 0;
}
/** May this tribe raid the realm `kid`? Goodwill above 50 spares it; a paid raid picks its target. */
export function raidAllowed(state, p, kid) {
  const t = tribeAt(state, p); if (!t) return true;
  if (t.paidRaid && t.paidRaid.until > state.day) return kid === t.paidRaid.target;
  return goodwill(t, kid) <= T.noRaidAbove && t.hired?.by !== kid && t.married?.kid !== kid;
}
/** After a paid raid lands, the victim's spies may expose the payer (Retribution). */
export function paidRaidLanded(state, p, rng) {
  const t = tribeAt(state, p); if (!t?.paidRaid) return;
  const { by, target } = t.paidRaid; t.paidRaid = null;
  const V = state.kingdoms[target];
  if (V?.alive && rng.chance(0.3 + 0.05 * (V.mods?.spyDef || 0))) {
    addClaim(state, target, by, 'retribution', { why: 'paid tribes to raid us' });
    if (V.isPlayer) notify(state, `Your spies learned that ${state.kingdoms[by].name} paid the ${t.name} to raid you.`, 'warning', 'spy');
  }
}

// ---------------- AI realms (design section 12)
/** 1.4.2: personality weights instead of one fixed answer per personality. */
const TRIBE_WEIGHTS = {
  defender:     { gift: 3, horse: 0.5, settle: 1, marry: 0.7, hire: 0.3, raid: 0.1 },
  merchant:     { horse: 3, gift: 1, settle: 0.5, marry: 0.7, hire: 0.3, raid: 0.3 },
  diplomat:     { gift: 2, settle: 2, marry: 2, horse: 0.7, hire: 0.2, raid: 0.1 },
  conqueror:    { hire: 3, gift: 1, raid: 1, horse: 1, settle: 0.3, marry: 0.3 },
  manipulator:  { raid: 3, gift: 1, hire: 1, marry: 1, horse: 0.5, settle: 0.3 },
  expansionist: { settle: 2, hire: 1.5, horse: 1, gift: 1, marry: 1, raid: 0.5 },
};
export function tribesAI(state, k, rng) {
  if (!state.tribes?.length || !rng.chance(0.1)) return;
  const near = state.tribes.filter((t) => t.settled == null && t.camp != null && hopsTo(state, k, t.camp) <= 4);
  if (!near.length) return;
  const t = near[0], rich = k.res.gold > 15000;
  const atWar = (k.mind?.plans || []).some((p) => p.type === 'conquest') || state.wars.some((w) => w.active && (w.att.includes(k.id) || w.def.includes(k.id)));
  const w = TRIBE_WEIGHTS[k.personality] || TRIBE_WEIGHTS.diplomat;
  const order = Object.entries(w).map(([a, v]) => [a, v * (0.5 + rng.next())]).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
  for (const act of order) {
    let done = false;
    if (act === 'gift') done = rich && goodwill(t, k.id) < 50 && giftTribe(state, k, t).ok;
    else if (act === 'horse') done = rich && !(k.horseTrade > state.day) && horseTrade(state, k, t).ok;
    else if (act === 'settle') {
      const pid = k.provinces.find((x) => canSettleTribe(state, k, t, x).ok && state.provinces[x].neighbors.some((n) => n.id === t.camp || state.provinces[n.id].owner === null));
      if (pid != null && k.provinces.length >= 8 && rng.chance(0.15)) { const r = settleTribe(state, k, t, pid, rng); done = r.ok; if (r.ok) activity(state, k.id, `Settled the ${t.name}.`, 'A March guards the frontier.'); }
    }
    else if (act === 'marry') done = !t.married && rng.chance(0.2) && marryTribe(state, k, t).ok;
    else if (act === 'hire') done = atWar && canHireWarband(state, k, t).ok && hireWarband(state, k, t, 1).ok;
    else if (act === 'raid') { const rival = (k.mind?.plans || []).find((p) => p.type === 'conquest')?.target; done = rival != null && rich && rng.chance(0.3) && payRaid(state, k, t, rival).ok; }
    if (done) { aiUse(state, k, 'tribe_action'); aiUse(state, k, 'tribe_' + act); break; }
  }
  if (canAnnexTribe(state, k, t).ok && annexTribe(state, k, t).ok) aiUse(state, k, 'tribe_annex');
}
function hopsTo(state, k, pid) {
  const seen = new Set(k.provinces); let frontier = [...k.provinces];
  for (let d = 1; d <= 4; d++) { const nf = []; for (const id of frontier) for (const n of state.provinces[id].neighbors) { if (n.sea || seen.has(n.id)) continue; if (n.id === pid) return d; seen.add(n.id); nf.push(n.id); } frontier = nf; }
  return 99;
}
