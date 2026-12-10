// Day-0 save exactly as tools/simulate.js creates it: node mkday0.mjs <root> <out> <seed> <size> <ai> [preset] [continents] [difficulty]
import fs from 'node:fs';
const [root, out, seed, size, ai, preset = 'balanced', continents = '0', difficulty = 'normal'] = process.argv.slice(2);
const { createGame } = await import(root + '/src/sim/newgame.js');
const { serialize } = await import(root + '/src/persistence/save.js');
const s = createGame({ seed, numAI: +ai, size, difficulty, preset, continents: +continents, observer: true });
s.manualBattles = false;
fs.writeFileSync(out, JSON.stringify({ save: serialize(s) }));
console.log('ok', out, s.day, s.kingdoms.length);
