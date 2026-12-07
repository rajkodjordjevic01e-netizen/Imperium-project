// Headless long-run simulation harness. Runs whole campaigns without the browser, checks invariants every month,
// verifies save/load determinism, and writes per-year metrics.
// Usage: node tools/simulate.js --years 20 --seed sim-a [--ai 40] [--size medium] [--mode observer|passive|auto] [--difficulty normal]
//        [--preset balanced|rich|militarized|fragmented] [--continents 0-5] [--checkpoint 5] [--out test-output]
// Long runs write a checkpoint every --checkpoint years and resume from it automatically when re-run with the same
// arguments, so a 50-year campaign can be run in chunks under a time limit (add --chunk-years N to stop after N years).
import fs from 'node:fs';
import { createGame } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { hashString } from '../src/core/rng.js';
import { unitCount } from '../src/military/combat.js';
import { armyCaps } from '../src/military/armies.js';
import { RESOURCES, DAYS_PER_YEAR } from '../src/core/util.js';
import { researchRates } from '../src/economy/research.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const years = +arg('years', 5), seed = arg('seed', 'sim'), numAI = +arg('ai', 40), size = arg('size', 'medium'), mode = arg('mode', 'observer'), difficulty = arg('difficulty', 'normal');
const outDir = arg('out', 'test-output');
const preset = arg('preset', 'balanced'), continents = +arg('continents', 0), ckptYears = +arg('checkpoint', 5), chunkYears = +arg('chunk-years', 0);
fs.mkdirSync(outDir, { recursive: true });

const t0 = performance.now();
const runName = `sim-${seed}-${mode}-${years}y`;
const ckptFile = `${outDir}/${runName}.ckpt.json`;
let state, resumed = null;
if (fs.existsSync(ckptFile)) { resumed = JSON.parse(fs.readFileSync(ckptFile, 'utf8')); state = deserialize(resumed.save); console.log(`resumed from day ${state.day}`); }
else { state = createGame({ seed, numAI, size, difficulty, preset, continents, observer: mode === 'observer' }); if (mode === 'auto') state.kingdoms[0].autoManage = true; }
state.manualBattles = false;
const genMs = performance.now() - t0;

const violations = resumed?.violations || [];
let capOver = resumed?.capOver || 0;
const bad = (msg) => { if (violations.length < 50) violations.push(`day ${state.day}: ${msg}`); };
function checkInvariants(s) {
  for (const k of s.kingdoms) {
    for (const r of RESOURCES) if (!Number.isFinite(k.res[r])) bad(`${k.name} ${r} is ${k.res[r]}`);
    if (!k.alive) { if (k.provinces.length) bad(`dead ${k.name} still owns provinces`); continue; }
    if (!k.provinces.length) bad(`living ${k.name} owns nothing`);
    if (!k.provinces.includes(k.capital)) bad(`${k.name} capital not owned`);
    for (const pid of k.provinces) if (s.provinces[pid].owner !== k.id) bad(`${k.name} lists province ${pid} owned by ${s.provinces[pid].owner}`);
    for (const r of ['food', 'wood', 'stone', 'iron']) if (k.res[r] < -1) bad(`${k.name} negative ${r} ${k.res[r]}`);
    if (k.stability < 0 || k.stability > 100) bad(`${k.name} stability ${k.stability}`);
  }
  for (const p of s.provinces) {
    if (!(p.pop >= 0) || !Number.isFinite(p.pop)) bad(`province ${p.name} pop ${p.pop}`);
    if (p.owner !== null && !s.kingdoms[p.owner]?.provinces.includes(p.id)) bad(`province ${p.name} owner ${p.owner} does not list it`);
    for (const t in p.garrison) if (p.garrison[t] < 0) bad(`province ${p.name} negative garrison ${t}`);
    if (p.nobles != null && (!(p.nobles >= 0) || p.nobles > p.pop + 1)) bad(`province ${p.name} nobles ${p.nobles} pop ${p.pop}`);
  }
  for (const id in s.armies) {
    const a = s.armies[id];
    if (!s.provinces[a.loc]) bad(`army ${id} at invalid location`);
    for (const t in a.units) if (!(a.units[t] >= 0)) bad(`army ${id} bad unit count ${t}=${a.units[t]}`);
    if (a.owner >= 0 && !s.kingdoms[a.owner]?.alive) bad(`army ${id} owned by fallen realm`);
    if (a.owner >= 0 && s.kingdoms[a.owner]?.alive) { const cap = armyCaps(s, s.kingdoms[a.owner]); if (unitCount(a.units) > cap.size + 1) capOver++; }
  }
  for (const w of s.wars) if (w.active) for (const kid of [...w.att, ...w.def]) if (!s.kingdoms[kid]?.alive) bad(`war ${w.name} has fallen participant`);
}

