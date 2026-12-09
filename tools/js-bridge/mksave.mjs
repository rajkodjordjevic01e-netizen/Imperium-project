// make a save: node mksave.mjs <root> <out> <seed> <size> <days> <observer 0|1>
import fs from 'node:fs';
const [root, out, seed, size, days, obs] = process.argv.slice(2);
const { createGame } = await import(root + '/src/sim/newgame.js');
const { tick } = await import(root + '/src/sim/engine.js');
const { serialize } = await import(root + '/src/persistence/save.js');
const s = createGame({ seed, size, numAI: 20, observer: obs === '1' });
s.manualBattles = false; if (!s.kingdoms[0].isPlayer) {} else s.kingdoms[0].autoManage = true;
for (let i = 0; i < +days; i++) tick(s);
fs.writeFileSync(out, JSON.stringify({ save: serialize(s) }));
console.log('ok', out, s.day);
