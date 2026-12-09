import { initTribes } from '../territory/tribes.js';
// Builds a complete initial game state from campaign settings.
import { initHouses } from '../nobles/houses.js';
import { placeCultures } from '../culture/culture.js';
import { placeHolySites, refreshHolySites } from '../faith/faith.js';
import { groupOf } from '../data/cultures.js';
import { updateFogMemory } from '../intel/fog.js';
import { buildSeaGraph } from '../naval/fleets.js';
import { Rng } from '../core/rng.js';
import { generateGeography, GEN_VERSION } from '../world/generator.js';
import { initRank } from '../culture/ranks.js';
import { kingdomName, placeName, CULTURE_IDS, barbarianName } from '../world/names.js';
import { PERSONALITY_IDS, SPECIAL_IDS, RELIGION_IDS, DIFFICULTY, STARTING_GOVS } from '../data/politics.js';
import { createRoyalFamily } from '../dynasty/characters.js';
import { computeMods } from '../core/modifiers.js';
import { rel } from '../diplomacy/relations.js';
import { chronicle } from '../events/history.js';
import { initMarket } from '../economy/market.js';
import { recomputeKingdom } from '../economy/economy.js';
import { TERRAIN } from '../data/terrain.js';
import { refillFreeGarrisons } from '../military/freegarrison.js';
import { generateFlag, sanitizeFlag, flagKey } from '../data/flags.js';
import { convertOldLevel } from '../data/buildings.js';
/** Start tables are written in pre-cap levels; convert them to the 1.1 level-cap scale (never less output). */
const startLevels = (o, isCap) => Object.fromEntries(Object.entries(o).map(([b, L]) => [b, convertOldLevel(b, L, isCap)]));

export const SAVE_VERSION = 16; // 16: 1.4.7 peace table, federation rework, chosen rivals; 15: 1.4.6 AI 3 Reckoner (old mind dropped); 14: 1.4.5.3 coin (people's coin, silver deposits, merchants' pool; set up on the first day after load); 13: 1.4.5 AI 2 (old AI state dropped); 12: 1.4.4 economy 2; 11: 1.4.3 realm prices (economy rework); 10: 1.4.2 event counters, culture shares; 9: 1.4 diplomacy; 4: 1.1 building level cap; 5: 1.2 culture groups; 6: 1.2 faith; 7: 1.3 noble houses; 8: 1.3 calendar
export const DEFAULT_SETTINGS = {
  continents: 0, fog: true, seed: 'imperium', size: 'medium', numAI: 40, difficulty: 'normal', aggression: 1.0, startingResources: 'normal',
  startingConditions: 'balanced', preset: 'balanced', speed: 1,
  victory: { military: true, economic: true, diplomatic: true, territorial: true, dynastic: true },
  intervals: { aiEval: null, diplomacy: 30, market: 1, events: 1 }, aiBonus: 0, playerName: null, observer: false,
};
const START_RES = { low: 0.5, normal: 1, high: 2 };

