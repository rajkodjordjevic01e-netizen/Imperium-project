import { crownTransfer, vaultDissolved } from '../economy/coin.js';
import { legitimacyEvent } from '../nobles/houses.js';
import { LEGIT } from '../data/nobles.js';
import { tributeRate } from './subjects.js';
import { addHonor } from './standing.js';
import { addClaim } from './casusbelli.js';
import { HONOR } from '../data/diplo.js';
// Treaties between kingdoms, federations (multi-member alliances) and coalitions (leagues against one power).
import { TRADE } from '../data/balance.js';
import { DAYS_PER_YEAR } from '../core/util.js';
import { remember, adjust } from './relations.js';
import { chronicle } from '../events/history.js';

export const TREATY_TYPES = {
  alliance:        { name: 'Alliance', desc: 'Mutual military support. Allies are called into each other\'s wars.' },
  defensive_pact:  { name: 'Defensive Pact', desc: 'Each side defends the other if attacked (10 years; at most 3 at once).', years: 10 }, // 1.4.6 (Rajko)
  nap:             { name: 'Non-Aggression Pact', desc: 'Neither side may attack the other for its duration.', years: 10 },
  trade:           { name: 'Trade Agreement', desc: 'Both sides earn gold from commerce. Suspended in war.' },
  truce:           { name: 'Truce', desc: 'Signed after a war. Breaking it is a grave dishonour.', years: 5 },
  marriage:        { name: 'Royal Marriage', desc: 'Dynastic tie: improved relations, possible inheritance claims.' },
  vassal:          { name: 'Vassalage', desc: 'The vassal pays tribute and follows its overlord to war.' },
  military_access: { name: 'Military Access', desc: 'Armies may cross each other\'s land.', years: 10 },
  tribute:         { name: 'Tribute', desc: 'One side pays the other gold every month.', years: 5 },
  guarantee:       { name: 'Guarantee of Independence', desc: 'The guarantor defends the protected kingdom.' },
  gp_tribute:      { name: 'Great Power Tribute', desc: 'The weaker realm pays 5-10% of its income to a Great Power.', years: 5 },
  sphere:          { name: 'Sphere of Influence', desc: 'Others need a casus belli to attack, and pay +50% war score for terms.' },
};

