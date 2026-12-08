// Compare two finished Run Journal runs side by side, without rerunning either (1.4.5.2).
// Usage: node tools/journal-compare.mjs <journal dir> <run A> <run B>   (run = number like 3, or the folder name)
import fs from 'node:fs';
import path from 'node:path';
import { loadRun } from '../src/dev/journal/journal.js';
import { compareRuns } from '../src/dev/journal/report.js';
import { diffParams } from '../src/dev/journal/params.js';

const [root, a, b] = process.argv.slice(2);
if (!root || !a || !b) { console.error('usage: node tools/journal-compare.mjs <journal dir> <runA> <runB>'); process.exit(2); }
const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
const find = (x) => { const r = index.runs.find((e) => String(e.run) === String(x) || e.id === x); if (!r) throw new Error(`no run ${x}`); return path.join(root, r.id); };
const A = loadRun(find(a)), B = loadRun(find(b));
console.log(compareRuns(A, B, diffParams(A.params, B.params)));
