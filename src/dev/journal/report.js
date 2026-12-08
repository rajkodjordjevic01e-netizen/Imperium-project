// 1.4.5.2 Run Journal: the one-page end report and run-to-run comparison (also used by tools/journal-compare.mjs).
const RANK = { green: 0, amber: 1, red: 2 };
const ICON = { green: 'green', amber: 'AMBER', red: 'RED' };
const f = (n) => (n == null || n === '' ? '-' : typeof n !== 'number' ? String(n) : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : Math.abs(n) >= 1e4 ? Math.round(n / 1e3) + 'k' : String(Math.round(n * 10) / 10));

/** Key numbers printed at fixed years: [label, path]. Paths: world key, world key.sub, or realm key:med|max|min. */
export const KEY_NUMBERS = [
  ['Realms alive', 'politics.realmsAlive'], ['Largest realm, % of provinces', 'politics.largestShare'], ['Wars (total)', 'war.warsTotal'], ['Wars running', 'war.activeWars'],
  ['Battles (total)', 'war.battles'], ['Provinces changed owner (total)', 'war.landChanges'], ['Free cities conquered (total)', 'war.conquests'], ['Rebellions (total)', 'politics.rebellions'], ['Realms fallen (total)', 'politics.realmsFallen'],
  ['World population', 'population.worldPop'], ['Median province pop', 'population.provincePop'], ['Median happiness', 'population.happiness'], ['Median stability', 'politics.stability:med'],
  ['Median legitimacy', 'politics.legitimacy:med'], ['Median honour', 'politics.honour:med'], ['Median house loyalty', 'nobles.houseLoyalty:med'],
  ['Median gold', 'economy.gold:med'], ['Treasury, months of income (median)', 'economy.treasuryMonths:med'], ['Income per month (median)', 'economy.incomeMonth:med'],
  ['University 5, days of income (median)', 'economy.univ5Days:med'], ['Corruption, % of income (median)', 'economy.corruptionShare:med'], ['Coin factor (median)', 'economy.coinFactor:med'], ['World coin', 'economy.worldCoin'], ['Silver minted (total)', 'economy.coinFlows.minted'], ['Coin paid in from abroad (total)', 'economy.coinFlows.abroadIn'], ['Realms in debt %', 'economy.debtShare'], ['Food stock, months (median)', 'economy.foodMonths:med'],
  ['Food price', 'economy.worldPrice.food'], ['Wood price', 'economy.worldPrice.wood'], ['Stone price', 'economy.worldPrice.stone'], ['Iron price', 'economy.worldPrice.iron'],
  ['AI goals completed %', 'ai.goalCompletion'], ['Tech tree, leader %', 'research.treeShare:max'], ['Gunpowder realms', 'research.gunpowderRealms'],
  ['Largest faith, % of provinces', 'faith.largestFaithShare'], ['Living characters', 'nobles.livingChars'], ['ms per day (that year)', 'engine.msPerDay'],
];
export function valueAt(row, p) {
  if (!row) return null;
  const [key, stat] = p.split(':');
  if (stat) return row.realm?.[key]?.[stat] ?? null;
  if (key in (row.world || {})) return row.world[key];
  const i = key.lastIndexOf('.'); const v = row.world?.[key.slice(0, i)];
  return v && typeof v === 'object' ? v[key.slice(i + 1)] ?? null : null;
}
const rowAt = (yearly, y) => yearly.find((r) => r.year === y) || null;
/** Every comparable number in a yearly row, flattened: { path: value }. */
function flatRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row.world || {})) { if (k === 'engine.heapMB' || k === 'nobles.historyLen' || k === 'engine.historyLen') continue; if (typeof v === 'number') out[k] = v; else if (v && typeof v === 'object') for (const [s, x] of Object.entries(v)) if (typeof x === 'number') out[`${k}.${s}`] = x; }
  for (const [k, v] of Object.entries(row.realm || {})) if (v) out[`${k}:med`] = v.med;
  return out;
}
/** Biggest relative shifts between two runs at the latest year both reached. */
export function biggestShifts(a, b, top = 5) {
  const y = Math.min(a.yearly.at(-1)?.year ?? 0, b.yearly.at(-1)?.year ?? 0);
  const A = flatRow(rowAt(a.yearly, y) || {}), B = flatRow(rowAt(b.yearly, y) || {});
  const out = [];
  for (const k of Object.keys(B)) if (k in A) { const d = B[k] - A[k]; const rel = Math.abs(d) / Math.max(1, Math.abs(A[k])); if (rel > 0.001) out.push({ key: k, from: A[k], to: B[k], rel }); }
  return { year: y, shifts: out.sort((x, z) => z.rel - x.rel).slice(0, top) };
}
const where = (x) => (x ? ` (${String(x).slice(0, 70)})` : '');
const firstTxt = (h, s) => (h.first?.[s] ? `y${h.first[s].year}: ${f(h.first[s].value)}${where(h.first[s].where)}` : '');
const breachShare = (h) => { const t = h.samples.green + h.samples.amber + h.samples.red; return t ? `${Math.round(100 * (h.samples.amber + h.samples.red) / t)}%` : '-'; };

