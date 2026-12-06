// Patch 1.1 rule: saves made by v1.0.x must keep loading and keep running.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deserialize, serialize, validate } from '../src/persistence/save.js';
import { SAVE_VERSION } from '../src/sim/newgame.js';
import { runDays } from '../src/sim/engine.js';

test('a real v1.0.1 save loads, migrates and keeps simulating', () => {
  const text = readFileSync(new URL('./fixtures/v1-save.json', import.meta.url), 'utf8');
  assert.equal(JSON.parse(text).version, 1);
  const s = deserialize(text);
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(s.kingdoms.every((k) => k.flag && k.flag.colors.length === 2));
  assert.ok(s.provinces.every((p) => Number.isInteger(p.landmass)), "v1 provinces get landmass ids");
  runDays(s, 400);
  validate(s);
  const again = deserialize(serialize(s));
  assert.equal(again.day, s.day);
});
