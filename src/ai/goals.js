// 1.4.5 Goals (design section 8): every 12-24 months, or at once after a shock, the ruler picks 2-3 goals.
// Goal score = personality fit x urgency of the situation x memory push (grudges, lost land) x small randomness by
// difficulty. Prosper and Restore order are always on the list, so a calm realm has calm goals: nothing forces war.
import { GOALS, MIND, CONQUEST } from '../data/ai.js';
import { DAYS_PER_YEAR, clamp } from '../core/util.js';
import { militaryPower, blocPower } from '../diplomacy/actions.js';
import { warsOf, enemiesOf, canDeclareWar } from '../diplomacy/wars.js';
import { alliesOf, overlordOf, coalitionAgainst } from '../diplomacy/treaties.js';
import { dims } from '../diplomacy/relations.js';
import { coalitionWorthy } from '../diplomacy/standing.js';
import { bestCasusBelli } from '../diplomacy/casusbelli.js';
import { neighborsOf, provinceValue } from '../sim/newgame.js';
import { bordersProvince } from '../territory/expansion.js';
import { pendingCrown, canCrown } from '../culture/ranks.js';
import { TECH_IDS } from '../data/techs.js';
import { estimateBloc, estimatePower, knows, noise } from './perception.js';
import { grudge, lostLand, hasLesson } from './memory.js';
import { goldReserve } from './budget.js';
import { monthlyUpkeep } from './registry.js';
import { ministerErr } from './council.js';

const techTotal = (k) => { let n = 0; for (const t of TECH_IDS) n += k.techs[t] || 0; return n; };

/** What the ruler sees when choosing goals (all through perception and ministers' estimates). */
export function situation(state, k, mind, ad) {
  const err = ministerErr(state, mind, 'marshal', ad);
  const s = { day: state.day };
  s.power = militaryPower(state, k.id); s.bloc = blocPower(state, k.id);
  s.wars = warsOf(state, k.id); s.enemies = enemiesOf(state, k.id); s.atWar = s.wars.length > 0;
  s.neighbors = neighborsOf(state, k).filter((n) => state.kingdoms[n]?.alive && knows(state, k, n));
  s.overlord = overlordOf(state, k.id);
  s.allies = alliesOf(state, k.id);
  s.upkeep = monthlyUpkeep(k);
  s.treasuryMonths = k.res.gold / Math.max(30, s.upkeep);
  s.reserve = goldReserve(k);
  s.stability = k.stability ?? 50; s.legit = k.legitimacy ?? 60;
  s.unrest = k.provinces.filter((pid) => (state.provinces[pid].unrest || 0) > 40).length;
  s.hot = k.provinces.filter((pid) => (state.provinces[pid].unrest || 0) >= 70).length; // close to open revolt
  s.happy = k.stats?.happiness ?? 60;
  // threat: hostile-weighted estimated power of neighbours and enemies (allies count for a tenth)
  let threat = 0, worst = null, wv = 0;
  for (const n of new Set([...s.neighbors, ...s.enemies])) {
    const est = estimatePower(state, k, n, err);
    const d = dims(state, k.id, n), d2 = dims(state, n, k.id);
    const hf = s.enemies.includes(n) ? 1 : clamp((d.hostility + d2.hostility) / 120 + 0.15 - d.trust / 200, 0.05, 1);
    const t = est * hf * (s.allies.includes(n) ? 0.1 : 1);
    threat += t; if (t > wv) { wv = t; worst = n; }
  }
  s.threat = threat / Math.max(1, s.bloc); s.worst = worst;
  Object.defineProperty(s, 'lost', { value: lostLand(state, k), enumerable: false }); // province objects: never saved
  const mine = techTotal(k); let sum = 0, n = 0; for (const x of s.neighbors) { sum += techTotal(state.kingdoms[x]); n++; }
  s.techGap = n ? (sum / n - mine) / Math.max(5, mine) : 0;
  const foreign = k.provinces.filter((pid) => state.provinces[pid].religion !== k.religion).length;
  s.foreignFaith = k.provinces.length ? foreign / k.provinces.length : 0;
  s.sitesLost = (state.holySites || []).filter((h) => h.faith === k.religion && h.holder !== k.id && h.holder != null).length;
  const colonies = (k.techs.colonization || 0) > 0;
  s.freeLand = state.provinces.filter((p) => ((colonies && p.type === 'wild' && p.owner === null) || (p.type === 'independent' && p.owner === null)) && p.neighbors.some((x) => state.provinces[x.id].owner === k.id)).length;
  s.underCap = k.provinces.length < (k.mods?.adminCapTotal ?? 99) + 1;
  const myLands = new Set(k.provinces.map((pid) => state.provinces[pid].landmass));
  s.overseas = myLands.size > 1 || s.enemies.some((e) => state.kingdoms[e]?.provinces.every((pid) => !myLands.has(state.provinces[pid].landmass)));
  s.coastal = k.provinces.some((pid) => state.provinces[pid].coastal);
  s.crown = pendingCrown(state, k);
  if (s.crown) { const c = canCrown(state, k); if (!c.ok && (k.prestige || 0) < (c.prestige || 0)) s.crown = null; } // no way to get prestige quickly: not an aim yet
  s.err = err;
  return s;
}

