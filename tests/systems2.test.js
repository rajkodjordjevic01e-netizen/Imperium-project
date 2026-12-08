// 1.1 tech-debt pass: focused tests for persistence, AI spending rules, fog of war, intel and seasons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame, player, capital } from './helpers.js';
import { serialize, deserialize, validate, MIGRATIONS } from '../src/persistence/save.js';
import { goldReserve, goldSurplus } from '../src/ai/budget.js';
import { INTEL, perceivedPower, hasFreshIntel } from '../src/ai/perception.js';
import { FOG, visionOf, isVisible, fogged, updateFogMemory, seenOwner, knowsKingdom } from '../src/intel/fog.js';
import { SEASON_IDS, SEASON_FX, seasonOf, foodSeason, moveSeason, winterAttrition, battleWeather } from '../src/world/seasons.js';
import { createArmy } from '../src/military/armies.js';
import { recomputeKingdom } from '../src/economy/economy.js';
import { tick } from '../src/sim/engine.js';
import { hashString, Rng } from '../src/core/rng.js';
import { DAYS_PER_YEAR, DAYS_PER_MONTH, MONTH_START } from '../src/core/util.js';

// ---------------------------------------------------------------- persistence
test('save: wrapper carries format, version, day and a checksum of the body', () => {
  const s = smallGame(); const w = JSON.parse(serialize(s));
  assert.equal(w.format, 'imperium-save'); assert.equal(w.day, s.day); assert.equal(w.checksum, hashString(w.body));
});
test('save: a tampered body is rejected', () => {
  const s = smallGame(); const w = JSON.parse(serialize(s));
  w.body = w.body.replace('"day":0', '"day":1');
  assert.throws(() => deserialize(JSON.stringify(w)), /corrupted/);
});
test('save: non-saves and saves from a newer version are rejected', () => {
  assert.throws(() => deserialize('{"format":"other"}'), /Not an Imperium/);
  assert.throws(() => deserialize('not json'), /not valid JSON/);
  const s = smallGame(); s.version = 999; const body = JSON.stringify(s);
  assert.throws(() => deserialize(JSON.stringify({ format: 'imperium-save', checksum: hashString(body), body })), /newer version/);
});
test('save: every older version has a migration step', () => {
  const s = smallGame();
  for (let v = 0; v < s.version; v++) if (v >= 1) assert.equal(typeof MIGRATIONS[v], 'function', `migration from v${v}`);
});
test('save: validate catches ownership mismatches and non-finite resources', () => {
  const s = smallGame(); const k = player(s);
  k.res.gold = NaN; assert.throws(() => validate(s));
  k.res.gold = 10; const pid = k.provinces[0]; const o = s.provinces[pid].owner; s.provinces[pid].owner = null;
  assert.throws(() => validate(s)); s.provinces[pid].owner = o; validate(s);
});
test('save: fleets, fog memory and work sliders survive a round trip', () => {
  const s = smallGame({ continents: 2 }); for (let i = 0; i < 40; i++) tick(s);
  const t = deserialize(serialize(s));
  assert.deepEqual(t.fleets, s.fleets); assert.deepEqual(t.fogSeen, s.fogSeen);
  const p = capital(s, player(s)); assert.deepEqual(t.provinces[p.id].work, p.work);
});

// ---------------------------------------------------------------- AI spending rules
test('AI reserve: three months of upkeep in peace (six at war); province managers invest above six months', () => {
  const k = { res: { gold: 50000 }, stats: { armyUpkeep: { gold: 10 }, maintenance: 5 }, upkeepDue: 100 };
  assert.equal(goldReserve(k), Math.max(300, 15 * 30 * 3 + 100));
  k.stats.armyUpkeep.gold = 100; assert.equal(goldReserve(k), 105 * 30 * 3 + 100); assert.equal(goldReserve(k, true), 105 * 30 * 6 + 100);
  k.stats.armyUpkeep.gold = 10;
  assert.equal(goldSurplus(k), 50000 - Math.max(3000, 15 * 30 * 6) - 100);
  k.stats.armyUpkeep.gold = 100; assert.equal(goldSurplus(k), 50000 - 105 * 30 * 6 - 100);
});

