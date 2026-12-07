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
const exact = new Map(), templ = new Map(), rx = [];
const esc = (s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
for (const [en, sr] of Object.entries(SR)) {
  if (!/\{\d\}/.test(en)) { exact.set(en, sr); continue; }
  templ.set(en, sr);
  const generic = !/[A-Za-z]{2}/.test(en.replace(/\{\d\}/g, '')); // pure separators like "{0} · {1}"
  if (!generic || /\{\d\}[^{}\w]+\{\d\}/.test(en)) {
    const order = []; const src = '^' + en.split(/(\{\d\})/).map((part) => { const m = /^\{(\d)\}$/.exec(part); if (m) { order.push(+m[1]); return '(.+?)'; } return esc(part); }).join('') + '$';
    rx.push({ re: new RegExp(src, 's'), sr, order, len: generic ? 0 : en.length, generic });
  }
}
rx.sort((a, b) => b.len - a.len);
const latinCache = new Map(), memo = new Map();
const out = (sr) => { if (lang !== 'sr-Latn') return sr; let l = latinCache.get(sr); if (l === undefined) { l = toLatin(sr); latinCache.set(sr, l); } return l; };
function lookup(core, depth = 0) {
  let r = exact.get(core);
  if (r !== undefined) return r;
  if (/\d/.test(core)) {
    const nums = []; const key = core.replace(NUM, (m) => `{${nums.push(m) - 1}}`);
    const tr = templ.get(key);
    if (tr !== undefined) return tr.replace(/\{(\d)\}/g, (_, i) => nums[+i] ?? '');
  }
  // a leading symbol or icon ("✦ Incense", "⚜ Name") is kept and the rest looked up
  const sym = /^([^\p{L}\p{N}"'(«]+)(\p{L}.*)$/u.exec(core);
  if (sym) { const rest = lookup(sym[2], depth + 1); if (rest !== undefined) return sym[1] + rest; }
  if (depth > 1) return undefined;
  for (const x of rx) {
    const m = x.re.exec(core); if (!m) continue;
    const parts = []; let hits = 0; x.order.forEach((idx, j) => { const v = m[j + 1]; const sub = lookup(v.trim(), depth + 1); if (sub !== undefined) hits++; parts[idx] = sub !== undefined ? v.replace(v.trim(), sub) : v; });
    if (x.generic && !hits) continue;
    return x.sr.replace(/\{(\d)\}/g, (_, i) => parts[+i] ?? '');
  }
  return undefined;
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
