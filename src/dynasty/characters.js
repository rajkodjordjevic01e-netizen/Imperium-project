// Characters, families, aging, births, deaths, marriage and succession.
import { election } from '../nobles/houses.js';
import { TRAITS, TRAIT_IDS, ADULT_AGE } from '../data/characters.js';
import { personName, dynastyName } from '../world/names.js';
import { DAYS_PER_YEAR, clamp } from '../core/util.js';
import { GOVERNMENTS } from '../data/politics.js';
import { genderLawOf } from '../data/cultures.js';

export const age = (state, c) => Math.floor(((c.alive ? state.day : c.died) - c.born) / DAYS_PER_YEAR);
export const isAdult = (state, c) => age(state, c) >= ADULT_AGE;

export function createChar(state, rng, o) {
  const id = state.nextId++;
  // 1.4.2 persistence (Rajko): after world creation every character is born to existing parents. Anything else is
  // counted so the sim report and the dev invariant can prove it stays at zero.
  if (!state.genesisOpen && o.father == null && o.mother == null && state.stats) {
    const c = (state.stats.counts = state.stats.counts || {}); c.char_from_nothing = (c.char_from_nothing || 0) + 1;
  } else if (!state.genesisOpen && state.stats?.counts) state.stats.counts.char_born = (state.stats.counts.char_born || 0) + 1;
  const traits = [];
  const n = rng.weighted([1, 2, 3], (x) => [0.45, 0.4, 0.15][x - 1]);
  // inheritance: 35% chance to pass each parent trait
  for (const pid of [o.father, o.mother]) { const p = state.chars[pid]; if (p) for (const t of p.traits) if (rng.chance(0.35) && !traits.includes(t)) traits.push(t); }
  while (traits.length < n) { const t = rng.pick(TRAIT_IDS); if (!traits.includes(t) && !traits.includes(TRAITS[t].opposite)) traits.push(t); }
  const sk = () => clamp(Math.round(rng.gauss(6, 3)), 0, 20);
  const c = {
    id, name: o.name || personName(rng, o.culture, o.gender), dynasty: o.dynasty, kingdomId: o.kingdomId, gender: o.gender,
    born: o.born, died: null, alive: true, father: o.father ?? null, mother: o.mother ?? null, spouse: null, children: [],
    traits: traits.slice(0, 4), skills: { admin: sk(), martial: sk(), diplomacy: sk(), intrigue: sk() },
    loyalty: clamp(55 + traits.reduce((s, t) => s + (TRAITS[t].loyalty || 0), 0) + rng.int(-10, 10), 0, 100),
    xp: { gov: 0, gen: 0 }, health: clamp(70 + traits.reduce((s, t) => s + (TRAITS[t].health || 0), 0) + rng.int(-10, 10), 10, 100),
    noble: !!o.noble, culture: o.culture, post: null, deathCause: null,
  };
  state.chars[id] = c;
  if (state._chx && state._chx.day === state.day && state._chx.chars === state.chars) indexAdd(state._chx, c); // 1.4.3 index
  if (c.father != null && state.chars[c.father]) state.chars[c.father].children.push(id);
  if (c.mother != null && state.chars[c.mother]) state.chars[c.mother].children.push(id);
  return c;
}

export function marry(state, a, b) {
  a.spouse = b.id; b.spouse = a.id;
}

/** Create the initial royal family and court for a kingdom */
export function createRoyalFamily(state, rng, k) {
  const day = state.day;
  const dyn = dynastyName(rng, k.culture);
  rng.chance(0.82); const rg = 'm'; // 1.4.2 gender law: starting rulers are men (the draw is kept so the rest of world generation is unchanged)
  const ruler = createChar(state, rng, { culture: k.culture, gender: rg, dynasty: dyn, kingdomId: k.id, born: day - rng.int(24, 48) * DAYS_PER_YEAR });
  const sp = createChar(state, rng, { culture: k.culture, gender: rg === 'm' ? 'f' : 'm', dynasty: dynastyName(rng, k.culture), kingdomId: k.id, born: ruler.born + rng.int(-6, 6) * DAYS_PER_YEAR, noble: true });
  marry(state, ruler, sp);
  const [father, mother] = rg === 'm' ? [ruler, sp] : [sp, ruler];
  const nKids = rng.int(1, 4);
  const rulerAge = age(state, ruler);
  for (let i = 0; i < nKids; i++) {
    const ageK = Math.max(0, rulerAge - rng.int(18, 30) - i * 2);
    if (ageK < 0) continue;
    createChar(state, rng, { culture: k.culture, gender: rng.chance(0.5) ? 'm' : 'f', dynasty: father === ruler ? dyn : (rg === 'f' ? dyn : sp.dynasty), kingdomId: k.id, born: day - ageK * DAYS_PER_YEAR - rng.int(0, 300), father: father.id, mother: mother.id });
  }
  // a sibling
  if (rng.chance(0.6)) createChar(state, rng, { culture: k.culture, gender: rng.chance(0.5) ? 'm' : 'f', dynasty: dyn, kingdomId: k.id, born: ruler.born + rng.int(-5, 8) * DAYS_PER_YEAR });
  k.rulerId = ruler.id; k.dynasty = dyn;
  ruler.post = { type: 'ruler' };
  for (let i = 0; i < rng.int(2, 3); i++) createNoble(state, rng, k);
}

