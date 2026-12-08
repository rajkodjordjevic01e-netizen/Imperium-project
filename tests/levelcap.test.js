// 1.1 building level cap (DECISION_LOG D-052): max 10, capital 11; old 15-25 level buildings scaled per level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS, BUILDING_IDS, levelScale, convertOldLevel, LEVEL_CAP } from '../src/data/buildings.js';
import { UNITS } from '../src/data/units.js';
import { TECHS } from '../src/data/techs.js';
import { GOVERNMENTS } from '../src/data/politics.js';
import { createGame } from '../src/sim/newgame.js';
import { serialize, deserialize, migrate3to4 } from '../src/persistence/save.js';
import { hashString } from '../src/core/rng.js';
import { recomputeKingdom } from '../src/economy/economy.js';
import { constructionTick } from '../src/economy/construction.js';

test('every building stops at level 10; cost grows >= x1.55 and time >= x1.15 per level', () => {
  for (const b of BUILDING_IDS) {
    const d = BUILDINGS[b];
    assert.equal(d.max, b === 'landworks' ? 5 : LEVEL_CAP, b); // 1.4.3: Land Works stops at 5
    assert.ok(d.growth >= 1.55, b); assert.ok(d.timeGrowth >= 1.15, b);
  }
});
test('no requirement asks for more than level 10 (11 only for capital-only buildings)', () => {
  const check = (b, L, who) => assert.ok(L <= (BUILDINGS[b].capitalOnly ? 11 : 10), `${who} needs ${b} ${L}`);
  for (const b of BUILDING_IDS) for (const r in BUILDINGS[b].req || {}) check(r, BUILDINGS[b].req[r], b);
  for (const u in UNITS) for (const r in UNITS[u].req?.b || {}) check(r, UNITS[u].req.b[r], u);
  for (const t in TECHS) for (const r in TECHS[t].req || {}) if (BUILDINGS[r]) check(r, TECHS[t].req[r], t);
  for (const g in GOVERNMENTS) for (const r in GOVERNMENTS[g].req?.buildings || {}) assert.ok(GOVERNMENTS[g].req.buildings[r] <= 11, g); // government requirements are in the capital, which reaches 11
  assert.equal(TECHS.gunpowder.req.academy, 11);
});
test('scaled buildings keep their old full-build totals', () => {
  assert.equal(BUILDINGS.farm.jobs * 10, 400 * 20);
  assert.equal(BUILDINGS.houses.housing, 2500); // 1.4.3: shelter cut from 3,750 (land now caps population)
  assert.equal(BUILDINGS.warehouse.storage * 10, 2500 * 15);
  assert.equal(BUILDINGS.market.jobs * 10, 120 * 15);
  assert.equal(levelScale('fortress'), 1);
});
test('old levels convert upwards (no output lost), capped at 10, capital 11', () => {
  assert.equal(convertOldLevel('farm', 20, false), 10);
  assert.equal(convertOldLevel('farm', 7, false), 4);
  assert.equal(convertOldLevel('houses', 25, true), 10);
  assert.equal(convertOldLevel('market', 4, false), 3);
  assert.equal(convertOldLevel('fortress', 6, false), 6);
  for (const [b, L] of [['farm', 13], ['houses', 9], ['warehouse', 5], ['university', 11]]) assert.ok(convertOldLevel(b, L, false) * levelScale(b) >= L, b);
});
test('version-3 saves migrate: levels converted, stale queue orders refunded', () => {
  const s = createGame({ seed: 'cap-1', size: 'small', numAI: 8 });
  const k = s.kingdoms[s.playerId]; const p = s.provinces[k.capital];
  p.buildings = { ...p.buildings, farm: 20, houses: 25, barracks: 7, market: 3 };
  p.queue = [{ b: 'farm', level: 21, days: 10, left: 10, cost: { gold: 500 } }, { b: 'market', level: 4, days: 10, left: 10, cost: { gold: 300 } }];
  const gold = k.res.gold; s.version = 3;
  const body = JSON.stringify(s);
  const w = JSON.stringify({ format: 'imperium-save', version: 3, checksum: hashString(body), savedAt: 0, day: s.day, body });
  const m = deserialize(w); const q = m.provinces[k.capital];
  assert.equal(q.buildings.farm, 10); assert.equal(q.buildings.houses, 11); assert.equal(q.extraShelter, 10 * 3750 - 11 * 2500); assert.equal(q.buildings.barracks, 4); // 1.4.3 (v11): Houses x1.5, missing shelter kept assert.equal(q.buildings.market, 2);
  assert.deepEqual(q.queue.map((x) => [x.b, x.level]), [['farm', 11], ['market', 3]]);
  assert.equal(m.kingdoms[k.id].res.gold, gold);
  assert.equal(typeof migrate3to4, 'function');
});
test('finishing a capital level 11 gives +2 prestige', () => {
  const s = createGame({ seed: 'cap-2', size: 'small', numAI: 8 });
  const k = s.kingdoms[s.playerId]; const p = s.provinces[k.capital]; recomputeKingdom(s, k);
  p.buildings.temple = 10; p.queue = [{ b: 'temple', level: 11, days: 1, left: 0.5, cost: {} }]; p.happiness = 70; p.unrest = 0;
  const pr = k.prestige || 0; constructionTick(s, k);
  assert.equal(p.buildings.temple, 11); assert.equal(k.prestige, pr + 2);
});
test('new games start within the cap', () => {
  const s = createGame({ seed: 'cap-3', size: 'small', numAI: 10 });
  for (const p of s.provinces) for (const b in p.buildings || {}) assert.ok(p.buildings[b] <= 11, `${p.name} ${b} ${p.buildings[b]}`);
  assert.ok(serialize(s).length > 0);
});
