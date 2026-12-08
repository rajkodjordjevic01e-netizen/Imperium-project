// 1.4.5.2 Run Journal: every balance number in force, captured automatically at the start of a run.
// It walks every game module (all of src except the UI and translations), takes each exported UPPER_CASE constant and
// keeps its numeric and true/false leaves as flat paths such as "data/balance.ECON.birthRate". Names, texts and
// functions are skipped. Nobody has to list parameters by hand: a new system's numbers appear the day it is added.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SKIP_DIRS = new Set(['ui', 'i18n']);
const SKIP_EXPORTS = new Set(['TARGETS', 'NOTABLE_EVENTS']); // the journal's own targets are reported separately

function walkFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !(dir === SRC && e.name === 'dev')) walkFiles(path.join(dir, e.name), out); }
    else if (e.name.endsWith('.js')) out.push(path.join(dir, e.name));
  }
  return out;
}
function flatten(v, key, out, depth = 0) {
  if (depth > 6) return;
  if (typeof v === 'number' || typeof v === 'boolean') { out[key] = typeof v === 'number' && !Number.isFinite(v) ? String(v) : v; return; }
  if (!v || typeof v !== 'object') return;
  if (Array.isArray(v)) { v.forEach((x, i) => flatten(x, `${key}[${i}]`, out, depth + 1)); return; }
  for (const [k, x] of Object.entries(v)) flatten(x, `${key}.${k}`, out, depth + 1);
}
/** { params: { path: value }, count, hash, modules }. */
export async function collectParams() {
  const params = {}; let modules = 0;
  for (const file of walkFiles(SRC).sort()) {
    const text = fs.readFileSync(file, 'utf8');
    if (!/export const [A-Z][A-Z0-9_]*\s*=/.test(text)) continue;
    let mod; try { mod = await import(pathToFileURL(file).href); } catch { continue; } // browser-only modules are skipped
    modules++;
    const rel = path.relative(SRC, file).replace(/\\/g, '/').replace(/\.js$/, '');
    for (const [name, v] of Object.entries(mod)) if (/^[A-Z][A-Z0-9_]*$/.test(name) && !SKIP_EXPORTS.has(name)) flatten(v, `${rel}.${name}`, params);
  }
  const keys = Object.keys(params).sort(); const sorted = Object.fromEntries(keys.map((k) => [k, params[k]]));
  let h = 2166136261; const s = JSON.stringify(sorted); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return { params: sorted, count: keys.length, hash: h.toString(16).padStart(8, '0'), modules };
}
/** Parameters that differ between two runs: [{ key, from, to }] (from/to undefined when added or removed). */
export function diffParams(a = {}, b = {}) {
  const out = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) out.push({ key: k, from: a[k], to: b[k] });
  return out.sort((x, y) => x.key.localeCompare(y.key));
}