const yearly = resumed?.yearly || [];
let tickMs = resumed?.tickMs || 0, maxTick = resumed?.maxTick || 0;
const startDay = state.day;
const median = (xs) => { const a = xs.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
for (let d = state.day + 1; d <= years * DAYS_PER_YEAR; d++) {
  const a = performance.now(); tick(state); const dt = performance.now() - a; tickMs += dt; if (dt > maxTick) maxTick = dt;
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
      totalPop: Math.round(state.provinces.reduce((t, p) => t + (p.owner != null ? p.pop : 0), 0)),
      nobleShare: Math.round(1000 * state.provinces.reduce((t, p) => t + (p.owner != null ? (p.nobles || 0) : 0), 0) / Math.max(1, state.provinces.reduce((t, p) => t + (p.owner != null ? p.pop : 0), 0))) / 10,
      medianHappy: Math.round(median(state.provinces.filter((p) => p.owner != null).map((p) => p.happiness))),
      medianTreasuryMonths: Math.round(median(alive.map((k) => k.res.gold / Math.max(1, (k.stats.prod?.gold || 0) * 30))) * 10) / 10,
      maintenanceShare: Math.round(median(alive.map((k) => ((k.stats.maintenance || 0) + (k.stats.armyUpkeep?.gold || 0)) / Math.max(1, k.stats.prod?.gold || 0))) * 100),
      medianLegit: Math.round(median(alive.map((k) => k.legitimacy))),
      gunpowder: alive.filter((k) => (k.techs?.gunpowder || 0) > 0).length,
      maxMilPtsTotal: Math.round(Math.max(0, ...Object.values(state.stats.milPts || {}))),
      maxMilRate: Math.round(Math.max(...alive.map((k) => researchRates(state, k).military)) * 10) / 10,
      gpProgress: Math.round(Math.max(0, ...alive.map((k) => (k.techs?.gunpowder ? 1 : k.research?.military?.id === 'gunpowder' ? k.research.military.progress / k.research.military.need : 0))) * 1000) / 1000,
      gpReady: alive.filter((k) => ['smithing', 'siege_engineering', 'architecture', 'mining'].every((t) => (k.techs?.[t] || 0) >= 6)).length,
      fleets: Object.keys(state.fleets || {}).length, ships: Object.values(state.fleets || {}).reduce((t, f) => t + Object.values(f.ships || {}).reduce((u, n) => u + n, 0), 0),
      navalBattles: state.stats.navalBattles || 0, seaInvasions: state.stats.seaInvasions || 0,
      armiesOverCap: capOver, msPerDay: Math.round(tickMs / state.day * 100) / 100 };
    yearly.push(row);
    if (ckptYears && row.year % ckptYears === 0 && state.day < years * DAYS_PER_YEAR) {
      fs.writeFileSync(ckptFile, JSON.stringify({ save: serialize(state), yearly, tickMs, maxTick, capOver, violations, genMs }));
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

const alive = state.kingdoms.filter((k) => k.alive);
const counts = (type) => state.history.filter((e) => e.type === type).length;
const summary = {
  seed, years, numAI, size, mode, difficulty, preset, continents, resumedChunks: !!resumed, generationMs: Math.round(resumed?.genMs ?? genMs), avgMsPerDay: Math.round(tickMs / (years * DAYS_PER_YEAR) * 100) / 100, maxMsPerDay: Math.round(maxTick),
  saveSizeKB: Math.round(text.length / 1024), saveLoadDeterministic: determinism, armyCapOverChecks: capOver, invariantViolations: violations.length, violations,
  realmsStart: state.settings.numAI + 1, realmsCreated: state.kingdoms.length, realmsAlive: alive.length,
  events: { wars: state.wars.length, peaces: counts('peace'), battles: counts('battle'), rebellions: counts('rebellion'), successions: counts('succession'), deaths: counts('death'), marriages: counts('marriage'), treaties: counts('treaty'), federations: counts('federation'), coalitions: counts('coalition'), conquests: counts('conquest'), annexations: counts('annexation'), colonies: counts('colony'), governments: counts('government'), victories: counts('victory'), fallen: counts('fall') + counts('eliminated') },
  historyTypes: state.history.reduce((m, e) => { m[e.type] = (m[e.type] || 0) + 1; return m; }, {}),
  top5: alive.slice().sort((a, b) => b.provinces.length - a.provinces.length).slice(0, 5).map((k) => ({ name: k.name, personality: k.personality, provinces: k.provinces.length, gold: Math.round(k.res.gold), gov: k.government })),
  byPersonality: Object.fromEntries(['conqueror', 'merchant', 'diplomat', 'defender', 'manipulator', 'expansionist'].map((p) => { const ks = state.kingdoms.filter((k) => k.personality === p && k.id < state.settings.numAI + 1); return [p, { start: ks.length, alive: ks.filter((k) => k.alive).length, avgProv: Math.round(ks.filter((k) => k.alive).reduce((s2, k) => s2 + k.provinces.length, 0) / Math.max(1, ks.filter((k) => k.alive).length) * 10) / 10 }]; })),
  player: state.playerId != null ? { alive: state.kingdoms[0].alive, provinces: state.kingdoms[0].provinces.length } : null,
  yearly,
};
const file = `${outDir}/${runName}.json`;
if (fs.existsSync(ckptFile)) fs.unlinkSync(ckptFile);
fs.writeFileSync(file, JSON.stringify(summary, null, 1));
console.log(JSON.stringify({ ...summary, yearly: undefined, violations: violations.slice(0, 10) }, null, 1));
console.log('written', file);
process.exit(violations.length || !determinism ? 1 : 0);
