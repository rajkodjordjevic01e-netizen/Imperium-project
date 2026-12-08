import { livingOf } from '../dynasty/characters.js';
import { aiUse } from '../dev/usage.js';
// 1.4 subjects and blocs: vassal types and liberty (the shared 1.3 loyalty formula), peaceful annexation,
// federation council, cohesion, common market, Federation Vault and Federation Army.
import { clamp, DAYS_PER_YEAR, aiControlled } from '../core/util.js';
import { VASSAL_TYPES, VASSALS, FEDERATION } from '../data/diplo.js';
import { loyaltyFormula } from '../nobles/houses.js';
import { rel, opinion } from './relations.js';
import { removeTreaty, federationOf, alliesOf } from './treaties.js';
import { warsOf, declareWar, transferProvince, isAtWar } from './wars.js';
import { powerScore, isGreatPower } from './standing.js';
import { chronicle } from '../events/history.js';
import { PERSONALITIES } from '../data/politics.js';
import { MARKET } from '../economy/market.js';
import { unitCount } from '../military/combat.js';

// ---------------------------------------------------------------- vassals
export const vtypeOf = (t) => (VASSAL_TYPES[t?.data?.vtype] ? t.data.vtype : 'feudal');
export const vassalTreaty = (state, overlord, vassal) => state.treaties.find((t) => t.type === 'vassal' && t.a === overlord && t.b === vassal);
/** Tribute rate: the type's rate, moved by the overlord's raise/lower orders (±5% steps). */
export const tributeRate = (t) => Math.max(0, VASSAL_TYPES[vtypeOf(t)].rate + (t.data.rateAdj || 0));

/** Liberty desire = 100 - loyalty (approved: power term 60 × ratio, capped at 40, inside the shared formula). */
export function vassalLoyalty(state, t) {
  const O = state.kingdoms[t.a], V = state.kingdoms[t.b];
  const ratio = powerScore(state, V.id) / Math.max(0.01, powerScore(state, O.id));
  const op = rel(state, V.id, O.id);
  const marriage = state.treaties.some((x) => x.type === 'marriage' && ((x.a === O.id && x.b === V.id) || (x.a === V.id && x.b === O.id)));
  return loyaltyFormula({
    base: 75, attitude: Math.round(op.trust * 0.3 - op.hostility * 0.4), cultureMatch: V.culture === O.culture, faithMatch: V.religion === O.religion,
    gifts: Math.round(t.data.gifts || 0),
    extra: [['Their power against yours', -Math.min(VASSALS.powerCap, VASSALS.powerTerm * ratio)], ['Tribute', -Math.round(tributeRate(t) * 100)],
      ['Overlord prestige', Math.min(15, Math.round((O.prestige || 0) / 10))], ['Overlord at war', warsOf(state, O.id).length ? -10 : 0],
      ['Royal marriage', marriage ? 8 : 0], ['Heir held as a ward', t.data.ward && state.chars[t.data.ward]?.alive ? 10 : 0], ['March: trusted with a border', vtypeOf(t) === 'march' ? 5 : 0]],
  });
}
export function setVassalType(state, k, vid, type) {
  const t = vassalTreaty(state, k.id, vid); if (!t || !VASSAL_TYPES[type]) return { ok: false, reason: 'Not your vassal.' };
  t.data.vtype = type; t.data.rateAdj = 0; state.kingdoms[vid].modsDirty = true; return { ok: true };
}
export function changeTribute(state, k, vid, dir) {
  const t = vassalTreaty(state, k.id, vid); if (!t) return { ok: false, reason: 'Not your vassal.' };
  if (vtypeOf(t) === 'march') return { ok: false, reason: 'A March pays no tribute.' };
  t.data.rateAdj = clamp((t.data.rateAdj || 0) + (dir > 0 ? 0.05 : -0.05), -VASSAL_TYPES[vtypeOf(t)].rate, 0.15);
  return { ok: true, rate: tributeRate(t) };
}
export function demandWard(state, k, vid) {
  const t = vassalTreaty(state, k.id, vid); if (!t) return { ok: false, reason: 'Not your vassal.' };
  const V = state.kingdoms[vid]; const heir = livingOf(state, vid).find((c) => c.dynasty === V.dynasty && c.id !== V.rulerId);
  if (!heir) return { ok: false, reason: 'They have no heir to send.' };
  if (vassalLoyalty(state, t).value < 40) return { ok: false, reason: 'They are too restless to hand over their heir.' };
  t.data.ward = heir.id; chronicle(state, 'vassal', `${heir.name} of ${V.name} was sent to the court of ${k.name} as a ward.`, [k.id, vid], 1);
  return { ok: true };
}
/** Does this vassal send troops to its overlord's war? (liberty over 50: no; Tributary never; March only in defence) */
export function vassalJoins(state, t, overlordAttacking) {
  const V = state.kingdoms[t.b]; if ((V.liberty || 0) > VASSALS.noTroopsAbove) return false;
  const ty = vtypeOf(t); if (ty === 'tributary') return false; if (ty === 'march' && overlordAttacking) return false;
  return true;
}
/** Peaceful annexation: after 10 years at liberty under 30, integration runs for 5 years. */
export function canIntegrate(state, k, vid) {
  const t = vassalTreaty(state, k.id, vid); if (!t) return { ok: false, reason: 'Not your vassal.' };
  if (t.data.annexStart != null) return { ok: false, reason: 'Integration is under way.' };
  const yrs = t.data.loyalSince == null ? 0 : (state.day - t.data.loyalSince) / DAYS_PER_YEAR;
  if (yrs < VASSALS.annexYears) return { ok: false, reason: `Needs 10 years at liberty under 30 (${yrs.toFixed(1)} so far).` };
  return { ok: true };
}
export function startIntegration(state, k, vid) {
  const c = canIntegrate(state, k, vid); if (!c.ok) return c;
  vassalTreaty(state, k.id, vid).data.annexStart = state.day;
  chronicle(state, 'annexation', `${k.name} began integrating ${state.kingdoms[vid].name}.`, [k.id, vid], 2);
  return { ok: true };
}