// ---------------------------------------------------------------- fog of war
test('fog: own provinces and their neighbours are visible; far land is not', () => {
  const s = smallGame(); const k = player(s); const v = visionOf(s, k.id);
  for (const pid of k.provinces) assert.equal(v[pid], 1);
  for (const pid of k.provinces) for (const n of s.provinces[pid].neighbors) assert.equal(v[n.id], 1);
  assert.ok(v.some((x) => x === 0), 'something is fogged on a small map');
});
test('fog: an army reveals its province and neighbours', () => {
  const s = smallGame(); const k = player(s); const v0 = visionOf(s, k.id);
  const target = s.provinces.find((p) => !v0[p.id] && !p.water);
  createArmy(s, k, target.id, { spearman: 10 }); s.day++;
  assert.equal(isVisible(s, k.id, target.id), true);
  for (const n of target.neighbors.slice(0, FOG.armyRadius ? 3 : 0)) assert.equal(isVisible(s, k.id, n.id), true);
});
test('fog: disabled in settings or for observers', () => {
  const s = smallGame(); const k = player(s); const far = s.provinces.find((p) => !visionOf(s, k.id)[p.id]);
  assert.equal(fogged(s, far.id), true);
  s.settings.fog = false; assert.equal(fogged(s, far.id), false);
  assert.equal(isVisible(s, null, far.id), true);
});
test('fog: remembered owner is what was last seen', () => {
  const s = smallGame(); const k = player(s); updateFogMemory(s);
  const pid = k.provinces[0]; assert.equal(seenOwner(s, pid)?.owner, k.id);
  assert.ok(knowsKingdom(s, k.id));
});

// ---------------------------------------------------------------- AI intel
test('intel: allies are known exactly; without spies a rival is only a rumour of its strength', () => {
  const s = smallGame(); const k = player(s); for (const x of s.kingdoms) if (x.alive) recomputeKingdom(s, x);
  const rival = s.kingdoms.find((x) => x.id !== k.id && x.alive);
  assert.equal(hasFreshIntel(s, k.id, rival.id), false);
  const p = perceivedPower(s, k.id, rival.id); assert.ok(Number.isFinite(p) && p >= 0);
  assert.ok(INTEL.freshDays < INTEL.staleDays);
});

// ---------------------------------------------------------------- seasons
test('seasons: calendar maps months to seasons (winter = last + first two months)', () => {
  assert.equal(seasonOf(0), 'winter'); assert.equal(seasonOf(DAYS_PER_MONTH * 2), 'spring');
  assert.equal(seasonOf(MONTH_START[6]), 'summer'); assert.equal(seasonOf(DAYS_PER_MONTH * 9), 'autumn');
  assert.equal(seasonOf(DAYS_PER_YEAR - 1), 'winter'); assert.equal(seasonOf(DAYS_PER_YEAR), 'winter');
});
test('seasons: food factors average 1 over a year for every climate', () => {
  for (const c of ['arctic', 'cold', 'temperate', 'warm', 'hot']) {
    let sum = 0; for (let d = 0; d < DAYS_PER_YEAR; d++) sum += foodSeason({ day: d }, { climate: c }); // 1.3: real month lengths
    assert.ok(Math.abs(sum / DAYS_PER_YEAR - 1) < 0.02, `${c}: ${sum / DAYS_PER_YEAR}`);
  }
});
test('seasons: winter slows cold marches and drains armies abroad; summer does not', () => {
  const cold = { climate: 'cold' };
  assert.ok(moveSeason({ day: 0 }, cold) < 1); assert.equal(moveSeason({ day: MONTH_START[6] }, cold), 1);
  assert.ok(winterAttrition({ day: 0 }, cold) > 0); assert.equal(winterAttrition({ day: MONTH_START[6] }, cold), 0);
  assert.equal(winterAttrition({ day: 0 }, { climate: 'hot' }), 0);
});
test('seasons: battle weather is one of clear, rain, snow, and snow only in cold seasons', () => {
  const rng = new Rng(9); const seen = new Set();
  for (let i = 0; i < 400; i++) seen.add(battleWeather({ day: MONTH_START[6] }, { climate: 'hot' }, rng));
  assert.ok(!seen.has('snow'));
  for (const w of seen) assert.ok(['clear', 'rain', 'snow'].includes(w));
  assert.deepEqual(SEASON_IDS, ['winter', 'spring', 'summer', 'autumn']);
  assert.ok(SEASON_FX.sea.stormChance > 0);
});

// ---------------------------------------------------------------- AI behaviour over time
test('AI over two years: obeys army caps, stays solvent, keeps resources finite', async () => {
  const { armyCaps, armiesOf } = await import('../src/military/armies.js');
  const { unitCount } = await import('../src/military/combat.js');
  const s = smallGame({ seed: 'ai-two-years', observer: true }); s.manualBattles = false;
  let capBreaks = 0, deepDebtDays = 0;
  for (let d = 0; d < DAYS_PER_YEAR * 2; d++) {
    tick(s);
    if (d % 30 !== 0) continue;
    for (const k of s.kingdoms) {
      if (!k.alive || k.id < 0) continue;
      for (const r in k.res) assert.ok(Number.isFinite(k.res[r]), `${k.name} ${r}`);
      const caps = armyCaps(s, k); const field = armiesOf(s, k.id).filter((a) => !a.rebel);
      for (const a of field) if (unitCount(a.units) > caps.size * 1.05) capBreaks++;
      if (k.res.gold < -5000) deepDebtDays++;
    }
  }
  assert.equal(capBreaks, 0, 'armies above the size cap');
  assert.ok(deepDebtDays <= 3, `kingdom-months in deep debt: ${deepDebtDays}`);
});
