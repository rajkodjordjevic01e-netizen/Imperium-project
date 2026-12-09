// 1.4.6.4: finds every player-facing English string in the game's source and checks it against the Serbian dictionary.
// Used by tools/i18n-strings.mjs (report) and tests/i18n.test.js (fails on any string without Serbian).
// The scanner tokenises JavaScript properly: comments, regex literals, quoted strings and template literals, including
// templates nested inside ${...}. A template becomes a {0}, {1}... key, the same form the runtime lookup uses; the
// code inside each ${...} is scanned too, so `${a ? `x ${b}` : 'y'}` yields 'x {0}' and 'y' on their own.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
/** Folders scanned: all game code. Developer tooling (src/dev) and the dictionary itself are left out. */
export const ROOTS = ['src'];
/** Files that hold no player text to translate: generated-name pools, flag art, unit art labels, the developer panel,
 *  Run Journal metric definitions (an English developer report) and the save checker's developer diagnostics. */
export const SKIP_FILES = [
  /^src\/i18n\//, /^src\/dev\//, /journal-metrics\.js$/, /^src\/data\/journal-targets\.js$/,
  /^src\/data\/cultures\.js$/, /^src\/world\/names\.js$/, /^src\/data\/flags\.js$/, /^src\/ui\/unitart\.js$/,
  /^src\/ui\/devpanel\.js$/, /^src\/persistence\/save\.js$/,
];
/** Strings that look like text but are code: CSS selectors, key names, colour templates, language codes, roman numerals. */
export const NOT_TEXT = new Set([
  'EN', 'SR', 'Enter', 'Escape', 'Space', 'KeyD', 'INPUT', 'CANVAS', 'II', 'III', 'IV', 'IMPERIUM', 'regain/other gain',
  'input, textarea, select', ':scope > button:not(.ctx-subbtn)', 'hub-tab on', '.nav, .tabs, .hub-tabs, .mapmodes', 'button[disabled], .btn.disabled, .disabled',
  'hsl({0}, {1}%, {2}%)', 'hsl({0}, 50%, {1}%)', 'They broke', 'bold {0}px serif', 'bold {0}px sans-serif', '{0}|silver|{1}',
  '{0} of {1}', // generated realm names ("<rank realm> of <place>") stay as generated
]);

const REGEX_PREV = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);
const REGEX_KW = /(?:^|[^\w$])(return|typeof|case|in|of|void|do|else|yield|await)$/;

/** Tokenise JS source; returns [{ text, line }] for every quoted string and template (templates as {n} keys). */
export function extractStrings(src) {
  const out = [];
  let i = 0, line = 1;
  const n = src.length;
  let prevSig = ''; // last significant char (for regex detection)
  let lastWord = '';
  function readQuoted(q) {
    const startLine = line; let s = ''; i++;
    while (i < n && src[i] !== q) {
      if (src[i] === '\\') { const c = src[i + 1]; s += c === 'n' ? '\n' : c === 't' ? '\t' : c === 'u' ? '\\u' : c; i += 2; continue; }
      if (src[i] === '\n') { line++; break; } // unterminated: bail out
      s += src[i++];
    }
    i++;
    out.push({ text: s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), line: startLine });
  }
  function skipRegex() {
    i++; let inClass = false;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '\n') { line++; i++; return; }
      if (inClass) { if (c === ']') inClass = false; }
      else if (c === '[') inClass = true;
      else if (c === '/') { i++; break; }
      i++;
    }
    while (i < n && /[a-z]/.test(src[i])) i++;
  }
  // scans code until an unmatched '}' (when inExpr) or end of input
  function scanCode(inExpr) {
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; for (let k = i; k < end; k++) if (src[k] === '\n') line++; i = end; continue; }
      if (c === '/') {
        if (REGEX_PREV.has(prevSig) || REGEX_KW.test(lastWord)) { skipRegex(); prevSig = 'r'; lastWord = ''; continue; }
        i++; prevSig = '/'; lastWord = ''; continue;
      }
      if (c === "'" || c === '"') { readQuoted(c); prevSig = 's'; lastWord = ''; continue; }
      if (c === '`') { readTemplate(); prevSig = 's'; lastWord = ''; continue; }
      if (/[\w$]/.test(c)) { let w = ''; while (i < n && /[\w$]/.test(src[i])) w += src[i++]; lastWord = w; prevSig = 'w'; continue; }
      if (c === '{') depth++;
      if (c === '}') { if (inExpr && depth === 0) { i++; return; } depth--; }
      prevSig = c; lastWord = c === ')' || c === ']' ? ')' : '';
      if (c === ')' || c === ']') prevSig = ')';
      i++;
    }
  }
  function readTemplate() {
    const startLine = line; let s = ''; let k = 0; i++;
    while (i < n && src[i] !== '`') {
      if (src[i] === '\\') { s += src[i + 1]; i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') { i += 2; s += `{${k++}}`; const save = [prevSig, lastWord]; prevSig = ''; lastWord = ''; scanCode(true); [prevSig, lastWord] = save; continue; }
      if (src[i] === '\n') line++;
      s += src[i++];
    }
    i++;
    out.push({ text: s, line: startLine, template: true });
  }
  scanCode(false);
  return out;
}

