import { clausesOf } from '../diplomacy/peacetable.js';
import { initTribes } from '../territory/tribes.js';
// Save/load: versioned JSON snapshots with integrity checksums and migrations. The browser layer (ui/storage.js)
// stores them in IndexedDB (gzip-compressed when CompressionStream exists) with slot rotation and atomic writes.
import { initHouses } from '../nobles/houses.js';
import { SAVE_VERSION } from '../sim/newgame.js';
import { hashString, Rng } from '../core/rng.js';
import { placeHolySites, clergyOf, refreshHolySites } from '../faith/faith.js';
import { generateFlag, flagKey } from '../data/flags.js';
import { refillFreeGarrisons } from '../military/freegarrison.js';
import { buildSeaGraph } from '../naval/fleets.js';
import { BUILDINGS, convertOldLevel, levelScale } from '../data/buildings.js';
import { migrateCulture } from '../culture/culture.js';

export const MIGRATIONS = {
  // example: 0 -> 1 (pre-release saves without colonyMissions/coalitions)
  0: (s) => { s.colonyMissions = s.colonyMissions || []; s.coalitions = s.coalitions || []; s.version = 1; return s; },
  // 1 -> 2 (patch 1.1): kingdom flags and the new 1.1 state fields
  1: (s) => { migrate1to2(s); s.version = 2; return s; },
  // 2 -> 3 (patch 1.1, later): landmass ids, fleets, fog of war and other late 1.1 fields
  2: (s) => { migrate2to3(s); s.version = 3; return s; },
  // 3 -> 4 (patch 1.1): building level cap 10 (capital 11); old 15-25 level buildings converted to the new scale
  3: (s) => { migrate3to4(s); s.version = 4; return s; },
  // 4 -> 5 (1.2): named cultures in five culture groups, accepted cultures, assimilation progress
  4: (s) => { migrate4to5(s); s.version = 5; return s; },
  // 5 -> 6 (1.2): faith (piety, clergy, conversion, holy sites, leagues, player-founded faiths)
  5: (s) => { migrate5to6(s); s.version = 6; return s; },
  // 6 -> 7 (1.3): noble houses own the baronies; active legitimacy; succession laws; Royal Court
  6: (s) => { migrate6to7(s); s.version = 7; return s; },
  // 7 -> 8 (1.3 calendar): real month lengths and a 365-day year. Day counters keep their meaning as elapsed days, so every
  // duration (treaties, cooldowns, ages, sieges) is unchanged; only the shown dates move onto the new calendar (from 879).
  7: (s) => { s.calendar = 'real365'; s.version = 8; return s; },
  // 8 -> 9 (1.4 Diplomacy & Intrigue)
  8: (s) => { migrate8to9(s); s.version = 9; return s; },
  // 9 -> 10 (1.4.2): cumulative event counters (seeded from the surviving chronicle, marked partial), culture shares
  9: (s) => { migrate9to10(s); s.version = 10; return s; },
  // 10 -> 11 (1.4.3 economy rework): neutral realm prices; Land Works start at 0. Provinces above the new land ceiling
  // are left as they are and drift down slowly (0.07% of the excess a day), so nothing collapses on load.
  // Houses shelter 2,500 a level now (was 3,750): old Houses levels are raised x1.5 (max 10, capital 11) so nobody is made homeless.
  // Where the level cap stops that, the missing shelter is kept as p.extraShelter (old houses still stand).
  10: (s) => { for (const p of s.provinces || []) if (p.buildings?.houses) { const cap = p.owner != null && s.kingdoms[p.owner]?.capital === p.id; const old = p.buildings.houses; p.buildings.houses = Math.min(cap ? 11 : 10, Math.ceil(old * 1.5)); const miss = old * 3750 - p.buildings.houses * 2500; if (miss > 0) p.extraShelter = miss; }
    for (const k of s.kingdoms || []) { k.prices = k.prices || { food: 1, wood: 1, stone: 1, iron: 1 }; k.tradeValue = k.tradeValue ?? 1; k.modsDirty = true; } s.version = 11; return s; },
  // 11 -> 12 (1.4.4 economy 2 "Land, Labour, Market"): Land Works are gone (no land ceiling any more); built levels and
  // queued ones are refunded in full to the owner. Old 1.4.3 realm prices are dropped; realm prices and use estimates
  // start neutral and the world market restarts at its target stock. Sliders with old sectors are re-planned on load.
  11: (s) => { migrate11to12(s); s.version = 12; return s; },
  // 12 -> 13 (1.4.5 AI 2 "Ruler and Council"): the old AI's state is dropped; each AI realm keeps its archetype as its
  // tradition and rebuilds its mind (goals, council, plans) on its first day. Running wars become "Win this war" goals.
  12: (s) => {
    for (const k of s.kingdoms || []) {
      for (const f of ['ai', 'aiStrategy', 'warPlan', 'aiScout', 'aiBuiltOut', 'lastNetAI', 'lastPlanCancel']) delete k[f];
      if (!k.tradition && k.personality) k.tradition = k.personality;
      delete k.mind;
    }
    s.version = 13; return s;
  },
  // 13 -> 14 (1.4.5.3 "Money from silver"): nothing to convert. On the first day after loading, each realm's people get
  // one month of their output value in coin (so taxes continue where they were), silver deposits are read from the world
  // seed and the foreign merchants get their starting coin; from then on no gold is printed (economy/coin.js).
  13: (s) => { delete s.coin; for (const k of s.kingdoms || []) { delete k.coin; delete k.cx; delete k.coinFactor; delete k.coinBase; delete k.priceLevel; } s.version = 14; return s; },
  // 14 -> 15 (1.4.6 AI 3 "The Reckoner"): the old AI's mind is dropped; each AI realm rebuilds its mind (plan, knobs,
  // friendship memory) on its first day and prices its plans at once. Running wars keep their aims (w.aiGoal).
  14: (s) => { for (const k of s.kingdoms || []) delete k.mind; s.version = 15; return s; },
  // 1.4.7 peace table, federation rework, chosen rivals: pending peace offers become clause lists (tribute treaties run
  // on as 5-year reparations unchanged); federations keep level, gold, cohesion and members (even above the new cap) and
  // get empty dues/arrears/loans/votes; realms keep their rivals, and a realm without one gets a 12-month grace
  15: (s) => {
    for (const p of s.pending || []) if (p.type === 'proposal' && p.kind === 'peace' && p.data?.terms && !Array.isArray(p.data.terms.clauses)) p.data.terms = { winner: p.data.terms.winner, clauses: clausesOf(p.data.terms) };
    for (const f of s.federations || []) { f.contrib = f.contrib || {}; f.arrears = f.arrears || {}; f.withdrawn = f.withdrawn || {}; f.lastAsk = f.lastAsk || {}; f.loans = f.loans || []; f.votes = f.votes || []; }
    for (const k of s.kingdoms || []) if (k.id >= 0 && k.rivalGraceUntil == null) k.rivalGraceUntil = (s.day || 0) + 365;
    s.allianceBans = s.allianceBans || [];
    s.version = 16; return s;
  },
};
function migrate11to12(s) {
  const LW = { wood: 300, stone: 150, gold: 250 }, G = 1.6;
  const refund = (k, lv) => { if (!k) return; for (const r of Object.keys(LW)) k.res[r] = (k.res[r] || 0) + Math.round(LW[r] * Math.pow(G, lv - 1)); };
  for (const p of s.provinces || []) {
    const k = p.owner != null ? s.kingdoms?.[p.owner] : null;
    const lv = p.buildings?.landworks || 0;
    for (let l = 1; l <= lv; l++) refund(k, l);
    if (p.buildings) delete p.buildings.landworks;
    if (Array.isArray(p.queue)) { for (const q of p.queue) if (q.b === 'landworks') refund(k, q.level || 1); p.queue = p.queue.filter((q) => q.b !== 'landworks'); }
    if (p.work && ('harbor' in p.work || 'construction' in p.work)) p.workAuto = true;
  }
  for (const k of s.kingdoms || []) { delete k.prices; delete k.tradeValue; k.rp = {}; k.use = {}; k.foodRatio = 1.1; k.matIndex = 1; k.modsDirty = true; }
  if (s.market) s.market.eco2 = false;
}
import { initRank } from '../culture/ranks.js';
export const MIGRATE_1_4_2 = [
  (s) => {
    s.stats = s.stats || { yearly: [] };
    if (!s.stats.counts) {
      const c = {}; for (const e of s.history || []) c[e.type] = (c[e.type] || 0) + 1;
      s.stats.counts = c; s.stats.countsPartial = true; // older events were pruned before counters existed: totals are "at least"
    }
  },
  (s) => { // renamed cultures (Aldmeric -> Aurelian ...) and mixed culture shares: 100% of the current culture
    for (const p of s.provinces || []) {
      if (p.culture) p.culture = migrateCulture(p.culture);
      if (p.assimTo) p.assimTo = migrateCulture(p.assimTo);
      if (!p.cultures) p.cultures = p.culture ? { [p.culture]: 1 } : {};
      else p.cultures = Object.fromEntries(Object.entries(p.cultures).map(([c, v]) => [migrateCulture(c), v]));
    }
    for (const k of s.kingdoms || []) { if (k.culture) k.culture = migrateCulture(k.culture); k.acceptedCultures = (k.acceptedCultures || []).map(migrateCulture); k.modsDirty = true; }
    for (const id in s.chars || {}) { const c = s.chars[id]; if (c.culture) c.culture = migrateCulture(c.culture); }
  },
  (s) => { // realm ranks: the rank the realm's size allows; generated "<word> of <place>" names follow the rank
    for (const k of s.kingdoms || []) {
      if (k.nameFixed == null) k.nameFixed = !(k.short && k.name && k.name.endsWith(' of ' + k.short));
      if (k.alive && k.rank == null) initRank(s, k);
    }
  },
];
function migrate9to10(s) { for (const f of MIGRATE_1_4_2) f(s); }
/** Landmass ids from land adjacency (sea lanes excluded); 0 = the largest. Islands are landmasses of <= 3 provinces. */
export function assignLandmasses(provinces) {
  const comp = new Array(provinces.length).fill(-1); const groups = [];
  for (const p of provinces) {
    if (comp[p.id] !== -1) continue; const g = [p.id]; comp[p.id] = groups.length; const st = [p.id];
    while (st.length) { const c = st.pop(); for (const n of provinces[c].neighbors) if (!n.sea && comp[n.id] === -1) { comp[n.id] = groups.length; g.push(n.id); st.push(n.id); } }
    groups.push(g);
  }
  const cells = groups.map((g) => g.reduce((a, id) => a + (provinces[id].cells || 1), 0));
  const order = groups.map((_, i) => i).sort((a, b) => cells[b] - cells[a] || a - b); const rank = new Array(groups.length); order.forEach((g, i) => { rank[g] = i; });
  for (const p of provinces) { p.landmass = rank[comp[p.id]]; p.island = groups[comp[p.id]].length <= 3; }
}
/**
 * 1.1 level cap: convert every building level to the new scale (rounded up, so no province loses output) and
 * rewrite queued orders. An order whose converted level is already reached is dropped and fully refunded.
 */