export function createGame(userSettings = {}) {
  const settings = { ...DEFAULT_SETTINGS, ...userSettings, victory: { ...DEFAULT_SETTINGS.victory, ...(userSettings.victory || {}) }, intervals: { ...DEFAULT_SETTINGS.intervals, ...(userSettings.intervals || {}) } };
  settings.numAI = Math.max(5, Math.min(60, settings.numAI | 0));
  const seed = String(settings.seed);
  const { map, provinces: geo, preset } = generateGeography(seed, settings.size, settings.preset, { continents: settings.continents });
  const rng = new Rng('setup:' + seed);
  const state = {
    version: SAVE_VERSION, genesisOpen: true, calendar: 'real365', claims: [], incidents: {}, genVersion: GEN_VERSION, seed, settings, preset, day: 0, nextId: 1, rngState: 0,
    map, provinces: [], kingdoms: [], chars: {}, armies: {}, fleets: {}, wars: [], treaties: [], federations: [], coalitions: [],
    relations: {}, market: null, history: [], notes: [], reports: [], intel: {}, spyMissions: [], colonyMissions: [],
    stats: { yearly: [], counts: {} }, events: { active: [], cooldown: {} }, victory: { achieved: [] }, playerId: settings.observer ? null : 0,
    pending: [], // player decisions awaiting answers (AI proposals, event choices)
  };
  const nK = settings.numAI + 1;
  // ---- province base data
  const H = map.h, W = map.w;
  // 1.2: cultures follow geography (cold north Northern, hot south Southern, hills Highland, coasts Maritime, plains Imperial)
  const placed = placeCultures(geo, W, H);
  const cultureAt = (g) => placed[g.id];
  for (const g of geo) {
    const t = TERRAIN[g.terrain];
    state.provinces.push({
      ...g, name: placeName(rng, cultureAt(g)), culture: cultureAt(g), cultures: { [cultureAt(g)]: 1 }, owner: null, controller: null, type: 'wild',
      pop: Math.round(rng.int(300, 1400) * t.housing), buildings: {}, queue: [], happiness: 60, unrest: 0, taxOverride: null,
      governor: null, garrison: {}, wallHp: 0, religion: null, special: null, devastation: 0, lastPillage: -999, conqueredDay: -9999,
      colony: false, camp: null, city: null, occupiedSince: null, recruitQueue: [], siege: null, stats: null, coreOf: [],
    });
  }
  const P = state.provinces;
  // religion regions: three seeds
  const relSeeds = rng.shuffle(P.slice()).slice(0, 3);
  for (const p of P) {
    let best = 0, bd = Infinity;
    relSeeds.forEach((s, i) => { const d = (s.cx - p.cx) ** 2 + (s.cy - p.cy) ** 2; if (d < bd) { bd = d; best = i; } });
    p.religion = RELIGION_IDS[best];
  }
  placeHolySites(state, new Rng('holy:' + seed)); // 1.2: three holy sites per faith (own stream: the rest of world generation is unchanged)
  state.leagues = {}; state.customFaiths = {};
  // special resources
  for (const p of P) if (rng.chance(preset.specialChance)) p.special = rng.pick(SPECIAL_IDS);
  // ---- capitals via farthest-point sampling over good provinces
  const good = P.filter((p) => ['plains', 'fertile', 'forest', 'hills', 'steppe'].includes(p.terrain) && p.cells >= 20 && p.neighbors.filter((n) => !n.sea).length >= 3);
  // 1.1: kingdoms are shared out between continents in proportion to their good land (largest remainder),
  // so no continent is empty or crowded; small islands never host a starting capital
  const goodBy = new Map(); for (const p of good) goodBy.set(p.landmass || 0, (goodBy.get(p.landmass || 0) || 0) + 1);
  const quota = new Map(); { const want = Math.min(nK, good.length); let given = 0; const rem = [];
    for (const [lm, c] of goodBy) { const exact = want * c / good.length; quota.set(lm, Math.min(c, Math.floor(exact))); given += quota.get(lm); rem.push([exact - Math.floor(exact), lm]); }
    rem.sort((x, y) => y[0] - x[0] || x[1] - y[1]);
    for (const [, lm] of rem) { if (given >= want) break; if (quota.get(lm) < goodBy.get(lm)) { quota.set(lm, quota.get(lm) + 1); given++; } } }
  const firstPool = good.filter((p) => quota.get(p.landmass || 0) > 0);
  const caps = [rng.pick(firstPool.length ? firstPool : good)];
  quota.set(caps[0].landmass || 0, quota.get(caps[0].landmass || 0) - 1);
  const hop = bfsHops(P);
  while (caps.length < nK && caps.length < good.length) {
    let best = null, bd = -1;
    const anyQuota = [...quota.values()].some((v) => v > 0);
    for (const p of good) {
      if (caps.includes(p)) continue;
      if (anyQuota && !(quota.get(p.landmass || 0) > 0)) continue;
      let d = Infinity; for (const c of caps) d = Math.min(d, Math.hypot(p.cx - c.cx, p.cy - c.cy));
      const score = d * (0.85 + 0.3 * rng.next()) * (p.terrain === 'fertile' || p.river ? 1.05 : 1);
      if (score > bd) { bd = score; best = p; }
    }
    if (!best) break;
    caps.push(best); quota.set(best.landmass || 0, (quota.get(best.landmass || 0) || 0) - 1);
  }
  // pick player capital among the more central ones for a fair start (not on the very edge)
  // 1.2: the player's chosen culture group decides where they start (the start is placed to fit the culture)
  if (settings.playerCultureGroup && !settings.observer) { const j = caps.findIndex((c) => groupOf(c.culture) === settings.playerCultureGroup); if (j > 0) [caps[0], caps[j]] = [caps[j], caps[0]]; }
  // ---- kingdoms
  const used = new Set();
  const takenFlags = new Set();
  const playerFlag = sanitizeFlag(settings.playerFlag);
  if (playerFlag) takenFlags.add(flagKey(playerFlag));
  const hueStep = 137.508;
  const START_SIZE = settings.size === 'small' ? 3 : 4;
  caps.forEach((cap, i) => {
    const culture = cap.culture;
    const nm = kingdomName(rng, culture, used);
    const personality = rng.pick(PERSONALITY_IDS);
    const k = {
      id: i, name: i === 0 && settings.playerName ? settings.playerName : nm.name, short: nm.short, nameFixed: !!(i === 0 && settings.playerName), isPlayer: i === 0 && !settings.observer,
      alive: true, capital: cap.id, culture, religion: i === 0 && RELIGION_IDS.includes(settings.playerReligion) ? settings.playerReligion : cap.religion, government: i === 0 && STARTING_GOVS.includes(settings.playerGov) ? settings.playerGov : 'feudal_monarchy', acceptedCultures: [], piety: 0, tolerant: false, excommunicated: 0, // 1.2: Tribal government is for settled tribes only (roadmap 1.4) govChanged: -99999,
      personality, tradition: personality, color: `hsl(${Math.round((i * hueStep) % 360)}, ${55 + (i % 3) * 10}%, ${42 + (i % 4) * 6}%)`,
      res: { food: 1500, wood: 1200, stone: 900, iron: 500, gold: 1500 }, rp: {}, use: {}, foodRatio: 1.1, matIndex: 1, techs: {}, research: { civil: null, military: null }, researchQueue: [],
      taxLevel: 2, provinces: [], stability: 60, legitimacy: 70, warExhaustion: 0, prestige: 0, honor: 50, threat: 0, spies: 2, spyMissions: [],
      overlord: null, liberty: 0, rulerId: null, dynasty: null, regent: null, modifiers: [], mods: {}, activity: [], aiMemory: { goals: [], lastEval: -1 },
      stats: {}, founded: 0, knownKingdoms: {}, marketTrades: { buy: 0, sell: 0 }, wars: 0, battlesWon: 0, battlesLost: 0, rebelOf: null,
      autoManage: false, armyCounter: 1, foodShortageDays: 0, lastStats: null,
    };
    k.flag = i === 0 && playerFlag ? playerFlag : generateFlag(seed, i, takenFlags);
    if (i === 0) k.personality = 'diplomat';
    state.kingdoms.push(k);
    claim(state, k, cap, true);
  });
  // grow kingdoms round-robin for fairness
  for (let round = 1; round < START_SIZE; round++) {
    for (const k of rng.shuffle(state.kingdoms.slice())) {
      let best = null, bs = -Infinity;
      for (const pid of k.provinces) for (const n of P[pid].neighbors) {
        const q = P[n.id]; if (q.owner !== null || n.sea) continue;
        const s = provinceValue(q) - Math.hypot(q.cx - P[k.capital].cx, q.cy - P[k.capital].cy) * 0.05 + rng.next() * 0.5;
        if (s > bs) { bs = s; best = q; }
      }
      if (best) claim(state, k, best, false);
    }
  }
  // 1.3 start fairness: capitals are never desert or tundra (good land only, since 1.0); a realm whose starting land
  // scores under 80% of the median gets the best free neighbouring province, or +2 Farm levels if none is free (no RNG used)
  { const sc = (k) => k.provinces.reduce((a, pid) => a + provinceValue(P[pid]), 0);
    const sorted = state.kingdoms.map(sc).sort((a, b) => a - b), median = sorted[Math.floor(sorted.length / 2)] || 0;
    for (const k of state.kingdoms) {
      if (sc(k) >= median * FAIR_START) continue;
      let best = null, bs = -Infinity;
      for (const pid of k.provinces) for (const n of P[pid].neighbors) { const q = P[n.id]; if (q.owner === null && !n.sea && q.type !== 'barbarian' && provinceValue(q) > bs) { bs = provinceValue(q); best = q; } }
      if (best) claim(state, k, best, false); else { const c = P[k.capital]; c.buildings.farm = (c.buildings.farm || 0) + 2; }
      k.fairStart = true;
    }
  }
  // balance: compensate weaker starts with resources (transparent, documented)
  const scores = state.kingdoms.map((k) => k.provinces.reduce((s, pid) => s + provinceValue(P[pid]), 0));
  const maxS = Math.max(...scores);
  state.kingdoms.forEach((k, i) => {
    const mult = START_RES[settings.startingResources] || 1;
    const comp = settings.startingConditions === 'varied' ? 1 + (rng.next() - 0.5) * 0.6 : 1 + (maxS - scores[i]) / Math.max(1, maxS) * 0.8;
    for (const r in k.res) k.res[r] = Math.round(k.res[r] * mult * comp);
    k.startScore = Math.round(scores[i] * 10) / 10;
  });
  buildSeaGraph(state); // 1.1 fleets sail between coastal provinces
  // ---- independent cities, barbarians, wilderness
  const unowned = P.filter((p) => p.owner === null);
  rng.shuffle(unowned);
  const capSet = new Set(state.kingdoms.map((k) => k.capital));
  const nBarb = Math.round(nK * 0.35 * (preset.barbarianDensity || 1));
  let barbs = 0;
  const minHopsToCapital = (p) => { let m = 99; for (const c of capSet) m = Math.min(m, hop(p.id, c, 4)); return m; };
  for (const p of unowned) {
    if (barbs < nBarb && ['mountains', 'hills', 'forest', 'steppe', 'tundra', 'taiga', 'desert'].includes(p.terrain) && minHopsToCapital(p) >= 3) {
      const kind = p.terrain === 'steppe' || p.terrain === 'desert' ? 'horde' : rng.pick(['raiders', 'tribe', 'raiders', 'slavers']);
      p.type = 'barbarian'; p.camp = { kind, name: barbarianName(rng, kind), level: rng.int(1, 4), army: null, threat: rng.int(0, 40), raidCooldown: rng.int(60, 240), loot: { gold: 0 } };
      p.pop = Math.round(p.pop * 0.6); barbs++;
      p.camp.units = campUnits(p.camp, rng, preset.startArmyMult || 1);
      continue;
    }
  }
  const remaining = P.filter((p) => p.owner === null && p.type === 'wild');
  const nCity = Math.round(remaining.length * (preset.independentShare || 0.35));
  for (const p of remaining.slice(0, nCity)) {
    const level = rng.int(1, 5);
    p.type = 'independent';
    p.city = { level, growth: 0 };
    p.pop = Math.round((2000 + level * 1500 + rng.int(0, 1500)) * TERRAIN[p.terrain].housing);
    p.buildings = startLevels({ farm: 1 + level, lumber_mill: 1 + (level >> 1), quarry: 1 + (level >> 1), houses: 1 + level, fortress: Math.min(6, Math.ceil(level * 0.9)), market: level >= 3 ? 1 : 0 }, false);
    p.garrison = { militia: 60 * level, spearman: 50 * level, archer: 30 * level };
  }
  // ---- royal families, relations, initial techs
  for (const k of state.kingdoms) {
    createRoyalFamily(state, rng, k);
    if (k.id === 0 && !settings.observer) { // 1.1: the player may name their ruler and dynasty
      const r = state.chars[k.rulerId];
      if (settings.rulerName) r.name = String(settings.rulerName).slice(0, 40);
      if (settings.dynastyName) {
        const old = k.dynasty, nd = String(settings.dynastyName).slice(0, 40);
        for (const c of Object.values(state.chars)) if (c.dynasty === old && c.kingdomId === k.id) c.dynasty = nd;
        k.dynasty = nd;
      }
    }
    k.techs = { agriculture: 1, forestry: rng.int(0, 1), mining: rng.int(0, 1), smithing: rng.int(0, 1), centralization: 1 };
    const cap = P[k.capital];
    // starting field army (in capital)
    const am = (preset.startArmyMult || 1);
    const units = { spearman: Math.round(220 * am), archer: Math.round(120 * am), militia: Math.round(150 * am) };
    if (cap.buildings.stables) units.light_cavalry = Math.round(40 * am);
    const army = { id: state.nextId++, owner: k.id, name: '1st Army', units, loc: cap.id, path: [], progress: 0, general: null, morale: 100, formation: 'balanced', stance: 'defend', task: null, supply: 1, inBattle: false, home: cap.id, created: 0 };
    state.armies[army.id] = army; k.armyCounter = 2;
    k.mods = computeMods(state, k);
  }
  // 1.3 noble houses and baronies (own random stream so the rest of world generation is unchanged)
  state.houses = {}; { const hr = new Rng('houses:' + seed); for (const k of state.kingdoms) { initHouses(state, hr, k); k.courtSpend = 0; } }
  // relations: neighbours wary, shared faith/culture friendlier, random rivalries
  for (const a of state.kingdoms) for (const b of state.kingdoms) {
    if (a.id === b.id) continue;
    const r = rel(state, a.id, b.id);
    r.alignment = (a.culture === b.culture ? 6 : 0) + (a.religion === b.religion ? 10 : -6) + rng.int(-8, 8);
    if (bordering(state, a, b)) { r.hostility = 8 + rng.int(0, 12); r.fear = 5; }
  }
  for (const k of state.kingdoms) k.knownKingdoms = Object.fromEntries(neighborsOf(state, k).map((n) => [n, true]));
  state.market = initMarket(state);
  initTribes(state, settings.size, state.kingdoms.length); // 1.4.6.3: starting realms / 5 (min 4, max 12); 1.4: fixed named tribes; other camps return to the wilds
  refillFreeGarrisons(state, true);
  for (const k of state.kingdoms) recomputeKingdom(state, k);
  refreshHolySites(state);
  state.rngState = new Rng('sim:' + seed).s;
  updateFogMemory(state);
  chronicle(state, 'start', `The age begins. ${state.kingdoms.length} realms vie for ${preset.continents > 1 ? preset.continents + ' continents' : 'the continent'}.`, [], 3);
  for (const k of state.kingdoms) initRank(state, k); // 1.4.2 ranks: title + realm name by size at start
  for (const k of state.kingdoms) chronicle(state, 'founding', `${k.name} is ruled by ${state.chars[k.rulerId].name} of ${k.dynasty} from ${P[k.capital].name}.`, [k.id], 1);
  delete state.genesisOpen; // 1.4.2 persistence: from here on every character must be born to existing parents
  return state;
}

