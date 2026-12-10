// Export every plain-data export of the 1.4.7 simulation modules (after their load-time adjustments) to JSON.
// usage: node export-data.mjs <imperium-1.4.7 root> <out dir>
import fs from 'node:fs'; import path from 'node:path';
const [root, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const skip = /\/(ui|audio|i18n)\//;
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } })(path.join(root, 'src'));
const consts = {}; const funcs = {};
const plain = (v, depth = 0) => {
  if (v === null || ['number', 'string', 'boolean'].includes(typeof v)) return true;
  if (typeof v === 'function' || depth > 12) return false;
  if (Array.isArray(v)) return v.every((x) => plain(x, depth + 1));
  if (typeof v === 'object') { if (v instanceof Map || v instanceof Set || v instanceof WeakMap) return false; return Object.values(v).every((x) => plain(x, depth + 1)); }
  return false;
};
for (const f of files.filter((f) => !skip.test(f)).sort()) {
  const rel = path.relative(path.join(root, 'src'), f).replace(/\\/g, '/');
  let mod; try { mod = await import(f); } catch (e) { console.error('skip', rel, e.message); continue; }
  for (const [k, v] of Object.entries(mod)) {
    if (typeof v === 'function') { (funcs[rel] ||= []).push(k); continue; }
    if (plain(v)) (consts[rel] ||= {})[k] = v; else console.error('non-plain', rel, k);
  }
}
fs.writeFileSync(path.join(out, 'constants-1.4.7.json'), JSON.stringify(consts, null, 1));
fs.writeFileSync(path.join(out, 'functions-1.4.7.json'), JSON.stringify(funcs, null, 1));
for (const [rel, o] of Object.entries(consts)) if (rel.startsWith('data/')) fs.writeFileSync(path.join(out, rel.slice(5).replace('.js', '.json')), JSON.stringify(o, null, 1));
console.log(Object.keys(consts).length, 'modules with constants;', Object.values(funcs).reduce((a, x) => a + x.length, 0), 'functions');
