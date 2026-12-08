// Economy audit: every 5 years, a median realm's flows and purchasing power (days of income per purchase).
import fs from 'node:fs';
import { createGame } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { econRow } from './econ-row.mjs';
const OUT = process.argv[2] || '/tmp/econ50.json', YEARS = +(process.argv[3] || 50);
const s = createGame({ seed: 'r12', numAI: 40, size: 'large', preset: 'balanced', observer: true });
const out = [];
const sample = (y) => { const row = econRow(s, y, lastMs); out.push(row); console.log(JSON.stringify(row)); fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); };
let lastMs = 0;
tick(s); sample(0);
for (let y = 1; y <= YEARS; y++) { const t0 = Date.now(); for (let d = 0; d < 365; d++) tick(s); lastMs = Math.round((Date.now() - t0) / 365 * 10) / 10; if (y <= 5 || y % 5 === 0) sample(y); }
