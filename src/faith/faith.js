import { aiControlled } from '../core/util.js';
import { legitimacyEvent } from '../nobles/houses.js';
import { LEGIT } from '../data/nobles.js';
// Faith (1.2): piety, clergy, conversion and spread, holy sites, holy wars, excommunication, tolerance, leagues.
// Numbers in src/data/faiths.js. Faith identity bonuses and holy-war bonuses are kingdom modifiers (core/modifiers.js).
import { FAITH as F, FAITH_IDENTITY, ZEAL, FOUNDING, TENETS } from '../data/faiths.js';
import { RELIGIONS } from '../data/politics.js';
import { chronicle, activity } from '../events/history.js';
import { canDeclareWar, declareWar, callToArms, warsOf } from '../diplomacy/wars.js';
import { opinion, remember } from '../diplomacy/relations.js';
import { militaryPower } from '../diplomacy/actions.js';
import { UNITS } from '../data/units.js';
import { holyKnightCap, holyKnightsOf, recruit, canRecruit } from '../military/armies.js';

export const faithName = (state, f) => RELIGIONS[f]?.name || state.customFaiths?.[f]?.name || f;
export const faithColor = (state, f) => RELIGIONS[f]?.color || state.customFaiths?.[f]?.color || '#999';
export const identityOf = (state, f) => FAITH_IDENTITY[f] || state.customFaiths?.[f]?.identity || null;
const T = (p) => p.buildings?.temple || 0;
const alive = (state) => state.kingdoms.filter((k) => k.alive);
export const isExcommunicated = (state, k) => !!k && (k.excommunicated || 0) > state.day;
export const inHolyWar = (state, kid) => warsOf(state, kid).some((w) => w.holy);

// ---------------------------------------------------------------- clergy and piety
export function clergyOf(p) { return Math.floor(Math.min(p.pop * F.clergyShare, T(p) * F.clergyPerTempleLevel)); }
/** Monthly piety income with its causes: [[label, value], ...]. */
export function pietyBreakdown(state, k) {
  const out = []; const add = (l, v) => { if (Math.abs(v) >= 0.5) out.push([l, Math.round(v)]); };
  let temples = 0, clergy = 0;
  for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.controller !== k.id) continue; temples += T(p); clergy += p.clergy || 0; }
  const base = temples * F.pietyPerTempleLevel + clergy / 100 * F.pietyPer100Clergy;
  add('Temples', temples * F.pietyPerTempleLevel); add('Clergy', clergy / 100 * F.pietyPer100Clergy);
  let sites = 0; for (const s of state.holySites || []) if (s.faith === k.religion && s.holder === k.id) sites += F.sitePiety;
  add('Holy sites', sites);
  let mult = 0;
  if (k.government === 'theocracy') { mult += F.theocracyPiety; add('Theocracy', base * F.theocracyPiety); }
  const r = state.chars[k.rulerId]; if (r?.alive && r.traits.includes('pious')) { mult += F.piousRulerPiety; add('Pious ruler', base * F.piousRulerPiety); }
  if (inHolyWar(state, k.id)) { mult += F.holyWarPiety; add('Holy war', base * F.holyWarPiety); }
  if (k.tolerant) { mult += F.tolerancePiety; add('Tolerance', base * F.tolerancePiety); }
  const gross = out.reduce((s2, [, v]) => s2 + Math.max(0, v), 0);
  const over = Math.max(0, (k.piety || 0) - pietyCap(gross)); if (over > 0) add('Idle treasury of faith (above a year of income)', -over * F.pietyDecay);
  if (k.holyKnightUpkeep) add('Holy Order upkeep', -k.holyKnightUpkeep);
  return out;
}
/** Above this stock, 10% of the excess fades each month (alms, feasts, idle clergy). */
export const pietyCap = (gross) => Math.max(F.pietyCapMin, gross * F.pietyCapMonths);
export const pietyIncome = (state, k) => pietyBreakdown(state, k).reduce((s, [, v]) => s + v, 0);

