// Lists player-facing English strings in the UI and data files and which ones lack a Serbian translation.
// Usage: node tools/i18n-strings.mjs [--missing] [--json]   (template literals become {0}, {1}... templates)
import fs from 'node:fs';
import path from 'node:path';
import { SR } from '../src/i18n/sr.js';
const ROOTS = ['src/ui', 'src/data'];
const files = [];
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
ROOTS.forEach(walk);
const found = new Map();
const add = (s, f) => {
  s = s.trim(); if (!s || s.length < 2) return;
  if (!/[A-Za-z]{2}/.test(s)) return;
  if (/^[a-z0-9_\-]+$/.test(s) || /^[a-z][a-zA-Z0-9]*$/.test(s)) return;                // ids, keys
  if (/^[.#]?[a-z][\w\-]*( [.#]?[a-z][\w\-]*)*$/.test(s) && !/ (a|the|of|to|and|in|is|on|at|for) /.test(` ${s} `)) return; // css classes
  if (/[<>=]|https?:|\.js$|\.png$|^#|rgba?\(|^M\d|^url\(|px\b|^\d|var\(--|svg|^data-/.test(s)) return;     // markup, colours, paths
  if (!/^[A-Z"'(«]/.test(s) && !/ /.test(s)) return;                                       // single lower-case word: likely a key
  found.set(s, (found.get(s) || new Set()).add(f));
};
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m.startsWith('//') && /['"`]/.test(m) ? '' : m.startsWith('/*') ? '' : m));
  for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) add((m[1] ?? m[2]).replace(/\\'/g, "'").replace(/\\"/g, '"'), f);
  for (const m of src.matchAll(/`((?:[^`\\]|\\.)*)`/g)) { let i = 0; const tpl = m[1].replace(/\$\{[^}]*\}/g, () => `{${i++}}`); if (!/\{\d\}\s*$/.test(tpl) || /[A-Za-z]{3}/.test(tpl)) add(tpl, f); }
}
const list = [...found.keys()].sort();
if (process.argv.includes("--dump")) { const skip = /cultures\.js|flags\.js|unitart\.js|devpanel\.js/; const by = {}; for (const [s, fs2] of found) { const f = [...fs2].find((x) => !skip.test(x)); if (f && !(s in SR)) (by[f] = by[f] || []).push(s); } fs.writeFileSync(process.argv[process.argv.indexOf("--dump") + 1], JSON.stringify(by, null, 1)); }
if (process.argv.includes("--by-file")) { const by = {}; for (const [s, fs2] of found) for (const f of fs2) (by[f] = by[f] || []).push(s); for (const f of Object.keys(by).sort()) console.log(f, by[f].filter((s) => !(s in SR)).length); process.exit(0); }
const missing = list.filter((s) => !(s in SR));
if (process.argv.includes('--json')) console.log(JSON.stringify(process.argv.includes('--missing') ? missing : list, null, 1));
else { if (process.argv.includes('--missing')) for (const s of missing) console.log(s); console.error(`${list.length} strings, ${list.length - missing.length} translated (${Math.round((1 - missing.length / list.length) * 100)}%), ${missing.length} missing`); }
