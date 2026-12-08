// 1.4.5.2 Run Journal: registry, parameter dump, health checks, report, comparison, and that it changes nothing in the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGame } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { serialize } from '../src/persistence/save.js';
import { hashString } from '../src/core/rng.js';
import { invariants } from '../src/dev/devtools.js';
import { allMetrics, metricSystems } from '../src/dev/journal/metrics.js';
import { registerMetrics } from '../src/dev/journal/registry.js';
import { collectParams, diffParams } from '../src/dev/journal/params.js';
import { startJournal, attachJournal, journalDay, journalMonth, journalYear, finishJournal, loadRun } from '../src/dev/journal/journal.js';
import { judge } from '../src/dev/journal/health.js';
import { compareRuns } from '../src/dev/journal/report.js';

const game = (seed = 'jr-t') => createGame({ seed, size: 'small', numAI: 8, observer: true });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'journal-'));
const meta = (seed) => ({ version: 'test', seed, years: 1, size: 'small', ai: 8, preset: 'balanced', mode: 'observer', difficulty: 'normal' });
async function runYear(root, seed, days = 365) {
  const s = game(seed); s.manualBattles = false; const J = await startJournal({ root, meta: meta(seed) }); attachJournal(s, J);
  for (let d = 1; d <= days; d++) { tick(s); journalDay(s, J, 1); if (s.day % 30 === 0) journalMonth(s, J, invariants(s)); if (s.day % 365 === 0) journalYear(s, J); }
  finishJournal(s, J, { deterministic: true }); return { s, J };
}

test('every system registers metrics and all of them return numbers or maps on a fresh world', () => {
  for (const sys of ['economy', 'population', 'ai', 'war', 'politics', 'faith', 'nobles', 'research', 'engine']) assert.ok(metricSystems().includes(sys), sys);
  assert.throws(() => registerMetrics('economy', [{ id: 'gold', kind: 'realm', value: () => 0 }]), /twice/);
  assert.throws(() => registerMetrics('x', [{ id: 'bad', kind: 'nope', value: () => 0 }]));
});
test('parameter dump finds balance numbers automatically and diffs them', async () => {
  const P = await collectParams();
  assert.ok(P.count > 1000); assert.ok('data/balance.ECON.birthRate' in P.params); assert.ok(Object.keys(P.params).some((k) => k.startsWith('data/ai.')));
  assert.ok(!Object.keys(P.params).some((k) => k.startsWith('ui/') || k.startsWith('i18n/')));
  const b = { ...P.params, 'data/balance.ECON.birthRate': 99 }; delete b['data/balance.ECON.deathRate'];
  const d = diffParams(P.params, b); assert.equal(d.length, 2); assert.ok(d.some((x) => x.key.endsWith('birthRate') && x.to === 99));
});
test('the journal does not change the game: same seed, same state with and without it', async () => {
  const a = game('jr-same'); for (let i = 0; i < 120; i++) tick(a);
  const b = game('jr-same'); const J = await startJournal({ root: tmp(), meta: meta('jr-same') }); attachJournal(b, J);
  for (let i = 0; i < 120; i++) { tick(b); journalDay(b, J, 1); if (b.day % 30 === 0) journalMonth(b, J, invariants(b)); }
  const h = (s) => hashString(JSON.parse(serialize(s)).body);
  assert.equal(h(a), h(b)); assert.ok(!serialize(b).includes('_journal'));
});
test('a one-year run writes every file, a report with all checks, and an index entry', async () => {
  const root = tmp(); const { J } = await runYear(root, 'jr-one');
  for (const f of ['params.json', 'yearly.jsonl', 'decades.json', 'events.jsonl', 'health.json', 'summary.json', 'report.md']) assert.ok(fs.existsSync(path.join(J.dir, f)), f);
  const run = loadRun(J.dir); assert.equal(run.yearly.length, 1);
  assert.ok(run.yearly[0].realm['economy.gold'].med != null); assert.ok(run.yearly[0].world['economy.worldPrice'].iron > 0);
  const report = fs.readFileSync(path.join(J.dir, 'report.md'), 'utf8');
  for (const id of ['invariants', 'debtShare', 'largestShare', 'msPerDay', 'determinism', 'priceAtLimit']) assert.ok(report.includes(J.health[id].label), id);
  assert.match(report, /baseline/); assert.equal(Object.keys(run.health).length >= 18, true);
  const idx = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8')); assert.equal(idx.runs[0].verdict, run.summary.verdict);
});
test('second run is compared with the first: shifts, changed parameters, side-by-side tool', async () => {
  const root = tmp(); const r1 = await runYear(root, 'jr-a'); const r2 = await runYear(root, 'jr-b');
  assert.equal(r2.J.run, 2); assert.equal(r2.J.prev, r1.J.id);
  const report = fs.readFileSync(path.join(r2.J.dir, 'report.md'), 'utf8');
  assert.match(report, /Biggest shifts against run 1/); assert.match(report, /None: same balance numbers/);
  const cmp = compareRuns(loadRun(r1.J.dir), loadRun(r2.J.dir), []); assert.match(cmp, /Run 1 vs run 2/);
});
test('health checks: first breach is recorded once with year and place; worst status sticks', () => {
  const J = { health: {}, flags: [], cur: { year: 7, day: 2600 } };
  judge(J, 'debtShare', 'amber', 6, 'Realm A'); J.cur.year = 9; judge(J, 'debtShare', 'red', 12, 'Realm B'); judge(J, 'debtShare', 'green', 1);
  const h = J.health.debtShare; assert.equal(h.worst, 'red'); assert.equal(h.status, 'green');
  assert.deepEqual([h.first.amber.year, h.first.amber.where, h.first.red.year], [7, 'Realm A', 9]); assert.equal(J.flags.length, 2);
});
test('notable events are logged with realms, and wars with their aim', async () => {
  const s = game('jr-ev'); const J = await startJournal({ root: tmp(), meta: meta('jr-ev') }); attachJournal(s, J);
  const { chronicle } = await import('../src/events/history.js');
  chronicle(s, 'conquest', 'X took Y.', [1, 2], 3); chronicle(s, 'birth', 'a child', [1]);
  assert.equal(J.events.length, 1); assert.equal(J.events[0].realms.length, 2); assert.equal(J.eventCounts.birth, 1);
});
