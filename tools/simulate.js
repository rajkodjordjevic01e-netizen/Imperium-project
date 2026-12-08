// Headless long-run simulation harness. Runs whole campaigns without the browser, checks invariants every month,
// verifies save/load determinism, and writes per-year metrics.
// Usage: node tools/simulate.js --years 20 --seed sim-a [--ai 40] [--size medium] [--mode observer|passive|auto] [--difficulty normal]
//        [--preset balanced|rich|militarized|fragmented] [--continents 0-5] [--checkpoint 5] [--out test-output]
// Long runs write a checkpoint every --checkpoint years and resume from it automatically when re-run with the same
// arguments, so a 50-year campaign can be run in chunks under a time limit (add --chunk-years N to stop after N years).
import fs from 'node:fs';
import { createGame } from '../src/sim/newgame.js';
import { tick, PROFILE } from '../src/sim/engine.js';
import { AI_USAGE_KEYS } from '../src/dev/usage.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { hashString } from '../src/core/rng.js';
import { unitCount } from '../src/military/combat.js';
import { armyCaps } from '../src/military/armies.js';
import { RESOURCES, DAYS_PER_YEAR } from '../src/core/util.js';
import { researchRates } from '../src/economy/research.js';
import { invariants, snapshot, digest, enableDevLog } from '../src/dev/devtools.js';
import { econRow } from './econ-row.mjs';
import { startJournal, attachJournal, journalDay, journalMonth, journalYear, flushJournal, finishJournal } from '../src/dev/journal/journal.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const years = +arg('years', 5), seed = arg('seed', 'sim'), numAI = +arg('ai', 40), size = arg('size', 'medium'), mode = arg('mode', 'observer'), difficulty = arg('difficulty', 'normal');
const outDir = arg('out', 'test-output');
const preset = arg('preset', 'balanced'), continents = +arg('continents', 0), ckptYears = +arg('checkpoint', 5), chunkYears = +arg('chunk-years', 0);
fs.mkdirSync(outDir, { recursive: true });
const auditFile = arg('audit', '');
// 1.4.5.2 Run Journal (on by default): --journal-dir DIR (default test-output/journal), --no-journal, --label TEXT
const journalOn = !process.argv.includes('--no-journal'), journalRoot = arg('journal-dir', 'test-output/journal'), label = arg('label', ''); // 1.4.4: economy rows (tools/econ-row.mjs) every 5 years, appended as JSON lines

const t0 = performance.now();
const runName = `sim-${seed}-${mode}-${years}y`;
const ckptFile = `${outDir}/${runName}.ckpt.json`;
let state, resumed = null;
if (fs.existsSync(ckptFile)) { resumed = JSON.parse(fs.readFileSync(ckptFile, 'utf8')); state = deserialize(resumed.save); console.log(`resumed from day ${state.day}`); }
else { state = createGame({ seed, numAI, size, difficulty, preset, continents, observer: mode === 'observer' }); if (mode === 'auto') state.kingdoms[0].autoManage = true; }
state.manualBattles = false;
const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
let J = resumed?.journal || null;
if (journalOn && !J) J = await startJournal({ root: journalRoot, meta: { version: VERSION, seed, years, size, ai: numAI, preset, mode, difficulty, continents, label } });
if (J) { attachJournal(state, J); console.log(`journal: ${J.dir}`); }
const genMs = performance.now() - t0;

const violations = resumed?.violations || [];
let capOver = resumed?.capOver || 0;
const bad = (msg) => { if (violations.length < 50) violations.push(`day ${state.day}: ${msg}`); };
// 1.2: invariants come from developer mode (src/dev/devtools.js) so every tool checks the same rules, with context
function checkInvariants(s) {
  const found = invariants(s); if (J) journalMonth(s, J, found);
  for (const x of found) { if (x.check === 'army-size-cap') { capOver++; continue; } bad(`${x.check}: ${x.msg}`); }
}

