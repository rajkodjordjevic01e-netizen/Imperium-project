// Monthly character lifecycle: aging, deaths, births, marriages, nobles, loyalty, governor experience, succession,
// regencies, disputed successions and dynastic inheritance.
import { neighborsOf } from '../sim/newgame.js';
import { setRival, rivalOf, isRivalOf } from './kin.js';
import { age, isAdult, findLeader, canHold, availableForPost, createChar, createNoble, marry, deathChance, findHeir, courtOf, charLevel } from './characters.js';
import { ADULT_AGE } from '../data/characters.js';
import { GOVERNMENTS } from '../data/politics.js';
import { DAYS_PER_YEAR, clamp } from '../core/util.js';
import { chronicle, activity } from '../events/history.js';
import { transferProvince } from '../diplomacy/wars.js';
import { lvl } from '../economy/economy.js';
import { remember } from '../diplomacy/relations.js';
import { spawnRebellion } from '../territory/rebellion.js';
import { hasTreaty, addTreaty } from '../diplomacy/treaties.js';

export function lifecycleMonthly(state, rng) {
  // elected governments with fixed terms (Commonwealth): a new leader every N years
  for (const K of state.kingdoms) {
    const yrs = K.alive && GOVERNMENTS[K.government]?.electionYears;
    if (!yrs || state.day - (K.lastSuccession ?? 0) < yrs * DAYS_PER_YEAR) continue;
    const old = state.chars[K.rulerId];
    const { heir, share } = findHeir(state, K, K.rulerId);
    if (!heir) { K.lastSuccession = state.day; continue; }
    K.lastElectionShare = share ?? null;
    if (old) old.post = null;
    setRuler(state, K, heir, 'elected'); K.regent = null;
    if (K.lastElectionShare != null) K.legitimacy = Math.round(K.lastElectionShare * 100); // 1.3: the winner's share of the vote
    chronicle(state, 'succession', `${K.name} held its election. ${heir.name} replaces ${old ? old.name : 'the old leader'} at the head of the Commonwealth.`, [K.id], 2);
  }
  const chars = Object.values(state.chars);
  for (const c of chars) {
    if (!c.alive) continue;
    const K = c.kingdomId != null ? state.kingdoms[c.kingdomId] : null;
    // death
    if (rng.chance(deathChance(state, c, K?.mods.mortality) / 12)) { killChar(state, c, 'natural causes', rng); continue; }
    if (!K || !K.alive) continue;
    // births: married women 16..44 with living husband
    if (c.gender === 'f' && c.spouse != null && state.chars[c.spouse]?.alive) {
      const a = age(state, c);
      if (a >= ADULT_AGE && a <= 44 && c.children.length < 6 && rng.chance(0.3 / 12 * (a > 38 ? 0.4 : 1))) {
        const father = state.chars[c.spouse];
        const royalLine = father.dynasty === K.dynasty || c.dynasty === K.dynasty;
        const kid = createChar(state, rng, { culture: K.culture, gender: rng.chance(0.5) ? 'm' : 'f', dynasty: father.dynasty === K.dynasty || !royalLine ? father.dynasty : c.dynasty, kingdomId: father.kingdomId ?? c.kingdomId, born: state.day, father: father.id, mother: c.id, noble: father.noble && c.noble });
        { const hh = father.house && kid.dynasty === father.dynasty ? father.house : c.house && kid.dynasty === c.dynasty ? c.house : null; if (hh) { kid.house = hh; kid.spec = father.spec || c.spec; kid.noble = true; } } // 1.3 house members
        if (K.rulerId === father.id || K.rulerId === c.id) chronicle(state, 'birth', `A child, ${kid.name}, was born to ${state.chars[K.rulerId].name} of ${K.name}.`, [K.id], 1);
      }
    }
    // loyalty drift toward a target set by traits, posts and the ruler
    const ruler = state.chars[K.rulerId];
    if (c.id !== K.rulerId) {
      let target = 55 + (c.post ? 10 : 0) + (ruler?.traits.includes('charismatic') ? 8 : 0) - (ruler?.traits.includes('cruel') ? 6 : 0) + (K.legitimacy - 60) * 0.3 + (c.dynasty === K.dynasty ? 15 : 0) - (K.government === 'commonwealth' && c.noble ? 8 : 0);
      for (const t of c.traits) if (t === 'loyal') target += 25; else if (t === 'ambitious') target -= 15; else if (t === 'greedy') target -= 8;
      c.loyalty = clamp(c.loyalty + (target - c.loyalty) * 0.05, 0, 100);
    }
    // 1.4.2 gender law: a woman holding an office the law now bars her from is relieved (old saves); a sitting ruler keeps the throne
    if (c.gender === 'f' && c.post && c.post.type !== 'ruler') {
      const office = c.post.type === 'governor' ? 'governor' : c.post.type === 'general' || c.post.type === 'admiral' ? 'command' : null;
      if (office && !canHold(state, c, office, K, office === 'governor' && availableForPost(state, K).some((x) => x.gender !== 'f'))) releasePost(state, c);
    }
    // governors gain experience
    if (c.post?.type === 'governor') {
      const before = charLevel(c.xp.gov);
      c.xp.gov += 30;
      if (charLevel(c.xp.gov) > before) {
        const s = rng.pick(['admin', 'admin', 'diplomacy', 'intrigue']);
        c.skills[s] = Math.min(25, c.skills[s] + 1);
      }
    }
  }
  for (const K of state.kingdoms) {
    if (!K.alive) continue;
    // regency ends when the ruler comes of age
    if (K.regent != null) {
      const r = state.chars[K.rulerId];
      if (r && isAdult(state, r)) {
        K.regent = null;
        chronicle(state, 'regency', `${r.name} came of age and took personal rule of ${K.name}.`, [K.id], 2);
      } else if (!state.chars[K.regent]?.alive) K.regent = pickRegent(state, K);
    }
    // marriages at court (AI and player alike; the player can also arrange them manually)
    if (rng.chance(0.25)) arrangeCourtMarriage(state, K, rng);
    // 1.4.2 persistence: no nobles appear from nowhere any more; the court grows only by births and marriages
    // ambitious disloyal nobles plot
    for (const c of courtOf(state, K)) {
      if (c.id === K.rulerId || !isAdult(state, c) || c.loyalty > 20 || c.house) continue; // 1.3: house members plot through their house's conspiracy instead
      if (rng.chance(0.02 * (1 + (50 - K.stability) / 50))) {
        state.events.queued = state.events.queued || [];
        state.events.queued.push({ kid: K.id, type: 'conspiracy', char: c.id });
        break;
      }
    }
  }
}
function pickRegent(state, K) {
  const ruler = state.chars[K.rulerId];
  const mother = ruler && [ruler.mother, ruler.father].map((id) => state.chars[id]).find((c) => c?.alive && c.kingdomId === K.id && isAdult(state, c));
  if (mother) return mother.id;
  const court = courtOf(state, K).filter((c) => isAdult(state, c) && c.id !== K.rulerId).sort((a, b) => b.skills.admin + b.loyalty / 10 - a.skills.admin - a.loyalty / 10 || a.id - b.id);
  return court[0]?.id ?? null;
}
/**
 * 1.4.2 dynasty autonomy: families arrange their own marriages. Every realm's royal kin and noble houses marry among
 * themselves (or with neighbouring courts when nobody fits at home); the bride joins the groom's court. The player's
 * own dynasty is left alone: the player chooses those matches. Never creates a spouse out of nothing.
 */
