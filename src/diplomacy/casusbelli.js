// 1.4 casus belli (approved table in data/diplo.js): the reasons a realm has for war against another, what each costs
// in threat, honour and others' opinion, which peace terms it makes cheap, and the penalties of a war without one.
import { clausesOf } from './peacetable.js';
import { inRivalFeds } from './federation.js';
import { CB, CB_RULES } from '../data/diplo.js';
import { addHonor, addThreat, powerScore } from './standing.js';
import { adjust } from './relations.js';
import { coalitionAgainst } from './treaties.js';
import { chronicle } from '../events/history.js';
const holySiteOwnerFaith = (state, faith) => (state.holySites || []).filter((h) => h.faith === faith).map((h) => h.pid);

/** Stored claims and grievances (fabricated claims, marriage claims, treaty breaches, exposed plots) live in state.claims. */
export function addClaim(state, holder, target, type, data = {}) {
  state.claims = state.claims || [];
  const c = { id: state.nextId++, holder, target, type, provinces: data.provinces || [], why: data.why || '', day: state.day, until: data.permanent ? Infinity : state.day + CB_RULES.expiryDays, fabricated: !!data.fabricated };
  state.claims.push(c);
  return c;
}
export const claimsOf = (state, holder, target) => (state.claims || []).filter((c) => c.holder === holder && c.target === target && c.until > state.day);
/** Border incident (pillage, raids, border battles): 3 in 2 years give Border friction. */
export function addIncident(state, victim, culprit) {
  if (victim == null || culprit == null || victim < 0 || culprit < 0 || victim === culprit) return;
  const key = victim + ':' + culprit; state.incidents = state.incidents || {};
  const list = (state.incidents[key] = (state.incidents[key] || []).filter((d) => state.day - d < CB_RULES.borderWindow));
  list.push(state.day);
}
const incidents = (state, a, b) => (state.incidents?.[a + ':' + b] || []).filter((d) => state.day - d < CB_RULES.borderWindow).length;

/** Every casus belli `a` holds against `b` right now: [{type, provinces, why}], best first. 'none' is always last. */
export function casusBelli(state, a, b) {
  const A = state.kingdoms[a], B = state.kingdoms[b]; const out = [];
  if (!A?.alive || !B?.alive || a === b) return out;
  // Claim: stored claims, plus former cores they hold
  const claimed = new Set();
  for (const c of claimsOf(state, a, b)) if (c.type === 'claim') for (const pid of c.provinces) if (state.provinces[pid].owner === b) claimed.add(pid);
  for (const pid of B.provinces) if (state.provinces[pid].coreOf?.includes(a)) claimed.add(pid);
  if (claimed.size) out.push({ type: 'claim', provinces: [...claimed], why: 'Claims on ' + [...claimed].map((p) => state.provinces[p].name).slice(0, 3).join(', ') });
  // Reconquest: provinces they took from us in the last 25 years
  const lost = B.provinces.filter((pid) => { const l = state.provinces[pid].lostBy; return l && l.kid === a && state.day - l.day < CB_RULES.reconquestDays; });
  if (lost.length) out.push({ type: 'reconquest', provinces: lost, why: 'They took ' + lost.map((p) => state.provinces[p].name).slice(0, 3).join(', ') });
  // Holy war: a different faith holds one of our holy sites
  if (A.religion !== B.religion) { const sites = holySiteOwnerFaith(state, A.religion).filter((pid) => state.provinces[pid].owner === b); if (sites.length) out.push({ type: 'holy', provinces: sites, why: 'They hold our holy site' }); }
  // Border friction
  if (incidents(state, a, b) >= CB_RULES.borderIncidents) { const border = B.provinces.filter((pid) => state.provinces[pid].neighbors.some((n) => state.provinces[n.id].owner === a)); if (border.length) out.push({ type: 'border', provinces: border.slice(0, 1), why: `${incidents(state, a, b)} incidents in 2 years` }); }
  // Retribution: broken treaties, insults, exposed plots
  const ret = claimsOf(state, a, b).filter((c) => c.type === 'retribution'); if (ret.length) out.push({ type: 'retribution', provinces: [], why: ret[ret.length - 1].why });
  // Liberation: they rule our faith or culture
  const kin = B.provinces.filter((pid) => { const p = state.provinces[pid]; return (p.religion === A.religion && B.religion !== A.religion) || (p.culture === A.culture && B.culture !== A.culture); });
  if (kin.length) out.push({ type: 'liberation', provinces: kin, why: 'They rule our people' });
  // Coalition
  const co = coalitionAgainst(state, b); if (co && co.members.includes(a)) out.push({ type: 'coalition', provinces: [], why: 'Coalition member' });
  // 1.4.7 Federation rivalry: our federation and theirs (every federation is the rival of every other)
  if (inRivalFeds(state, a, b)) out.push({ type: 'fed_rivalry', provinces: [], why: 'Our federations are rivals' });
  // Subjugation
  if (powerScore(state, b) < powerScore(state, a) * CB_RULES.subjugationRatio) out.push({ type: 'subjugation', provinces: [], why: 'Far weaker than us' });
  out.push({ type: 'none', provinces: [], why: 'No just cause' });
  return out;
}
/** Best casus belli for a goal (AI and the default for the player's declaration). */
export function bestCasusBelli(state, a, b, goal = 'conquest') {
  const list = casusBelli(state, a, b);
  const pref = goal === 'subjugation' ? ['subjugation', 'coalition', 'claim', 'reconquest', 'retribution', 'border', 'liberation', 'holy']
    : goal === 'coalition' ? ['coalition'] : goal === 'humiliation' ? ['retribution', 'coalition', 'border', 'claim', 'reconquest', 'holy', 'liberation', 'subjugation']
    : ['claim', 'reconquest', 'coalition', 'holy', 'border', 'liberation', 'retribution', 'fed_rivalry', 'subjugation'];
  for (const t of pref) { const c = list.find((x) => x.type === t); if (c) return c; }
  return list[list.length - 1];
}

