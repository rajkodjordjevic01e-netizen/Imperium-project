import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim/newgame.js';
import { initRank, canCrown, crown, ranksMonthly, rankOf } from '../src/culture/ranks.js';
import { RANK_RULES } from '../src/data/cultures.js';
import { DAYS_PER_YEAR } from '../src/core/util.js';

const game = () => createGame({ seed: 'rk', aiCount: 6, size: 'small', preset: 'balanced', observer: true });

test('ranks: realm name and title follow the rank', () => {
  const s = game(); const k = s.kingdoms[1]; k.culture = 'rasan'; k.nameFixed = false; k.short = 'Raška';
  k.provinces = k.provinces.slice(0, 2); initRank(s, k);
  assert.equal(rankOf(k), 0); assert.equal(k.name, 'Župa of Raška');
});
test('ranks: rising needs stability, legitimacy and a coronation', () => {
  const s = game(); const k = s.kingdoms[1]; k.culture = 'rasan'; k.nameFixed = false; k.short = 'Raška'; initRank(s, k); k.rank = 0;
  k.provinces = s.provinces.slice(0, 6).map((p) => p.id);
  k.prestige = 100; k.res.gold = 1e7; k.stability = 30; k.legitimacy = 70;
  assert.equal(canCrown(s, k).ok, false);
  k.stability = 60; const leg = k.legitimacy;
  assert.equal(crown(s, k).ok, true);
  assert.equal(k.rank, 1); assert.equal(k.name, 'Kneževina of Raška'); assert.equal(k.legitimacy, leg + RANK_RULES.coronationLegit);
});
test('ranks: falls after two years far below the threshold, and when a new dynasty is not crowned', () => {
  const s = game(); const k = s.kingdoms[1]; k.culture = 'rasan'; k.nameFixed = false; k.short = 'Raška'; initRank(s, k);
  k.rank = 1; k.isPlayer = true; // no AI coronation
  k.provinces = k.provinces.slice(0, 1);
  ranksMonthly(s); assert.equal(k.rank, 1);
  s.day += RANK_RULES.fallYears * DAYS_PER_YEAR; ranksMonthly(s); assert.equal(k.rank, 0);
  k.rank = 1; k.provinces = s.provinces.slice(0, 6).map((p) => p.id); k.dynasty = 'House New';
  ranksMonthly(s); assert.ok(k.crownDue != null);
  s.day += RANK_RULES.usurperYears * DAYS_PER_YEAR + 1; ranksMonthly(s); assert.equal(k.rank, 0);
});