// ---------------------------------------------------------------- conversion
/** Yearly conversion rate toward the owner's faith in a province (0 when tolerant or already converted). */
export function conversionRate(state, p, k) {
  if (!k || p.religion === k.religion || k.tolerant) return 0;
  return (F.convBase + T(p) * F.convPerTemple + (p.pop > 0 ? (p.clergy || 0) / p.pop * F.convClergy : 0)) * (1 + (k.mods?.faithSpread || 0)); // temples and their clergy preach the state faith
}
/** Add conversion progress toward faith f (missionaries, owners). Progress toward another faith is worn down first. */
export function pushFaith(state, p, f, amount) {
  if (p.religion === f) { p.conv = 0; p.convTo = null; return false; }
  if (p.convTo && p.convTo !== f && p.conv > 0) { p.conv -= amount; if (p.conv > 0) return false; amount = -p.conv; p.conv = 0; }
  if (p.convTo !== f) { p.convTo = f; p.conv = 0; }
  p.conv += amount;
  if (p.conv >= 1) {
    const old = p.religion; p.religion = f; p.conv = 0; p.convTo = null;
    const k = p.owner != null ? state.kingdoms[p.owner] : null;
    chronicle(state, 'faith', `${p.name} has embraced the ${faithName(state, f)} (was ${faithName(state, old)}).`, k ? [k.id] : [], 0);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- monthly
export function faithMonthly(state) {
  for (const p of state.provinces) {
    p.clergy = clergyOf(p);
    const k = p.owner != null ? state.kingdoms[p.owner] : null;
    const r = conversionRate(state, p, k);
    if (r > 0) pushFaith(state, p, k.religion, r / 12);
    else if (!k || k.tolerant) { // unruled or tolerant lands: neighbouring temples spread their faith slowly
      const press = {}; for (const n of p.neighbors) { const q = state.provinces[n.id]; if (!q || n.sea || q.religion === p.religion || !T(q)) continue; press[q.religion] = (press[q.religion] || 0) + T(q) * F.convBorderPerTemple; }
      const best = Object.entries(press).sort((a, b) => b[1] - a[1])[0]; if (best) pushFaith(state, p, best[0], best[1] / 12);
    }
  }
  holySitesMonthly(state);
  const power = {}; let world = 0; for (const k of state.kingdoms) if (k.alive) world += (power[k.id] = militaryPower(state, k.id));
  for (const k of state.kingdoms) {
    if (!k.alive) continue;
    // Holy Order Knights: faith bonus, piety upkeep (x(1+bonus)), desertion without piety
    const hk = holyKnightsOf(state, k);
    k.holyOrder = holyOrderBonus(state, k, world > 0 ? power[k.id] / world : 0);
    k.holyKnightUpkeep = hk ? hk * UNITS.holy_knight.pietyUpkeep * (1 + k.holyOrder.att) : 0;
    const next = (k.piety || 0) + pietyIncome(state, k);
    if (next < 0 && hk) deserHolyKnights(state, k);
    k.piety = Math.max(0, next);
    const wasHoly = !!k._holyWar, nowHoly = inHolyWar(state, k.id);
    if (wasHoly !== nowHoly) { k._holyWar = nowHoly; k.modsDirty = true; }
  }
  for (const k of state.kingdoms) if (k.alive && k.founding && !k.founding.done) foundingWarsCheck(state, k);
  for (const f in state.leagues || {}) { const L = state.leagues[f]; L.members = L.members.filter((id) => state.kingdoms[id]?.alive && state.kingdoms[id].religion === f); if (!L.members.length) delete state.leagues[f]; }
}

/** Faith bonus for Holy Order Knights (approved): +2% att/def per follower realm (cap 20%), +1% per 2% of world power held by
 *  the faith (cap 15%), +5 morale per holy site of the faith you hold (cap 15). */
export function holyOrderBonus(state, k, myShare = 0) {
  const followers = alive(state).filter((x) => x.religion === k.religion && !isExcommunicated(state, x));
  let share = 0; if (followers.length) { const tot = alive(state).reduce((s, x) => s + militaryPower(state, x.id), 0); share = tot > 0 ? followers.reduce((s, x) => s + militaryPower(state, x.id), 0) / tot : myShare; }
  const att = Math.min(0.2, 0.02 * followers.length) + Math.min(0.15, 0.01 * share * 100 / 2);
  return { att: Math.round(att * 1000) / 1000, morale: Math.min(15, 5 * holySitesHeld(state, k)), followers: followers.length, share };
}
function deserHolyKnights(state, k) {
  let lost = 0;
  for (const id in state.armies) { const a = state.armies[id]; if (a.owner === k.id && a.units.holy_knight) { const n = Math.ceil(a.units.holy_knight * 0.1); a.units.holy_knight -= n; lost += n; if (!a.units.holy_knight) delete a.units.holy_knight; } }
  for (const pid of k.provinces) { const g = state.provinces[pid].garrison; if (g.holy_knight) { const n = Math.ceil(g.holy_knight * 0.1); g.holy_knight -= n; lost += n; if (!g.holy_knight) delete g.holy_knight; } }
  if (lost && k.isPlayer) chronicle(state, 'faith', `Without piety to sustain them, ${lost} Holy Order Knights left your service.`, [k.id], 1);
}

// ---------------------------------------------------------------- holy sites
/** World generation: three holy sites per faith inside its region, spread apart. */
export function placeHolySites(state, rng) {
  state.holySites = [];
  for (const f of Object.keys(RELIGIONS)) {
    const cands = state.provinces.filter((p) => p.religion === f && !p.island);
    const picked = [];
    for (let i = 0; i < F.sitesPerFaith && cands.length; i++) {
      let best = null, bd = -1;
      for (const p of rng.shuffle(cands.slice()).slice(0, 40)) {
        if (picked.includes(p)) continue;
        const d = picked.length ? Math.min(...picked.map((q) => Math.hypot(q.cx - p.cx, q.cy - p.cy))) : rng.next();
        if (d > bd) { bd = d; best = p; }
      }
      if (best) picked.push(best);
    }
    for (const p of picked) { p.holySite = f; state.holySites.push({ pid: p.id, faith: f, holder: p.controller ?? null }); }
  }
}
/** Set each holy site's holder from current ownership (no side effects): world generation and old saves. */
export function refreshHolySites(state) { for (const s of state.holySites || []) { const p = state.provinces[s.pid]; s.holder = p.owner != null && p.controller === p.owner ? p.owner : null; } }
function holySitesMonthly(state) {
  for (const s of state.holySites || []) {
    const p = state.provinces[s.pid]; const now = p.owner != null && p.controller === p.owner ? p.owner : null;
    if (now !== s.holder) {
      const O = s.holder != null ? state.kingdoms[s.holder] : null;
      if (O?.alive && O.religion === s.faith) { O.stability = Math.max(0, O.stability - F.siteLossStability); chronicle(state, 'faith', `${O.name} lost the holy site of ${p.name}.`, [O.id], 2); }
      s.holder = now;
    }
    const K = now != null ? state.kingdoms[now] : null;
    if (K) K.prestige = (K.prestige || 0) + (K.religion === s.faith ? F.sitePrestige : F.siteForeignPrestige);
  }
}
export const holySitesHeld = (state, k, faith = k.religion) => (state.holySites || []).filter((s) => s.faith === faith && s.holder === k.id).length;
/** Head of a faith: the realm of that faith holding most of its holy sites (ties: piety). Null if none holds any. */
export function headOfFaith(state, f) {
  let best = null, bs = 0;
  for (const k of alive(state)) { if (k.religion !== f || isExcommunicated(state, k)) continue; const s = holySitesHeld(state, k, f) * 100000 + (k.piety || 0); if (holySitesHeld(state, k, f) && s > bs) { bs = s; best = k; } }
  return best;
}

// ---------------------------------------------------------------- actions
const ok = { ok: true };
const no = (reason) => ({ ok: false, reason });
const need = (k, cost) => ((k.piety || 0) >= cost ? null : no(`Needs ${cost} piety (you have ${Math.floor(k.piety || 0)}).`));

/** Missionaries: +25% conversion toward your faith in one of your provinces or a province bordering your realm. */
export function canSendMissionaries(state, k, p) {
  if (p.religion === k.religion) return no('Already of your faith.');
  if (p.owner !== k.id && !p.neighbors.some((n) => state.provinces[n.id]?.owner === k.id)) return no('Only your provinces or provinces bordering your realm.');
  if (p.owner === k.id && k.tolerant) return no('Your realm is tolerant: no conversion at home.');
  return need(k, F.cost.missionary) || ok;
}
export function sendMissionaries(state, k, p) {
  const c = canSendMissionaries(state, k, p); if (!c.ok) return c;
  k.piety -= F.cost.missionary;
  if (p.owner != null && p.owner !== k.id) remember(state, p.owner, k.id, 'missionaries', 0.5);
  pushFaith(state, p, k.religion, F.missionaryProgress * (1 + (k.mods?.faithSpread || 0)));
  return ok;
}
export const holyWarCost = (state, k) => Math.round(F.cost.holyWar * (identityOf(state, k.religion)?.holyWarCostMult || 1));
export function canHolyWar(state, k, t) {
  const Tk = state.kingdoms[t]; if (!Tk?.alive) return no('Invalid target.');
  if (Tk.religion === k.religion && !isExcommunicated(state, Tk)) return no('Same faith (only an excommunicated realm of your faith can be fought in a holy war).');
  const c = canDeclareWar(state, k.id, t); if (!c.ok) return c;
  return need(k, holyWarCost(state, k)) || { ok: true, breaks: c.breaks };
}
/** Holy war: no prestige loss for declaring, same-faith realms and the league may join, morale/attack bonus, half exhaustion. */
export function declareHolyWar(state, k, t, opts = {}) {
  const c = canHolyWar(state, k, t); if (!c.ok) return c;
  k.piety -= holyWarCost(state, k);
  const Tk = state.kingdoms[t];
  const r = declareWar(state, k.id, t, 'conquest', { name: opts.name || `Holy War of ${k.short} on ${Tk.short}`, cb: { type: 'holy', provinces: (state.holySites || []).filter((x) => x.faith === k.religion && state.provinces[x.pid].owner === t).map((x) => x.pid) } });
  if (!r.ok) return r;
  const w = r.war; w.holy = true; w.faith = k.religion; w.targetFaith = Tk.religion;
  k.prestige += 2; // declareWar took 2 prestige for a conquest; a holy war costs none
  for (const K of alive(state)) {
    if (K.id === k.id || K.id === t || w.att.includes(K.id) || w.def.includes(K.id)) continue;
    if (K.religion === k.religion && !isExcommunicated(state, K) && (inLeague(state, K.id, k.religion) && inLeague(state, k.id, k.religion) || opinion(state, K.id, k.id) > 20)) callToArms(state, w, K.id, 'att', k.id);
    else if (K.religion === Tk.religion && Tk.religion !== k.religion && inLeague(state, K.id, Tk.religion) && inLeague(state, t, Tk.religion)) callToArms(state, w, K.id, 'def', t);
  }
  for (const kid of [...w.att, ...w.def]) state.kingdoms[kid].modsDirty = true;
  chronicle(state, 'war', `${k.name} proclaimed a holy war against ${Tk.name} in the name of the ${faithName(state, k.religion)}.`, [k.id, t], 3, { war: w.id });
  return { ok: true, war: w };
}
export function canExcommunicate(state, k, t) {
  const Tk = state.kingdoms[t];
  if (!Tk?.alive || Tk.id === k.id) return no('Invalid target.');
  if (headOfFaith(state, k.religion)?.id !== k.id) return no('Only the head of the faith (the realm holding most of its holy sites) can excommunicate.');
  if (Tk.religion !== k.religion) return no('They are not of your faith.');
  if (isExcommunicated(state, Tk)) return no('Already excommunicated.');
  return need(k, F.cost.excommunicate) || ok;
}
export function excommunicate(state, k, t) {
  const c = canExcommunicate(state, k, t); if (!c.ok) return c;
  const Tk = state.kingdoms[t];
  k.piety -= F.cost.excommunicate; Tk.excommunicated = state.day + F.excommunicationDays;
  Tk.stability = Math.max(0, Tk.stability - F.excommunicationStability); Tk.modsDirty = true; legitimacyEvent(state, Tk, LEGIT.excommunicated, 'excommunicated'); // 1.3 (1.4: from LEGIT)
  if (state.leagues?.[k.religion]) state.leagues[k.religion].members = state.leagues[k.religion].members.filter((x) => x !== t);
  remember(state, t, k.id, 'excommunicated');
  chronicle(state, 'faith', `${k.name} excommunicated ${Tk.name} from the ${faithName(state, k.religion)} for five years.`, [k.id, t], 3);
  return ok;
}
export function setTolerance(state, k, on) { k.tolerant = !!on; k.modsDirty = true; return ok; }
// leagues: one per faith; members defend each other in holy wars and like each other a little more
export const inLeague = (state, kid, f) => !!state.leagues?.[f]?.members.includes(kid);
export function canFoundLeague(state, k) {
  if (state.leagues?.[k.religion]) return no('Your faith already has a league: join it instead.');
  if (isExcommunicated(state, k)) return no('You are excommunicated.');
  return need(k, F.cost.league) || ok;
}
export function foundLeague(state, k) {
  const c = canFoundLeague(state, k); if (!c.ok) return c;
  k.piety -= F.cost.league; (state.leagues = state.leagues || {})[k.religion] = { leader: k.id, members: [k.id], since: state.day };
  chronicle(state, 'faith', `${k.name} founded the League of the ${faithName(state, k.religion)}.`, [k.id], 2);
  return ok;
}
export function canJoinLeague(state, k) {
  const L = state.leagues?.[k.religion]; if (!L) return no('Your faith has no league yet.');
  if (L.members.includes(k.id)) return no('Already a member.');
  if (isExcommunicated(state, k)) return no('You are excommunicated.');
  if (opinion(state, L.leader, k.id) < -20) return no('The league leader will not have you.');
  return ok;
}
export function joinLeague(state, k) { const c = canJoinLeague(state, k); if (!c.ok) return c; state.leagues[k.religion].members.push(k.id); return ok; }
export function leaveLeague(state, k) {
  const L = state.leagues?.[k.religion]; if (!L) return ok;
  L.members = L.members.filter((x) => x !== k.id); if (L.leader === k.id) L.leader = L.members[0] ?? null; if (!L.members.length) delete state.leagues[k.religion];
  return ok;
}

// ---------------------------------------------------------------- player-founded faith
export function canFoundFaith(state, k) {
  if (state.customFaiths?.[k.religion]) return no('Your realm already follows a founded faith.');
  if (k.founding && !k.founding.done) return no('Your founding wars are still being fought.');
  if (!k.provinces.some((pid) => T(state.provinces[pid]) >= FOUNDING.templeLevel)) return no(`Needs a Temple at level ${FOUNDING.templeLevel}.`);
  return need(k, FOUNDING.cost) || ok;
}
/**
 * Found a new faith: the realm and every province of its old state faith convert at once, the capital becomes the new
 * faith's first holy site, and the strongest realm of each other faith declares a holy war on the founder (free).
 */
export function foundFaith(state, k, { name, color, tenets }) {
  const c = canFoundFaith(state, k); if (!c.ok) return c;
  tenets = [...new Set(tenets || [])].filter((t) => TENETS[t]);
  if (tenets.length !== FOUNDING.tenetCount) return no(`Choose exactly ${FOUNDING.tenetCount} tenets.`);
  name = String(name || '').trim().slice(0, 40); if (!name) return no('Name your faith.');
  if (Object.keys(RELIGIONS).some((r) => RELIGIONS[r].name === name) || Object.values(state.customFaiths || {}).some((f) => f.name === name)) return no('That name is taken.');
  k.piety -= FOUNDING.cost;
  const id = 'faith_' + state.nextId++, old = k.religion;
  const mods = {}; for (const t of tenets) for (const m in TENETS[t].mods) mods[m] = (mods[m] || 0) + TENETS[t].mods[m];
  (state.customFaiths = state.customFaiths || {})[id] = { name, color: /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#b07ad8', tenets, founder: k.id, day: state.day, from: old,
    identity: { mods, holyWarCostMult: 1, desc: tenets.map((t) => `${TENETS[t].name}: ${TENETS[t].desc}`).join(' ') } };
  k.religion = id; k.modsDirty = true; k.excommunicated = 0;
  leaveLeagueOf(state, k, old);
  for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.religion === old) { p.religion = id; p.conv = 0; p.convTo = null; } }
  const cap = state.provinces[k.capital]; if (cap) { cap.holySite = cap.holySite || id; state.holySites.push({ pid: cap.id, faith: id, holder: k.id }); }
  chronicle(state, 'faith', `${k.name} broke with the ${faithName(state, old)} and founded a new faith: the ${name}.`, [k.id], 3);
  // the strongest realm of each other faith answers with a holy war
  const wars = [];
  const faiths = new Set(alive(state).map((x) => x.religion)); faiths.delete(id);
  for (const f of faiths) {
    const strongest = alive(state).filter((x) => x.religion === f && x.id !== k.id && canDeclareWar(state, x.id, k.id).ok).sort((a, b) => militaryPower(state, b.id) - militaryPower(state, a.id))[0];
    if (!strongest) continue;
    const r = declareWar(state, strongest.id, k.id, 'conquest', { name: `War against the ${name}`, cb: { type: 'holy', provinces: [] } });
    if (r.ok) { r.war.holy = true; r.war.faith = f; r.war.targetFaith = id; r.war.founding = k.id; strongest.prestige += 2; wars.push(r.war.id); strongest.modsDirty = true; }
  }
  k.founding = { faith: id, old, day: state.day, wars, done: false, piety0: k.piety };
  if (!wars.length) foundingWarsCheck(state, k);
  return { ok: true, faith: id, wars: wars.length };
}
function leaveLeagueOf(state, k, f) { const L = state.leagues?.[f]; if (L) { L.members = L.members.filter((x) => x !== k.id); if (L.leader === k.id) L.leader = L.members[0] ?? null; if (!L.members.length) delete state.leagues[f]; } }
/** Founding wars: lose any one and the realm returns to its old faith with half its piety; survive them all for the reward. */
export function foundingWarsCheck(state, k) {
  const fd = k.founding; if (!fd || fd.done) return;
  const ws = fd.wars.map((id) => state.wars.find((w) => w.id === id)).filter(Boolean);
  const lost = ws.some((w) => !w.active && w.result && ((w.result.winner === 'att' && w.def.includes(k.id)) || (w.result.winner === 'def' && w.att.includes(k.id))) && w.result.terms?.type !== 'white');
  if (lost) {
    fd.done = true; fd.outcome = 'lost';
    const f = state.customFaiths[fd.faith];
    for (const p of state.provinces) if (p.religion === fd.faith && p.owner === k.id) { p.religion = fd.old; p.conv = 0; p.convTo = null; }
    k.religion = fd.old; k.piety = Math.floor((k.piety || 0) * (1 - FOUNDING.lossPietyShare)); k.modsDirty = true;
    chronicle(state, 'faith', `Defeated, ${k.name} abandoned the ${f?.name || 'new faith'} and returned to the ${faithName(state, fd.old)}.`, [k.id], 3);
    return;
  }
  if (ws.every((w) => !w.active)) {
    fd.done = true; fd.outcome = 'won';
    k.modifiers = (k.modifiers || []).filter((m) => m.id !== 'faith_founded');
    k.modifiers.push({ id: 'faith_founded', name: `The ${faithName(state, fd.faith)} stands`, mods: { ...FOUNDING.win }, until: state.day + FOUNDING.winDays });
    k.legitimacy = Math.min(100, (k.legitimacy || 0) + FOUNDING.winLegitimacy); k.deterUntil = state.day + FOUNDING.deterDays; k.modsDirty = true;
    if (ws.length) chronicle(state, 'faith', `${k.name} defended the ${faithName(state, fd.faith)} against all comers.`, [k.id], 3);
  }
}
/** AI: founds a faith only when it is strong, stable, at peace and rich in piety (rare). */
function aiMaybeFoundFaith(state, k, rng) {
  if ((ZEAL[k.personality] ?? 1) < 1 || k.stability < 60 || warsOf(state, k.id).length || (k.piety || 0) < FOUNDING.cost * 1.5 || !canFoundFaith(state, k).ok) return;
  const ranks = alive(state).map((x) => [x.id, militaryPower(state, x.id)]).sort((a, b) => b[1] - a[1]);
  if (ranks.findIndex(([id]) => id === k.id) > 2 || !rng.chance(0.01)) return;
  const pool = Object.keys(TENETS); const t1 = pool[rng.int(0, pool.length - 1)]; let t2 = t1; while (t2 === t1) t2 = pool[rng.int(0, pool.length - 1)];
  const nm = `Creed of ${state.provinces[k.capital].name}`;
  const col = '#' + [rng.int(60, 220), rng.int(60, 220), rng.int(60, 220)].map((v) => v.toString(16).padStart(2, '0')).join('');
  const r = foundFaith(state, k, { name: nm, color: col, tenets: [t1, t2] });
  if (r.ok) activity(state, k.id, `Founded the ${nm}.`, 'Strong, stable and devout enough to stand alone.');
}

