// 1.2 culture groups (approved): geography placement, bonuses, foreign-culture penalty, assimilation, relations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim/newgame.js';
import { CULTURES, CULTURE_GROUPS, groupOf, CULTURE_RULES } from '../src/data/cultures.js';
import { acceptCulture, canAcceptCulture, acceptedSlots, assimilationRate, cultureMonthly, cultureOpinion, isAccepted, migrateCulture } from '../src/culture/culture.js';
import { computeMods } from '../src/core/modifiers.js';
import { recomputeKingdom, happinessBreakdown, provinceEconomy } from '../src/economy/economy.js';
import { buildCost } from '../src/economy/construction.js';

const game = (o = {}) => createGame({ seed: 'cul-1', size: 'medium', numAI: 20, ...o });
test('every province and realm has a named culture; cultures follow climate', () => {
  const s = game();
  for (const p of s.provinces) assert.ok(CULTURES[p.culture], p.culture);
  for (const k of s.kingdoms) assert.ok(CULTURES[k.culture]);
  const cold = s.provinces.filter((p) => p.climate === 'arctic' && p.owner == null);
  assert.ok(cold.every((p) => groupOf(p.culture) === 'northern'), 'arctic land is Northern');
  const hot = s.provinces.filter((p) => p.climate === 'hot' && p.owner == null);
  assert.ok(hot.every((p) => groupOf(p.culture) === 'southern'), 'hot land is Southern');
  assert.ok(new Set(s.provinces.map((p) => groupOf(p.culture))).size >= 4);
});
test('the player start is placed in the chosen culture group', () => {
  for (const g of ['northern', 'highland']) { const s = game({ playerCultureGroup: g }); assert.equal(groupOf(s.kingdoms[0].culture), g); }
});
test('group bonuses apply as modifiers and building discounts', () => {
  const s = game(); const k = s.kingdoms[1];
  k.culture = 'hrodmark'; const base = computeMods(s, k);
  k.culture = 'aurelian'; let m = computeMods(s, k); assert.ok(Math.abs(m.tax - base.tax - 0.1) < 1e-9 && m.cavAtt <= -0.1 + 1e-9);
  const imperial = buildCost(k, 'palace', 2).gold; k.mods = m;
  k.culture = 'eadmark'; k.mods = computeMods(s, k); assert.ok(buildCost(k, 'palace', 2).gold > imperial); assert.ok(k.mods.hillDef > 0);
  k.culture = 'hrodmark'; assert.equal(computeMods(s, k).noWinterAttrition, 1);
});
test('foreign culture: -5 happiness and -10% tax until accepted', () => {
  const s = game(); const k = s.kingdoms[1]; recomputeKingdom(s, k);
  const p = s.provinces[k.provinces.find((id) => id !== k.capital) ?? k.capital];
  const tax0 = provinceEconomy(s, p, k).tax;
  p.culture = Object.keys(CULTURES).find((c) => c !== k.culture); p.cultures = { [p.culture]: 1 }; // 1.4.2: whole province foreign
  assert.ok(happinessBreakdown(s, p, k).some(([l, v]) => l.startsWith('Foreign culture') && Math.abs(v - CULTURE_RULES.foreignHappy) < 1e-9));
  assert.ok(Math.abs(provinceEconomy(s, p, k).tax - tax0 * 0.9) < 1e-6);
  assert.equal(acceptedSlots(s, k), 1 + Math.floor((s.provinces[k.capital].buildings.palace || 0) / 3));
  assert.ok(canAcceptCulture(s, k, p.culture).ok); acceptCulture(s, k, p.culture);
  assert.ok(isAccepted(k, p.culture)); assert.ok(Math.abs(provinceEconomy(s, p, k).tax - tax0) < 1e-6);
});
test('assimilation (1.4.2): 0.25% of the people a year, twice within a group, shares shift and the majority flips', () => {
  const s = game(); const k = s.kingdoms[1]; const p = s.provinces[k.capital];
  p.buildings.temple = 0; p.buildings.town_hall = 0; p.nobles = 0;
  const same = Object.keys(CULTURES).find((c) => c !== k.culture && groupOf(c) === groupOf(k.culture));
  const other = Object.keys(CULTURES).find((c) => groupOf(c) !== groupOf(k.culture) && groupOf(c) !== 'steppe');
  p.culture = other; assert.ok(Math.abs(assimilationRate(s, p, k) - 0.0025) < 1e-9);
  if (same) { p.culture = same; assert.ok(Math.abs(assimilationRate(s, p, k) - 0.005) < 1e-9); }
  p.culture = other; p.cultures = { [other]: 1 };
  for (let m = 0; m < 12; m++) cultureMonthly(s);
  assert.ok(Math.abs(p.cultures[k.culture] - 0.0025) < 1e-6, 'one year moves 0.25%');
  p.cultures = { [other]: 0.5001, [k.culture]: 0.4999 }; cultureMonthly(s); assert.equal(p.culture, k.culture, 'majority flips');
});
test('relations: same group +5, opposite groups -5, others 0', () => {
  const K = (c) => ({ culture: c });
  assert.equal(cultureOpinion(K('aurelian'), K('vasilean')), 5);
  assert.equal(cultureOpinion(K('hrodmark'), K('zahiri')), -5);
  assert.equal(cultureOpinion(K('aurelian'), K('eadmark')), -5);
  assert.equal(cultureOpinion(K('serenese'), K('zahiri')), 0);
});
test('old name-set cultures migrate to named cultures', () => {
  assert.equal(migrateCulture('north'), 'hrodmark'); assert.equal(migrateCulture('steppe'), 'farsani'); assert.equal(migrateCulture('gorvan'), 'dunvaric');
  assert.equal(migrateCulture('aldmeric'), 'aurelian'); assert.equal(migrateCulture('rasan'), 'rasan');
  for (const g in CULTURE_GROUPS) if (!CULTURE_GROUPS[g].tribal) assert.ok(Object.values(CULTURES).filter((c) => c.group === g).length >= 2, g);
});