export function findTreaty(state, type, a, b) {
  return state.treaties.find((t) => t.type === type && ((t.a === a && t.b === b) || (t.a === b && t.b === a && !directional(type))));
}
const directional = (type) => type === 'vassal' || type === 'tribute' || type === 'guarantee' || type === 'gp_tribute' || type === 'sphere';
export function hasTreaty(state, type, a, b) { return !!findTreaty(state, type, a, b); }
export function treatiesOf(state, kid) { return state.treaties.filter((t) => t.a === kid || t.b === kid); }
export function addTreaty(state, type, a, b, data = {}) {
  const ex = findTreaty(state, type, a, b); if (ex) return ex;
  const yrs = data.years ?? TREATY_TYPES[type].years;
  const t = { id: state.nextId++, type, a, b, start: state.day, until: yrs ? state.day + yrs * DAYS_PER_YEAR : null, data };
  state.treaties.push(t);
  return t;
}
export function removeTreaty(state, t) { state.treaties = state.treaties.filter((x) => x !== t); }
export function removeAllBetween(state, a, b, types) {
  state.treaties = state.treaties.filter((t) => !((t.a === a && t.b === b) || (t.a === b && t.b === a)) || (types && !types.includes(t.type)));
}
/** Breaking a treaty: everyone remembers, the victim most of all, honor drops. */
export function breakTreaty(state, t, breaker, reason = '') {
  const victim = t.a === breaker ? t.b : t.a;
  removeTreaty(state, t);
  remember(state, victim, breaker, 'broke_treaty');
  { const K = state.kingdoms[breaker]; if (K) legitimacyEvent(state, K, LEGIT.treatyBreak * (['alliance', 'marriage', 'truce'].includes(t.type) ? 2 : 0.5), 'broke a treaty'); } // 1.3: -2..-8 (1.4: from LEGIT)
  const severe = t.type === 'truce' || t.type === 'alliance' || t.type === 'marriage' || t.type === 'nap';
  for (const k of state.kingdoms) if (k.alive && k.id !== breaker && k.id !== victim) adjust(state, k.id, breaker, { trust: severe ? -8 : -3 });
  const bk = state.kingdoms[breaker]; addHonor(state, bk, severe ? HONOR.breakSevere : HONOR.breakTreaty, `broke a ${TREATY_TYPES[t.type].name.toLowerCase()}`); bk.lastTreatyBreak = state.day; // 1.4: honour 0-100
  if (t.type !== 'trade' && t.type !== 'military_access') addClaim(state, victim, breaker, 'retribution', { why: `They broke our ${TREATY_TYPES[t.type].name.toLowerCase()}` }); // 1.4 Retribution casus belli
  chronicle(state, 'treaty_broken', `${bk.name} broke its ${TREATY_TYPES[t.type].name.toLowerCase()} with ${state.kingdoms[victim].name}${reason ? ' ' + reason : ''}.`, [breaker, victim], severe ? 3 : 2);
}
// Allies are looked up thousands of times a day by pathfinding and the AI; cache them until treaties,
// federations, or the day change (performance pass, 1.1).
const allyCache = new WeakMap();
function allySig(state) {
  let f = state.federations.length; for (const x of state.federations) f = f * 31 + x.members.length;
  return `${state.day}|${state.treaties.length}|${f}`;
}
export function alliesOf(state, kid) {
  let c = allyCache.get(state);
  const sig = allySig(state);
  if (!c || c.sig !== sig || c.treaties !== state.treaties) { c = { sig, treaties: state.treaties, map: new Map() }; allyCache.set(state, c); }
  let r = c.map.get(kid);
  if (r) return r;
  const s = new Set();
  for (const t of state.treaties) if (t.type === 'alliance' && (t.a === kid || t.b === kid)) s.add(t.a === kid ? t.b : t.a);
  for (const f of state.federations) if (f.members.includes(kid)) for (const m of f.members) if (m !== kid) s.add(m);
  r = [...s].filter((x) => state.kingdoms[x]?.alive);
  c.map.set(kid, r);
  return r;
}
export function defendersOf(state, kid) {
  // who is obliged to defend kid: allies, defensive pacts, guarantors, overlord, federation, coalition partners (vs target)
  const s = new Set(alliesOf(state, kid));
  for (const t of state.treaties) {
    if (t.type === 'defensive_pact' && (t.a === kid || t.b === kid)) s.add(t.a === kid ? t.b : t.a);
    if (t.type === 'guarantee' && t.b === kid) s.add(t.a);
    if (t.type === 'vassal' && t.b === kid) s.add(t.a);
  }
  return [...s].filter((x) => state.kingdoms[x]?.alive);
}
export function vassalsOf(state, kid) { return state.treaties.filter((t) => t.type === 'vassal' && t.a === kid).map((t) => t.b); }
export function overlordOf(state, kid) { const t = state.treaties.find((x) => x.type === 'vassal' && x.b === kid); return t ? t.a : null; }
export function federationOf(state, kid) { return state.federations.find((f) => f.members.includes(kid)) || null; }

