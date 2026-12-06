import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateGeography } from '../src/world/generator.js';
import { createGame } from '../src/sim/newgame.js';

test('world generation is deterministic for a seed', () => {
  const a = generateGeography('det-seed', 'small', 'balanced'), b = generateGeography('det-seed', 'small', 'balanced');
  assert.deepEqual(a.map.owner, b.map.owner);
  assert.equal(a.provinces.length, b.provinces.length);
  const c = generateGeography('other-seed', 'small', 'balanced');
  assert.notDeepEqual(a.map.owner, c.map.owner);
});
test('every province is reachable through the adjacency graph', () => {
  for (const preset of ['balanced', 'fragmented', 'rich', 'militarized', 'random']) {
    const { provinces } = generateGeography('reach-' + preset, 'small', preset);
    const seen = new Set([0]); const st = [0];
    while (st.length) { const c = st.pop(); for (const n of provinces[c].neighbors) if (!seen.has(n.id)) { seen.add(n.id); st.push(n.id); } }
    assert.equal(seen.size, provinces.length, preset);
  }
});
test('campaign creates the requested number of kingdoms with capitals, rulers and armies', () => {
  const s = createGame({ seed: 'k-test', size: 'medium', numAI: 40 });
  assert.equal(s.kingdoms.length, 41);
  for (const k of s.kingdoms) {
    assert.ok(k.provinces.includes(k.capital));
    assert.ok(s.chars[k.rulerId]?.alive);
    assert.ok(Object.values(s.armies).some((a) => a.owner === k.id));
  }
  assert.ok(s.provinces.some((p) => p.type === 'independent'));
  assert.ok(s.provinces.some((p) => p.type === 'barbarian'));
  assert.ok(s.provinces.some((p) => p.special));
});
test('geography has mechanical consequences (terrain modifies output and movement)', async () => {
  const { TERRAIN } = await import('../src/data/terrain.js');
  assert.ok(TERRAIN.mountains.move > TERRAIN.plains.move);
  assert.ok(TERRAIN.mountains.defense > TERRAIN.plains.defense);
  assert.ok(TERRAIN.fertile.food > TERRAIN.mountains.food);
  const { provinces } = generateGeography('rivers', 'medium', 'balanced');
  assert.ok(provinces.some((p) => p.neighbors.some((n) => n.river)), 'river crossings exist');
  const crossing = provinces.flatMap((p) => p.neighbors).find((n) => n.river);
  assert.ok(crossing.cost > crossing.dist, 'river crossing costs more than distance');
});
test('continents option separates landmasses, adds islands, and spreads kingdoms', async () => {
  const { createGame } = await import('../src/sim/newgame.js');
  for (const c of [2, 3, 5]) {
    const g = generateGeography('cont-test-' + c, 'medium', 'balanced', { continents: c });
    const sizes = new Map(); for (const p of g.provinces) sizes.set(p.landmass, (sizes.get(p.landmass) || 0) + 1);
    const big = [...sizes.values()].filter((n) => n >= 25).length;
    assert.ok(big >= c, `${c} continents requested, ${big} large landmasses`);
    const s = createGame({ seed: 'cont-test-' + c, size: 'medium', numAI: 20, continents: c });
    const capsOn = new Set(s.kingdoms.map((k) => s.provinces[k.capital].landmass));
    assert.ok(capsOn.size >= c, 'every continent has kingdoms');
    assert.ok(s.kingdoms.every((k) => !s.provinces[k.capital].island), 'no capital on a small island');
  }
  const islands = generateGeography('isl', 'large', 'balanced', { continents: 1 }).provinces.filter((p) => p.island);
  assert.ok(islands.length >= 1);
});
