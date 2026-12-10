// compare.mjs YEAR : G3 table. 1.4.7 seeds (r12 ckpt, r7/r31 _y) vs 2.0 normal (_g) at a 25-year checkpoint.
import { execSync } from 'node:child_process';
const y = process.argv[2] || '150', P = '/tmp/prof';
const js = { r12: y === '25' ? `${P}/ckpt_1.json` : `${P}/ckpt_${y / 25}.json`, r7: `${P}/r7_y${y}.json`, r31: `${P}/r31_y${y}.json` };
const nm = { r12: `${P}/r12_g${y}.json`, r7: `${P}/r7_g${y}.json`, r31: `${P}/r31_g${y}.json` };
const met = (fs) => execSync(`node ${new URL('metrics.mjs', import.meta.url).pathname} ${fs.join(' ')}`, { maxBuffer: 1e8 }).toString().trim().split('\n').map(JSON.parse);
const A = met(Object.values(js)), B = met(Object.values(nm));
const flat = (r) => ({ ...r, ...Object.fromEntries(Object.entries(r.prices).map(([g, v]) => ['price_' + g, v])) });
const keys = ['alive', 'pop', 'treasuryMedian', 'totalWars', 'rebellions', 'battles', 'soldiers', 'treaties', 'maxProv', 'price_food', 'price_wood', 'price_stone', 'price_iron'];
const mean = (a) => a.reduce((x, z) => x + z, 0) / a.length;
console.log(`| Year ${y} | 1.4.7 r12 / r7 / r31 | 1.4.7 mean | 2.0 r12 / r7 / r31 | 2.0 mean | diff | verdict |`);
console.log('|---|---|---|---|---|---|---|');
let pass = 0;
for (const k of keys) {
  const a = A.map(flat).map((r) => r[k]), b = B.map(flat).map((r) => r[k]); const ma = mean(a), mb = mean(b);
  const ok = Math.abs(mb / ma - 1) <= 0.05 || (mb >= Math.min(...a) && mb <= Math.max(...a)); if (ok) pass++;
  const f = (v) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en') : v.toFixed(2));
  console.log(`| ${k} | ${a.map(f).join(' / ')} | ${f(ma)} | ${b.map(f).join(' / ')} | ${f(mb)} | ${((mb / ma - 1) * 100).toFixed(0)}% | ${ok ? 'pass' : 'FAIL'} |`);
}
console.log(`\n${pass}/${keys.length} pass (2.0 mean within 5% of the 1.4.7 mean, or inside the 1.4.7 seed range)`);
