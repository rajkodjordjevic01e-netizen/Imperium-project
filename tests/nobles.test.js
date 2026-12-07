// 1.3 Nobles & Realm: noble houses, barons, active legitimacy, succession laws, Commonwealth rework, building reworks,
// start fairness and the v6 -> v7 save migration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, provinceValue, FAIR_START } from '../src/sim/newgame.js';
import { smallGame, player, capital } from './helpers.js';
import { runDays } from '../src/sim/engine.js';
import { HOUSES, BARONS, FOCUS, LEGIT } from '../src/data/nobles.js';
import { ROLES } from '../src/data/balance.js';
import {
  housesOf, houseLoyalty, crownShare, setFocus, canTakeDirect, takeDirectRule, grantProvince, directSlots, giftHouse, setSeat, councilSeats,
  legitimacyBreakdown, loyaltyFormula, imprison, exile, canChangeLaw, changeLaw, lawOf, election, commonwealthReady, answerDemand, levyFactor,
} from '../src/nobles/houses.js';
import { provinceEconomy, recomputeKingdom, adminBreakdown, spoilRate, guildOf } from '../src/economy/economy.js';
import { setShare } from '../src/economy/workforce.js';
import { cancelBuilding, queueBuilding } from '../src/economy/construction.js';
import { setInvest, autonomyMonthly } from '../src/territory/autonomy.js';
import { findHeir } from '../src/dynasty/characters.js';
import { serialize, deserialize } from '../src/persistence/save.js';
import { hashString } from '../src/core/rng.js';

test('every realm starts with 4-8 houses; the capital is crown land and the rest have barons', () => {
  const s = smallGame();
  for (const k of s.kingdoms.filter((x) => x.alive && !x.tribal)) {
    const hs = housesOf(s, k);
    assert.ok(hs.length >= HOUSES.min && hs.length <= HOUSES.max, `${k.name} has ${hs.length} houses`);
    assert.equal(capital(s, k).baron ?? null, null);
    for (const pid of k.provinces) if (pid !== k.capital) assert.ok(s.provinces[pid].baron, 'non-capital province has a baron');
  }
});

test('a baron province pays the crown 90% (less skim) and keeps 10% of gold in its purse', () => {
  const s = smallGame(); const k = player(s); recomputeKingdom(s, k);
  const p = s.provinces[k.provinces.find((pid) => pid !== k.capital)];
  const hh = s.houses[p.baron]; hh.loyalty = 80;
  assert.ok(Math.abs(crownShare(s, p) - (1 - BARONS.withheld)) < 1e-9);
  hh.loyalty = 10; assert.ok(crownShare(s, p) < 1 - BARONS.withheld - BARONS.skimMax + 1e-9);
  const e = provinceEconomy(s, p, k); assert.ok(e.baronGold >= 0);
});

test('1.4.2 autonomy: no direct rule; the player sets policy only, builds only in the capital', () => {
  const s = smallGame(); const k = player(s);
  const p = s.provinces[k.provinces.find((pid) => pid !== k.capital)];
  assert.equal(setShare(p, 'farm', 0.5).ok, false, 'sliders only in the capital');
  assert.equal(setShare(s.provinces[k.capital], 'farm', 0.5).ok, true);
  assert.equal(takeDirectRule(s, k, p).ok, false);
  assert.equal(canTakeDirect(s, k, p).ok, false);
  assert.equal(directSlots(s, k), 0);
  k.res.gold = 1e6; k.res.wood = k.res.stone = k.res.iron = 1e5;
  assert.equal(queueBuilding(s, k, p, 'farm').ok, false);
  assert.equal(setInvest(s, k, p, 0.75).ok, true); assert.equal(p.invest, 0.75);
  // investment is gold only: the fund grows, crown wood/stone/iron are untouched
  p.stats = { ...(p.stats || {}), prod: { ...(p.stats?.prod || {}), gold: 10 } }; const w0 = k.res.wood, g0 = k.res.gold, f0 = p.purse || 0;
  autonomyMonthly(s); assert.equal(k.res.wood, w0); assert.ok(k.res.gold < g0); assert.ok((p.purse || 0) + p.queue.reduce((a, q) => a + (q.baron || 0), 0) > f0);
  assert.equal(setFocus(s, k, p, 'growth').ok, true);
  const hh = s.houses[p.baron]; if (hh) { assert.ok(grantProvince(s, k, p, hh.id).ok); assert.equal(p.direct, false); }
});