/** Apply the costs of declaring with `cb` (called by declareWar). */
export function applyDeclarationCosts(state, w, a, b, cb) {
  const A = state.kingdoms[a], d = CB[cb.type] || CB.none;
  addThreat(state, A, d.threat, `declared war (${d.name})`);
  if (d.honor) addHonor(state, A, d.honor, `declared war (${d.name})`);
  if (d.rel) for (const k of state.kingdoms) if (k.alive && k.id !== a && k.id !== b) adjust(state, k.id, a, d.rel > 0 ? { trust: d.rel * 0.5 } : { hostility: -d.rel * 0.5 });
  if (cb.type === 'none') {
    A.legitimacy = Math.max(0, (A.legitimacy ?? 60) + CB_RULES.noneLegitimacy);
    chronicle(state, 'war', `${A.name} went to war without a just cause.`, [a, b], 2);
  }
  w.cb = { type: cb.type, provinces: cb.provinces || [], why: cb.why || '' };
}

/**
 * War-score cost multiplier of peace terms under the war's casus belli: covered terms are cheap (x0.5), a war without
 * a casus belli costs x2, and each province beyond what the casus belli covers costs +50%.
 */
export function termsMultiplier(state, w, terms) {
  const cb = w.cb; if (!cb || terms.type === 'white') return 1;
  if (cb.type === 'none') return CB_RULES.noneMult;
  const d = CB[cb.type] || CB.none;
  if (!d.terms.includes(terms.type) && !(terms.type === 'cede' && cb.type === 'coalition')) return CB_RULES.extraMult;
  if (terms.type === 'cede' && cb.provinces?.length && !['coalition'].includes(cb.type)) {
    const extra = (terms.provinces || []).filter((pid) => !cb.provinces.includes(pid)).length;
    const n = Math.max(1, (terms.provinces || []).length);
    return CB_RULES.cheapMult * (n - extra) / n + CB_RULES.extraMult * extra / n;
  }
  return CB_RULES.cheapMult;
}
/** Peace made: provinces taken beyond the casus belli raise threat by 2 each; Retribution/Liberation winners gain honour. */
export function applyPeaceStanding(state, w, terms, winnerSide) {
  const cb = w.cb; if (!cb) return;
  const wl = state.kingdoms[winnerSide === 'att' ? w.attLeader : w.defLeader];
  if (winnerSide !== 'att') return; // only the attacker's casus belli matters
  const cl = clausesOf(terms), ceded = cl.filter((c) => c.type === 'cede').map((c) => c.province);
  if (ceded.length) {
    const extra = cb.type === 'none' || cb.type === 'coalition' ? (cb.type === 'none' ? ceded.length : 0) : ceded.filter((pid) => !(cb.provinces || []).includes(pid)).length;
    if (extra) addThreat(state, wl, extra * 2, 'took land beyond the casus belli');
  }
  if (cb.type === 'retribution' || cb.type === 'liberation') addHonor(state, wl, 5);
  // used-up claims
  if (state.claims) state.claims = state.claims.filter((c) => !(c.holder === w.attLeader && c.target === w.defLeader && (c.type === 'claim' || c.type === 'retribution') && cl.length > 0));
}
/** Monthly: expired claims are dropped. */
export function claimsMonthly(state) { if (state.claims) state.claims = state.claims.filter((c) => c.until > state.day && state.kingdoms[c.holder]?.alive && state.kingdoms[c.target]?.alive); }
