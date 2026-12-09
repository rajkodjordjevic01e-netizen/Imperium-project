// 1.4.7 "The Peace Table" (docs/DESIGN_1_4_7_DIPLOMACY.md, approved by Rajko 2026-12-09).
// A peace is a LIST of clauses; their total war-score cost may not exceed the winner's war score. Each clause has its
// own cost (PEACE_CLAUSES in data/diplo.js) and its own modifiers (casus belli, sphere, Negotiation tech).
// Terms object: { winner: 'att'|'def', clauses: [{ type, ... }] }. Old single-term objects ({ type: 'cede', provinces })
// are read through clausesOf() so saves, congresses and offers made before 1.4.7 keep working.
import { PEACE, PEACE_CLAUSES, CB, CB_RULES } from '../data/diplo.js';
import { provinceValue } from '../sim/newgame.js';
import { isAdult, canHold } from '../dynasty/characters.js';
import { alliesOf, findTreaty, removeTreaty, federationOf, vassalsOf, overlordOf, coalitionsOf } from './treaties.js';

/** The clause list of a terms object (old single-term objects included). White peace = []. */
export function clausesOf(terms) {
  if (!terms) return [];
  if (Array.isArray(terms.clauses)) return terms.clauses;
  const out = [];
  switch (terms.type) {
    case 'cede': for (const pid of terms.provinces || []) out.push({ type: 'cede', province: pid }); break;
    case 'tribute': out.push({ type: 'reparations', gold: terms.gold || 100, years: 5 }); break;
    case 'vassalize': out.push({ type: 'vassalize' }); break;
    case 'independence': out.push({ type: 'independence' }); break;
    default: break;
  }
  if (terms.gold && terms.type !== 'tribute') out.push({ type: 'gold', gold: terms.gold });
  return out;
}
/** A terms object in the 1.4.7 shape. */
export const makeTerms = (winner, clauses = []) => ({ winner, clauses });
export const isWhite = (terms) => clausesOf(terms).length === 0;

const loserLeader = (w, winner) => (winner === 'att' ? w.defLeader : w.attLeader);
const winnerLeader = (w, winner) => (winner === 'att' ? w.attLeader : w.defLeader);

/** War-score cost of one clause before modifiers. */
export function baseCost(state, clause) {
  const C = PEACE_CLAUSES[clause.type]; if (!C) return 0;
  switch (clause.type) {
    case 'cede': { const p = state.provinces[clause.province]; if (!p) return 0; return C.base + C.perValue * provinceValue(p) + (state.kingdoms[p.owner]?.capital === p.id ? C.capital : 0); }
    case 'gold': return (clause.gold || 0) / C.goldPerPoint;
    case 'reparations': return (C.base + (clause.gold || 0) / C.goldPerPoint) * (clause.years === 10 ? C.tenYears : 1);
    default: return C.base;
  }
}
/** Which casus-belli term a clause falls under (CB[...].terms). null: never modified. */
const CB_TERM = { cede: 'cede', gold: 'tribute', reparations: 'tribute', vassalize: 'vassalize', humiliate: 'humiliate', release_vassal: 'release', release_province: 'release', independence: 'independence', break_alliance: 'leave', leave_federation: 'leave', leave_coalition: 'leave', prisoners: null, claims: null };
/** Casus-belli multiplier for one clause: covered x0.5, not covered x1.5, no casus belli x2. */
export function clauseCbMult(state, w, clause) {
  const cb = w.cb; const term = CB_TERM[clause.type];
  if (!cb || term === null || term === undefined) return 1;
  if (cb.type === 'none') return CB_RULES.noneMult;
  const d = CB[cb.type] || CB.none;
  const covered = d.terms.includes(term) || (cb.type === 'coalition' && (term === 'cede' || term === 'leave'));
  if (!covered) return CB_RULES.extraMult;
  if (term === 'cede' && cb.provinces?.length && cb.type !== 'coalition') return cb.provinces.includes(clause.province) ? CB_RULES.cheapMult : CB_RULES.extraMult;
  return CB_RULES.cheapMult;
}
/** Full cost of one clause, and why (for the screen). */
export function clauseCost(state, w, clause, winner) {
  const base = baseCost(state, clause);
  if (CB_TERM[clause.type] === null) return { cost: base, why: [] };
  const why = [];
  const cbm = clauseCbMult(state, w, clause);
  if (cbm < 1) why.push('casus belli: half'); else if (w.cb?.type === 'none' && cbm > 1) why.push('no casus belli: double'); else if (cbm > 1) why.push('not covered by the casus belli: +50%');
  const sphere = w.sphere != null ? PEACE.sphereMult : 1; if (sphere > 1) why.push('sphere of influence: +50%');
  const wl = state.kingdoms[winnerLeader(w, winner)];
  const neg = Math.max(PEACE.negotiationFloor, 1 - (wl?.mods?.peaceTerms || 0)); if (neg < 1) why.push(`Negotiation: -${Math.round((1 - neg) * 100)}%`);
  return { cost: base * cbm * sphere * neg, why };
}
/** Total war-score cost of a terms object. */
export function termsCost(state, w, terms) {
  const winner = terms.winner || (w.score >= 0 ? 'att' : 'def');
  return clausesOf(terms).reduce((s, c) => s + clauseCost(state, w, c, winner).cost, 0);
}
/** The winning side's war score (0-100) from its own side. */
export const scoreFor = (w, side) => Math.max(0, side === 'att' ? w.score : -w.score);