export function buildReport({ cur, prev, paramDiff, targetsStatus }) {
  const S = cur.summary, M = S.meta; const L = [];
  L.push(`# Run ${S.run}: IMPERIUM ${M.version}, seed ${M.seed}, ${M.years} years`);
  L.push('');
  L.push(`${M.size}, ${M.preset}, ${M.ai} AI, ${M.mode}, difficulty ${M.difficulty}${M.label ? `. Label: ${M.label}` : ''}. Parameters: ${S.paramsHash}. Took ${f(S.wallMinutes)} min.`);
  L.push('');
  L.push(`**Verdict: ${S.verdict}.** ${S.red.length} red, ${S.amber.length} amber${S.red.length ? ` (red: ${S.red.join(', ')})` : ''}${S.amber.length ? ` (amber: ${S.amber.join(', ')})` : ''}.${targetsStatus !== 'approved' ? ` Targets are **${targetsStatus}**, not yet approved.` : ''}`);
  L.push('');
  L.push('## Health checks');
  L.push('');
  L.push('Worst = worst status ever reached. Breach = share of samples spent amber or red. Monthly checks sample 12 times a year.');
  L.push('');
  L.push('| Check | Worst | Now | Value now | Breach | First amber | First red |');
  L.push('|---|---|---|---|---|---|---|');
  const hs = Object.entries(cur.health).sort(([, a], [, b]) => RANK[b.worst] - RANK[a.worst]);
  for (const [, h] of hs) L.push(`| ${h.label} | ${ICON[h.worst]} | ${ICON[h.status]} | ${f(h.value)} | ${breachShare(h)} | ${firstTxt(h, 'amber')} | ${firstTxt(h, 'red')} |`);
  if (cur.tally.invSamples.length) { L.push(''); L.push('Invariant samples: ' + cur.tally.invSamples.slice(0, 5).join('; ')); }
  const errs = Object.entries(cur.metricErrors || {}); if (errs.length) { L.push(''); L.push(`Metric errors (${errs.length}): ` + errs.slice(0, 5).map(([k, e]) => `${k}: ${e}`).join('; ')); }
  L.push('');
  L.push(prev ? `## Biggest shifts against run ${prev.summary.run} (${prev.summary.meta?.version}, seed ${prev.summary.meta?.seed})` : '## Biggest shifts');
  L.push('');
  if (!prev) L.push('No earlier finished run to compare with: this run is the baseline.');
  else {
    const { year, shifts } = biggestShifts(prev, cur);
    L.push(`At year ${year}, the latest year both runs reached. Previous verdict ${prev.summary.verdict} (${(prev.summary.red || []).length} red, ${(prev.summary.amber || []).length} amber).`);
    L.push(''); L.push('| Metric | Before | Now | Change |'); L.push('|---|---|---|---|');
    for (const s of shifts) L.push(`| ${s.key} | ${f(s.from)} | ${f(s.to)} | ${s.to >= s.from ? '+' : ''}${Math.round(100 * (s.to - s.from) / Math.max(1, Math.abs(s.from)))}% |`);
    const newly = Object.entries(cur.health).filter(([k, h]) => RANK[h.worst] > RANK[prev.health[k]?.worst ?? 'green']).map(([k, h]) => `${k} ${prev.health[k]?.worst ?? 'green'} -> ${h.worst}`);
    const fixed = Object.entries(prev.health).filter(([k, h]) => RANK[h.worst] > RANK[cur.health[k]?.worst ?? 'green']).map(([k, h]) => `${k} ${h.worst} -> ${cur.health[k]?.worst ?? 'green'}`);
    L.push(''); L.push(`Checks worse than before: ${newly.join(', ') || 'none'}. Better: ${fixed.join(', ') || 'none'}.`);
  }
  L.push('');
  L.push('## Changed parameters');
  L.push('');
  if (!paramDiff) L.push('No earlier run: full dump in params.json.');
  else if (!paramDiff.length) L.push('None: same balance numbers as the previous run.');
  else { L.push(`${paramDiff.length} changed${paramDiff.length > 30 ? ' (first 30; all in params.json)' : ''}:`); L.push(''); for (const d of paramDiff.slice(0, 30)) L.push(`- ${d.key}: ${d.from ?? '(new)'} -> ${d.to ?? '(removed)'}`); }
  L.push('');
  L.push('## Key numbers');
  L.push('');
  const last = cur.yearly.at(-1)?.year || 0; const steps = [10, 25, 50, 75, 100, 125, 150, 200].filter((y) => y < last); steps.push(last);
  L.push(`| Metric | ${steps.map((y) => 'y' + y).join(' | ')} |`); L.push(`|---|${steps.map(() => '---').join('|')}|`);
  for (const [label, p] of KEY_NUMBERS) L.push(`| ${label} | ${steps.map((y) => f(valueAt(rowAt(cur.yearly, y), p))).join(' | ')} |`);
  L.push('');
  L.push('## Events');
  L.push('');
  const per = (type) => { const n = []; for (let a = 0; a < last; a += 25) n.push(cur.events.filter((e) => e.type === type && e.y >= a && e.y < a + 25).length); return n.join(' / '); };
  L.push(`Per 25-year period: wars ${per('war')}; rebellions ${per('rebellion')}; realms fallen ${per('fall')}; treaties broken ${per('treaty_broken')}.`);
  const aims = cur.events.filter((e) => e.type === 'war').reduce((m, e) => { const k = e.aim || e.goal || 'none'; m[k] = (m[k] || 0) + 1; return m; }, {});
  L.push(''); L.push(`Wars by aim or goal: ${Object.entries(aims).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}.`);
  L.push(''); L.push(`All chronicle entries: ${Object.entries(S.eventCounts).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `${k} ${n}`).join(', ')}. Kept in events.jsonl: ${S.eventsKept}${S.eventsDropped ? ` (${S.eventsDropped} dropped over the limit)` : ''}.`);
  L.push('');
  L.push(`Files: params.json, yearly.jsonl, decades.json, events.jsonl, health.json, summary.json. Compare any two runs: \`node tools/journal-compare.mjs <dir> <runA> <runB>\`.`);
  return L.join('\n') + '\n';
}

