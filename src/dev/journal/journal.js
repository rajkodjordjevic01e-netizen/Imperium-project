// 1.4.5.2 Run Journal: long headless runs record themselves (design: docs/RUN_JOURNAL.md).
// Tiers: parameters at the start, a yearly row of every registered metric (realm metrics as min / median / max),
// a full per-realm table every 10 years, notable events with their reasons, and green / amber / red health checks.
// At the end: a one-page report compared against the previous run, and an index entry so any two runs can be compared.
// The journal object is plain JSON (it rides along in simulate.js checkpoints); it is never part of a save.
import fs from 'node:fs';
import path from 'node:path';
import { allMetrics } from './metrics.js';
import { collectParams, diffParams } from './params.js';
import { monthlyChecks, yearlyChecks, endChecks } from './health.js';
import { NOTABLE_EVENTS, TARGETS_STATUS } from '../../data/journal-targets.js';
import { DAYS_PER_YEAR } from '../../core/util.js';
import { buildReport } from './report.js';

const MAX_EVENTS = 30000;
const r2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : v);
const median = (xs) => { const a = xs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
const NOTABLE = new Set(NOTABLE_EVENTS);
const pad = (n) => String(n).padStart(3, '0');
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

/** Context shared by metrics and checks for one sample. */
export function context(state, extra = {}) {
  const alive = state.kingdoms.filter((k) => k.alive);
  const owned = state.provinces.filter((p) => p.owner != null);
  let byOwner = null;
  const armiesOf = (id) => { if (!byOwner) { byOwner = new Map(); for (const a of Object.values(state.armies)) { if (!byOwner.has(a.owner)) byOwner.set(a.owner, []); byOwner.get(a.owner).push(a); } } return byOwner.get(id) || []; };
  return { alive, owned, median, armiesOf, ...extra };
}

/** Start a journal for a new run: picks the next run number, writes the parameter dump. */
export async function startJournal({ root, meta }) {
  fs.mkdirSync(root, { recursive: true });
  const index = readJSON(path.join(root, 'index.json'), { runs: [] });
  const run = (index.runs.reduce((m, r) => Math.max(m, r.run), 0) || 0) + 1;
  const id = `run-${pad(run)}_${meta.version}_${meta.seed}_${meta.years}y`;
  const dir = path.join(root, id); fs.mkdirSync(dir, { recursive: true });
  const P = await collectParams();
  fs.writeFileSync(path.join(dir, 'params.json'), JSON.stringify({ meta, hash: P.hash, count: P.count, modules: P.modules, params: P.params }, null, 0));
  // the run compared against: the latest finished run on the same world settings, else the latest finished run
  const done = index.runs.filter((r) => r.finished);
  const same = done.filter((r) => r.size === meta.size && r.ai === meta.ai && r.preset === meta.preset);
  const prev = (same.length ? same : done).slice(-1)[0] || null;
  index.runs.push({ run, id, version: meta.version, seed: meta.seed, years: meta.years, size: meta.size, ai: meta.ai, preset: meta.preset, mode: meta.mode, label: meta.label || '', paramsHash: P.hash, started: new Date().toISOString(), finished: null, verdict: null });
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index, null, 1));
  return { v: 1, run, id, root, dir, meta, paramsHash: P.hash, paramCount: P.count, prev: prev ? prev.id : null,
    cur: { year: 0, day: 0, slowDay: 0 }, yearly: [], decades: [], events: [], eventCounts: {}, eventsDropped: 0, health: {}, flags: [],
    tally: { invariants: 0, invSamples: [], armyOverCap: 0, landless: 0, noAim: 0, noAimWars: [] }, seenWars: {}, lastGoal: {}, streaks: {}, firstGunpowder: null, quiet: 0,
    clock: { yearMs: 0, yearDays: 0, yearMax: 0, yearMaxDay: 0, totalMs: 0, days: 0 }, startedAt: Date.now() };
}

/** Hook the journal into the chronicle (call again after a resume: the hook itself is never saved). */
export function attachJournal(state, J) {
  state._journal = {
    event(s, e) {
      J.eventCounts[e.type] = (J.eventCounts[e.type] || 0) + 1;
      if (!NOTABLE.has(e.type)) return;
      if (J.events.length >= MAX_EVENTS) { J.eventsDropped++; return; }
      const row = { y: Math.floor(s.day / DAYS_PER_YEAR), d: s.day, type: e.type, text: e.text, realms: (e.k || []).map((id) => s.kingdoms[id]?.name).filter(Boolean) };
      if (e.type === 'war') { const w = s.wars[s.wars.length - 1]; if (w && w.start === s.day) { row.goal = w.goal; row.cb = w.cb?.type || null; row.aim = w.aiGoal?.[w.attLeader] || null; } }
      J.events.push(row);
    },
  };
}

/** Call after every tick with the tick's duration in ms. */
export function journalDay(state, J, ms) {
  const c = J.clock; c.yearMs += ms; c.yearDays++; c.totalMs += ms; c.days++;
  if (ms > c.yearMax) { c.yearMax = ms; c.yearMaxDay = state.day; }
  J.cur.day = state.day; J.cur.year = Math.floor(state.day / DAYS_PER_YEAR);
}
/** Monthly: health checks. inv = invariants(state) found this month. */
export function journalMonth(state, J, inv = []) {
  // land that changed hands this month (any way: peace terms, conquest, rebellion, inheritance, sale), counted by the journal itself
  const prev = J.owners || (J.owners = state.provinces.map((p) => p.owner));
  let n = 0; for (const p of state.provinces) { if (prev[p.id] !== p.owner) { n++; prev[p.id] = p.owner; } }
  J.tally.landChanges = (J.tally.landChanges || 0) + n;
  monthlyChecks(state, J, context(state), inv);
}

