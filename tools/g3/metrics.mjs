// metrics.mjs FILE... : key numbers of a save (1.4.7 checkpoint or plain save) as one JSON line per file
import fs from 'node:fs';
for (const f of process.argv.slice(2)) {
  let o = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (o.save) o = JSON.parse(o.save);
  const s = typeof o.body === 'string' ? JSON.parse(o.body) : o;
  const y = s.stats.yearly.at(-1) || {};
  const alive = s.kingdoms.filter((k) => k.alive);
  const prices = {}; for (const [g, v] of Object.entries(s.market?.goods || {})) prices[g] = +(v.price ?? 0).toFixed(3);
  const gold = alive.map((k) => k.res.gold).sort((a, b) => a - b);
  const m = {
    file: f.split('/').pop(), year: Math.round(s.day / 365), alive: alive.length, pop: Math.round(alive.reduce((a, k) => a + (k.stats?.pop || 0), 0)),
    treasuryMedian: Math.round(gold[gold.length >> 1] || 0), treasuryTotal: Math.round(gold.reduce((a, b) => a + b, 0)),
    totalWars: s.wars.length, activeWars: s.wars.filter((w) => w.active).length, rebellions: y.rebellions, battles: y.battles,
    soldiers: Math.round(y.soldiers || 0), treaties: s.treaties.length, maxProv: Math.max(...alive.map((k) => k.provinces.length)), prices,
  };
  console.log(JSON.stringify(m));
}
