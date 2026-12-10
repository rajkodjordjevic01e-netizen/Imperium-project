// Compares 2.0's Serbian (cs.json from I18nTests.DumpCorpus) with 1.4.7's t() over the same strings (corpus.json).
// usage: node tools/i18n/compare.mjs <1.4.7 root> <dir>   -> prints mismatches, writes missing.json (no Serbian in either)
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';
const [root, dir] = process.argv.slice(2);
globalThis.localStorage = { getItem: () => 'sr-Cyrl', setItem() {} };
const { t, trackMissing } = await import(pathToFileURL(path.join(root, 'src/i18n/i18n.js')).href);
const corpus = JSON.parse(fs.readFileSync(path.join(dir, 'corpus.json'), 'utf8'));
const cs = JSON.parse(fs.readFileSync(path.join(dir, 'cs.json'), 'utf8'));
let same = 0, diff = 0; const missing = [];
corpus.forEach((s, i) => {
  const js = t(s);
  if (js === cs[i]) same++; else { diff++; if (diff <= 40) console.log('DIFF', JSON.stringify(s), '\n  js:', JSON.stringify(js), '\n  cs:', JSON.stringify(cs[i])); }
  if (cs[i] === s) missing.push(s);
});
fs.writeFileSync(path.join(dir, 'missing.json'), JSON.stringify(missing, null, 1));
console.log(`${corpus.length} strings: ${same} same as 1.4.7, ${diff} differ; ${missing.length} without Serbian`);