const fit = (pers, G) => { let f = 1; for (const key in G.pers) f += G.pers[key] * ((pers[key] ?? 1) - 1); return Math.max(0.2, f); };
const ratioVs = (state, k, s, t) => s.bloc / Math.max(1, estimateBloc(state, k, t, s.err, 0.7));

/** Candidate goals with urgency, target and reason. */
function candidates(state, k, mind, s) {
  const out = [];
  const add = (type, urgency, target = null, reason = '') => { if (urgency > 0.05) out.push({ type, urgency, target, reason }); };
  const T = (id) => state.kingdoms[id];
  add('prosper', s.threat > 1 ? 0.5 : 1, null, s.threat > 1 ? 'Growing richer while watching the border.' : 'No pressing danger: grow richer.');
  if (s.threat > 0.6) add('secure', clamp((s.threat - 0.6) * 2.2, 0, 3), s.worst, `Threatened by ${T(s.worst)?.short || 'neighbours'} (${s.threat.toFixed(1)}x our strength).`);
  const order = (s.stability < 40 ? (50 - s.stability) / 12 : 0) + s.unrest * 0.25 + s.hot * 0.8 + (s.legit < 40 ? 0.6 : 0) + (s.happy < 45 ? (45 - s.happy) / 20 : 0);
  add('order', order, null, s.stability < 40 ? `Stability is only ${Math.round(s.stability)}.` : s.unrest ? `${s.unrest} restless provinces.` : 'Legitimacy is weak.');
  if (k.res.gold < 0 || s.treasuryMonths < 2) add('recover', k.res.gold < 0 ? 3 : (2 - s.treasuryMonths) * 1.2 + 0.3, null, k.res.gold < 0 ? 'The treasury is in debt.' : 'Less than two months of upkeep in the treasury.');
  const aggr = state.settings?.aggression ?? 1;
  // rest after war (D-120): wars of choice wait 3 years after the last war, full appetite only after 8 (scaled by patience)
  const pat = mind.pers?.patience ?? 1, since = mind.peaceSince == null ? Infinity : (state.day - mind.peaceSince) / DAYS_PER_YEAR;
  const rest = clamp((since - CONQUEST.restYears[0] * pat) / ((CONQUEST.restYears[1] - CONQUEST.restYears[0]) * pat), 0, 1);
  const canWar = state.day >= DAYS_PER_YEAR && s.overlord === null && !s.atWar;
  if (canWar) for (const t of s.neighbors) {
    const X = T(t); if (!X?.alive || s.allies.includes(t)) continue;
    const ratio = ratioVs(state, k, s, t);
    const g = grudge(state, k, t);
    const lost = s.lost.filter((p) => p.owner === t);
    const cb = bestCasusBelli(state, k.id, t, 'conquest').type;
    const odds = clamp((ratio - 0.9) * 1.1, 0, 2.2);
    if (lost.length && !hasLesson(state, k, t, 'reclaim')) add('reclaim', (0.7 + 0.3 * lost.length) * Math.min(1.5, odds) * aggr * (0.5 + 0.5 * rest), t, `${X.short} holds ${lost.map((p) => p.name).slice(0, 2).join(', ')}, once ours.`);
    if (g >= MIND.grudgeAt && !hasLesson(state, k, t, 'avenge')) add('avenge', (g - 45) / 25 * Math.min(1.5, odds) * aggr * rest, t, `A grudge against ${X.short} (${Math.round(g)}).`);
    if (ratio >= CONQUEST.armyRatio && !hasLesson(state, k, t, 'conquer')) {
      const border = X.provinces.filter((pid) => bordersProvince(state, k, state.provinces[pid])).reduce((a, pid) => a + provinceValue(state.provinces[pid]), 0);
      const okDecl = canDeclareWar(state, k.id, t);
      const blocked = !okDecl.ok && !/sphere|truce/i.test(okDecl.reason || '');
      if (!blocked) add('conquer', rest * (ratio - 1.2) * 0.8 * clamp(border / 12, 0.4, 1.6) * (cb !== 'none' ? 1.25 : 0.85) * (X.stability < 35 ? 1.2 : 1) * aggr, t, `Our forces are ${ratio.toFixed(1)}x ${X.short}'s; good land on the border${cb !== 'none' ? ', and a lawful claim' : ''}.`);
    }
  }
  if (s.freeLand && s.underCap && !s.atWar) add('expand', 0.6 + Math.min(0.8, s.freeLand * 0.12), null, `${s.freeLand} free lands within reach.`);
  if (s.crown) add('rank', s.crown.kind === 'confirm' ? 1.6 : 1.1, null, s.crown.kind === 'confirm' ? 'The new dynasty must be crowned.' : 'A higher rank is within reach.');
  if (s.foreignFaith > 0.15 || s.sitesLost) add('faith', s.foreignFaith * 2 + s.sitesLost * 0.4, null, s.sitesLost ? 'Holy sites lie in unbelievers\' hands.' : `${Math.round(s.foreignFaith * 100)}% of our provinces follow other faiths.`);
  if (s.threat > 0.5 || s.allies.length < 1) add('alliances', (s.threat > 0.5 ? 0.9 : 0.35) + (s.allies.length < 2 ? 0.3 : 0), null, s.threat > 0.5 ? 'Too weak to stand alone.' : 'Friends abroad.');
  for (const D of state.kingdoms) {
    if (!D.alive || D.id === k.id || s.allies.includes(D.id) || !knows(state, k, D.id) || !coalitionWorthy(state, D)) continue;
    const d = dims(state, k.id, D.id);
    if (s.neighbors.includes(D.id) || d.fear > 20 || d.hostility > 30) add('contain', 1.2 + (coalitionAgainst(state, D.id) ? 0.3 : 0), D.id, `${D.short} has grown too powerful.`);
  }
  if (s.overlord != null) { const lib = k.liberty || 0; const r = s.power / Math.max(1, estimatePower(state, k, s.overlord, s.err)); if (lib > 50 || r > 0.6) add('freedom', clamp(lib / 50 + r - 0.8, 0, 2.5), s.overlord, `Our overlord ${T(s.overlord)?.short} is within reach of defying.`); }
  if (s.overseas && s.coastal) add('sea', 1.0, null, 'Our business lies across the water.');
  if (s.techGap > 0.1) add('learning', clamp(s.techGap * 3, 0, 1.8), null, 'Our neighbours out-learn us.');
  else add('learning', 0.35, null, 'Knowledge is power.');
  return out;
}