export function createNoble(state, rng, k) {
  const c = createChar(state, rng, { culture: k.culture, gender: rng.chance(0.75) ? 'm' : 'f', dynasty: dynastyName(rng, k.culture), kingdomId: k.id, born: state.day - rng.int(18, 45) * DAYS_PER_YEAR, noble: true });
  return c;
}

/**
 * 1.4.3 performance: a per-day index of living characters by realm and by house (state._chx, never saved). Full scans
 * over every character were a quarter of a late-game day. Lists keep id order; entries are re-checked on read, so a
 * death or departure the same day is respected; characters born today are appended by createChar.
 */
function indexAdd(x, c) {
  x.all.push(c);
  if (c.kingdomId != null) { let a = x.byK.get(c.kingdomId); if (!a) x.byK.set(c.kingdomId, (a = [])); a.push(c); }
  if (c.house != null) { let a = x.byH.get(c.house); if (!a) x.byH.set(c.house, (a = [])); a.push(c); }
}
export function charIndex(state) {
  let x = state._chx;
  if (!x || x.day !== state.day || x.chars !== state.chars) {
    x = state._chx = { day: state.day, chars: state.chars, all: [], byK: new Map(), byH: new Map() };
    for (const id in state.chars) { const c = state.chars[id]; if (c.alive) indexAdd(x, c); }
  }
  return x;
}
/** Living characters of a realm (id order). */
export const livingOf = (state, kid) => (charIndex(state).byK.get(kid) || []).filter((c) => c.alive && c.kingdomId === kid);
/** Living members of a noble house (id order). */
export const livingOfHouse = (state, hid) => (charIndex(state).byH.get(hid) || []).filter((c) => c.alive && c.house === hid);
/** Every living character (id order). */
export const livingAll = (state) => charIndex(state).all.filter((c) => c.alive);
/** Living members of the kingdom's court: ruling family + nobles */
export function courtOf(state, k) {
  return livingOf(state, k.id);
}
export function availableForPost(state, k, office = null) {
  const free = courtOf(state, k).filter((c) => isAdult(state, c) && !c.post && !c.captive); // 1.1: hostages can't serve
  if (!office) return free;
  const men = free.some((c) => c.gender !== 'f');
  return free.filter((c) => canHold(state, c, office, k, men)); // 1.4.2 gender law
}
/**
 * 1.4.2 persistence: an existing adult to lead a new realm (rebels, marches) or take an empty throne. Prefers the
 * given candidates, then the lowest-loyalty adults of the parent court (not its ruler or heir), then any adult
 * noble of the same culture abroad. Returns null only if the world has no free adult at all.
 */
export function findLeader(state, K, prefer = [], culture = K?.culture) {
  const heirId = K ? findHeirBy(state, K, null, () => true).heir?.id : null;
  const okc = (c) => c && c.alive && isAdult(state, c) && !c.captive && c.post?.type !== 'ruler' && c.id !== heirId && state.houses?.[c.house]?.headId !== c.id && canHold(state, c, 'ruler', { culture }, false);
  for (const c of prefer) if (okc(c)) return c;
  if (K) { const court = courtOf(state, K).filter(okc).sort((a, b) => a.loyalty - b.loyalty || a.id - b.id); if (court.length) return court[0]; }
  const all = livingAll(state);
  const abroad = all.filter((c) => okc(c) && c.noble && c.culture === culture).sort((a, b) => a.loyalty - b.loyalty || a.id - b.id);
  return abroad[0] || all.filter((c) => okc(c) && c.noble)[0] || null;
}

/** Annual death probability */
export function deathChance(state, c, mortalityMod) {
  const a = age(state, c);
  let p = a < 5 ? 0.02 : a < 16 ? 0.004 : a < 40 ? 0.006 : a < 50 ? 0.012 : a < 60 ? 0.03 : a < 70 ? 0.07 : a < 80 ? 0.16 : 0.35;
  p *= 1.6 - c.health / 100;
  p *= 1 + (mortalityMod || 0);
  return p;
}

/**
 * 1.4.2 gender law (Rajko): may this character hold an office of the realm? office: 'ruler' | 'governor' | 'command'.
 * 'male' cultures bar women outright; 'fallback' cultures let a woman rule or govern only when no eligible man exists
 * (pass maleAvailable), and command only where commandFallback is set. Regents, consorts, envoys and spymasters are open.
 */