const yearly = resumed?.yearly || [];
const ledgerPrev = resumed?.ledgerPrev || {};
if (process.argv.includes('--profile')) PROFILE.enabled = true;
let worstTicks = resumed?.worstTicks || [], slowTicks = resumed?.slowTicks || 0;
const snaps = resumed?.snaps || [snapshot(state)]; // developer-mode snapshot per year (1.2)
if (process.argv.includes('--devlog')) enableDevLog(state, 5000);
let tickMs = resumed?.tickMs || 0, maxTick = resumed?.maxTick || 0;
const startDay = state.day;
const median = (xs) => { const a = xs.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
import { TECHS as TECHS_ALL } from '../src/data/techs.js';
const TREE_TOTAL = Object.values(TECHS_ALL).filter((d) => !d.gp).reduce((a, d) => a + d.max, 0);
const treeShare = (k) => Object.entries(k.techs || {}).filter(([t]) => TECHS_ALL[t] && !TECHS_ALL[t].gp).reduce((a, [, v]) => a + v, 0) / TREE_TOTAL;
for (let d = state.day + 1; d <= years * DAYS_PER_YEAR; d++) {
  const a = performance.now(); tick(state); const dt = performance.now() - a; tickMs += dt; if (dt > maxTick) maxTick = dt; if (J) journalDay(state, J, dt);
  if (dt > 40) { slowTicks++; worstTicks.push({ day: state.day, ms: Math.round(dt) }); if (worstTicks.length > 40) { worstTicks.sort((x, y) => y.ms - x.ms); worstTicks = worstTicks.slice(0, 20); } }
  if (state.day % 30 === 0) {
    checkInvariants(state);
    // cumulative military research per realm (gunpowder pacing, 1.1)
    for (const k of state.kingdoms) if (k.alive) { state.stats.milPts = state.stats.milPts || {}; state.stats.milPts[k.id] = (state.stats.milPts[k.id] || 0) + researchRates(state, k).military * 30; }
  }
  if (state.day % DAYS_PER_YEAR === 0) {
    const alive = state.kingdoms.filter((k) => k.alive);
    const y = state.stats.yearly[state.stats.yearly.length - 1];
    const golds = alive.map((k) => k.res.gold), incomes = alive.map((k) => k.stats.prod.gold);
    const provs = alive.map((k) => k.provinces.length);
    const row = { ...y, medianGold: Math.round(median(golds)), maxGold: Math.round(Math.max(...golds)), medianIncome: Math.round(median(incomes) * 10) / 10,
      medianProv: median(provs), debt: alive.filter((k) => k.res.gold < 0).length, medianStability: Math.round(median(alive.map((k) => k.stability))),
      prices: Object.fromEntries(Object.entries(state.market.goods).map(([g, x]) => [g, Math.round(x.price * 100) / 100])),
      armies: Object.keys(state.armies).length, avgArmy: Math.round(Object.values(state.armies).reduce((s2, a2) => s2 + unitCount(a2.units), 0) / Math.max(1, Object.keys(state.armies).length)),
      gov: alive.reduce((m, k) => { m[k.government] = (m[k.government] || 0) + 1; return m; }, {}), chars: Object.values(state.chars).filter((c) => c.alive).length,
      historyLen: state.history.length,
      // 1.4.5 AI 2: taxes, goals held, AI time, reviews (cumulative), wars declared with/without an aim
      tax: alive.reduce((m, k) => { m[k.taxLevel] = (m[k.taxLevel] || 0) + 1; return m; }, {}),
      goals: alive.reduce((m, k) => { const t = k.mind?.plan?.type; if (t) m[t] = (m[t] || 0) + 1; return m; }, {}), // 1.4.6: plans held
      aiMsPerDay: PROFILE.enabled ? Math.round((PROFILE.t.ai || 0) / Math.max(1, state.day) * 100) / 100 : null,
      aiReviews: state.stats.aiReviews || 0, aiDeferred: state.stats.aiDeferred || 0,
      totalPop: Math.round(state.provinces.reduce((t, p) => t + (p.owner != null ? p.pop : 0), 0)),
      nobleShare: Math.round(1000 * state.provinces.reduce((t, p) => t + (p.owner != null ? (p.nobles || 0) : 0), 0) / Math.max(1, state.provinces.reduce((t, p) => t + (p.owner != null ? p.pop : 0), 0))) / 10,
      medianHappy: Math.round(median(state.provinces.filter((p) => p.owner != null).map((p) => p.happiness))),
      medianTreasuryMonths: Math.round(median(alive.map((k) => k.res.gold / Math.max(1, (k.stats.prod?.gold || 0) * 30))) * 10) / 10,
      maintenanceShare: Math.round(median(alive.map((k) => ((k.stats.maintenance || 0) + (k.stats.armyUpkeep?.gold || 0)) / Math.max(1, k.stats.prod?.gold || 0))) * 100),
      medianLegit: Math.round(median(alive.map((k) => k.legitimacy))),
      gunpowder: alive.filter((k) => (k.techs?.gunpowder || 0) > 0).length,
      // 1.4.2: share of the (non-gunpowder) tech tree researched, leader and median
      techLeaderPct: Math.round(100 * Math.max(0, ...alive.map(treeShare))), techMedianPct: Math.round(100 * median(alive.map(treeShare))),
      charsFromNothing: state.stats.counts?.char_from_nothing || 0, ranksAbove0: alive.filter((k) => (k.rank || 0) > 0).length,
      maxMilPtsTotal: Math.round(Math.max(0, ...Object.values(state.stats.milPts || {}))),
      maxMilRate: Math.round(Math.max(...alive.map((k) => researchRates(state, k).military)) * 10) / 10,
      gpProgress: Math.round(Math.max(0, ...alive.map((k) => (k.techs?.gunpowder ? 1 : k.research?.military?.id === 'gunpowder' ? k.research.military.progress / k.research.military.need : 0))) * 1000) / 1000,
      gpReady: alive.filter((k) => ['smithing', 'siege_engineering', 'architecture', 'mining'].every((t) => (k.techs?.[t] || 0) >= 6)).length,
      fleets: Object.keys(state.fleets || {}).length, ships: Object.values(state.fleets || {}).reduce((t, f) => t + Object.values(f.ships || {}).reduce((u, n) => u + n, 0), 0),
      navalBattles: state.stats.navalBattles || 0, seaInvasions: state.stats.seaInvasions || 0,
      // 1.4 diplomacy & intrigue
      medianHonor: Math.round(median(alive.map((k) => k.honor ?? 50))), maxThreat: Math.round(Math.max(0, ...alive.map((k) => k.threat || 0))),
      greatPowers: (state.greatPowers || []).length, claims: (state.claims || []).length, fabricated: (state.claims || []).filter((c) => c.fabricated).length,
      spheres: state.treaties.filter((t) => t.type === 'sphere').length, gpTribute: state.treaties.filter((t) => t.type === 'gp_tribute').length,
      spyNetworks: alive.reduce((t, k) => t + Object.keys(k.spyNet || {}).length, 0), privateWars: (state.privateWars || []).length,
      tribesInCamp: (state.tribes || []).filter((t) => t.camp != null).length, tribesSettled: (state.tribes || []).filter((t) => t.settled != null).length,
      armiesOverCap: capOver, msPerDay: Math.round(tickMs / state.day * 100) / 100 };
    // 1.4.2 telemetry: gold ledger shares of income over the year (troops, buildings, corruption, iron bought, other =
    // construction, recruiting, diplomacy), food flows and piety
    const shares = { troops: [], buildings: [], corruption: [], ironBuy: [], other: [], saved: [] };
    for (const k of alive) {
      const L = k.ledger || {}, P0 = ledgerPrev[k.id] || { income: 0, troops: 0, buildings: 0, corruption: 0, ironBuy: 0, gold: k.res.gold };
      const inc = (L.income || 0) - P0.income; if (inc <= 0) { ledgerPrev[k.id] = { ...L, gold: k.res.gold }; continue; }
      const d = (x) => ((L[x] || 0) - P0[x]) / inc, saved = (k.res.gold - P0.gold) / inc;
      shares.troops.push(d('troops')); shares.buildings.push(d('buildings')); shares.corruption.push(d('corruption')); shares.ironBuy.push(d('ironBuy'));
      shares.saved.push(saved); shares.other.push(1 - d('troops') - d('buildings') - d('corruption') - d('ironBuy') - saved);
      ledgerPrev[k.id] = { ...L, gold: k.res.gold };
    }
    row.goldShares = Object.fromEntries(Object.entries(shares).map(([x, v]) => [x, Math.round(median(v) * 1000) / 10]));
    row.medianPiety = Math.round(median(alive.map((k) => k.piety || 0)));
    row.food = { prod: Math.round(median(alive.map((k) => k.stats.prod?.food || 0))), use: Math.round(median(alive.map((k) => (k.stats.foodUse || 0) + (k.stats.armyUpkeep?.food || 0)))),
      spoiledMonth: Math.round(median(alive.map((k) => k.lastSpoiled || 0))), storedMonths: Math.round(median(alive.map((k) => k.res.food / Math.max(1, ((k.stats.foodUse || 0) + (k.stats.armyUpkeep?.food || 0)) * 30))) * 10) / 10 };
    yearly.push(row); snaps.push(snapshot(state)); if (J) journalYear(state, J);
    if (auditFile && (row.year <= 5 || row.year % 5 === 0)) fs.appendFileSync(auditFile, JSON.stringify(econRow(state, row.year, row.msPerDay)) + '\n');
    if (ckptYears && row.year % ckptYears === 0 && state.day < years * DAYS_PER_YEAR) {
      fs.writeFileSync(ckptFile, JSON.stringify({ save: serialize(state), yearly, snaps, tickMs, maxTick, capOver, violations, genMs, ledgerPrev, worstTicks, slowTicks, journal: J }));
      if (J) flushJournal(J);
      if (chunkYears && state.day - startDay >= chunkYears * DAYS_PER_YEAR) { console.log(`checkpoint at year ${row.year}; re-run to continue`); process.exit(3); }
    }
    console.log(`year ${row.year}: alive ${row.alive}, wars ${row.activeWars} active/${row.totalWars} total, alliances ${row.alliances}, vassals ${row.vassals}, federations ${row.federations}, coalitions ${row.coalitions}, rebellions ${row.rebellions}, battles ${row.battles}, max provinces ${row.maxProv}, median gold ${row.medianGold}, in debt ${row.debt}, prices ${JSON.stringify(row.prices)}, ${row.msPerDay} ms/day`);
  }
}
// save/load determinism: serialise, reload, run both copies 60 days, compare
const text = serialize(state);
const copy = deserialize(text);
for (let i = 0; i < 60; i++) { tick(state); tick(copy); }
const strip = (s) => { const t = JSON.parse(serialize(s)); return hashString(t.body); };
const determinism = strip(state) === strip(copy);
// 1.4.5: name the first fields that differ, so a failure can be traced
const detDiffs = [];
if (!determinism) {
  const A = JSON.parse(JSON.parse(serialize(state)).body), B = JSON.parse(JSON.parse(serialize(copy)).body);
  const walk = (x, y, p) => { if (detDiffs.length >= 20) return; if (typeof x !== typeof y || (x === null) !== (y === null) || (typeof x !== 'object' && x !== y)) { detDiffs.push(`${p}: ${JSON.stringify(x)?.slice(0, 80)} | ${JSON.stringify(y)?.slice(0, 80)}`); return; } if (x && typeof x === 'object') for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[key], y[key], p + '.' + key); };
  walk(A, B, ''); fs.writeFileSync(`${outDir}/${runName}.determinism.txt`, detDiffs.join('\n') + '\n'); fs.writeFileSync(`${outDir}/${runName}.end-save.json`, text);
}

