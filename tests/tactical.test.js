import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, startBattle, step, runToEnd, toResult, AMMO, CAMP } from '../src/battle/tactical.js';
import { takePrisoners, resolvePrisoners } from '../src/military/prisoners.js';
import { smallGame } from './helpers.js';
import { Rng } from '../src/core/rng.js';

const prov = { id: 1, terrain: 'plains', climate: 'temperate', cells: 44 };
const side = (units, extra = {}) => ({ units, mods: {}, morale: 100, ...extra });

test('a tactical battle runs to the end and converts to the campaign result shape', () => {
  const b = createBattle(side({ spearman: 900, archer: 300 }), side({ spearman: 600 }), { province: prov, seed: 't1', weather: 'clear' });
  runToEnd(b);
  assert.ok(b.over && (b.winner === 0 || b.winner === 1));
  const r = toResult(b);
  assert.ok(['attacker', 'defender'].includes(r.winner));
  assert.ok(r.attacker.strength > 0 && r.defender.strength > 0);
  for (const s of [r.attacker, r.defender]) for (const t in s.start) assert.equal(s.losses[t] + s.survivors[t], s.start[t]);
});

test('blocks engaged from three sides are surrounded and surrender instead of fleeing', () => {
  const b = createBattle(side({ swordsman: 450 }), side({ spearman: 150 }), { province: prov, seed: 't2', weather: 'clear' });
  startBattle(b);
  const [v] = b.blocks.filter((x) => x.side === 1 && !x.general);
  const att = b.blocks.filter((x) => x.side === 0 && !x.general);
  v.x = 600; v.y = 400; v.face = -Math.PI / 2;
  const off = v.r + att[0].r;
  [[0, -off], [-off, 0], [off, 0]].forEach(([dx, dy], i) => { att[i].x = v.x + dx; att[i].y = v.y + dy; att[i].order = null; att[i].path = null; });
  b.aiTimer = [99, 99];
  step(b, 0.05);
  assert.equal(v.surround, 3);
  v.morale = 1;
  step(b, 0.05);
  assert.ok(v.surrendered && v.men === 0, 'the trapped block laid down its arms');
  assert.ok(b.surrendered[1] > 0);
});

test('missile troops refill ammunition in their own camp; rain silences handguns', () => {
  const b = createBattle(side({ archer: 150 }), side({ spearman: 150 }), { province: prov, seed: 't3', weather: 'rain' });
  startBattle(b);
  const a = b.blocks.find((x) => x.type === 'archer');
  a.ammo = 2; a.x = b.camps[0].x; a.y = b.camps[0].y; a.order = null; a.path = null;
  for (const x of b.blocks) if (x.side === 1) { x.x = 600; x.y = 60; }
  b.aiTimer = [999, 999];
  for (let i = 0; i < Math.ceil((CAMP.refill * 3 + 0.5) / 0.1); i++) step(b, 0.1);
  assert.ok(a.ammo >= 4 && a.ammo <= AMMO.archer, `ammo ${a.ammo}`);
  const g = createBattle(side({ handgunner: 150 }), side({ spearman: 150 }), { province: prov, seed: 't4', weather: 'rain' });
  startBattle(g);
  const hg = g.blocks.find((x) => x.type === 'handgunner'); const foe = g.blocks.find((x) => x.side === 1 && !x.general);
  foe.x = hg.x; foe.y = hg.y - 80; g.aiTimer = [999, 999];
  for (let i = 0; i < 40; i++) step(g, 0.1);
  assert.equal(hg.ammo, AMMO.handgunner, 'no shots fired in the rain');
});

test('prisoners are taken after a battle between kingdoms and the victor can recruit them', () => {
  const s = smallGame(); const [A, B] = s.kingdoms; const rng = new Rng(5);
  const res = { winner: 'attacker', attacker: { losses: { spearman: 100 }, survivors: { spearman: 900, light_cavalry: 400 } }, defender: { losses: { spearman: 1000, knight: 50 }, survivors: {} } };
  const pr = takePrisoners(s, res, [{ general: null }], [{ general: null }], A.id, B.id, rng);
  assert.ok(pr && pr.total >= 100 && pr.total <= 1050 * 0.31, `prisoners ${pr?.total}`);
  const cap = s.provinces[A.capital]; const before = cap.garrison.spearman || 0;
  resolvePrisoners(s, pr, { soldiers: 'recruit' }, rng);
  assert.ok((cap.garrison.spearman || 0) > before, 'recruits joined');
  assert.ok(!(cap.garrison.knight > 0), 'nobles refuse to serve');
  assert.ok(s.prisonerReturns.length === 1);
});
