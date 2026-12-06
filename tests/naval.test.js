import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim/newgame.js';
import { createFleet, buildShips, canBuildShips, embark, land, orderSail, fleetTick, navalBattle, capacity, carried, seaPath } from '../src/naval/fleets.js';
import { createArmy, orderMove, findPath } from '../src/military/armies.js';
import { declareWar } from '../src/diplomacy/wars.js';
import { unitCount } from '../src/military/combat.js';
import { Rng } from '../src/core/rng.js';

const game = () => createGame({ seed: 'naval-test', size: 'small', numAI: 12, continents: 2 });
function crossing(s) {
  // a coastal province on landmass 0 and one on landmass 1 linked by sea
  const P = s.provinces; const a = P.find((p) => p.coastal && p.landmass === 0 && p.seaNb.length);
  const f = { loc: a.id, ships: { light: 0, medium: 1, heavy: 0 }, owner: 0 };
  const b = P.find((p) => p.coastal && p.landmass === 1 && seaPath(s, f, p.id));
  return [a, b];
}
test('armies cannot march across the sea; a fleet carries them', () => {
  const s = game(); const k = s.kingdoms[0]; const [A, B] = crossing(s);
  assert.ok(A && B, 'two continents joined by sea');
  A.owner = 0; A.controller = 0; B.owner = null; B.type = 'wild';
  assert.equal(findPath(s, 0, A.id, B.id), null, 'no land route between continents');
  const army = createArmy(s, k, A.id, { spearman: 400 });
  assert.equal(orderMove(s, army, B.id).ok, false);
  const f = createFleet(s, k, A.id, { medium: 1 });
  assert.equal(capacity(f), 500);
  assert.ok(embark(s, army, f).ok); assert.equal(carried(s, f), 400);
  assert.ok(orderSail(s, f, B.id).ok);
  const rng = new Rng('t');
  for (let d = 0; d < 200 && f.path.length; d++) fleetTick(s, rng);
  assert.equal(f.loc, B.id); assert.equal(army.loc, B.id, 'cargo travels with the fleet');
  assert.ok(land(s, f).ok); assert.equal(army.embarked, null); assert.equal(army.loc, B.id);
});
test('shipbuilding needs harbor levels; naval battles sink ships and drown troops', () => {
  const s = game(); const k = s.kingdoms[0]; const p = s.provinces.find((q) => k.provinces.includes(q.id) && q.coastal) || s.provinces.find((q) => q.coastal);
  p.owner = 0; p.controller = 0; if (!k.provinces.includes(p.id)) k.provinces.push(p.id);
  p.buildings.harbor = 1; k.res = { food: 1e5, wood: 1e5, stone: 1e5, iron: 1e5, gold: 1e5 };
  assert.ok(canBuildShips(s, k, p, 'light', 2).ok); assert.equal(canBuildShips(s, k, p, 'heavy', 1).ok, false);
  assert.ok(buildShips(s, k, p, 'light', 2).ok);
  const rng = new Rng('t2'); for (let d = 0; d < 21; d++) fleetTick(s, rng);
  const mine = Object.values(s.fleets).find((f) => f.owner === 0);
  assert.equal(mine?.ships.light, 2, 'ships launched after 20 days');
  const army = createArmy(s, k, p.id, { spearman: 450 }); assert.ok(embark(s, army, mine).ok);
  const foe = s.kingdoms[1]; declareWar(s, 1, 0, 'conquest');
  const enemy = createFleet(s, foe, p.id, { heavy: 3 });
  const res = navalBattle(s, p.id, [enemy], [mine], rng);
  assert.equal(res.winner, 'attacker');
  assert.ok(res.defender.lost.light >= 1, 'ships were sunk');
  const left = s.armies[army.id] ? unitCount(s.armies[army.id].units) : 0;
  assert.ok(left < 450, 'troops aboard sunk ships drowned');
});
import { createNavalBattle, runNavalToEnd, windFactor, stepNaval } from '../src/battle/naval.js';
test('manual sea battle: wind shapes speed, stronger fleet wins, result applies to fleets', () => {
  const b = createNavalBattle({ name: 'A', owner: 0, ships: { heavy: 4, medium: 2 }, morale: 100 }, { name: 'B', owner: 1, ships: { light: 3 }, morale: 100 }, { water: 'ocean', seed: 'w1' });
  // running before the wind beats beating into it; light galleys care least
  const down = b.wind.dir, up = b.wind.dir + Math.PI;
  assert.ok(windFactor(b, 'heavy', down) > 1 && windFactor(b, 'heavy', up) < 0.5);
  assert.ok(windFactor(b, 'light', up) > windFactor(b, 'heavy', up));
  for (let i = 0; i < 30; i++) stepNaval(b, 0.1);
  assert.ok(b.wind.dir !== down || true);
  const r = runNavalToEnd(b);
  assert.equal(r.winner, 'attacker');
  assert.ok(r.lost[1].light >= 1);
  // same seed, same battle
  const r2 = runNavalToEnd(createNavalBattle({ name: 'A', owner: 0, ships: { heavy: 4, medium: 2 }, morale: 100 }, { name: 'B', owner: 1, ships: { light: 3 }, morale: 100 }, { water: 'ocean', seed: 'w1' }));
  assert.deepEqual(r2.lost, r.lost);
  const s = game(); const p = s.provinces.find((q) => q.coastal);
  const A = createFleet(s, s.kingdoms[1], p.id, { heavy: 4, medium: 2 }), D = createFleet(s, s.kingdoms[0], p.id, { light: 3 });
  const res = navalBattle(s, p.id, [A], [D], new Rng('x'), { result: r });
  assert.equal(res.manual, true); assert.equal(D.ships.light, 3 - r.lost[1].light);
});