export function createFederation(state, founder, partner, name) {
  const f = { id: state.nextId++, name: name || `League of ${state.kingdoms[founder].short}`, leader: founder, members: [founder, partner], founded: state.day };
  state.federations.push(f);
  chronicle(state, 'federation', `${state.kingdoms[founder].name} and ${state.kingdoms[partner].name} founded the ${f.name}.`, [founder, partner], 3);
  return f;
}
export function leaveFederation(state, kid, why = '') {
  const f = federationOf(state, kid); if (!f) return;
  f.members = f.members.filter((m) => m !== kid);
  f.cohesion = Math.max(0, (f.cohesion ?? 70) - 10); if (f.contrib) delete f.contrib[kid]; // 1.4.7: a member leaving costs 10 cohesion
  if (f.members.length >= 2) chronicle(state, 'federation', `${state.kingdoms[kid].name} left the ${f.name}${why ? ' ' + why : ''}.`, [kid, ...f.members.slice(0, 2)], 2);
  if (f.members.length < 2) { vaultDissolved(state, f); state.federations = state.federations.filter((x) => x !== f); chronicle(state, 'federation', `The ${f.name} dissolved.`, [kid], 2); }
  else if (f.leader === kid) f.leader = f.members[0];
}
export function coalitionAgainst(state, target) { return state.coalitions.find((c) => c.target === target) || null; }
export function coalitionsOf(state, kid) { return state.coalitions.filter((c) => c.members.includes(kid)); }

/** Daily/monthly treaty upkeep: expiry, tribute payments, trade income. */
export function treatyTick(state, monthly) {
  // 1.1 balance (50-year sims): each realm's trade agreements share a diminishing total, so 10 partners pay
  // about sqrt(10) = 3.2 times one partner instead of 10 times (trade income had grown to twice all production gold)
  const nTrade = new Map();
  for (const t of state.treaties) if (t.type === 'trade') { nTrade.set(t.a, (nTrade.get(t.a) || 0) + 1); nTrade.set(t.b, (nTrade.get(t.b) || 0) + 1); }
  for (const t of state.treaties.slice()) {
    const A = state.kingdoms[t.a], B = state.kingdoms[t.b];
    if (!A?.alive || !B?.alive) { removeTreaty(state, t); continue; }
    if (t.type === 'defensive_pact' && t.until == null) t.until = Math.max(state.day + 365, (t.start ?? state.day) + 10 * DAYS_PER_YEAR); // 1.4.6: older saves' pacts get their ten years
    if (t.until !== null && state.day >= t.until) { removeTreaty(state, t); continue; }
    if (t.type === 'trade') {
      const war = atWarAny(state, t.a) || atWarAny(state, t.b);
      const base = Math.sqrt(Math.max(1, A.stats.prod?.gold || 1) * Math.max(1, B.stats.prod?.gold || 1)) * TRADE.base;
      const dist = Math.hypot(state.provinces[A.capital].cx - state.provinces[B.capital].cx, state.provinces[A.capital].cy - state.provinces[B.capital].cy);
      const df = Math.max(0.3, 1 - dist / 300);
      for (const [K, O] of [[A, B], [B, A]]) { const g = base * df * (1 + (K.mods.trade || 0)) * (war ? 0.5 : 1) * Math.pow(nTrade.get(K.id) || 1, -TRADE.diminish); K.res.gold += g; K.tradeIncome = (K.tradeIncome || 0) + g; }
      if (monthly && state.day % DAYS_PER_YEAR === 0) { remember(state, t.a, t.b, 'trade_partner', 0.5); remember(state, t.b, t.a, 'trade_partner', 0.5); }
    }
    if (monthly) {
      if (t.type === 'vassal') {
        const rate = tributeRate(t) * (1 + (A.mods.tribute || 0)); // 1.4 vassal types
        const g = Math.max(0, (B.stats.prod?.gold || 0) * 30 * rate);
        if (B.res.gold >= g) { crownTransfer(state, B, A, g); t.data.paid = (t.data.paid || 0) + g; }
        else { t.data.missed = (t.data.missed || 0) + 1; }
      }
      if (t.type === 'tribute') {
        const g = t.data.gold || 0;
        if (A.res.gold >= g) { crownTransfer(state, A, B, g); remember(state, t.b, t.a, 'tribute_paid', 0.3); }
      }
    }
  }
}
export function atWarAny(state, kid) { return state.wars.some((w) => w.active && (w.att.includes(kid) || w.def.includes(kid))); }