/** Choose goals (keeps the forced "Win this war" goal while at war). */
export function chooseGoals(state, k, mind, s, ad, rng) {
  const pers = mind.pers || {};
  const cands = candidates(state, k, mind, s).map((c) => {
    const G = GOALS[c.type];
    const jitter = 1 + noise(state, 'goal:' + c.type, k.id, c.target ?? -1, 365) * ad.goalNoise;
    return { ...c, score: fit(pers, G) * c.urgency * jitter };
  }).sort((a, b) => b.score - a.score || (a.type < b.type ? -1 : 1));
  const chosen = [];
  for (const w of s.wars) chosen.push({ type: 'war', target: w.id, reason: `At war: ${w.name}.`, score: 3, since: state.day });
  const seen = new Set(chosen.map((g) => g.type));
  const realmTarget = new Set();
  for (const c of cands) {
    if (chosen.length >= MIND.maxGoals) break;
    if (seen.has(c.type)) continue;
    const G = GOALS[c.type];
    if (G.target === 'realm' && realmTarget.size >= 1 && ['conquer', 'avenge', 'reclaim'].includes(c.type)) continue; // one war aim at a time
    if (chosen.length >= MIND.minGoals && c.score < 0.35) break;
    const prev = (mind.goals || []).find((g) => g.type === c.type && g.target === c.target);
    chosen.push({ type: c.type, target: c.target, reason: c.reason, score: Math.round(c.score * 100) / 100, since: prev?.since ?? state.day, base: prev?.base ?? (c.type === 'expand' ? k.provinces.length : c.type === 'faith' ? s.foreignFaith : undefined) });
    seen.add(c.type); if (G.target === 'realm') realmTarget.add(c.target);
  }
  if (!chosen.some((g) => g.type !== 'war')) chosen.push({ type: 'prosper', target: null, reason: 'Grow richer.', score: 0.5, since: state.day });
  const tot = chosen.reduce((a, g) => a + g.score, 0) || 1;
  for (const g of chosen) g.weight = Math.round(Math.max(0.25, g.score / tot * chosen.length) * 100) / 100;
  void rng;
  return chosen;
}

