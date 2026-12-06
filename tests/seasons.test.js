import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seasonOf, SEASON_FX, SEASON_IDS } from '../src/world/seasons.js';
test('seasons turn with the months and food evens out over the year', () => {
  assert.equal(seasonOf(0), 'winter'); assert.equal(seasonOf(75), 'spring'); assert.equal(seasonOf(170), 'summer'); assert.equal(seasonOf(250), 'autumn'); assert.equal(seasonOf(340), 'winter');
  for (const c of ['arctic', 'cold', 'temperate', 'warm', 'hot']) {
    const avg = SEASON_IDS.reduce((a, s) => a + SEASON_FX.food[s][c], 0) / 4;
    assert.ok(Math.abs(avg - 1) < 0.01, `${c} food averages ${avg}`);
  }
  assert.ok(SEASON_FX.food.winter.cold < 1 && SEASON_FX.food.winter.hot > 1, 'winter is lean in the north, the growing season in the south');
  assert.ok(SEASON_FX.move.winter.cold < SEASON_FX.move.summer.cold);
});