/** 1.4: honour rescaled to 0-100 (start 50; old open values /5), threat starts at 0; new diplomacy state. */
export function migrate8to9(s) {
  for (const k of s.kingdoms) { k.honor = Math.max(0, Math.min(100, Math.round(50 + (k.honor || 0) / 5))); k.threat = k.threat || 0; }
  s.claims = s.claims || []; s.incidents = s.incidents || {};
  for (const fn of MIGRATE_1_4) fn(s);
}
/** Later 1.4 systems register their own v9 migration steps here (vassal types, federations, spies, tribes). */
export const MIGRATE_1_4 = [
  (s) => { if (!s.tribes) initTribes(s, s.settings?.size || 'medium'); }, // barbarian camps -> persistent tribes
];
export function migrate6to7(s) {
  s.houses = s.houses || {};
  const rng = new Rng('houses:' + s.seed);
  s.genesisOpen = true; // houses are new in this version: their families are created once, like at world creation
  for (const k of s.kingdoms) { k.courtSpend = k.courtSpend || 0; if (k.alive) initHouses(s, rng, k); }
  delete s.genesisOpen;
}
export function migrate5to6(s) {
  for (const p of s.provinces) { p.conv = p.conv || 0; p.convTo = p.convTo || null; p.clergy = clergyOf(p); }
  for (const k of s.kingdoms) { k.piety = k.piety || 0; k.tolerant = !!k.tolerant; k.excommunicated = k.excommunicated || 0; k.modsDirty = true; }
  s.leagues = s.leagues || {}; s.customFaiths = s.customFaiths || {};
  if (!s.holySites) { placeHolySites(s, new Rng('holy:' + s.seed)); refreshHolySites(s); }
}
export function migrate4to5(s) {
  for (const p of s.provinces) { if (p.culture) p.culture = migrateCulture(p.culture); p.assim = p.assim || 0; }
  for (const k of s.kingdoms) { k.culture = migrateCulture(k.culture); k.acceptedCultures = k.acceptedCultures || []; if (k.government === 'tribal_confederation') k.tribal = true; k.modsDirty = true; }
  for (const id in s.chars || {}) { const c = s.chars[id]; if (c.culture) c.culture = migrateCulture(c.culture); }
}
export function migrate3to4(s) {
  const caps = new Set(s.kingdoms.filter((k) => k.capital != null).map((k) => k.capital));
  for (const p of s.provinces) {
    const isCap = caps.has(p.id);
    for (const b in p.buildings || {}) if (BUILDINGS[b]) p.buildings[b] = convertOldLevel(b, p.buildings[b], isCap);
    if (!p.queue?.length) continue;
    const planned = { ...p.buildings }, keep = [];
    for (const q of p.queue) {
      const L = levelScale(q.b) === 1 ? q.level : convertOldLevel(q.b, q.level, isCap);
      if (L > (planned[q.b] || 0)) { q.level = L; planned[q.b] = L; keep.push(q); continue; }
      const K = s.kingdoms[p.owner]; if (K?.res) for (const r in q.cost || {}) K.res[r] = (K.res[r] || 0) + q.cost[r];
    }
    p.queue = keep;
  }
}
export function migrate2to3(s) {
  if (s.provinces.some((p) => p.landmass == null)) assignLandmasses(s.provinces);
  if (s.preset && !s.preset.continents) s.preset.continents = 1;
  s.fleets = s.fleets || {};
  if (s.provinces.some((p) => p.seaNb == null)) buildSeaGraph(s);
}
export function migrate1to2(s) {
  const taken = new Set();
  for (const k of s.kingdoms) { if (!k.flag) k.flag = generateFlag(s.seed, k.id, taken); else taken.add(flagKey(k.flag)); }
  refillFreeGarrisons(s, true); // 1.1 free building garrisons
  for (const p of s.provinces) if (p.nobles == null) p.nobles = Math.round(p.pop * 0.03); // population strata
}
export function serialize(state) {
  const { diffParams, _cache, _ncache, _dev, _chx, _hx, _journal, ...rest } = state; // derived caches and the run journal hook, not saved
  const body = JSON.stringify(rest);
  return JSON.stringify({ format: 'imperium-save', version: state.version, checksum: hashString(body), savedAt: Date.now(), day: state.day, body });
}
export function deserialize(text) {
  let wrapper;
  try { wrapper = JSON.parse(text); } catch { throw new Error('Save file is not valid JSON.'); }
  if (wrapper.format !== 'imperium-save') throw new Error('Not an Imperium save file.');
  if (hashString(wrapper.body) !== wrapper.checksum) throw new Error('Save file is corrupted (checksum mismatch).');
  let state = JSON.parse(wrapper.body);
  let v = state.version ?? 0;
  while (v < SAVE_VERSION) { const m = MIGRATIONS[v]; if (!m) throw new Error(`No migration from save version ${v}.`); state = m(state); v = state.version; }
  if (v > SAVE_VERSION) throw new Error(`Save is from a newer version (${v}).`);
  // 1.4.6: the Reckoner's mind holds only ids and numbers (no live objects), so nothing needs re-linking after a load
  validate(state);
  return state;
}
/** Structural integrity checks. Throws on corruption that would break the game. */
export function validate(state) {
  const errs = [];
  if (!Array.isArray(state.provinces) || !Array.isArray(state.kingdoms)) errs.push('missing provinces/kingdoms');
  for (const k of state.kingdoms) {
    if (!k.alive) continue;
    for (const pid of k.provinces) if (state.provinces[pid]?.owner !== k.id) errs.push(`province ${pid} ownership mismatch for kingdom ${k.id}`);
    if (k.provinces.length && !k.provinces.includes(k.capital)) errs.push(`kingdom ${k.id} capital not owned`);
    if (!state.chars[k.rulerId]) errs.push(`kingdom ${k.id} has no ruler`);
    for (const r in k.res) if (!Number.isFinite(k.res[r])) errs.push(`kingdom ${k.id} resource ${r} is not finite`);
  }
  for (const p of state.provinces) if (p.owner !== null && !state.kingdoms[p.owner]?.provinces.includes(p.id)) errs.push(`province ${p.id} owner list mismatch`);
  for (const id in state.armies) {
    const a = state.armies[id];
    if (!state.provinces[a.loc]) errs.push(`army ${id} bad location`);
    for (const t in a.units) if (!Number.isFinite(a.units[t]) || a.units[t] < 0) errs.push(`army ${id} bad unit count`);
  }
  if (errs.length) { const e = new Error('Save validation failed: ' + errs.slice(0, 5).join('; ')); e.errors = errs; throw e; }
  return true;
}
