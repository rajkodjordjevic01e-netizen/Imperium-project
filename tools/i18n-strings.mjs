// Lists player-facing English strings in the game code and which ones lack a Serbian translation.
// Usage: node tools/i18n-strings.mjs [--missing] [--json] [--by-file]
// Since 1.4.6.4 this uses the same scanner as tests/i18n.test.js (tools/i18n-scan.mjs): all of src/ except developer
// tooling and generated-name pools; template literals become {0}, {1}... keys; tooltip markup is read piece by piece.
import { SR } from '../src/i18n/sr.js';
import { missingStrings } from './i18n-scan.mjs';
const { found, miss } = missingStrings(SR);
if (process.argv.includes('--by-file')) {
  const by = {}; for (const m of miss) for (const w of m.where) by[w.file] = (by[w.file] || 0) + 1;
  for (const f of Object.keys(by).sort()) console.log(f, by[f]);
  process.exit(0);
}
if (process.argv.includes('--json')) console.log(JSON.stringify(process.argv.includes('--missing') ? miss.map((m) => m.text) : [...found.keys()].sort(), null, 1));
else {
  if (process.argv.includes('--missing')) for (const m of miss) console.log(`${m.where[0].file}:${m.where[0].line}\t${m.text}`);
  console.error(`${found.size} strings, ${found.size - miss.length} translated (${Math.round((1 - miss.length / found.size) * 100)}%), ${miss.length} missing`);
}