// ---------------------------------------------------------------- AI
export function aiFaithMonthly(state, k, rng) {
  const z = ZEAL[k.personality] ?? 1;
  const foreign = k.provinces.filter((pid) => state.provinces[pid].religion !== k.religion);
  const share = k.provinces.length ? foreign.length / k.provinces.length : 0;
  // tolerance: pragmatic realms ruling many foreign believers
  if (aiControlled(k)) {
    if (!k.tolerant && share > 0.45 && z < 1) setTolerance(state, k, true);
    else if (k.tolerant && (share < 0.25 || z >= 1)) setTolerance(state, k, false);
    // missionaries: biggest foreign-faith province at home, else a border province
    if ((k.piety || 0) > F.cost.missionary * (3 - z) && rng.chance(0.3 * z)) {
      let p = foreign.map((pid) => state.provinces[pid]).sort((a, b) => b.pop - a.pop)[0];
      if (!p || k.tolerant) p = k.provinces.flatMap((pid) => state.provinces[pid].neighbors.map((n) => state.provinces[n.id])).find((q) => q && q.owner !== k.id && q.religion !== k.religion && q.owner != null);
      if (p && sendMissionaries(state, k, p).ok) activity(state, k.id, `Sent missionaries to ${p.name}.`, `Spreading the ${faithName(state, k.religion)}.`);
    }
    // leagues
    const L = state.leagues?.[k.religion];
    if (!L && z >= 1 && (k.piety || 0) > F.cost.league * 2 && rng.chance(0.05)) foundLeague(state, k);
    else if (L && !L.members.includes(k.id) && z * 50 + opinion(state, k.id, L.leader) > 50 && rng.chance(0.2)) joinLeague(state, k);
    // Holy Order Knights: keep their upkeep under ~half of gross piety income, keep a reserve for actions
    const tp = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.controller === k.id && (p.buildings.temple || 0) >= 5).sort((a, b) => b.buildings.temple - a.buildings.temple)[0];
    if (tp && z >= 0.8) {
      const gross = pietyBreakdown(state, k).reduce((s2, [, v]) => s2 + Math.max(0, v), 0);
      const room = Math.min(holyKnightCap(state, k) - holyKnightsOf(state, k), Math.floor((gross * 0.5 * z - (k.holyKnightUpkeep || 0)) / (UNITS.holy_knight.pietyUpkeep * 1.3)), Math.floor(((k.piety || 0) - F.cost.holyWar) / UNITS.holy_knight.pietyCost), 160);
      if (room >= 40) { let n = room; while (n >= 40 && !canRecruit(state, k, tp, 'holy_knight', n).ok) n = Math.floor(n / 2); if (n >= 40 && recruit(state, k, tp, 'holy_knight', n).ok) activity(state, k.id, `Raised ${n} Holy Order Knights.`, `Piety ${Math.floor(k.piety)}.`); }
    }
    aiMaybeFoundFaith(state, k, rng);
    // excommunication of a hated co-religionist
    if (headOfFaith(state, k.religion)?.id === k.id && (k.piety || 0) > F.cost.excommunicate * 2 && rng.chance(0.05 * z)) {
      const t = alive(state).find((x) => x.id !== k.id && x.religion === k.religion && !isExcommunicated(state, x) && opinion(state, k.id, x.id) < -40);
      if (t) excommunicate(state, k, t.id);
    }
  }
}
/** AI war layer: turn a planned war into a holy war when it can (cheaper in prestige, allies, bonuses). Returns the result or null. */
export function aiMaybeHolyWar(state, k, target) {
  const z = ZEAL[k.personality] ?? 1;
  const Tk = state.kingdoms[target];
  const site = (state.holySites || []).some((s) => s.faith === k.religion && s.holder === target);
  if (z < 0.8 && !site) return null;
  if (!canHolyWar(state, k, target).ok) return null;
  if ((k.piety || 0) < holyWarCost(state, k) * (site ? 1 : 1.5)) return null;
  const r = declareHolyWar(state, k, target);
  if (r.ok) activity(state, k.id, `Proclaimed a holy war against ${Tk.name}.`, site ? 'They hold one of our holy sites.' : `Zeal for the ${faithName(state, k.religion)}.`);
  return r.ok ? r : null;
}
/** AI target bonus: realms holding our holy sites are attractive targets. */
export function holySiteTargetBonus(state, k, t) { return (state.holySites || []).filter((s) => s.faith === k.religion && s.holder === t).length * 20 * (ZEAL[k.personality] ?? 1); }