function campUnits(camp, rng, mult) {
  const L = camp.level;
  const base = { raiders: { light_cavalry: 40, spearman: 60, archer: 30 }, tribe: { militia: 120, spearman: 70, archer: 50 }, slavers: { militia: 80, light_cavalry: 30, archer: 40 }, horde: { light_cavalry: 110, archer: 60 } }[camp.kind];
  const u = {}; for (const t in base) u[t] = Math.round(base[t] * L * (0.8 + 0.4 * rng.next()) * mult);
  return u;
}
export { campUnits };

export const FAIR_START = 0.8;
export function provinceValue(p) {
  const t = TERRAIN[p.terrain];
  return (t.food * 1.5 + t.wood + t.stone + t.iron + t.housing * 1.5) * Math.sqrt(p.cells / 40) + (p.river ? 0.6 : 0) + (p.coastal ? 0.3 : 0) + (p.special ? 0.8 : 0);
}

function claim(state, k, p, isCapital) {
  const t = TERRAIN[p.terrain];
  p.owner = k.id; p.controller = k.id; p.type = 'core'; p.coreOf = [k.id];
  p.religion = k.religion; p.culture = k.culture; p.cultures = { [k.culture]: 1 };
  if (isCapital) {
    p.pop = Math.round(9000 * t.housing);
    p.buildings = startLevels({ farm: 5, lumber_mill: 3, quarry: 2, iron_mine: 1, houses: 4, warehouse: 2, market: 1, barracks: 2, archery_range: 1, fortress: 2, palace: 1, temple: 1, university: 1, town_hall: 1 }, true);
    p.garrison = { spearman: 350, archer: 250 };
    p.happiness = 75;
  } else {
    p.pop = Math.round(4500 * t.housing);
    p.buildings = startLevels({ farm: 3, lumber_mill: 2, quarry: 1, houses: 2, fortress: 1 }, false);
    p.garrison = { spearman: 140, archer: 100 };
    p.happiness = 65;
  }
  if (p.coastal && isCapital) p.buildings.harbor = 1;
  k.provinces.push(p.id);
}

export function bordering(state, a, b) { return neighborsOf(state, a).includes(b.id); }
export function neighborsOf(state, k) {
  const c = state._ncache && state._ncache.day === state.day ? state._ncache : (state._ncache = { day: state.day, n: {} });
  if (c.n[k.id]) return c.n[k.id];
  return (c.n[k.id] = rawNeighbors(state, k));
}
function rawNeighbors(state, k) {
  const s = new Set(); for (const pid of k.provinces) for (const n of state.provinces[pid].neighbors) { const o = state.provinces[n.id].owner; if (o !== null && o !== k.id) s.add(o); } return [...s];
}
function bfsHops(P) {
  return (a, b, max) => {
    if (a === b) return 0; let f = [a]; const seen = new Set([a]);
    for (let d = 1; d <= max; d++) { const nf = []; for (const c of f) for (const n of P[c].neighbors) { if (n.id === b) return d; if (!seen.has(n.id)) { seen.add(n.id); nf.push(n.id); } } f = nf; }
    return max + 1;
  };
}