function arrangeCourtMarriage(state, K, rng) {
  const playerDyn = K.isPlayer && !K.autoManage ? K.dynasty : null;
  const single = (k) => courtOf(state, k).filter((c) => c.spouse == null && isAdult(state, c) && age(state, c) < 45 && !c.captive && c.dynasty !== playerDyn && !(c.post?.type === 'ruler' && k.isPlayer && !k.autoManage));
  const here = single(K);
  const men = here.filter((c) => c.gender !== 'f').sort((a, b) => (b.dynasty === K.dynasty) - (a.dynasty === K.dynasty) || a.born - b.born);
  for (const m of men.slice(0, 2)) {
    const fits = (x) => x.gender === 'f' && x.dynasty !== m.dynasty && x.spouse == null && Math.abs(x.born - m.born) < 12 * DAYS_PER_YEAR;
    let w = here.find(fits);
    if (!w) { // look at neighbouring courts (not their ruling families: those marry through diplomacy)
      for (const nid of neighborsOf(state, K)) { const N = state.kingdoms[nid]; if (!N?.alive || N.id === K.id) continue; w = single(N).find((x) => fits(x) && x.dynasty !== N.dynasty); if (w) break; }
    }
    if (!w || !rng.chance(0.35)) continue;
    marry(state, m, w); w.kingdomId = m.kingdomId;
    if (m.house) { w.house = m.house; w.spec = m.spec; }
    here.splice(here.indexOf(w), 1);
    const notable = m.id === K.rulerId || findHeir(state, K).heir?.id === m.id || (m.house && state.houses?.[m.house]?.headId === m.id);
    if (notable) chronicle(state, 'marriage', `${m.name} of ${m.dynasty} married ${w.name} of ${w.dynasty}.`, [K.id], 1);
  }
}
/** Cross-kingdom royal marriage between a member of kingdom A and a member of kingdom B */
export function royalMarriage(state, a, b, ca, cb) {
  const A = state.kingdoms[a], B = state.kingdoms[b];
  marry(state, ca, cb);
  // the spouse moves to the court of the higher-ranked partner (ruler/heir stays)
  const heirA = findHeir(state, A).heir, heirB = findHeir(state, B).heir;
  const aStays = ca.id === A.rulerId || ca.id === heirA?.id;
  const mover = aStays ? cb : ca; const dest = aStays ? a : b;
  if (mover.post) mover.post = null;
  mover.kingdomId = dest;
  addTreaty(state, 'marriage', a, b, { chars: [ca.id, cb.id] });
  remember(state, a, b, 'royal_marriage'); remember(state, b, a, 'royal_marriage');
  for (const pid of [...A.provinces, ...B.provinces]) { const p = state.provinces[pid]; p.happiness = Math.min(120, p.happiness + 3); }
  chronicle(state, 'royal_marriage', `${ca.name} of ${A.name} wed ${cb.name} of ${B.name}, binding the two houses.`, [a, b], 3);
}

