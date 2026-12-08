import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, SAVE_VERSION } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { serialize, deserialize, validate } from '../src/persistence/save.js';

const strip = (s) => { const { diffParams, _cache, _ncache, _chx, _hx, ...r } = s; return JSON.parse(JSON.stringify(r)); };
test('save/load round-trip preserves the full state', () => {
  const s = createGame({ seed: 'save-1', size: 'small', numAI: 12, observer: true });
  for (let i = 0; i < 400; i++) tick(s);
  const t = serialize(s); const l = deserialize(t);
  assert.deepEqual(strip(l), strip(s));
});
test('a loaded campaign continues identically (determinism across save/load)', () => {
  const a = createGame({ seed: 'save-2', size: 'small', numAI: 12, observer: true });
  for (let i = 0; i < 200; i++) tick(a);
  const b = deserialize(serialize(a));
  for (let i = 0; i < 200; i++) { tick(a); tick(b); }
  assert.deepEqual(strip(a), strip(b));
});
test('corrupted saves are rejected; old versions migrate', () => {
  const s = createGame({ seed: 'save-3', size: 'small', numAI: 12 });
  const t = serialize(s);
  const bad = t.replace('"day":0', '"day":5');
  assert.throws(() => deserialize(bad.replace(/"checksum":\d+/, '"checksum":1')), /corrupted/);
  const w = JSON.parse(t); const body = JSON.parse(w.body); body.version = 0; delete body.colonyMissions;
  w.body = JSON.stringify(body); const { hashString } = awaitHash();
  w.checksum = hashString(w.body);
  const m = deserialize(JSON.stringify(w)); assert.equal(m.version, SAVE_VERSION); assert.ok(Array.isArray(m.colonyMissions)); assert.ok(m.kingdoms.every((k) => k.flag));
});
import { hashString } from '../src/core/rng.js';
function awaitHash() { return { hashString }; }
test('validation catches inconsistent ownership', () => {
  const s = createGame({ seed: 'save-4', size: 'small', numAI: 12 });
  s.provinces[s.kingdoms[1].capital].owner = 2;
  assert.throws(() => validate(s), /validation/);
});
