// 1.4.2 localisation: English, Serbian Cyrillic and Serbian Latin.
// English text stays in the code and is the lookup key. The Serbian dictionary (sr.js) is written by hand in Cyrillic;
// Serbian Latin is transliterated from it automatically, so the two scripts can never disagree.
// The UI is translated at the DOM level (translateTree / startDomTranslation): every text node and the tip, title and
// placeholder attributes are looked up when they appear. Numbers inside a string are matched by a template with {0},
// {1}... placeholders, so "Needs 30 gold." finds "Needs {0} gold.". Names of generated people and places are never
// translated. The original English of each node is remembered, so switching language re-translates in place.
import { SR } from './sr.js';

export const LANGS = { en: 'English', 'sr-Cyrl': 'Српски', 'sr-Latn': 'Srpski' };
const KEY = 'imperium-lang';
let lang = 'en';
try { lang = (typeof localStorage !== 'undefined' && localStorage.getItem(KEY)) || 'en'; } catch { /* no storage */ }
if (!LANGS[lang]) lang = 'en';
export const currentLang = () => lang;

// ---------- Cyrillic -> Latin ----------
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š' };
/** Serbian Cyrillic to Serbian Latin (Lj/Nj/Dž capitalised as LJ/NJ/DŽ inside all-capital words). */
export function toLatin(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], lo = ch.toLowerCase(), m = CYR[lo];
    if (m === undefined) { out += ch; continue; }
    if (ch === lo) { out += m; continue; }
    const next = s[i + 1], nextUpper = next && next !== next.toLowerCase();
    out += m.length > 1 && !nextUpper ? m[0].toUpperCase() + m.slice(1) : m.toUpperCase();
  }
  return out;
}

