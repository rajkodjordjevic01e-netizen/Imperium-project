// Summarise a folder of simulate.js results as Markdown tables (used for docs/SIM_REPORT_*.md).
// Usage: node tools/sim-report.mjs docs/sim-results/1.1
import fs from 'node:fs';
const dir = process.argv[2];
const runs = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.includes('.ckpt')).map((f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'))).sort((a, b) => a.seed.localeCompare(b.seed));
const at = (r, y) => r.yearly[Math.min(r.yearly.length, y) - 1] || {};
const med = (xs) => { const a = xs.filter((x) => x != null).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
const f = (n) => (n == null ? '-' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : Math.abs(n) >= 1e4 ? Math.round(n / 1e3) + 'k' : String(Math.round(n * 10) / 10));
const out = [];
out.push('## Runs\n');
out.push('| Run | World | Mode | ms/day avg (max) | Save KB | Invariants | Save/load identical | Realms alive (start) | Wars | Battles | Rebellions | Successions |');
out.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of runs) out.push(`| ${r.seed} | ${r.size}, ${r.preset || 'balanced'}${r.continents ? `, ${r.continents} continents` : ''}, ${r.numAI} AI | ${r.mode} | ${r.avgMsPerDay} (${r.maxMsPerDay}) | ${r.saveSizeKB} | ${r.invariantViolations} | ${r.saveLoadDeterministic ? 'yes' : '**no**'} | ${r.realmsAlive} (${r.realmsStart}) | ${r.events.wars} | ${r.events.battles} | ${r.events.rebellions} | ${r.events.successions} |`);
out.push('\n## Economy over time (median across realms; values at years 10 / 25 / 50)\n');
out.push('| Run | Median gold | Treasury months | Median income/day | Food price | Iron price | Median happiness | Median stability | Gunpowder realms |');
out.push('|---|---|---|---|---|---|---|---|---|');
for (const r of runs) { const Y = [10, 25, 50].map((y) => at(r, y)); out.push(`| ${r.seed} | ${Y.map((y) => f(y.medianGold)).join(' / ')} | ${Y.map((y) => f(y.medianTreasuryMonths)).join(' / ')} | ${Y.map((y) => f(y.medianIncome)).join(' / ')} | ${Y.map((y) => y.prices?.food ?? '-').join(' / ')} | ${Y.map((y) => y.prices?.iron ?? '-').join(' / ')} | ${Y.map((y) => f(y.medianHappy)).join(' / ')} | ${Y.map((y) => f(y.medianStability)).join(' / ')} | ${Y.map((y) => f(y.gunpowder)).join(' / ')} |`); }
out.push('\n## Military, navies and territory (years 10 / 25 / 50)\n');
out.push('| Run | Soldiers | Armies | Avg army | Fleets | Ships | Naval battles (total) | Sea invasions (total) | Max provinces | Median provinces | Population |');
out.push('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of runs) { const Y = [10, 25, 50].map((y) => at(r, y)); out.push(`| ${r.seed} | ${Y.map((y) => f(y.soldiers)).join(' / ')} | ${Y.map((y) => f(y.armies)).join(' / ')} | ${Y.map((y) => f(y.avgArmy)).join(' / ')} | ${Y.map((y) => f(y.fleets)).join(' / ')} | ${Y.map((y) => f(y.ships)).join(' / ')} | ${f(at(r, 50).navalBattles)} | ${f(at(r, 50).seaInvasions)} | ${Y.map((y) => f(y.maxProv)).join(' / ')} | ${Y.map((y) => f(y.medianProv)).join(' / ')} | ${Y.map((y) => f(y.totalPop)).join(' / ')} |`); }
out.push('\n## Personalities at year 50 (alive / started, average provinces)\n');
const P = ['conqueror', 'merchant', 'diplomat', 'defender', 'manipulator', 'expansionist'];
out.push('| Run | ' + P.join(' | ') + ' |'); out.push('|---|' + P.map(() => '---').join('|') + '|');
for (const r of runs) out.push(`| ${r.seed} | ` + P.map((p) => { const x = r.byPersonality?.[p]; return x ? `${x.alive}/${x.start}, ${x.avgProv}` : '-'; }).join(' | ') + ' |');
const avgProv = Object.fromEntries(P.map((p) => [p, med(runs.map((r) => r.byPersonality?.[p]?.avgProv))]));
out.push(`\nMedian of average provinces across runs: ${P.map((p) => `${p} ${avgProv[p]}`).join(', ')}.`);
out.push('\n## Player realm (passive and auto runs)\n');
for (const r of runs.filter((x) => x.player)) out.push(`- ${r.seed} (${r.mode}): ${r.player.alive ? `alive with ${r.player.provinces} provinces` : 'fallen'}${r.yearly.find((y) => !y.player?.alive) ? `, fell in year ${r.yearly.find((y) => !y.player?.alive).year}` : ''}.`);
out.push('\n## Governments at year 50\n');
for (const r of runs) out.push(`- ${r.seed}: ${Object.entries(at(r, 50).gov || {}).map(([g, n]) => `${g.replace(/_/g, ' ')} ${n}`).join(', ')}`);
out.push('\n## Aggregates\n');
out.push(`- Runs: ${runs.length}. Invariant violations: ${runs.reduce((t, r) => t + r.invariantViolations, 0)}. Armies over cap: ${runs.reduce((t, r) => t + r.armyCapOverChecks, 0)}. Save/load identical in ${runs.filter((r) => r.saveLoadDeterministic).length}/${runs.length}.`);
out.push(`- Median ms/day: ${med(runs.map((r) => r.avgMsPerDay))}; at year 10: ${med(runs.map((r) => at(r, 10).msPerDay))}, year 50: ${med(runs.map((r) => at(r, 50).msPerDay))} (running averages).`);
out.push(`- Median wars per run: ${med(runs.map((r) => r.events.wars))}; rebellions: ${med(runs.map((r) => r.events.rebellions))}; realms fallen: ${med(runs.map((r) => r.events.fallen))}.`);
out.push(`- First gunpowder realm (year): ${runs.map((r) => `${r.seed} ${r.yearly.find((y) => y.gunpowder > 0)?.year ?? 'never'}`).join(', ')}.`);
console.log(out.join('\n'));