/** Side-by-side comparison of two finished runs (tools/journal-compare.mjs). */
export function compareRuns(a, b, paramDiff) {
  const L = [`# Run ${a.summary.run} vs run ${b.summary.run}`, '', `- A: ${a.summary.id}, verdict ${a.summary.verdict}`, `- B: ${b.summary.id}, verdict ${b.summary.verdict}`, ''];
  const y = Math.min(a.yearly.at(-1).year, b.yearly.at(-1).year);
  const ys = [25, 50, 75, 100, 150].filter((x) => x < y); ys.push(y);
  L.push(`| Metric | ${ys.map((x) => `y${x} A | y${x} B`).join(' | ')} |`); L.push(`|---|${ys.map(() => '---|---').join('|')}|`);
  for (const [label, p] of KEY_NUMBERS) L.push(`| ${label} | ${ys.map((x) => `${f(valueAt(rowAt(a.yearly, x), p))} | ${f(valueAt(rowAt(b.yearly, x), p))}`).join(' | ')} |`);
  L.push(''); L.push('| Check | A worst | B worst |'); L.push('|---|---|---|');
  for (const k of new Set([...Object.keys(a.health), ...Object.keys(b.health)])) L.push(`| ${(a.health[k] || b.health[k]).label} | ${a.health[k]?.worst || '-'} | ${b.health[k]?.worst || '-'} |`);
  const { shifts } = biggestShifts(a, b, 10);
  L.push(''); L.push(`Biggest shifts at year ${y}: ` + shifts.map((s) => `${s.key} ${f(s.from)} -> ${f(s.to)}`).join('; ') + '.');
  L.push(''); L.push(`Changed parameters: ${paramDiff.length}${paramDiff.length ? ': ' + paramDiff.slice(0, 40).map((d) => `${d.key} ${d.from ?? '(new)'} -> ${d.to ?? '(removed)'}`).join('; ') : ''}.`);
  return L.join('\n') + '\n';
}