/** Is the goal met (true), still open (false), or lost its reason ('drop')? */
export function goalStatus(state, k, g, s) {
  const X = g.target != null ? state.kingdoms[g.target] : null;
  switch (g.type) {
    case 'war': return state.wars.some((w) => w.id === g.target && w.active) ? false : true;
    case 'secure': return s.threat < 0.8 && state.day - g.since > DAYS_PER_YEAR ? true : false;
    case 'order': return s.stability > 55 && !s.unrest ? true : false;
    case 'recover': return s.treasuryMonths > 6 && k.res.gold > 0 ? true : false;
    case 'conquer': case 'avenge': case 'reclaim': case 'contain': case 'freedom':
      if (g.type === 'freedom') return s.overlord == null ? true : false;
      if (!X?.alive) return g.type === 'contain' ? true : 'drop';
      if (g.type === 'contain') return coalitionWorthy(state, X) ? false : true;
      if (g.type === 'reclaim') return s.lost.some((p) => p.owner === g.target) ? false : true;
      return false;
    case 'expand': return s.freeLand === 0 || !s.underCap || k.provinces.length > (g.base ?? 1e9) ? true : false;
    case 'rank': return s.crown ? false : true;
    case 'faith': return (s.foreignFaith < 0.1 || s.foreignFaith <= (g.base ?? 0) - 0.1) && !s.sitesLost ? true : false;
    case 'alliances': return s.allies.length >= 2 ? true : false;
    case 'sea': return s.overseas ? false : true;
    case 'learning': return s.techGap <= 0 && state.day - g.since > DAYS_PER_YEAR * 2 ? true : false;
    case 'prosper': return state.day - g.since > DAYS_PER_YEAR * 2 ? true : false;
  }
  return false;
}
/** Goal outcomes by type: [achieved, failed, set aside unmet]. */
export function goalTally(mind, type, i) { const b = (mind.stats.by || (mind.stats.by = {})); (b[type] || (b[type] = [0, 0, 0]))[i]++; }
export const goalName = (g) => GOALS[g.type]?.name || g.type;
