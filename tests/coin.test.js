// 1.4.5.3 "Money from silver": coin is mined or paid in from abroad, circulates, and is never printed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame } from './helpers.js';
import { tick } from '../src/sim/engine.js';
import { recomputeKingdom } from '../src/economy/economy.js';
import { coinWorld, worldCoin, expectedCoin, silverOf, settleCoin, book, collectTaxes, mintSilver, coinFactor, fromPool, moveProvinceCoin } from '../src/economy/coin.js';
import { COIN } from '../src/data/balance.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { SAVE_VERSION } from '../src/sim/newgame.js';
import { hashString } from '../src/core/rng.js';

const run = (s, n) => { for (let i = 0; i < n; i++) tick(s); };

test('coin is conserved: the books match the coin that exists after two years', () => {
  const s = smallGame(); run(s, 730);
  const w = coinWorld(s); assert.ok(w.ready);
  const actual = worldCoin(s), expected = expectedCoin(s);
  assert.ok(Math.abs(actual - expected) / actual < 0.001, `books off: ${actual} vs ${expected}`);
  assert.ok(w.created / actual < 0.05, 'almost no coin appears outside the books');
});

test('taxes come out of the people\'s coin: the crown gains exactly what the people lose', () => {
  const s = smallGame(); run(s, 40);
  const k = s.kingdoms.find((x) => x.alive && x.provinces.length > 1);
  const s2 = recomputeKingdom(s, k);
  const c0 = k.coin, g0 = k.res.gold; let purse0 = 0; for (const pid of k.provinces) purse0 += s.provinces[pid].purse || 0;
  collectTaxes(s, k, s2);
  let purse1 = 0; for (const pid of k.provinces) purse1 += s.provinces[pid].purse || 0;
  assert.ok(k.res.gold > g0, 'the crown collects');
  assert.ok(Math.abs((c0 - k.coin) - (k.res.gold - g0) - (purse1 - purse0)) < 1e-6, 'nothing is printed');
});

test('scarce coin means smaller taxes on the same output (coin factor)', () => {
  const s = smallGame(); run(s, 40);
  const k = s.kingdoms.find((x) => x.alive && x.provinces.length > 1);
  const a = recomputeKingdom(s, k).prod.gold;
  k.coinFactor = coinFactor(k) / 2;
  const b = recomputeKingdom(s, k).prod.gold;
  assert.ok(Math.abs(b / a - 0.5) < 0.01, `half the coin, half the tax (${a} -> ${b})`);
});

test('spending at home pays the people; a treasury that grows on its own takes from them', () => {
  const s = smallGame(); run(s, 40);
  const k = s.kingdoms.find((x) => x.alive);
  settleCoin(s, k);
  const c0 = k.coin; k.res.gold -= 500; settleCoin(s, k);
  assert.ok(Math.abs(k.coin - c0 - 500) < 1e-6, 'builders and soldiers are paid in coin');
  k.res.gold += 200; settleCoin(s, k);
  assert.ok(Math.abs(k.coin - c0 - 300) < 1e-6, 'unbooked income comes out of the people\'s purses');
  const c1 = k.coin; book(s, k, 100); settleCoin(s, k); assert.equal(k.coin, c1, 'booked flows are not counted twice');
});

test('silver deposits are fixed by the world seed, favour mountains, and mines turn miners into coin', () => {
  const s = smallGame();
  const a = s.provinces.map((p) => silverOf(s, p));
  for (const p of s.provinces) delete p.silver;
  assert.deepEqual(s.provinces.map((p) => silverOf(s, p)), a, 'the same deposits every time');
  const share = (t) => { const ps = s.provinces.filter((p) => p.terrain === t); return ps.filter((p) => p.silver > 0).length / Math.max(1, ps.length); };
  assert.ok(share('mountains') >= share('plains'), 'mountains hold more silver than plains');
  for (const p of s.provinces) assert.ok(p.silver === 0 || (p.silver >= COIN.richness[0] && p.silver <= COIN.richness[1]));
  // give a realm a silver vein in its capital and some miners
  run(s, 40);
  const k = s.kingdoms.find((x) => x.alive); const p = s.provinces[k.capital];
  p.silver = 1; p.workers.iron_mine = 400;
  const st = recomputeKingdom(s, k); assert.ok(p.stats.silver > 0, 'the vein yields');
  const w = coinWorld(s), m0 = w.minted, g0 = k.res.gold, c0 = k.coin;
  mintSilver(s, k, st);
  const dug = w.minted - m0;
  assert.ok(dug > 0);
  assert.ok(Math.abs((k.res.gold - g0) - dug * COIN.royalty * (p.stats.crownShare ?? 1)) < 1e-6, 'the crown takes its fifth');
  assert.ok(Math.abs((k.coin - c0) + (k.res.gold - g0) - dug) < 1e-6, 'the rest is the miners\' pay');
});

test('the world market\'s merchants pay only with the coin they (and distant buyers) hold', () => {
  const s = smallGame(); run(s, 40);
  const w = coinWorld(s); w.pool = 100; w.abroad = 50; const in0 = w.abroadIn;
  assert.equal(fromPool(s, 250), 150, 'their own coin first, then the distant buyers\' coin'); assert.equal(w.pool, 0); assert.equal(w.abroad, 0);
  assert.equal(w.abroadIn - in0, 50, 'foreign coin entering the world is booked');
});

test('a conquered province brings its share of the people\'s coin', () => {
  const s = smallGame(); run(s, 40);
  const [A, B] = s.kingdoms.filter((x) => x.alive && x.provinces.length > 1);
  const p = s.provinces[A.provinces.find((pid) => pid !== A.capital)];
  const a0 = A.coin, b0 = B.coin, purse = p.purse || 0;
  const moved = moveProvinceCoin(s, p, A, B);
  assert.ok(Math.abs(moved - a0 * p.pop / A.stats.pop) < 1e-6);
  assert.ok(Math.abs(B.coin - b0 - moved - purse) < 1e-6 && Math.abs(a0 - A.coin - moved) < 1e-6);
});

test('save v13 -> v14: coin starts on the first day after loading, and saves keep the books', () => {
  const s = smallGame(); run(s, 60);
  const w = JSON.parse(serialize(s)); const body = JSON.parse(w.body);
  body.version = 13; delete body.coin; for (const k of body.kingdoms) { delete k.coin; delete k.cx; delete k.coinFactor; delete k.coinBase; delete k.priceLevel; }
  w.body = JSON.stringify(body); w.checksum = hashString(w.body);
  const m = deserialize(JSON.stringify(w));
  assert.equal(m.version, SAVE_VERSION); assert.equal(SAVE_VERSION, 16); // 1.4.7: v16 (peace table, federations, chosen rivals)
  run(m, 2);
  for (const k of m.kingdoms.filter((x) => x.alive)) { assert.ok(k.coin > 0, 'the people hold coin'); assert.ok(Math.abs(coinFactor(k) - 1.5) < 0.3, 'taxes continue at 1.5x their old level'); }
  run(m, 300);
  const again = deserialize(serialize(m));
  assert.deepEqual(again.coin, m.coin, 'the coin books survive a save');
  assert.ok(Math.abs(worldCoin(m) - expectedCoin(m)) / worldCoin(m) < 0.001);
});
