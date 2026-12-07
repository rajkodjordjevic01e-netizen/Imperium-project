// Developer-mode CLI (1.2): machine-readable answers about a world, for analysis. Read-only unless --days is given.
// Usage:
//   node tools/dev.js --new <seed> [--size medium] [--ai 30] --query "<q>"
//   node tools/dev.js --save <file> --query "<q>"          (a save file, an exported save, or a simulate.js checkpoint)
//   node tools/dev.js --diff <a> <b>                       (two snapshot files, or two saves)
//   node tools/dev.js --digest <snapshots.json>            (markdown digest of a snapshot series)
//   node tools/dev.js --map                                (system interaction map from the source code)
// Queries: world | snapshot | invariants | kingdom <id|name> | mods <id|name> | ai <id|name> | province <id|name> |
//          top <field> (prov, gold, income, soldiers, pop) | find <text>
// Add --days N to advance the world first (with the AI decision log on), --out <file> to write JSON instead of printing.
import fs from 'node:fs';
import path from 'node:path';
import { createGame } from '../src/sim/newgame.js';
import { deserialize } from '../src/persistence/save.js';
import { tick } from '../src/sim/engine.js';
import { explainKingdom, explainProvince, modTrace, snapshot, diffSnapshots, invariants, digest, enableDevLog } from '../src/dev/devtools.js';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const has = (k) => argv.includes('--' + k);
// JSON with short arrays and small objects on one line (easier to read, about 3x shorter)
const compact = (o) => JSON.stringify(o, null, 1).replace(/\[[^\[\]{}]{0,160}?\]|\{[^\[\]{}]{0,120}?\}/gs, (m) => m.replace(/\s*\n\s*/g, ' '));
const emit = (obj) => { const text = typeof obj === 'string' ? obj : compact(obj); if (arg('out')) fs.writeFileSync(arg('out'), text); else console.log(text); };

function loadState(file) {
  const raw = fs.readFileSync(file, 'utf8'); const j = JSON.parse(raw);
  if (j.format === 'imperium-save') return deserialize(raw);
  if (j.save) return deserialize(j.save); // simulate.js checkpoint
  throw new Error(`${file}: not a save or checkpoint`);
}
const loadSnap = (file) => { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j.realms && j.world) return j; if (Array.isArray(j)) return j[j.length - 1]; return snapshot(loadState(file)); };

if (has('map')) { emit(interactionMap()); process.exit(0); }
if (has('diff')) { const i = argv.indexOf('--diff'); emit(diffSnapshots(loadSnap(argv[i + 1]), loadSnap(argv[i + 2]))); process.exit(0); }
if (has('digest')) { const series = JSON.parse(fs.readFileSync(arg('digest'), 'utf8')); emit(digest(series.snapshots || series, (series.violations || []).map((m) => (typeof m === 'string' ? { check: 'violation', msg: m, day: 0 } : m)), { title: path.basename(arg('digest')) })); process.exit(0); }

const state = arg('save') ? loadState(arg('save')) : createGame({ seed: arg('new', 'dev'), size: arg('size', 'medium'), numAI: +arg('ai', 30), observer: true });
state.manualBattles = false;
if (arg('days')) { enableDevLog(state); for (let i = 0, n = +arg('days'); i < n; i++) tick(state); }
const realm = (q) => { const n = Number(q); const k = Number.isInteger(n) ? state.kingdoms[n] : state.kingdoms.find((x) => x.name.toLowerCase().includes(String(q).toLowerCase())); if (!k) throw new Error(`no realm ${q}`); return k; };
const prov = (q) => { const n = Number(q); const p = Number.isInteger(n) ? state.provinces[n] : state.provinces.find((x) => x.name.toLowerCase() === String(q).toLowerCase()); if (!p) throw new Error(`no province ${q}`); return p; };

const q = (arg('query', 'world') || '').trim(); const [cmd, ...rest] = q.split(/\s+/); const tail = rest.join(' ');
switch (cmd) {
  case 'world': case 'snapshot': { const s = snapshot(state); emit(cmd === 'world' ? { day: s.day, year: s.year, world: s.world } : s); break; }
  case 'invariants': emit(invariants(state)); break;
  case 'kingdom': case 'realm': emit(explainKingdom(state, realm(tail))); break;
  case 'mods': emit(modTrace(state, realm(tail))); break;
  case 'ai': { const k = realm(tail); emit(state._dev ? state._dev.log.filter((e) => e.k === k.id) : { note: 'run with --days N to record AI decisions', recentActivity: k.activity }); break; }
  case 'province': emit(explainProvince(state, prov(tail))); break;
  case 'top': { const f = tail || 'prov'; emit(snapshot(state).realms.sort((a, b) => b[f] - a[f]).slice(0, 10)); break; }
  case 'find': emit([...state.kingdoms.filter((k) => k.name.toLowerCase().includes(tail.toLowerCase())).map((k) => ({ realm: k.id, name: k.name })), ...state.provinces.filter((p) => p.name.toLowerCase().includes(tail.toLowerCase())).map((p) => ({ province: p.id, name: p.name, owner: p.owner }))]); break;
  default: throw new Error(`unknown query "${q}"`);
}

/**
 * System interaction map: for every source module, which state fields it writes and reads, found by scanning the
 * code for k.<field>, p.<field>, state.<field>, a.<field> (kingdom, province, world, army). Writes are assignments
 * (=, +=, -=, ++, --, push/splice). A field written by several modules is where systems interact.
 */
function interactionMap() {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src');
  const files = []; const walk = (d) => { for (const f of fs.readdirSync(d)) { const p2 = path.join(d, f); if (fs.statSync(p2).isDirectory()) { if (!/ui|dev/.test(f)) walk(p2); } else if (f.endsWith('.js')) files.push(p2); } }; walk(root);
  const OBJ = { k: 'kingdom', K: 'kingdom', p: 'province', P: 'province', state: 'world', s: 'world', a: 'army' };
  const writes = {}, reads = {};
  for (const f of files) {
    const mod = path.relative(root, f); const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\b(k|K|p|P|state|s|a)\.([a-zA-Z_]\w*)(\s*(?:[-+*/]?=(?!=)|\+\+|--)|\.(?:push|splice|shift|unshift)\()?/g)) {
      const key = `${OBJ[m[1]]}.${m[2]}`; const tgt = m[3] ? writes : reads;
      (tgt[key] = tgt[key] || new Set()).add(mod);
    }
  }
  const L = ['# System interaction map', '', 'Generated by `node tools/dev.js --map`. Fields written by more than one module are where systems interact; check these first when a change has side effects.', '', '| Field | Written by | Read by (other modules) |', '|---|---|---|'];
  const keys = Object.keys(writes).filter((k2) => writes[k2].size > 1).sort((x, y) => writes[y].size - writes[x].size || x.localeCompare(y));
  for (const key of keys) { const w = [...writes[key]].sort(); const r = [...(reads[key] || [])].filter((m) => !writes[key].has(m)).sort(); L.push(`| \`${key}\` | ${w.join(', ')} | ${r.join(', ') || '-'} |`); }
  L.push('', `Fields written by exactly one module: ${Object.keys(writes).filter((k2) => writes[k2].size === 1).length}.`);
  return L.join('\n') + '\n';
}
