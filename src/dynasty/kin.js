// @ts-check
// 1.4.2 kinship labels (Rajko: "extremely light" relations): derived from the family tree only, shown in pickers and
// character cards, e.g. "your nephew" or "son of the head of House Vukanić". Also the single Rival bond.
import { chronicle } from '../events/history.js';

const G = (c, m, f) => (c.gender === 'f' ? f : m);
const parentsOf = (s, c) => [c.father, c.mother].map((id) => s.chars[id]).filter(Boolean);
const kidsOf = (s, c) => (c.children || []).map((id) => s.chars[id]).filter(Boolean);
const sibsOf = (s, c) => { const out = new Set(); for (const p of parentsOf(s, c)) for (const k of kidsOf(s, p)) if (k.id !== c.id) out.add(k); return [...out]; };

/** How c is related to a (a's point of view): 'son', 'niece', 'brother-in-law'... or null. */
export function relationTo(s, a, c) {
  if (!a || !c) return null;
  if (a.id === c.id) return 'self';
  if (a.spouse === c.id) return G(c, 'husband', 'wife');
  const pa = parentsOf(s, a), ka = kidsOf(s, a), sa = sibsOf(s, a);
  if (pa.some((x) => x.id === c.id)) return G(c, 'father', 'mother');
  if (ka.some((x) => x.id === c.id)) return G(c, 'son', 'daughter');
  if (sa.some((x) => x.id === c.id)) return G(c, 'brother', 'sister');
  if (ka.some((k) => (k.children || []).includes(c.id))) return G(c, 'grandson', 'granddaughter');
  if (pa.some((p) => parentsOf(s, p).some((g) => g.id === c.id))) return G(c, 'grandfather', 'grandmother');
  if (pa.some((p) => sibsOf(s, p).some((u) => u.id === c.id))) return G(c, 'uncle', 'aunt');
  if (sa.some((x) => (x.children || []).includes(c.id))) return G(c, 'nephew', 'niece');
  if (pa.some((p) => sibsOf(s, p).some((u) => (u.children || []).includes(c.id)))) return 'cousin';
  const sp = s.chars[a.spouse];
  if (sp && parentsOf(s, sp).some((x) => x.id === c.id)) return G(c, 'father-in-law', 'mother-in-law');
  if (sp && sibsOf(s, sp).some((x) => x.id === c.id)) return G(c, 'brother-in-law', 'sister-in-law');
  if (sa.some((x) => x.spouse === c.id)) return G(c, 'brother-in-law', 'sister-in-law');
  if (ka.some((x) => x.spouse === c.id)) return G(c, 'son-in-law', 'daughter-in-law');
  return null;
}

/** Family line of a character: its noble house, the royal dynasty, or a commoner. */
export function lineOf(s, k, c) {
  const h = c.house ? s.houses?.[c.house] : null;
  if (h && !h.gone) return { kind: 'house', name: h.name, house: h };
  if (k && c.dynasty && c.dynasty === k.dynasty) return { kind: 'royal', name: 'Royal dynasty' };
  if (c.noble && c.dynasty) return { kind: 'noble', name: c.dynasty };
  return { kind: 'commoner', name: 'Commoner' };
}

/** Short kinship label for the player (relative to the ruler, else to the head of the character's house). */
export function kinLabel(s, k, c) {
  const ruler = k ? s.chars[k.rulerId] : null;
  const r = relationTo(s, ruler, c);
  if (r === 'self') return 'the ruler';
  if (r) return `your ${r}`;
  const h = c.house ? s.houses?.[c.house] : null;
  if (h && !h.gone) {
    if (h.headId === c.id) return `head of ${h.name}`;
    const hr = relationTo(s, s.chars[h.headId], c);
    return hr ? `${hr} of the head of ${h.name}` : `kin of ${h.name}`;
  }
  return '';
}

// ---------------------------------------------------------------- Rival bond (one per character)
/** Make b the rival of a (one bond per character; a newer grievance replaces an older one). */
export function setRival(s, a, b, why) {
  if (!a || !b || a.id === b.id || !a.alive || !b.alive) return;
  a.rival = b.id; a.rivalWhy = why;
  const K = s.kingdoms[a.kingdomId];
  if (K && (b.id === K.rulerId || a.id === K.rulerId)) chronicle(s, 'rival', `${a.name} now counts ${b.name} a rival (${why}).`, [K.id], 0);
}
/** The living rival of c, if any (bonds end with death). */
export function rivalOf(s, c) { const r = c?.rival != null ? s.chars[c.rival] : null; if (r && r.alive) return r; if (c && c.rival != null) c.rival = null; return null; }
export const isRivalOf = (s, a, b) => !!a && !!b && rivalOf(s, a)?.id === b.id;
/** A character was put to death by a ruler: the victim's adult spouse, children and siblings take that ruler as rival. */
export function kinAvenge(s, victim, killer, why = 'executed') {
  if (!victim || !killer) return;
  const kin = [s.chars[victim.spouse], ...kidsOf(s, victim), ...sibsOf(s, victim)].filter((c) => c && c.alive && c.id !== killer.id && (s.day - c.born) >= 16 * 365);
  for (const c of kin) setRival(s, c, killer, `${why} their ${relationTo(s, c, victim) || 'kin'}`);
}