/** Yearly: one row of every metric, the decadal per-realm table, yearly checks. */
export function journalYear(state, J) {
  const c = context(state, { landChanges: J.tally.landChanges || 0, yearMsPerDay: J.clock.yearMs / Math.max(1, J.clock.yearDays), yearMaxMs: J.clock.yearMax });
  J.cur.slowDay = J.clock.yearMaxDay;
  const row = { year: J.cur.year, day: state.day, world: {}, realm: {} };
  const realmMetrics = []; const decade = J.cur.year % 10 === 0;
  for (const m of allMetrics()) {
    try {
      if (m.kind === 'world') { const v = m.value(state, c); row.world[m.key] = v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r2(x)])) : r2(v); }
      else {
        const vals = c.alive.map((k) => m.value(state, k, c)); realmMetrics.push([m.key, vals]);
        const ok = vals.filter((x) => Number.isFinite(x));
        row.realm[m.key] = ok.length ? { min: r2(Math.min(...ok)), med: r2(median(ok)), max: r2(Math.max(...ok)) } : null;
      }
    } catch (err) { row.world[m.key] = null; (J.metricErrors || (J.metricErrors = {}))[m.key] = String(err.message || err).slice(0, 160); }
  }
  J.yearly.push(row);
  if (decade) J.decades.push({ year: J.cur.year, realms: c.alive.map((k, i) => ({ id: k.id, name: k.name, pers: k.personality, gov: k.government, ...Object.fromEntries(realmMetrics.map(([key, vals]) => [key.split('.')[1], r2(vals[i])])) })) });
  yearlyChecks(state, J, c, row);
  J.clock.yearMs = 0; J.clock.yearDays = 0; J.clock.yearMax = 0;
  return row;
}

/** Write the journal's files so far (also called at checkpoints, so a stopped run leaves its data). */
export function flushJournal(J) {
  const w = (f, x) => fs.writeFileSync(path.join(J.dir, f), x);
  w('yearly.jsonl', J.yearly.map((r) => JSON.stringify(r)).join('\n') + '\n');
  w('decades.json', JSON.stringify(J.decades));
  w('events.jsonl', J.events.map((e) => JSON.stringify(e)).join('\n') + '\n');
  w('health.json', JSON.stringify({ targetsStatus: TARGETS_STATUS, health: J.health, flags: J.flags, tally: J.tally, metricErrors: J.metricErrors || {} }, null, 1));
}

/** End of run: end checks, summary, one-page report, index update. Returns the report text. */
export function finishJournal(state, J, { deterministic, detDiffs = [], saveKB = null, extra = {} } = {}) {
  const avgMsPerDay = J.clock.totalMs / Math.max(1, J.clock.days);
  endChecks(J, { avgMsPerDay: r2(avgMsPerDay), deterministic, detDiffs });
  const red = Object.entries(J.health).filter(([, h]) => h.worst === 'red').map(([k]) => k);
  const amber = Object.entries(J.health).filter(([, h]) => h.worst === 'amber').map(([k]) => k);
  const verdict = red.length ? 'FAIL' : amber.length ? 'WATCH' : 'PASS';
  const summary = { run: J.run, id: J.id, meta: J.meta, paramsHash: J.paramsHash, verdict, red, amber, avgMsPerDay: r2(avgMsPerDay), saveKB, deterministic,
    wallMinutes: r2((Date.now() - J.startedAt) / 60000), eventCounts: J.eventCounts, eventsKept: J.events.length, eventsDropped: J.eventsDropped, finalYear: J.cur.year, extra };
  flushJournal(J);
  fs.writeFileSync(path.join(J.dir, 'summary.json'), JSON.stringify(summary, null, 1));
  const prevDir = J.prev ? path.join(J.root, J.prev) : null;
  const prev = prevDir && fs.existsSync(path.join(prevDir, 'summary.json')) ? loadRun(prevDir) : null;
  const params = readJSON(path.join(J.dir, 'params.json'), {}).params || {};
  const report = buildReport({ cur: { summary, yearly: J.yearly, health: J.health, flags: J.flags, events: J.events, tally: J.tally, metricErrors: J.metricErrors || {} }, prev, paramDiff: prev ? diffParams(prev.params, params) : null, targetsStatus: TARGETS_STATUS });
  fs.writeFileSync(path.join(J.dir, 'report.md'), report);
  const index = readJSON(path.join(J.root, 'index.json'), { runs: [] });
  const entry = index.runs.find((r) => r.id === J.id); if (entry) { entry.finished = new Date().toISOString(); entry.verdict = verdict; entry.red = red.length; entry.amber = amber.length; }
  fs.writeFileSync(path.join(J.root, 'index.json'), JSON.stringify(index, null, 1));
  return report;
}

/** Load a finished run's files (for comparisons). */
export function loadRun(dir) {
  const yearly = fs.readFileSync(path.join(dir, 'yearly.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const h = readJSON(path.join(dir, 'health.json'), {});
  return { summary: readJSON(path.join(dir, 'summary.json'), {}), yearly, health: h.health || {}, flags: h.flags || [], params: readJSON(path.join(dir, 'params.json'), {}).params || {} };
}
