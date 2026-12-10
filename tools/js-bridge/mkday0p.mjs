// Day-0 save of a PLAYER game with setup choices: node mkday0p.mjs <root> <out> <seed> <size> <ai> <json options>
import fs from 'node:fs';
const [root, out, seed, size, ai, opts = '{}'] = process.argv.slice(2);
const { createGame } = await import(root + '/src/sim/newgame.js');
const { serialize } = await import(root + '/src/persistence/save.js');
const s = createGame({ seed, numAI: +ai, size, ...JSON.parse(opts) });
fs.writeFileSync(out, JSON.stringify({ save: serialize(s) }));
console.log('ok', out, s.kingdoms[0].name);