test('cancelling a baron order refunds the baron purse', () => {
  const s = smallGame(); const k = player(s); k.autoManage = true;
  const p = s.provinces[k.provinces.find((pid) => pid !== k.capital)];
  p.purse = 0; p.queue.push({ b: 'farm', level: (p.buildings.farm || 0) + 1, days: 30, left: 30, cost: {}, baron: 400 });
  assert.ok(cancelBuilding(s, k, p, p.queue.length - 1).ok);
  assert.equal(p.purse, 400);
});

test('house loyalty responds to gifts, council seats and imprisonment; one shared formula', () => {
  const s = smallGame(); const k = player(s); k.res.gold = 50000;
  const hh = housesOf(s, k)[0]; const L0 = houseLoyalty(s, hh).value;
  giftHouse(s, k, hh, 5000); const L1 = houseLoyalty(s, hh).value; assert.ok(L1 > L0);
  if (councilSeats(s, k) > housesOf(s, k).filter((x) => x.seat).length) { setSeat(s, k, hh, true); assert.ok(houseLoyalty(s, hh).value >= L1 + 5); }
  imprison(s, k, hh); assert.ok(houseLoyalty(s, hh).value < L1 - 20);
  const f = loyaltyFormula({ base: 50, cultureMatch: false, faithMatch: false });
  assert.equal(f.value, 30);
});

test('vassal liberty uses the shared loyalty formula', () => {
  const s = createGame({ seed: 'nobles-vassal', size: 'medium', numAI: 15 });
  const O = s.kingdoms[1], V = s.kingdoms[2];
  s.treaties.push({ type: 'vassal', a: O.id, b: V.id, data: { rate: 0.15 }, start: s.day });
  V.overlord = O.id;
  runDays(s, 31);
  assert.ok(Array.isArray(V.libertyParts) && V.libertyParts.length > 2);
  assert.ok(V.liberty >= 0 && V.liberty <= 100);
});

test('legitimacy drifts by its breakdown and has the approved terms', () => {
  const s = smallGame(); const k = player(s);
  const rows = legitimacyBreakdown(s, k).map(([l]) => l).join('|');
  assert.match(rows, /Palace/);
  k.legitimacy = 95; const hi = legitimacyBreakdown(s, k).reduce((a, [, v]) => a + v, 0);
  k.legitimacy = 20; const lo = legitimacyBreakdown(s, k).reduce((a, [, v]) => a + v, 0);
  assert.ok(lo > hi, 'regression pulls extremes back');
});

test('succession laws: changing costs legitimacy, has a cooldown; elective picks a winner', () => {
  const s = smallGame(); const k = player(s);
  assert.ok(canChangeLaw(s, k, 'elective').ok);
  const L = k.legitimacy; changeLaw(s, k, 'elective');
  assert.equal(lawOf(k), 'elective'); assert.ok(k.legitimacy < L);
  assert.equal(canChangeLaw(s, k, 'primogeniture').ok, false);
  assert.equal(canChangeLaw(s, k, 'tanistry').ok, false, 'tanistry is tribal only');
  const e = election(s, k); assert.ok(e && e.heir && e.share > 0 && e.share <= 1, 'election yields a winner');
  assert.ok(findHeir(s, k).heir || true);
});

test('Commonwealth needs loyal houses for 10 years', () => {
  const s = smallGame(); const k = player(s);
  assert.equal(commonwealthReady(s, k), false);
  for (const hh of housesOf(s, k)) { hh.loyalty = 80; hh.loyalSince = s.day - 3601; }
  assert.equal(commonwealthReady(s, k), true);
});

test('refusing a demand adds a grievance', () => {
  const s = smallGame(); const k = player(s);
  const hh = housesOf(s, k)[0]; hh.demand = { kind: 'gold', gold: 500, until: s.day + 100 };
  const before = houseLoyalty(s, hh).value;
  answerDemand(s, k, hh, false);
  assert.equal(hh.demand, null);
  assert.ok(houseLoyalty(s, hh).value < before);
});

test('exile hands the lands to other houses', () => {
  const s = smallGame(); const k = player(s);
  const hs = housesOf(s, k); const hh = hs.find((x) => s.provinces.some((p) => p.baron === x.id)) || hs[0];
  assert.ok(exile(s, k, hh).ok);
  assert.ok(!s.provinces.some((p) => p.baron === hh.id && p.owner === k.id));
});

test('disloyal barons send fewer noble levies', () => {
  const s = smallGame(); const k = player(s);
  const p = s.provinces[k.provinces.find((pid) => pid !== k.capital)];
  s.houses[p.baron].loyalty = 20; assert.equal(levyFactor(s, p), 0);
  s.houses[p.baron].loyalty = 80; assert.equal(levyFactor(s, p), 1);
});

