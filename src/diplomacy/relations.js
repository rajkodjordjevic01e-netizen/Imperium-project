import { GREAT_POWER } from '../data/diplo.js';
import { rivalOpinion } from './rivals.js';
// Directional, multi-dimensional relations: rel(a,b) is how kingdom a regards kingdom b.
// Dimensions: trust, hostility, fear, respect, alignment (each roughly -100..100), plus structured memories that
// decay over time. opinion() condenses them into one number for quick decisions; AI also reads dimensions directly.
import { cultureOpinion } from '../culture/culture.js';
import { FAITH } from '../data/faiths.js';
import { clamp, DAYS_PER_YEAR } from '../core/util.js';
import { inRivalFeds } from './federation.js';
import { FED } from '../data/diplo.js';

export const MEMORY_TYPES = {
  broke_treaty:      { name: 'Broke a treaty with us', trust: -45, hostility: 25, decay: 6 },
  betrayed_ally:     { name: 'Betrayed an ally', trust: -30, decay: 6 },
  declared_war:      { name: 'Declared war on us', hostility: 40, trust: -20, decay: 8 },
  missionaries:      { name: 'Sent missionaries into our land', hostility: 8, trust: -4, decay: 10 },
  excommunicated:    { name: 'Excommunicated us', hostility: 35, trust: -25, respect: -5, decay: 6 },
  attacked_friend:   { name: 'Attacked our friend', hostility: 15, trust: -8, decay: 10 },
  helped_in_war:     { name: 'Fought by our side', trust: 30, alignment: 10, decay: 6 },
  refused_call:      { name: 'Ignored our call to arms', trust: -25, decay: 8 },
  vault_refused:     { name: 'Voted against our withdrawal from the vault', trust: -15, decay: 8 }, // 1.4.7: about -10 opinion
  separate_peace:    { name: 'Made a separate peace and left us at war', trust: -30, hostility: 10, decay: 8 }, // 1.4.6
  took_land:         { name: 'Took our land', hostility: 45, decay: 4 },
  lost_land_to:      { name: 'We seized their land', fear: 10, decay: 6 },
  peace_made:        { name: 'Made peace', hostility: -10, decay: 12 },
  gift:              { name: 'Sent us gifts', trust: 8, alignment: 6, decay: 15 },
  insult:            { name: 'Insulted us', hostility: 20, decay: 12 },
  royal_marriage:    { name: 'Royal marriage', trust: 20, alignment: 15, decay: 3 },
  spy_caught:        { name: 'Caught spying on us', trust: -20, hostility: 10, decay: 10 },
  assassination:     { name: 'Murdered our kin', hostility: 60, trust: -50, decay: 3 },
  trade_partner:     { name: 'Profitable trade', trust: 6, alignment: 5, decay: 15 },
  supported_succession: { name: 'Supported our succession', trust: 25, decay: 6 },
  pillaged:          { name: 'Pillaged our lands', hostility: 25, decay: 8 },
  defended_us:       { name: 'Defended us', trust: 25, respect: 10, decay: 6 },
  tribute_paid:      { name: 'Paid us tribute', respect: 5, decay: 20 },
  rejected_proposal: { name: 'Rejected our proposal', trust: -3, decay: 30 },
  independence:      { name: 'Broke free from us', hostility: 30, decay: 6 },
  executed_prisoners: { name: 'Executed our captured soldiers', hostility: 35, trust: -25, decay: 10 },
};

const key = (a, b) => a + '>' + b;
export function rel(state, a, b) {
  const k = key(a, b);
  let r = state.relations[k];
  if (!r) r = state.relations[k] = { trust: 0, hostility: 0, fear: 0, respect: 0, alignment: 0, mem: [] };
  return r;
}
export function remember(state, a, b, type, mult = 1) {
  const t = MEMORY_TYPES[type]; if (!t) return;
  const r = rel(state, a, b);
  // merge repeated memories of the same type (structured, bounded)
  const ex = r.mem.find((m) => m.t === type);
  if (ex) { ex.v = Math.min(3, ex.v + mult); ex.d = state.day; } else r.mem.push({ t: type, v: mult, d: state.day });
  if (r.mem.length > 12) { r.mem.sort((x, y) => y.d - x.d); r.mem.length = 12; }
}
function memStrength(state, m) {
  const t = MEMORY_TYPES[m.t]; const years = (state.day - m.d) / DAYS_PER_YEAR;
  return m.v * Math.max(0, 1 - years / t.decay);
}
export function dims(state, a, b) {
  const r = rel(state, a, b);
  const d = { trust: r.trust, hostility: r.hostility, fear: r.fear, respect: r.respect, alignment: r.alignment };
  for (const m of r.mem) { const t = MEMORY_TYPES[m.t]; const s = memStrength(state, m); for (const k2 of ['trust', 'hostility', 'fear', 'respect', 'alignment']) if (t[k2]) d[k2] += t[k2] * s; }
  for (const k2 in d) d[k2] = clamp(d[k2], -100, 100);
  return d;
}
export function opinion(state, a, b) {
  const d = dims(state, a, b);
  const ka = state.kingdoms[a];
  let o = d.trust * 0.6 + d.respect * 0.25 + d.alignment * 0.5 - d.hostility * 0.8 + (ka?.mods?.relations || 0) * 0;
  const kb = state.kingdoms[b];
  if (kb && kb.mods) o += (kb.mods.relations || 0) * 0.5; // charismatic rulers/diplomacy tech of b make others like b
  // 1.2 faith: an excommunicated realm counts as a foreign faith; members of the same religious league like each other more
  const exc = (k) => (k.excommunicated || 0) > state.day;
  if (ka && kb && ka.religion === kb.religion && !exc(ka) && !exc(kb)) { o += 10 + (ka.mods?.relationsSameFaith || 0); const L = state.leagues?.[ka.religion]; if (L && L.members.includes(a) && L.members.includes(b)) o += FAITH.leagueOpinion; } else o -= 8;
  o += cultureOpinion(ka, kb); // 1.2: same culture group +5, opposite groups -5 (flavour)
  if (kb && (kb.honor ?? 50) < 25) o -= 10; // 1.4: honour 0-100
  o += rivalOpinion(state, a, b); // 1.4.6: rivals
  if (state.federations?.length > 1 && inRivalFeds(state, a, b)) o += FED.rivalOpinion; // 1.4.7: rival federations
  if (state.gpSuspect?.[a + ':' + b]) o += GREAT_POWER.suspicion.opinion; // 1.4.6: a Great Power next door is suspect
  return Math.round(clamp(o, -100, 100));
}
export function memories(state, a, b) {
  return rel(state, a, b).mem.map((m) => ({ type: m.t, name: MEMORY_TYPES[m.t].name, strength: Math.round(memStrength(state, m) * 100) / 100, day: m.d })).filter((m) => m.strength > 0.01);
}
/** Monthly drift: base dimensions relax toward 0, embassy/diplomacy speed up trust building */
export function driftRelations(state) {
  for (const k in state.relations) {
    const r = state.relations[k];
    r.hostility *= 0.97; r.trust *= 0.985; r.fear *= 0.95; r.respect *= 0.98; r.alignment *= 0.99;
    r.mem = r.mem.filter((m) => memStrength(state, m) > 0.02);
  }
}
export function adjust(state, a, b, changes) {
  const r = rel(state, a, b); for (const k2 in changes) r[k2] = clamp((r[k2] || 0) + changes[k2], -100, 100);
}
