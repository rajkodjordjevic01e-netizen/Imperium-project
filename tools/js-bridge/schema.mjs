// Infer the state schema from JS saves: for each path (arrays -> [], map-like objects -> {*}), record types seen and key counts
import fs from 'node:fs';
const root = process.argv[2]; const files = process.argv.slice(3);
const { deserialize } = await import(root + '/src/persistence/save.js');
const S = new Map(); // path -> {types:Set, keys:Map(key->count), n, samples:Set}
const rec = (path) => { let r = S.get(path); if (!r) S.set(path, r = { types: new Set(), keys: new Map(), n: 0, samples: new Set() }); return r; };
const isMapLike = (path, o) => {
  const ks = Object.keys(o); if (!ks.length) return false;
  if (ks.every((k) => /^-?\d+$/.test(k))) return true;
  return /\.(relations|intel|incidents|buildings|units|garrison|cultures|res|prices|bonds|prospects|cooldown|counts|leagues|customFaiths|known\w*|byK|prod|mods|lack|claims\w*|opinions?|memory\w*|chars|armies|fleets)$/.test(path) && ks.length > 0 && false;
};
function walk(v, path) {
  const r = rec(path); r.n++;
  const t = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
  r.types.add(t === 'number' && Number.isInteger(v) ? 'int' : t);
  if (t === 'string' && r.samples.size < 6) r.samples.add(v.slice(0, 30));
  if (t === 'array') { for (const x of v) walk(x, path + '[]'); return; }
  if (t === 'object') {
    const ks = Object.keys(v);
    const intKeys = ks.length && ks.every((k) => /^-?\d+$/.test(k) || /[|:,>]/.test(k) || /^h\d+$/.test(k) || /^-?\d+[a-z_]/.test(k));
    if (intKeys) { r.types.add('intmap'); for (const k of ks) walk(v[k], path + '{#}'); return; }
    for (const k of ks) { r.keys.set(k, (r.keys.get(k) || 0) + 1); }
    for (const k of ks) walk(v[k], path + '.' + k);
  }
}
for (const f of files) {
  const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
  const st = deserialize(raw.save ?? fs.readFileSync(f, 'utf8'));
  walk(st, '$');
}
const out = [];
for (const [p, r] of [...S].sort((a, b) => a[0] < b[0] ? -1 : 1)) {
  out.push(`${p}  [${[...r.types].join('|')}] n=${r.n}${r.keys.size ? ' keys=' + r.keys.size : ''}${r.samples.size ? ' e.g. ' + [...r.samples].join(', ') : ''}`);
}
fs.writeFileSync(process.argv[2] + '/../schema.txt', out.join('\n'));
console.log(out.length, 'paths');