/** Is this string player-facing text (as opposed to an id, key, class list, path or markup)? */
export function isText(s) {
  if (!s || s.length < 2) return false;
  if (!/[A-Za-z]{2}/.test(s)) return false;
  if (NOT_TEXT.has(s)) return false;
  if (/^[a-z0-9_\-.:/]+$/.test(s) || /^[a-z][a-zA-Z0-9]*$/.test(s)) return false;                               // ids, keys
  if (/^[.#]?[a-z][\w\-]*( [.#]?[a-z][\w\-]*)*$/.test(s) && !/ (a|the|of|to|and|in|is|on|at|for) /.test(` ${s} `)) return false; // css classes
  if (/<\/?[a-zA-Z]|[a-z]=["'\w]|=>|https?:|\.js$|\.png$|^#|rgba?\(|^M[\d -]|^url\(|\dpx\b|^\d|var\(--|svg|^data-|^\{\d\}px/.test(s)) return false; // markup, colours, paths
  if (!/^[A-Z"'(«{\p{S}·—–(]/u.test(s) && !/ /.test(s)) return false;                                      // single lower-case word
  if (/^(\{\d\}|\W)+$/.test(s.replace(/[A-Za-z]{1}(?![A-Za-z])/g, ''))) return false;
  if (!/[A-Za-z]{2}/.test(s.replace(/\{\d\}/g, ''))) return false;                                             // only placeholders
  return true;
}

const relFiles = () => {
  const files = [];
  const walk = (d) => { for (const f of fs.readdirSync(path.join(ROOT, d))) { const p = path.join(d, f); if (fs.statSync(path.join(ROOT, p)).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p.split(path.sep).join('/')); } };
  ROOTS.forEach(walk);
  return files.filter((f) => !SKIP_FILES.some((re) => re.test(f)));
};

/** All player-facing strings: Map text -> [{ file, line }]. */
export function scanStrings() {
  const found = new Map();
  for (const f of relFiles()) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const lines = src.split('\n');
    for (const { text, line } of extractStrings(src)) {
      if (/i18n-ignore/.test(lines[line - 1] || '')) continue;
      // tooltip markup is shown as HTML and each piece of text in it is translated on its own
      const pieces = /<\/?[a-zA-Z][^>]*>/.test(text) ? text.split(/<[^>]+>/) : [text];
      for (const piece of pieces) {
        let k = 0; const s = (pieces.length > 1 ? piece.replace(/\{\d+\}/g, () => `{${k++}}`) : piece).trim();
        if (!isText(s)) continue;
        if (!found.has(s)) found.set(s, []);
        found.get(s).push({ file: f, line });
      }
    }
  }
  return found;
}

/** Strings with no Serbian: those whose key, or the same text with a trailing/leading punctuation or symbol trimmed,
 *  is not in the dictionary. Text that is only a fragment joined to a translated piece still needs its own entry. */
export function missingStrings(SR) {
  const found = scanStrings();
  const miss = [];
  const covered = (s) => s in SR || (/^[^\p{L}\p{N}"'(«{]+\p{L}/u.test(s) && s.replace(/^[^\p{L}\p{N}"'(«{]+/u, '') in SR);
  for (const [s, where] of found) if (!covered(s)) miss.push({ text: s, where });
  return { found, miss };
}
