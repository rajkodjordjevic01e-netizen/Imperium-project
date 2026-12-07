import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { canHold, findHeir, availableForPost } from '../src/dynasty/characters.js';
import { relationTo, kinLabel, setRival, rivalOf } from '../src/dynasty/kin.js';
import { assignGeneral } from '../src/military/armies.js';

const game = (o = {}) => createGame({ seed: 'ch142', numAI: 6, size: 'small', preset: 'balanced', observer: true, ...o });

test('gender law: male-only cultures bar women; fallback cultures allow them only without a man', () => {
  const s = game(); const w = { gender: 'f', culture: 'aurelian' };
  assert.equal(canHold(s, w, 'ruler', { culture: 'aurelian' }), false);
  assert.equal(canHold(s, w, 'ruler', { culture: 'dunvaric' }, true), false);
  assert.equal(canHold(s, w, 'ruler', { culture: 'dunvaric' }, false), true);
  assert.equal(canHold(s, w, 'command', { culture: 'dunvaric' }), false);
  assert.equal(canHold(s, w, 'command', { culture: 'tarkhai' }), true);
});
test('gender law: heirs skip women where barred; no woman is offered a command', () => {
  const s = game(); const k = s.kingdoms[1]; k.culture = 'aurelian';
  const r = s.chars[k.rulerId];
  for (const id of r.children) s.chars[id].gender = 'f';
  const { heir } = findHeir(s, k); assert.ok(!heir || heir.gender !== 'f');
  for (const c of availableForPost(s, k, 'command')) assert.notEqual(c.gender, 'f');
  const a = Object.values(s.armies).find((x) => x.owner === k.id);
  const woman = Object.values(s.chars).find((c) => c.alive && c.kingdomId === k.id && c.gender === 'f' && !c.post);
  if (a && woman) assert.equal(assignGeneral(s, a, woman.id).ok, false);
});
test('persistence: nobody is created from nothing after world creation', () => {
  const s = game({ seed: 'persist' });
  for (let d = 0; d < 365 * 4; d++) tick(s);
  assert.equal(s.stats.counts.char_from_nothing || 0, 0);
  assert.ok((s.stats.counts.char_born || 0) > 0);
  for (const k of s.kingdoms.filter((x) => x.alive)) assert.ok(s.chars[k.rulerId]?.alive, `${k.name} has a living ruler`);
});
test('kinship labels and the Rival bond', () => {
  const s = game(); const k = s.kingdoms[1]; const r = s.chars[k.rulerId];
  const kid = s.chars[r.children[0]];
  if (kid) { assert.equal(relationTo(s, r, kid), kid.gender === 'f' ? 'daughter' : 'son'); assert.match(kinLabel(s, k, kid), /^your (son|daughter)$/); }
  const other = Object.values(s.chars).find((c) => c.alive && c.kingdomId === k.id && c.id !== r.id);
  setRival(s, other, r, 'test'); assert.equal(rivalOf(s, other).id, r.id);
  r.alive = false; assert.equal(rivalOf(s, other), null);
});
