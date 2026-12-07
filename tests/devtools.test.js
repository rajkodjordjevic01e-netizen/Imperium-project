// Developer mode (1.2): read-only analysis helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim/newgame.js';
import { explainKingdom, explainProvince, modTrace, snapshot, diffSnapshots, invariants, digest, outliers, enableDevLog } from '../src/dev/devtools.js';
import { computeMods } from '../src/core/modifiers.js';
import { tick } from '../src/sim/engine.js';
import { serialize } from '../src/persistence/save.js';

const game = () => createGame({ seed: 'dev-t', size: 'small', numAI: 8, observer: true });
test('a fresh world has no invariant violations; injected faults are reported with context', () => {
  const s = game(); assert.deepEqual(invariants(s), []);
  const k = s.kingdoms[1]; const p = s.provinces[k.capital];
  p.buildings.farm = 12; k.res.iron = NaN; p.pop = -5;
  const checks = invariants(s).map((x) => x.check);
  for (const c of ['level-cap', 'finite-resources', 'pop-finite']) assert.ok(checks.includes(c), c);
  assert.equal(invariants(s).find((x) => x.check === 'level-cap').ctx.pid, p.id);
});
test('modifier trace adds up to the real modifiers', () => {
  const s = game(); const k = s.kingdoms[2]; const m = computeMods(s, k); const t = modTrace(s, k);
  for (const key in t) if (key !== 'adminCapTotal' && !['adminCap', 'morale'].includes(key)) assert.ok(Math.abs(t[key].from.reduce((a, x) => a + x[1], 0) - m[key]) < 0.02, key);
  assert.equal(t.adminCapTotal.total, m.adminCapTotal);
});
test('explain, snapshot, diff and digest produce plain JSON / markdown', () => {
  const s = game(); const k = s.kingdoms[1];
  const ek = explainKingdom(s, k); assert.equal(ek.name, k.name); assert.ok(ek.stability.causes.length > 0); JSON.stringify(ek);
  const ep = explainProvince(s, s.provinces[k.capital]); assert.ok(ep.economy.jobs > 0); assert.ok(ep.buildings.farm.effectLevels >= ep.buildings.farm.level);
  const a = snapshot(s); const b = JSON.parse(JSON.stringify(a)); b.realms[0].gold = a.realms[0].gold * 50 + 1000; b.day += 360; b.year += 1;
  assert.ok(diffSnapshots(a, b).realmMoves.some((x) => x.field === 'gold'));
  assert.ok(outliers([a, b]).some((x) => x.includes('gold')));
  assert.match(digest([a, b], []), /## World by year/);
});
test('developer mode does not change the game and is not saved', () => {
  const s1 = game(), s2 = game(); enableDevLog(s2);
  for (let i = 0; i < 12; i++) { tick(s1); tick(s2); }
  assert.ok(s2._dev.log.length > 0);
  const body = (s) => JSON.parse(serialize(s)).body;
  assert.equal(body(s1), body(s2));
});
