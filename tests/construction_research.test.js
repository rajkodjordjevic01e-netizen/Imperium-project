import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame, player, capital } from './helpers.js';
import { canBuild, queueBuilding, cancelBuilding, constructionTick, buildCost } from '../src/economy/construction.js';
import { canResearch, startResearch, researchTick } from '../src/economy/research.js';
import { recomputeKingdom, provinceEconomy } from '../src/economy/economy.js';
import { computeMods } from '../src/core/modifiers.js';

test('construction consumes resources, takes time, and upgrades the building', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k); recomputeKingdom(s, k);
  k.res = { food: 1e5, wood: 1e5, stone: 1e5, iron: 1e5, gold: 1e5 };
  const lvl0 = p.buildings.farm; const wood0 = k.res.wood;
  const r = queueBuilding(s, k, p, 'farm'); assert.ok(r.ok, r.reason);
  assert.ok(k.res.wood < wood0);
  for (let i = 0; i < r.days - 1; i++) constructionTick(s, k);
  assert.equal(p.buildings.farm, lvl0);
  constructionTick(s, k);
  assert.equal(p.buildings.farm, lvl0 + 1);
});
test('prerequisites, capital-only and resources are enforced', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k); recomputeKingdom(s, k);
  const other = s.provinces[k.provinces.find((x) => x !== k.capital)];
  k.res = { food: 1e5, wood: 1e5, stone: 1e5, iron: 1e5, gold: 1e5 };
  assert.equal(canBuild(s, k, other, 'palace').ok, false);
  other.buildings.market = 0; assert.match(canBuild(s, k, other, 'guildhall').reason, /Market/);
  k.res = { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 };
  assert.equal(canBuild(s, k, p, 'farm').ok, false);
  k.res.gold = -10; assert.match(canBuild(s, k, p, 'farm').reason, /debt/);
});
test('costs grow with level; cancellation refunds', () => {
  const s = smallGame(); const k = player(s); const p = capital(s, k); recomputeKingdom(s, k);
  assert.ok(buildCost(k, 'farm', 5).wood > buildCost(k, 'farm', 1).wood);
  k.res = { food: 1e5, wood: 1e5, stone: 1e5, iron: 1e5, gold: 1e5 };
  const w0 = k.res.wood; queueBuilding(s, k, p, 'farm'); queueBuilding(s, k, p, 'farm');
  cancelBuilding(s, k, p, 0);
  assert.equal(p.queue.length, 0, 'cancelling an earlier level removes dependent later levels');
  assert.equal(Math.round(k.res.wood), w0, 'waiting orders are fully refunded');
});
test('research: prerequisites, costs, duration and real effects', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k);
  k.res = { food: 1e5, wood: 1e5, stone: 1e5, iron: 1e5, gold: 1e5 };
  assert.match(canResearch(s, k, 'heavy_cavalry').reason, /Requires/);
  const food0 = computeMods(s, k).food || 0;
  const r = startResearch(s, k, 'agriculture'); assert.ok(r.ok, r.reason);
  assert.equal(canResearch(s, k, 'forestry').ok, false, 'civil track busy');
  let days = 0; while (k.research.civil && days < 2000) { researchTick(s, k); days++; }
  assert.ok(days > 5);
  assert.equal(k.techs.agriculture, r.level);
  assert.ok(computeMods(s, k).food > food0, 'technology changes production modifiers');
});