function releasePost(state, c) {
  if (c.post?.type === 'governor') { const p = state.provinces[c.post.pid]; if (p?.governor === c.id) p.governor = null; }
  if (c.post?.type === 'general') { const a = state.armies[c.post.army]; if (a?.general === c.id) a.general = null; }
  if (c.post?.type === 'admiral') { const f = state.fleets?.[c.post.fleet]; if (f?.admiral === c.id) f.admiral = null; }
  c.post = null;
}
export function killChar(state, c, cause, rng) {
  if (c.alive && state.stats?.counts) state.stats.counts.char_died = (state.stats.counts.char_died || 0) + 1;
  c.alive = false; c.died = state.day; c.deathCause = cause;
  const K = c.kingdomId != null ? state.kingdoms[c.kingdomId] : null;
  if (c.post?.type === 'governor') { const p = state.provinces[c.post.pid]; if (p && p.governor === c.id) { p.governor = null; p.happiness = Math.max(0, p.happiness - 5); } }
  if (c.post?.type === 'general') { const a = state.armies[c.post.army]; if (a && a.general === c.id) a.general = null; }
  c.post = c.post?.type === 'ruler' ? c.post : null;
  if (K && K.alive && K.rulerId === c.id) succession(state, K, c, rng);
  else if (K && K.regent === c.id) K.regent = pickRegent(state, K);
}
export function processDeathQueue(state, rng) {
  if (!state.deathQueue?.length) return;
  for (const id of state.deathQueue) {
    const c = state.chars[id];
    if (c && state.stats?.counts) state.stats.counts.char_died = (state.stats.counts.char_died || 0) + 1;
    const K = c && c.kingdomId != null ? state.kingdoms[c.kingdomId] : null;
    if (K?.alive && K.rulerId === c.id) succession(state, K, c, rng);
    else if (c) killChar(state, c, c.deathCause || 'battle', rng);
  }
  state.deathQueue = [];
}