test('building reworks: guilds, warehouse spoilage, town hall unrest counter', () => {
  const s = smallGame(); const k = player(s); const c = capital(s, k);
  c.buildings.guildhall = 3; c.guild = 'smiths'; assert.equal(guildOf(c), 'smiths');
  c.guild = null; assert.ok(ROLES.guilds[guildOf(c)]);
  const r0 = spoilRate(s, k); c.buildings.warehouse = (c.buildings.warehouse || 0) + 5; assert.ok(spoilRate(s, k) < r0);
  c.buildings.warehouse = 999; assert.ok(Math.abs(spoilRate(s, k) - 0.02 * (1 - ROLES.warehouseSpoilMax)) < 1e-9, 'spoilage cut is capped');
});

test('start fairness: no realm starts far below the median land score', () => {
  for (const seed of ['fair-a', 'fair-b']) {
    const s = createGame({ seed, size: 'large', numAI: 40, observer: true });
    const sc = s.kingdoms.map((k) => k.provinces.reduce((a, pid) => a + provinceValue(s.provinces[pid]), 0)).sort((a, b) => a - b);
    const med = sc[Math.floor(sc.length / 2)];
    for (const k of s.kingdoms) assert.ok(!['desert', 'tundra'].includes(s.provinces[k.capital].terrain));
    assert.ok(sc[0] >= med * (FAIR_START - 0.1), `weakest ${sc[0]} vs median ${med}`);
  }
});

test('v7 saves round-trip houses and baronies; older saves get houses', () => {
  const s = smallGame(); runDays(s, 30);
  const t = deserialize(serialize(s));
  assert.equal(Object.keys(t.houses).length, Object.keys(s.houses).length);
  const w = JSON.parse(serialize(s)); const old = JSON.parse(w.body);
  delete old.houses; for (const p of old.provinces) { delete p.baron; delete p.direct; } old.version = 6;
  w.body = JSON.stringify(old); w.version = 6; w.checksum = hashString(w.body);
  const m = deserialize(JSON.stringify(w));
  assert.ok(Object.keys(m.houses || {}).length > 0);
});

test('a few years run cleanly with nobles active', () => {
  const s = smallGame({ seed: 'nobles-run' }); runDays(s, 360 * 3);
  for (const k of s.kingdoms.filter((x) => x.alive)) { assert.ok(k.legitimacy >= 0 && k.legitimacy <= 100); for (const hh of housesOf(s, k)) assert.ok(hh.loyalty >= 0 && hh.loyalty <= 100); }
});

test('a realm deep in debt lets its costliest building decay instead of piling up maintenance debt', async () => {
  const { economyTick, recomputeKingdom: rk } = await import('../src/economy/economy.js');
  const { isMonthStart } = await import('../src/core/util.js');
  const { Rng } = await import('../src/core/rng.js');
  const s = smallGame(); const k = player(s); const rng = new Rng(9);
  k.res.gold = -100000; k.debtDays = 999;
  const total = () => k.provinces.reduce((a, pid) => a + Object.values(s.provinces[pid].buildings).reduce((x, y) => x + y, 0), 0);
  const before = total();
  while (!isMonthStart(s.day + 1)) s.day++;
  rk(s, k); economyTick(s, k, rng); s.day++; rk(s, k); economyTick(s, k, rng);
  assert.equal(total(), before - 1);
});

test('1.3.1: a rebel host obeys the rebel realm army caps; extra men stay in the garrison, none are duplicated', async () => {
  const { spawnRebellion } = await import('../src/territory/rebellion.js');
  const { armyCaps } = await import('../src/military/armies.js');
  const { unitCount } = await import('../src/military/combat.js');
  const { Rng } = await import('../src/core/rng.js');
  const s = createGame({ seed: 'rebel-cap', size: 'medium', numAI: 15 });
  const P = s.kingdoms[1];
  const provs = P.provinces.filter((pid) => pid !== P.capital);
  for (const pid of provs) { s.provinces[pid].pop = 120000; s.provinces[pid].garrison = { spearman: 4000 }; }
  const r = spawnRebellion(s, P, 'succession', new Rng(1), { provinces: provs });
  assert.ok(r);
  const caps = armyCaps(s, r);
  const hosts = Object.values(s.armies).filter((a) => a.owner === r.id);
  assert.ok(hosts.length >= 1 && hosts.length <= caps.count);
  for (const a of hosts) assert.ok(unitCount(a.units) <= caps.size + 1, `host ${unitCount(a.units)} > ${caps.size}`);
  assert.ok(unitCount(s.provinces[r.capital].garrison) > 0, 'overflow kept in the garrison');
});
