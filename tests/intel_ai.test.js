import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim/newgame.js';
import { perceivedPower, hasFreshIntel } from '../src/ai/perception.js';
import { militaryPower } from '../src/diplomacy/actions.js';
import { createArmy } from '../src/military/armies.js';

test('AI judges rivals from vision, spy reports and rumour, not the truth', () => {
  const s = createGame({ seed: 'intel-ai', size: 'small', numAI: 12, observer: true });
  const A = s.kingdoms[1];
  // a far-away realm with a big hidden army
  const B = s.kingdoms.slice(2).sort((x, y) => Math.hypot(s.provinces[y.capital].cx - s.provinces[A.capital].cx, s.provinces[y.capital].cy - s.provinces[A.capital].cy) - Math.hypot(s.provinces[x.capital].cx - s.provinces[A.capital].cx, s.provinces[x.capital].cy - s.provinces[A.capital].cy))[0];
  createArmy(s, B, B.capital, { spearman: 9000 });
  const truth = militaryPower(s, B.id); const guess = perceivedPower(s, A.id, B.id);
  assert.notEqual(Math.round(guess), Math.round(truth), 'unseen armies are only rumoured');
  assert.ok(guess > truth * 0.4 && guess < truth * 1.6, 'rumour stays within its error band');
  assert.equal(hasFreshIntel(s, A.id, B.id), false);
  // a fresh, accurate scouting report replaces rumour
  s.intel[A.id] = { [B.id]: { scout_military: { day: s.day, accuracy: 1, data: { units: Object.values(s.armies).filter((a) => a.owner === B.id).reduce((u, a) => { for (const t in a.units) u[t] = (u[t] || 0) + a.units[t]; return u; }, {}) } } } };
  assert.ok(hasFreshIntel(s, A.id, B.id));
  assert.ok(Math.abs(perceivedPower(s, A.id, B.id) - truth) / truth < 0.05, 'spy report is close to the truth');
});