export function vassalsMonthly(state, rng) {
  for (const t of state.treaties.filter((x) => x.type === 'vassal')) {
    const O = state.kingdoms[t.a], V = state.kingdoms[t.b];
    if (!O?.alive || !V?.alive) continue;
    t.data.vtype = vtypeOf(t);
    if (aiControlled(O) && !t.data.aiTyped) { // AI overlords pick a type by personality and geography
      const P = PERSONALITIES[O.personality] || {};
      const frontier = V.provinces.some((pid) => state.provinces[pid].neighbors.some((n) => { const q = state.provinces[n.id]; return q.owner != null && q.owner !== O.id && q.owner !== V.id && opinion(state, O.id, q.owner) < -20; }));
      t.data.vtype = P.defense > 1.5 && frontier ? 'march' : P.trade > 1.5 ? 'tributary' : 'feudal'; t.data.aiTyped = true;
    }
    const L = vassalLoyalty(state, t);
    V.liberty = 100 - L.value; V.libertyParts = L.parts;
    if (t.data.gifts) t.data.gifts *= 0.97;
    if (V.liberty < VASSALS.annexBelow) t.data.loyalSince = t.data.loyalSince ?? state.day; else t.data.loyalSince = null;
    // integration in progress
    if (t.data.annexStart != null) {
      if (V.liberty >= 50) { t.data.annexStart = null; chronicle(state, 'annexation', `${V.name} resisted integration into ${O.name}.`, [O.id, V.id], 2); }
      else if (state.day - t.data.annexStart >= VASSALS.annexDuration) {
        chronicle(state, 'annexation', `${V.name} was peacefully integrated into ${O.name}.`, [O.id, V.id], 3);
        for (const pid of V.provinces.slice()) transferProvince(state, state.provinces[pid], O.id, 'annexation');
        continue;
      }
    }
    // AI overlords integrate loyal vassals when they can; AI vassals over 80 liberty rise, rivals may back them
    if (aiControlled(O) && t.data.annexStart == null && canIntegrate(state, O, V.id).ok && rng.chance(0.3) && startIntegration(state, O, V.id)?.ok !== false) aiUse(state, O, 'vassal_annex_start');
    if (aiControlled(O) && t.data.annexStart == null) vassalAI(state, O, V, t, rng);
    if (aiControlled(V) && V.liberty > VASSALS.rebelAbove && rng.chance(0.15)) {
      chronicle(state, 'independence', `${V.name} rose up against its overlord ${O.name}.`, [V.id, O.id], 3);
      const r = declareWar(state, V.id, O.id, 'independence', { name: `${V.short} War of Independence` });
      if (r.ok) { // a rival Great Power that dislikes the overlord may back the rising
        const backer = state.kingdoms.find((x) => x.alive && !x.isPlayer && x.id !== O.id && x.id !== V.id && isGreatPower(state, x.id) && opinion(state, x.id, O.id) < -20 && !isAtWar(state, x.id, V.id));
        if (backer && rng.chance(0.5)) { r.war.att.push(backer.id); chronicle(state, 'war_join', `${backer.name} backed ${V.name}'s bid for freedom.`, [backer.id, V.id], 2); }
      }
    }
  }
}