// ---------- dictionary with templates ----------
// Keys may hold {0}, {1}... placeholders (written from the code's template literals). Lookup order: exact; numbers
// only ("Needs 30 gold." -> "Needs {0} gold."); then any text in the placeholders ("Baron: Vuk of House X"), longest
// template first. A captured part that is itself in the dictionary (a building or unit name) is translated too.
const NUM = /-?\d[\d,.]*\d|-?\d/g;
const latinLetters = (x) => (x.match(/[A-Za-z]/g) || []).length; // what is still English (or a name) after translation
const exact = new Map(), templ = new Map(), rx = [], lowerExact = new Map();
const esc = (s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
for (const [en, sr] of Object.entries(SR)) {
  if (!/\{\d\}/.test(en)) { exact.set(en, sr); if (!lowerExact.has(en.toLowerCase())) lowerExact.set(en.toLowerCase(), sr); continue; }
  templ.set(en, sr);
  const generic = !/[A-Za-z]{2}/.test(en.replace(/\{\d\}/g, '')); // pure separators like "{0} · {1}"
  if (!generic || /\{\d\}[^{}\w]+\{\d\}/.test(en)) {
    // A placeholder glued to a word or to another placeholder ("Build{0}", "{0}{1}", "{0}prestige"), or closing the
    // template right after a full stop ("...years.{3}"), is usually an optional piece (`${n ? ` (${n})` : ''}`), so it may be empty; after a word it must not continue the word. (1.4.6.4)
    const pieces = en.split(/(\{\d\})/), order = [], opt = [], lits = [];
    let src = '^';
    pieces.forEach((part, i) => {
      const m = /^\{(\d)\}$/.exec(part);
      if (!m) { lits.push(part); src += esc(part); return; }
      const prev = pieces[i - 1], next = pieces[i + 1] || '';
      const afterWord = /[A-Za-z]$/.test(prev), o = afterWord || (prev === '' && i > 1) || (i === 1 && prev === '' && /^[A-Za-z]/.test(next)) || (i === pieces.length - 2 && next === '' && /[^\s]$/.test(prev));
      order.push(+m[1]); opt.push(o ? (afterWord ? 'w' : 'e') : '');
      src += o ? (afterWord ? '((?:\\s*[^\\sA-Za-z].*?)?)' : '(.*?)') : '(.+?)';
    });
    if (pieces.length % 2 === 0 || /^\{\d\}$/.test(pieces[pieces.length - 1])) lits.push('');
    // with two or more placeholders a regex picks the shortest first piece ("Build Stone Quarry 3 in X" would give
    // "Stone" + "Quarry 3"); instead the cut is chosen whose pieces cover the most text found in the dictionary
    const adj = order.length > 1 ? { lits, opt } : null;
    rx.push({ re: new RegExp(src + '$', 's'), sr, order, len: generic ? 0 : en.length, lit: latinLetters(en.replace(/\{\d\}/g, '')),  key: lits.reduce((a, b) => (b.length > a.length ? b : a), ''), generic, adj });
  }
}
rx.sort((a, b) => b.len - a.len);
const latinCache = new Map(), memo = new Map();
const out = (sr) => { if (lang !== 'sr-Latn') return sr; let l = latinCache.get(sr); if (l === undefined) { l = toLatin(sr); latinCache.set(sr, l); } return l; };
const lowerFirst = (x) => x.replace(/\p{Lu}/u, (c) => c.toLowerCase());
function lookup(core, depth = 0) {
  let r = exact.get(core);
  if (r !== undefined) return r;
  if (/\d/.test(core)) {
    const nums = []; const key = core.replace(NUM, (m) => `{${nums.push(m) - 1}}`);
    const tr = templ.get(key);
    if (tr !== undefined) return tr.replace(/\{(\d)\}/g, (_, i) => nums[+i] ?? '');
  }
  // the chronicle lower-cases names it puts mid-sentence ("signed a non-aggression pact", "— fill the granaries")
  if (/^\p{Ll}/u.test(core)) { r = lowerExact.get(core.toLowerCase()); if (r !== undefined) return lowerFirst(r); }
  // an AI decision written as a sentence: the label plus a full stop (1.4.6.4)
  if (core.endsWith('.') && !core.endsWith('..')) { const r2 = exact.get(core.slice(0, -1)); if (r2 !== undefined) return r2 + '.'; }
  // a label with its colon ("Base:", "War exhaustion:") or a cut-off line ending in "…" (1.4.6.4)
  const tail = /^(.*\p{L}\)?)(:|…|\s+[^\p{L}\p{N}\s.,;:!?()]+)$/u.exec(core);
  if (tail) { const r2 = exact.get(tail[1]) ?? lookup(tail[1], depth + 1); if (r2 !== undefined) return r2 + tail[2]; }
  // "Barracks 2", "Tactics 1": a known name followed by a level or count (1.4.6.4)
  const lv = /^(\p{L}[^\d]*?) (\d+)$/u.exec(core);
  if (lv) { let n = exact.get(lv[1]); if (n === undefined && /^\p{Ll}/u.test(lv[1])) { n = lowerExact.get(lv[1].toLowerCase()); if (n !== undefined) n = lowerFirst(n); } if (n !== undefined) return n + ' ' + lv[2]; }
  // a leading symbol or icon ("✦ Incense", "⚜ Name") is kept and the rest looked up
  const sym = /^([^\p{L}\p{N}"'(«]+)(\p{L}.*)$/u.exec(core);
  if (sym) { const rest = lookup(sym[2], depth + 1); if (rest !== undefined) return sym[1] + rest; }
  if (depth > 1) return undefined;
  // Every template that matches is tried and the best one wins: most of the sentence covered by the template's own
  // words plus the pieces that translate. A sentence with a closing full stop the template lacks is tried too. (1.4.6.4)
  let best = null, bestScore = -1;
  const tryText = (text, tail) => {
    for (const x of rx) {
      if (x.len + text.length <= bestScore) break; // sorted by length: nothing shorter can win
      if (x.key && !text.includes(x.key)) continue;
      let m = x.re.exec(text); if (!m) continue;
      if (x.adj) m = bestSplit(x, text, depth) || m;
      const parts = []; let hits = 0, cover = 0, sq = 0;
      x.order.forEach((idx, j) => { const v = m[j + 1]; const tv = v.trim(); const sub = tv && /\p{L}/u.test(tv) ? lookup(tv, depth + 1) : undefined; if (sub !== undefined) { hits++; const c = Math.max(0, latinLetters(tv) - latinLetters(sub)); cover += c; sq += c * c; } parts[idx] = sub !== undefined ? v.replace(tv, sub) : v; });
      if (x.generic && !hits) continue;
      // ties go to the reading with bigger translated pieces ("Stone Quarry" over "Stone" + "Quarry")
      const score = x.lit + cover + sq / 1e6;
      if (score > bestScore) { bestScore = score; best = x.sr.replace(/\{(\d)\}/g, (_, i) => parts[+i] ?? '') + tail; }
    }
  };
  tryText(core, '');
  if (core.endsWith('.') && !core.endsWith('..')) tryText(core.slice(0, -1), '.');
  if (best !== null && !latinLetters(best)) return best;
  // a list ("43.2 gold, 30 food, 1.5 iron", "Name · loyalty 55 · admin 4"): each item on its own; used when the
  // templates left more English (1.4.6.4)
  for (const sep of ['\n', ' · ', '; ', ', ']) {
    if (!core.includes(sep)) continue;
    let any = false;
    const items = core.split(sep).map((x) => { const tx = x.trim(); const r2 = tx && /\p{L}/u.test(tx) ? lookup(tx, depth) : undefined; if (r2 !== undefined) { any = true; return x.replace(tx, r2); } return x; });
    if (any) { const list = items.join(sep); if (best === null || latinLetters(list) < latinLetters(best)) best = list; break; }
  }
  // a closing note in brackets ("Violant, 32 (head)"): the note on its own, the rest if it can be (1.4.6.4)
  if (best === null) {
    const par = /^(.*\S) (\([^()]+\))$/.exec(core);
    if (par) { const note = exact.get(par[2]) ?? lookup(par[2].slice(1, -1), depth + 1); if (note !== undefined) { const head = lookup(par[1], depth + 1); return (head ?? par[1]) + ' ' + (note.startsWith('(') ? note : `(${note})`); } }
  }
  return best ?? undefined;
}

/** All ways to cut `core` into the template's literal pieces and placeholders (at most 200); returns the cut whose
 *  translated pieces cover the most characters, shaped like a regex match ([whole, part0, part1...]). Two pieces side
 *  by side may not split a word. */
function bestSplit(x, core, depth) {
  const { lits, opt } = x.adj, cuts = []; let best = null, bestHits = -1;
  const L = /\p{L}/u;
  const walk = (pos, k, parts) => {
    if (cuts.length >= 200) return;
    if (k === opt.length) { if (pos === core.length) cuts.push(parts.slice()); return; }
    const lit = lits[k + 1], last = k + 1 === opt.length;
    for (let end = opt[k] ? pos : pos + 1; end <= core.length; end++) {
      if (lit && core.slice(end, end + lit.length) !== lit) continue;
      if (last && end + lit.length !== core.length) continue;
      if (!lit && end > pos && end < core.length && L.test(core[end - 1]) && L.test(core[end])) continue;
      parts.push(core.slice(pos, end)); walk(end + lit.length, k + 1, parts); parts.pop();
    }
  };
  if (!core.startsWith(lits[0])) return null;
  walk(lits[0].length, 0, []);
  for (const c of cuts) {
    if (c.some((v, k) => opt[k] === 'w' && v && !/^\s*[^\sA-Za-z]/.test(v))) continue;
    const hits = c.reduce((n, v) => { const tv = v.trim(), sub = L.test(tv) ? lookup(tv, depth + 1) : undefined; const g = sub !== undefined ? Math.max(0, latinLetters(tv) - latinLetters(sub)) : 0; return n + g + g * g / 1e6; }, 0);
    if (hits > bestHits) { best = c; bestHits = hits; }
  }
  return best && bestHits > 0 ? [core, ...best] : null;
}

/** Translate one English string (exact, or through a {0} template). Returns the input when unknown. */
export function t(en) {
  if (lang === 'en' || en == null) return en;
  const s = String(en); const core = s.trim(); if (!core) return s;
  let r = memo.get(core);
  if (r === undefined) { r = lookup(core); r = r === undefined ? null : r; if (memo.size > 20000) memo.clear(); memo.set(core, r); }
  if (r === null) { if (missing) missing.add(core); return s; }
  const lead = s.slice(0, s.indexOf(core[0])), trail = s.slice(s.lastIndexOf(core[core.length - 1]) + 1);
  return lead + out(r) + trail;
}
/** Optional: collect strings with no translation (developer mode / coverage tool). */
let missing = null;
export function trackMissing(on = true) { missing = on ? new Set() : null; return missing; }

// ---------- DOM layer ----------
const ATTRS = [['data-tip', '_enTip'], ['title', '_enTitle'], ['placeholder', '_enPh']];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CANVAS', 'svg', 'SVG']);
function trText(n) {
  if (n._en === undefined) n._en = n.nodeValue;
  else if (n.nodeValue !== n._tr) n._en = n.nodeValue; // the app changed the text since
  const v = t(n._en); n._tr = v; if (n.nodeValue !== v) n.nodeValue = v;
}
function trEl(el) {
  if (el.dataset?.noI18n !== undefined) return false;
  for (const [a, k] of ATTRS) if (el.hasAttribute?.(a)) {
    const cur = el.getAttribute(a); if (!cur) continue;
    if (el[k] === undefined || cur !== el[k + 'Tr']) el[k] = cur;
    const v = t(el[k]); el[k + 'Tr'] = v; if (cur !== v) el.setAttribute(a, v);
  }
  return true;
}
/** Translate a subtree in place (idempotent; re-run after a language switch). */
export function translateTree(root) {
  if (!root) return;
  if (root.nodeType === 3) { trText(root); return; }
  if (root.nodeType !== 1 || SKIP.has(root.nodeName) || root.closest?.('[data-no-i18n]')) return;
  trEl(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: (n) => (n.nodeType === 1 && (SKIP.has(n.nodeName) || n.dataset?.noI18n !== undefined) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) { if (n.nodeValue.trim()) trText(n); } else trEl(n); }
}
let observer = null;
/** Watch the document and translate everything the UI adds or changes. */
export function startDomTranslation() {
  if (observer || typeof MutationObserver === 'undefined') return;
  observer = new MutationObserver((list) => {
    if (lang === 'en' && !switching) return;
    for (const m of list) {
      if (m.type === 'childList') for (const n of m.addedNodes) translateTree(n);
      else if (m.type === 'characterData') { const n = m.target; if (n.nodeValue !== n._tr) trText(n); }
      else if (m.type === 'attributes' && m.target.nodeType === 1) trEl(m.target);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS.map((a) => a[0]) });
  if (lang !== 'en') translateTree(document.body);
  document.documentElement.lang = lang === 'en' ? 'en' : lang;
}
let switching = false;
/** Switch language and re-translate the page in place. */
export function setLang(l) {
  if (!LANGS[l]) return;
  lang = l; try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  document.documentElement.lang = l === 'en' ? 'en' : l;
  switching = true; translateTree(document.body); switching = false;
}
/** The next language in the quick switch cycle (English -> Српски -> Srpski -> English). */
export const nextLang = () => { const ids = Object.keys(LANGS); return ids[(ids.indexOf(lang) + 1) % ids.length]; };
