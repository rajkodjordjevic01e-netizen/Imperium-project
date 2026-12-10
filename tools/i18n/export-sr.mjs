// Exports the 1.4.7 Serbian dictionary (src/i18n/sr.js, English -> Serbian Cyrillic) to JSON for 2.0.
// usage: node tools/i18n/export-sr.mjs <1.4.7 root> <out.json>
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';
const [root, outp] = process.argv.slice(2);
const { SR } = await import(pathToFileURL(path.join(root, 'src/i18n/sr.js')).href);
fs.writeFileSync(outp, JSON.stringify(SR, null, 0));
console.log(Object.keys(SR).length, 'entries');