/** 1.4.2: AI overlords also tune tribute, take a ward, and release vassals that cost more than they give. Weighted by
 *  personality (greed = trade + aggression, care = diplomacy + honour), never locked out. */
function vassalAI(state, O, V, t, rng) {
  if (!rng.chance(0.25)) return; // checked about every 4 months
  const P = PERSONALITIES[O.personality] || {};
  const greed = ((P.trade || 1) + (P.aggression || 1)) / 2, care = ((P.diplomacy || 1) + (P.honor || 1)) / 2;
  const rate = tributeRate(t);
  if (vtypeOf(t) !== 'march') {
    if (V.liberty < 30 && rate < VASSAL_TYPES[vtypeOf(t)].rate + 0.15 && rng.chance(0.3 * greed)) { if (changeTribute(state, O, V.id, +1).ok) aiUse(state, O, 'vassal_tribute_set'); }
    else if (V.liberty > 60 && rate > 0 && rng.chance(0.3 * care)) { if (changeTribute(state, O, V.id, -1).ok) aiUse(state, O, 'vassal_tribute_set'); }
  }
  if (t.data.ward == null && V.liberty < 50 && rng.chance(0.1) && demandWard(state, O, V.id).ok) aiUse(state, O, 'vassal_ward');
  // a restless vassal far from home whose rising looks likely is let go before it costs a war (diplomats most often)
  if (V.liberty > 75 && powerScore(state, V.id) > powerScore(state, O.id) * 0.35 && rng.chance(0.15 * care)) {
    const tr = state.treaties.find((x) => x.type === 'vassal' && x.a === O.id && x.b === V.id);
    if (tr) { removeTreaty(state, tr); V.overlord = null; chronicle(state, 'vassal', `${O.name} released ${V.name} from vassalage rather than fight for it.`, [O.id, V.id], 2); aiUse(state, O, 'vassal_release'); }
  }
}

// ---------------------------------------------------------------- federations
export function initFederation(f) {
  if (f.cohesion == null) f.cohesion = FEDERATION.cohesionStart;
  if (!f.vault) f.vault = { level: 0, gold: 0, deposits: {} };
  return f;
}
const fedPower = (state, f) => f.members.reduce((a, m) => a + powerScore(state, m), 0);
/** Council vote: power-weighted, plus weight for voluntary deposits. Each member votes yes when `want(m)` is true. Returns yes share 0-1. */
export function councilVote(state, f, want) {
  let yes = 0, tot = 0;
  const depTot = Object.values(f.vault?.deposits || {}).reduce((a, b) => a + b, 0) || 1;
  for (const m of f.members) { const w = powerScore(state, m) + 0.5 * ((f.vault?.voluntary?.[m] || 0) / depTot) * f.members.length; tot += w; if (want(m)) yes += w; }
  return tot ? yes / tot : 0;
}
export const vaultCap = (f) => (f.vault.level ? FEDERATION.vaultCapacity[f.vault.level - 1] : 5000);
export const fedArmyCap = (f) => FEDERATION.armyBase + FEDERATION.armyPerVault * (f.vault?.level || 0);
export const fedArmy = (state, f) => (f.armyId != null ? state.armies[f.armyId] : null);