const CLAIM_LEGIT = { direct: 0, elected: 0, tanist: -5, seniority: -3, grandchild: -5, sibling: -10, consort: -15, distant: -20, usurper: -35, none: -40 };
export function succession(state, K, dead, rng) {
  if (dead) dead.post = null;
  const { heir, claim, share } = findHeir(state, K, dead?.id);
  const deadName = dead ? dead.name : 'The ruler';
  // dynastic inheritance: no heir at home, but a child/grandchild rules elsewhere -> that realm inherits
  if (!heir || claim === 'usurper') {
    const kin = dead ? [...dead.children, ...dead.children.flatMap((id) => state.chars[id]?.children || [])].map((id) => state.chars[id]).filter((c) => c?.alive) : [];
    const foreign = kin.map((c) => state.kingdoms.find((k) => k.alive && k.id !== K.id && k.rulerId === c.id)).find((x) => x);
    if (foreign) {
      chronicle(state, 'inheritance', `${deadName} of ${K.name} died without an heir at home. By right of blood, ${foreign.name} inherits the realm.`, [K.id, foreign.id], 3);
      for (const pid of K.provinces.slice()) transferProvince(state, state.provinces[pid], foreign.id, 'inheritance');
      return;
    }
  }
  if (!heir) {
    // the realm falls to an existing noble (1.4.2 persistence: from this court, else invited from abroad)
    const n = findLeader(state, K);
    const nn = n || createNoble(state, rng, K); // last resort only if the world has no free adult left (counted in stats)
    nn.loyalty = 50; nn.kingdomId = K.id;
    setRuler(state, K, nn, 'usurper');
    chronicle(state, 'succession', `${deadName} of ${K.name} died with no heir. ${nn.name} of ${nn.dynasty} seized the throne.`, [K.id], 3);
    K.dynasty = nn.dynasty;
    return;
  }
  const oldDyn = K.dynasty;
  setRuler(state, K, heir, claim);
  if (claim === 'elected' && share != null) K.legitimacy = K.government === 'commonwealth' ? Math.round(share * 100) : Math.max(0, K.legitimacy - (share < 0.5 ? 10 : 0)); // 1.3: contested elections cost legitimacy
  if (heir.dynasty !== oldDyn) K.dynasty = heir.dynasty;
  const minor = !isAdult(state, heir);
  if (minor) { K.regent = pickRegent(state, K); }
  chronicle(state, 'succession', `${deadName} of ${K.name} died. ${heir.name} (${claim}) succeeded${minor ? ', under a regency' : ''}.`, [K.id], 3);
  // disputed succession: adult rivals with a claim and ambition may rise up
  const court = courtOf(state, K).filter((c) => c.id !== heir.id && isAdult(state, c));
  const rivals = court.filter((c) => isRivalOf(state, c, heir) || (dead && (c.father === dead.id || c.mother === dead.id)) || (c.dynasty === oldDyn && c.loyalty < 45) || (c.traits.includes('ambitious') && c.loyalty < 35));
  // 1.4.2 Rival bond: adult children of the dead who were passed over (not for an elder sibling) resent the new ruler
  if (dead) for (const c of court) if ((c.father === dead.id || c.mother === dead.id) && !(heir.father === dead.id || heir.mother === dead.id) && !rivalOf(state, c)) setRival(state, c, heir, 'passed over for the throne');
  const weak = CLAIM_LEGIT[claim] <= -10 || minor;
  if (rivals.length && K.provinces.length >= 3) {
    const rival = rivals.sort((a, b) => a.loyalty - b.loyalty)[0];
    const p = clamp((weak ? 0.35 : 0.08) + (50 - K.stability) / 150 + (rival.traits.includes('ambitious') ? 0.15 : 0) + (isRivalOf(state, rival, heir) ? 0.2 : 0) - rival.loyalty / 200, 0, 0.8);
    if (rng.chance(p)) {
      spawnRebellion(state, K, 'succession', rng, { leader: rival });
    } else if (weak) K.stability = Math.max(0, K.stability - 8);
  }
  // foreign houses with marriage ties notice
  for (const t of state.treaties) if (t.type === 'marriage' && (t.a === K.id || t.b === K.id)) { const o = t.a === K.id ? t.b : t.a; remember(state, K.id, o, 'supported_succession', 0.5); }
  if (!K.isPlayer) activity(state, K.id, `New ruler ${heir.name} takes the throne.`, `Succession (${claim}).`);
}
export function setRuler(state, K, c, claim) {
  if (c.post && c.post.type === 'governor') { const p = state.provinces[c.post.pid]; if (p) p.governor = null; }
  if (c.post && c.post.type === 'general') { const a = state.armies[c.post.army]; if (a) a.general = null; }
  c.kingdomId = K.id; c.post = { type: 'ruler' }; K.rulerId = c.id;
  K.legitimacy = clamp(70 + (CLAIM_LEGIT[claim] ?? -20), 0, 100);
  K.stability = clamp(K.stability - 5 + (CLAIM_LEGIT[claim] ?? -20) / 3, 0, 100);
  K.lastSuccession = state.day;
}
export { hasTreaty };