export function canHold(state, c, office, k = null, maleAvailable = false) {
  if (!c || c.gender !== 'f') return true;
  const law = genderLawOf(k?.culture || c.culture);
  if (law.women !== 'fallback') return false;
  if (office === 'command' && !law.commandFallback) return false;
  return !maleAvailable;
}
/** Command (generals, admirals): only where the culture allows women to lead at all. */
export const mayCommand = (state, c, k) => canHold(state, c, 'command', k, false);
export const genderLawText = (culture) => { const L = genderLawOf(culture); return L.women !== 'fallback' ? 'Men only: women cannot rule, govern or command.' : `Men first: a woman may rule or govern only when no eligible man exists${L.commandFallback ? ', and may lead armies' : ''}.`; };
/** Determine the heir under the kingdom's succession law and gender law. Returns { heir, claim } */
export function findHeir(state, k, excludeId = null) {
  const male = findHeirBy(state, k, excludeId, (c) => c.gender !== 'f');
  if (male.heir || genderLawOf(k.culture).women !== 'fallback') return male;
  return findHeirBy(state, k, excludeId, () => true);
}
function findHeirBy(state, k, excludeId, ok) {
  // 1.3: the realm's succession law (Primogeniture, Seniority, Elective, Tanistry) overrides the government default
  const law = k.succession === 'elective' ? 'election' : k.succession || GOVERNMENTS[k.government]?.succession || 'primogeniture';
  const ruler = state.chars[k.rulerId];
  const alive = (id) => id != null && state.chars[id] && state.chars[id].alive && state.chars[id].id !== excludeId && state.chars[id].kingdomId === k.id && ok(state.chars[id]);
  const byAge = (a, b) => a.born - b.born;
  const court = courtOf(state, k).filter((c) => c.id !== excludeId && c.id !== k.rulerId && ok(c));
  if (law === 'election' && state.houses && Object.values(state.houses).some((h) => h.kingdomId === k.id && !h.gone)) {
    const e = election(state, k, excludeId); if (e?.heir && ok(e.heir)) return { heir: e.heir, claim: 'elected', share: e.share };
  }
  if (law === 'tanistry') { // the clan picks the strongest adult of the dynasty
    const fam = court.filter((c) => c.dynasty === k.dynasty && isAdult(state, c)).sort((a, b) => (b.skills.martial + b.skills.admin) - (a.skills.martial + a.skills.admin) || a.id - b.id);
    if (fam.length) return { heir: fam[0], claim: 'tanist' };
  }
  if (law === 'election') {
    const cands = court.filter((c) => isAdult(state, c));
    if (!cands.length) return { heir: null, claim: 'none' };
    cands.sort((a, b) => (b.skills.admin + b.skills.diplomacy + (b.dynasty === k.dynasty ? 3 : 0)) - (a.skills.admin + a.skills.diplomacy + (a.dynasty === k.dynasty ? 3 : 0)) || a.id - b.id);
    return { heir: cands[0], claim: 'elected' };
  }
  if (law === 'seniority') {
    const fam = court.filter((c) => c.dynasty === k.dynasty && isAdult(state, c)).sort(byAge);
    if (fam.length) return { heir: fam[0], claim: 'seniority' };
  }
  if (ruler) {
    const kids = ruler.children.map((id) => state.chars[id]).filter((c) => alive(c.id)).sort(byAge);
    if (kids.length) return { heir: kids[0], claim: 'direct' };
    const grand = ruler.children.flatMap((id) => state.chars[id].children).map((id) => state.chars[id]).filter((c) => alive(c.id)).sort(byAge);
    if (grand.length) return { heir: grand[0], claim: 'grandchild' };
    // siblings: other children of the ruler's parents
    const sibs = [ruler.father, ruler.mother].filter((x) => x != null).flatMap((pid) => state.chars[pid]?.children || []).filter((id, i, arr) => arr.indexOf(id) === i).map((id) => state.chars[id]).filter((c) => c && alive(c.id) && c.id !== ruler.id).sort(byAge);
    if (sibs.length) return { heir: sibs[0], claim: 'sibling' };
    const consort = state.chars[ruler.spouse];
    if (consort && alive(consort.id) && isAdult(state, consort)) return { heir: consort, claim: 'consort' };
  }
  const fam = court.filter((c) => c.dynasty === k.dynasty).sort(byAge);
  if (fam.length) return { heir: fam[0], claim: 'distant' };
  const nobles = court.filter((c) => isAdult(state, c)).sort((a, b) => (b.skills.admin + b.skills.martial) - (a.skills.admin + a.skills.martial) || a.id - b.id);
  if (nobles.length) return { heir: nobles[0], claim: 'usurper' };
  return { heir: null, claim: 'none' };
}

export function charLevel(xp) { return Math.min(20, Math.floor(Math.sqrt(xp / 50))); }