export function deposit(state, k, gold) {
  const f = federationOf(state, k.id); if (!f) return { ok: false, reason: 'Not in a federation.' };
  initFederation(f); gold = Math.min(gold, k.res.gold, Math.max(0, vaultCap(f) - f.vault.gold)); if (gold <= 0) return { ok: false, reason: 'The vault is full.' };
  k.res.gold -= gold; f.vault.gold += gold; f.vault.deposits[k.id] = (f.vault.deposits[k.id] || 0) + gold; (f.vault.voluntary = f.vault.voluntary || {})[k.id] = (f.vault.voluntary[k.id] || 0) + gold;
  return { ok: true, gold };
}
/** The host capital falls: the conqueror loots 30% of the vault. Called from transferProvince. */
export function sackVault(state, p, conqueror) {
  for (const f of state.federations) {
    if (state.kingdoms[f.leader]?.capital !== p.id || !f.vault?.gold) continue;
    const g = f.vault.gold * FEDERATION.sackShare; f.vault.gold -= g; if (conqueror != null && state.kingdoms[conqueror]) state.kingdoms[conqueror].res.gold += g;
    f.vault.looted = state.day;
    chronicle(state, 'federation', `${state.kingdoms[conqueror]?.name || 'Enemies'} sacked the vault of the ${f.name} (${Math.round(g)} gold).`, [conqueror, f.leader].filter((x) => x != null), 3);
  }
}
function splitFederation(state, f, why) {
  const tot = Object.values(f.vault.deposits).reduce((a, b) => a + b, 0) || 1;
  for (const m of f.members) if (state.kingdoms[m]?.alive) state.kingdoms[m].res.gold += f.vault.gold * (f.vault.deposits[m] || 0) / tot;
  const a = fedArmy(state, f); if (a) delete state.armies[a.id];
  state.federations = state.federations.filter((x) => x !== f);
  chronicle(state, 'federation', `The ${f.name} broke apart (${why}); its vault was shared out by deposits.`, f.members, 3);
}
export function federationsMonthly(state, rng) {
  for (const f of state.federations.slice()) {
    initFederation(f);
    f.members = f.members.filter((m) => state.kingdoms[m]?.alive);
    if (f.members.length < 2) { splitFederation(state, f, 'too few members'); continue; }
    // the largest member presides
    // (1.4: a member that hosted an election with prestige presides for 5 years)
    const elected = f.elected && f.elected.until > state.day && f.members.includes(f.elected.kid) ? f.elected.kid : null;
    const pres = elected ?? f.members.slice().sort((a, b) => powerScore(state, b) - powerScore(state, a))[0];
    if (pres !== f.leader) { f.leader = pres; const a = fedArmy(state, f); if (a) a.owner = pres; }
    // mandatory deposits 2% of income; merchants add more
    for (const m of f.members) {
      const K = state.kingdoms[m]; const inc = Math.max(0, (K.stats?.prod?.gold || 0) * 30);
      let g = inc * FEDERATION.deposit; if (!K.isPlayer && PERSONALITIES[K.personality]?.trade > 1.5) g *= 2;
      g = Math.min(g, Math.max(0, K.res.gold), Math.max(0, vaultCap(f) - f.vault.gold));
      if (g > 0) { K.res.gold -= g; f.vault.gold += g; f.vault.deposits[m] = (f.vault.deposits[m] || 0) + g; if (g > inc * FEDERATION.deposit) (f.vault.voluntary = f.vault.voluntary || {})[m] = (f.vault.voluntary[m] || 0) + g - inc * FEDERATION.deposit; }
    }
    // vault level up from the vault itself (council agrees when the vault is near full)
    const L = f.vault.level; if (L < FEDERATION.vaultLevels && f.vault.gold >= Math.max(FEDERATION.vaultCost[L], vaultCap(f) * 0.8)) { f.vault.gold -= FEDERATION.vaultCost[L]; f.vault.level++; chronicle(state, 'federation', `The ${f.name} raised its vault to level ${f.vault.level}.`, f.members, 1); }
    // cohesion
    let d = FEDERATION.baseGain + FEDERATION.perVault * f.vault.level / 5;
    for (let i = 0; i < f.members.length; i++) for (let j = i + 1; j < f.members.length; j++) if (opinion(state, f.members[i], f.members[j]) < -20) d += FEDERATION.rivalry;
    const tp = fedPower(state, f) || 1; if (f.members.some((m) => powerScore(state, m) / tp > FEDERATION.dominantShare)) d += FEDERATION.dominant;
    f.cohesion = clamp(f.cohesion + d, 0, 100);
    // council spending: bail out a member deep in debt or starving
    for (const m of f.members) { const K = state.kingdoms[m]; if (K.res.gold < -500 && f.vault.gold > 2000 && councilVote(state, f, (x) => x === m || opinion(state, x, m) > 0) > 0.5) { const g = Math.min(f.vault.gold * 0.25, -K.res.gold); f.vault.gold -= g; K.res.gold += g; chronicle(state, 'federation', `The ${f.name} bailed out ${K.name} (${Math.round(g)} gold).`, f.members, 1); } }
    // a greedy president may embezzle; spies may notice
    const P = state.kingdoms[f.leader];
    if (!P.isPlayer && PERSONALITIES[P.personality]?.honor < 0.7 && f.vault.gold > 5000 && rng.chance(0.02)) {
      const g = f.vault.gold * (FEDERATION.embezzle[0] + rng.next() * (FEDERATION.embezzle[1] - FEDERATION.embezzle[0])); f.vault.gold -= g; P.res.gold += g;
      if (rng.chance(0.35)) { f.cohesion = Math.max(0, f.cohesion + FEDERATION.embezzleCohesion); chronicle(state, 'federation', `${P.name} was caught embezzling from the ${f.name}.`, f.members, 2); }
    }
    fedArmyMonthly(state, f);
    if (f.cohesion < FEDERATION.splitBelow) splitFederation(state, f, 'cohesion collapsed');
  }
}
/** Federation Army: raised in federation wars from members' people (by deposits), paid by the vault; deserts when it is empty. */
function fedArmyMonthly(state, f) {
  const P = state.kingdoms[f.leader]; let a = fedArmy(state, f);
  const fedWar = warsOf(state, f.leader).find((w) => w.fed === f.id);
  if (a && !state.armies[a.id]) { f.armyId = null; a = null; }
  if (a) {
    const n = unitCount(a.units), up = n * FEDERATION.upkeepPerMan;
    if (f.vault.gold >= up) f.vault.gold -= up; else for (const t in a.units) a.units[t] = Math.floor(a.units[t] * (1 - FEDERATION.emptyDesertion));
    if (!fedWar && !a.path.length) { // disbanded at peace: men go home
      delete state.armies[a.id]; f.armyId = null; return;
    }
  }
  if (!fedWar) return;
  const cap = fedArmyCap(f), have = a ? unitCount(a.units) : 0;
  const want = Math.min(cap - have, Math.floor(f.vault.gold / FEDERATION.recruitCostPerMan / 2));
  if (want < 200) return;
  const tot = Object.values(f.vault.deposits).reduce((x, y) => x + y, 0) || 1;
  let raised = 0;
  for (const m of f.members) {
    const K = state.kingdoms[m]; const share = Math.floor(want * (f.vault.deposits[m] || 0) / tot);
    const p = state.provinces[K.capital]; const take = Math.min(share, Math.floor((p.pop || 0) * 0.01)); if (take <= 0) continue;
    p.pop -= take; raised += take;
  }
  if (raised < 100) return;
  f.vault.gold -= raised * FEDERATION.recruitCostPerMan;
  if (!a) { a = { id: state.nextId++, owner: f.leader, name: `${f.name} Army`, units: {}, loc: P.capital, path: [], progress: 0, general: null, morale: 100, formation: 'balanced', stance: 'attack', task: null, supply: 1, home: P.capital, created: state.day, fed: f.id }; state.armies[a.id] = a; f.armyId = a.id; }
  a.units.spearman = (a.units.spearman || 0) + Math.round(raised * 0.5); a.units.archer = (a.units.archer || 0) + Math.round(raised * 0.3); a.units.light_cavalry = (a.units.light_cavalry || 0) + Math.round(raised * 0.2);
}
/** Federation war: the president asks the council; members join when the vote passes. */
export function federationWar(state, k, target) {
  const f = federationOf(state, k.id); if (!f || f.leader !== k.id) return { ok: false, reason: 'Only the president can call a federation war.' };
  if (f.members.includes(target)) return { ok: false, reason: 'A federation never fights its own members.' };
  const yes = councilVote(state, f, (m) => m === k.id || opinion(state, m, target) < 0);
  if (yes < 0.5) return { ok: false, reason: `The council voted it down (${Math.round(yes * 100)}% in favour).` };
  const r = declareWar(state, k.id, target, 'conquest'); if (!r.ok) return r;
  r.war.fed = f.id;
  for (const m of f.members) if (m !== k.id && !r.war.att.includes(m) && !r.war.def.includes(m)) r.war.att.push(m);
  return r;
}
/** Admission vote (used by the federation proposal). */
export const admissionPasses = (state, f, kid) => councilVote(state, f, (m) => opinion(state, m, kid) > 0) > 0.5;

/** Modifiers: March defence, common market (half market fees). */
export function subjectMods(state, k, put) {
  const t = state.treaties.find((x) => x.type === 'vassal' && x.b === k.id);
  if (t && vtypeOf(t) === 'march') put('March vassal', 'unitHp', VASSAL_TYPES.march.defense);
  if (federationOf(state, k.id)) put('Federation common market', 'marketFee', -MARKET.baseFee * FEDERATION.marketFee);
}
export { alliesOf, removeTreaty };