/** Is a clause possible in this war, for this winner? {ok, reason} */
export function clauseValid(state, w, clause, winner) {
  const losers = w[winner === 'att' ? 'def' : 'att'];
  const LL = state.kingdoms[loserLeader(w, winner)];
  const no = (reason) => ({ ok: false, reason });
  switch (clause.type) {
    case 'cede': { const p = state.provinces[clause.province]; if (!p || !losers.includes(p.owner)) return no('Not a province of the losing side.'); return { ok: true }; }
    case 'gold': if (!(clause.gold > 0)) return no('No gold asked.'); if (clause.gold > Math.max(0, LL.res.gold)) return no(`Their treasury holds only ${Math.round(Math.max(0, LL.res.gold))} gold.`); return { ok: true };
    case 'reparations': if (!(clause.gold > 0)) return no('No gold asked.'); if (![5, 10].includes(clause.years)) return no('Reparations run 5 or 10 years.'); return { ok: true };
    case 'vassalize': if (overlordOf(state, LL.id) != null) return no('They are already a vassal.'); if (w.goal === 'civil_war') return no('Not in a civil war.'); return { ok: true };
    case 'break_alliance': if (!alliesOf(state, LL.id).includes(clause.with)) return no('They are not allied with that realm.'); if (w[winner].includes(clause.with)) return no('That realm fights on your side.'); return { ok: true };
    case 'leave_federation': return federationOf(state, LL.id) ? { ok: true } : no('They are in no federation.');
    case 'leave_coalition': return coalitionsOf(state, LL.id).some((c) => c.target === clause.target) ? { ok: true } : no('They are not in that coalition.');
    case 'release_vassal': return vassalsOf(state, LL.id).includes(clause.vassal) ? { ok: true } : no('Not their vassal.');
    case 'release_province': {
      const p = state.provinces[clause.province]; if (!p || !losers.includes(p.owner)) return no('Not a province of the losing side.');
      if (state.kingdoms[p.owner]?.capital === p.id) return no('A capital cannot be released.');
      return releaseRuler(state, p) ? { ok: true } : no('No noble house holds it: there is nobody to rule it.');
    }
    case 'humiliate': case 'prisoners': case 'claims': return { ok: true };
    case 'independence': return w.goal === 'independence' ? { ok: true } : no('Only in a war of independence.');
    default: return no('Unknown clause.');
  }
}
/** Validate a whole treaty: each clause, the limits, and the war-score budget (only for the winner's demands). */
export function termsValid(state, w, terms, { offeredByLoser = false } = {}) {
  const winner = terms.winner; const cl = clausesOf(terms);
  const seen = new Set();
  for (const c of cl) {
    const v = clauseValid(state, w, c, winner); if (!v.ok) return v;
    const key = c.type + ':' + (c.province ?? c.with ?? c.target ?? c.vassal ?? '');
    const once = ['gold', 'reparations', 'vassalize', 'humiliate', 'prisoners', 'claims', 'leave_federation', 'independence'];
    if (seen.has(once.includes(c.type) ? c.type : key) || (c.type === 'release_province' && seen.has('cede:' + c.province)) || (c.type === 'cede' && seen.has('release_province:' + c.province))) return { ok: false, reason: 'A clause appears twice.' };
    seen.add(once.includes(c.type) ? c.type : key);
  }
  if (!offeredByLoser && cl.length) {
    const cost = termsCost(state, w, terms), budget = scoreFor(w, winner);
    if (cost > budget + 1e-6) return { ok: false, reason: `The terms cost ${Math.round(cost)} war score; you have ${Math.round(budget)}.` };
  }
  return { ok: true };
}

/** The noble who would rule a released province: the head of the house holding it, else another adult of that house. */
export function releaseRuler(state, p) {
  const h = p.baron != null ? state.houses?.[p.baron] : null; if (!h || h.gone) return null;
  const ok = (c) => c && c.alive && !c.captive && c.post?.type !== 'ruler' && isAdult(state, c) && canHold(state, c, 'ruler', { culture: c.culture }, false);
  const head = state.chars[h.headId]; if (ok(head)) return head;
  for (const id in state.chars) { const c = state.chars[id]; if (c.house === h.id && ok(c)) return c; }
  return null;
}

/** Words for a treaty. */
export function describeClauses(state, terms) {
  const cl = clausesOf(terms); if (!cl.length) return 'white peace (status quo)';
  const K = (id) => state.kingdoms[id]?.name || '?';
  const parts = [];
  const ceded = cl.filter((c) => c.type === 'cede').map((c) => state.provinces[c.province]?.name);
  if (ceded.length) parts.push(`cede ${ceded.join(', ')}`);
  for (const c of cl) {
    switch (c.type) {
      case 'gold': parts.push(`${Math.round(c.gold)} gold`); break;
      case 'reparations': parts.push(`reparations of ${Math.round(c.gold)} gold a month for ${c.years} years`); break;
      case 'vassalize': parts.push('the loser becomes a vassal'); break;
      case 'break_alliance': parts.push(`break the alliance with ${K(c.with)}`); break;
      case 'leave_federation': parts.push('leave the federation'); break;
      case 'leave_coalition': parts.push(`leave the coalition against ${K(c.target)}`); break;
      case 'release_vassal': parts.push(`free ${K(c.vassal)}`); break;
      case 'release_province': parts.push(`release ${state.provinces[c.province]?.name} as a realm`); break;
      case 'humiliate': parts.push('public humiliation'); break;
      case 'prisoners': parts.push('return prisoners'); break;
      case 'claims': parts.push('renounce claims'); break;
      case 'independence': parts.push('independence'); break;
      default: break;
    }
  }
  return parts.join('; ');
}
export { removeTreaty, findTreaty };
