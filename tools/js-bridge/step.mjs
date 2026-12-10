// Advance a 1.4.7 save in the JS reference and write the result, for day parity against the C# port.
// usage: node step.mjs <root> <save-in> <save-out> <mode> [days]
//   mode econ: only the economy phase of tick() (economy, construction, research, stability, population, coin end, market)
//   mode day:  the full tick()
import fs from 'node:fs';
const [root, inp, out, mode, nDays] = process.argv.slice(2);
const days = +(nDays || 1);
const { deserialize, serialize } = await import(root + '/src/persistence/save.js');
const { tick } = await import(root + '/src/sim/engine.js');
const { rngFromState } = await import(root + '/src/core/rng.js');
const eco = await import(root + '/src/economy/economy.js');
const { constructionTick } = await import(root + '/src/economy/construction.js');
const { researchTick } = await import(root + '/src/economy/research.js');
const { marketTick } = await import(root + '/src/economy/market.js');
const { coinTickEnd, coinYearly } = await import(root + '/src/economy/coin.js');
let text = fs.readFileSync(inp, 'utf8'); const w = JSON.parse(text); if (w.save) text = w.save;
const s = deserialize(text);
for (let i = 0; i < days; i++) {
  if (mode === 'day') { tick(s); continue; }
  const rng = rngFromState(s.rngState);
  s.day++;
  for (const k of s.kingdoms) {
    if (!k.alive) continue;
    eco.economyTick(s, k, rng);
    constructionTick(s, k);
    researchTick(s, k);
    eco.stabilityTick(s, k);
    for (const pid of k.provinces) eco.populationTick(s, s.provinces[pid], k, rng);
  }
  coinTickEnd(s); if (s.day % 365 === 0) coinYearly(s);
  marketTick(s);
  s.rngState = rng.s;
}
fs.writeFileSync(out, JSON.stringify({ save: serialize(s) }));
console.log('ok', out, s.day);