if (J) { finishJournal(state, J, { deterministic: determinism, detDiffs, saveKB: Math.round(text.length / 1024) }); console.log(`journal report: ${J.dir}/report.md`); }
const alive = state.kingdoms.filter((k) => k.alive);
const counts = (type) => state.stats.counts?.[type] || 0; // 1.4.2: cumulative counters, not the pruned chronicle
const summary = {
  seed, years, numAI, size, mode, difficulty, preset, continents, resumedChunks: !!resumed, generationMs: Math.round(resumed?.genMs ?? genMs), avgMsPerDay: Math.round(tickMs / (years * DAYS_PER_YEAR) * 100) / 100, maxMsPerDay: Math.round(maxTick),
  saveSizeKB: Math.round(text.length / 1024), saveLoadDeterministic: determinism, determinismDiffs: detDiffs, armyCapOverChecks: capOver, invariantViolations: violations.length, violations,
  realmsStart: state.settings.numAI + 1, realmsCreated: state.kingdoms.length, realmsAlive: alive.length,
  events: { wars: state.wars.length, peaces: counts('peace'), battles: counts('battle'), rebellions: counts('rebellion'), successions: counts('succession'), deaths: counts('death'), marriages: counts('marriage'), treaties: counts('treaty'), federations: counts('federation'), coalitions: counts('coalition'), conquests: counts('conquest'), annexations: counts('annexation'), colonies: counts('colony'), governments: counts('government'), victories: counts('victory'), fallen: counts('fall') + counts('eliminated'),
    greatPowerActs: counts('great_power'), intrigue: counts('intrigue'), privateWars: counts('private_war'), tribes: counts('tribe'),
    warsByCb: state.wars.reduce((m, w) => { const t = w.cb?.type || w.goal; m[t] = (m[t] || 0) + 1; return m; }, {}) },
  historyTypes: { ...(state.stats.counts || {}) }, countsPartial: !!state.stats.countsPartial,
  aiUsage: Object.fromEntries(Object.entries(AI_USAGE_KEYS).map(([g, keys]) => [g, Object.fromEntries(keys.map((x) => [x, state.stats.aiUse?.[x] || { n: 0, by: {} }]))])),
  aiUsageAll: state.stats.aiUse || {},
    // 1.4.6 Reckoner: war aims met / failed, plans given up, wars the guard held back or (never) let through
  aiGoals: (() => { const t = { done: 0, failed: 0, dropped: 0, guardHeld: 0, guardBreachDeclared: 0 }; for (const k of state.kingdoms) { const st = k.mind?.stats; if (!st) continue; t.done += st.aimsMet || 0; t.failed += st.aimsFailed || 0; t.dropped += st.plansDropped || 0; t.guardHeld += st.guardHeld || 0; t.guardBreachDeclared += st.guardBreachDeclared || 0; } return { ...t, completion: Math.round(t.done / Math.max(1, t.done + t.failed) * 1000) / 10 }; })(),
  aiWars: (() => { const ai = state.wars.filter((w) => !['civil_war', 'independence', 'private'].includes(w.goal) && state.kingdoms[w.attLeader] && !state.kingdoms[w.attLeader].isPlayer); return { declared: ai.length, withAim: ai.filter((w) => w.aiGoal && Object.keys(w.aiGoal).length).length, aims: ai.reduce((m, w) => { const g = w.aiGoal?.[w.attLeader] || 'none'; m[g] = (m[g] || 0) + 1; return m; }, {}) }; })(),
  ticksOver40ms: slowTicks, worstTicks: worstTicks.sort((x, y) => y.ms - x.ms).slice(0, 10),
  profileMs: PROFILE.enabled ? Object.fromEntries(Object.entries(PROFILE.t).map(([x, v]) => [x, Math.round(v)])) : null,
  top5: alive.slice().sort((a, b) => b.provinces.length - a.provinces.length).slice(0, 5).map((k) => ({ name: k.name, personality: k.personality, provinces: k.provinces.length, gold: Math.round(k.res.gold), gov: k.government })),
  byPersonality: Object.fromEntries(['conqueror', 'merchant', 'diplomat', 'defender', 'manipulator', 'expansionist'].map((p) => { const ks = state.kingdoms.filter((k) => k.personality === p && k.id < state.settings.numAI + 1); return [p, { start: ks.length, alive: ks.filter((k) => k.alive).length, avgProv: Math.round(ks.filter((k) => k.alive).reduce((s2, k) => s2 + k.provinces.length, 0) / Math.max(1, ks.filter((k) => k.alive).length) * 10) / 10 }]; })),
  player: state.playerId != null ? { alive: state.kingdoms[0].alive, provinces: state.kingdoms[0].provinces.length } : null,
  yearly,
};
const file = `${outDir}/${runName}.json`;
if (fs.existsSync(ckptFile)) fs.unlinkSync(ckptFile);
fs.writeFileSync(file, JSON.stringify(summary, null, 1));
fs.writeFileSync(`${outDir}/${runName}.snapshots.json`, JSON.stringify({ snapshots: snaps, violations }));
fs.writeFileSync(`${outDir}/${runName}.digest.md`, digest(snaps, violations.map((m) => { const x = /^day (\d+): ([^:]+): (.*)$/.exec(m); return x ? { day: +x[1], check: x[2], msg: x[3] } : { day: 0, check: 'other', msg: m }; }), { title: `${runName} digest`, notes: [`Single seed "${seed}", ${size}, ${preset}, ${numAI} AI, ${years} years.`, `Invariant violations: ${violations.length}; armies over cap: ${capOver}; save/load identical: ${determinism}.`] }));
// 1.4.2: AI usage table (mechanics the AI never used show 0)
{
  const P = ['conqueror', 'expansionist', 'manipulator', 'merchant', 'diplomat', 'defender'];
  const all = state.stats.aiUse || {};
  const listed = new Set(Object.values(AI_USAGE_KEYS).flat());
  const rows = [];
  for (const [g, keys] of Object.entries(AI_USAGE_KEYS)) for (const x of keys) rows.push([g, x, all[x]]);
  for (const x of Object.keys(all).sort()) if (!listed.has(x)) rows.push(['detail', x, all[x]]);
  const md = [`# AI usage: ${runName}`, '', `Counts over ${years} years, AI-controlled realms only. 0 = the AI never used it.`, '',
    `| Group | Mechanic | Total | ${P.join(' | ')} |`, `|---|---|---|${P.map(() => '---').join('|')}|`,
    ...rows.map(([g, x, r]) => `| ${g} | ${x} | ${r?.n || 0} | ${P.map((p) => r?.by?.[p] || 0).join(' | ')} |`)].join('\n');
  fs.writeFileSync(`${outDir}/${runName}.ai-usage.md`, md + '\n');
}
console.log(JSON.stringify({ ...summary, yearly: undefined, violations: violations.slice(0, 10) }, null, 1));
console.log('written', file);
process.exit(violations.length || !determinism ? 1 : 0);
