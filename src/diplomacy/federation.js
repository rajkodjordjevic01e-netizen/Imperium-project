// 1.4.7 federation rework (docs/DESIGN_1_4_7_DIPLOMACY.md section 2, approved by Rajko 2026-12-09).
// Founding by two allied/friendly realms, a member cap from the size of the world, dues and arrears, an 11-level vault
// with a milestone per level, withdrawals and loans by council vote, federation wars against a realm, a coalition or a
// rival federation, and rival federations (every federation is the rival of every other one: -10 opinion, standing CB).
import { FEDERATION, FED } from '../data/diplo.js';
import { clamp, DAYS_PER_YEAR, aiControlled } from '../core/util.js';
import { book, toPeople } from '../economy/coin.js';
import { chronicle, notify } from '../events/history.js';
import { opinion, remember } from './relations.js';
import { federationOf, alliesOf, coalitionsOf } from './treaties.js';
import { powerScore } from './standing.js';
import { areRivals } from './rivals.js';
import { addHonor } from './standing.js';
import { declareWar, joinWar, warsOf } from './wars.js';

export const fedLevel = (f) => f?.vault?.level || 0;
export const hasMilestone = (f, lvl) => fedLevel(f) >= lvl;
export const fedOfKid = (state, kid) => federationOf(state, kid);
const living = (state) => state.kingdoms.filter((k) => k.alive && k.id >= 0).length;
/** Max members = living realms / 6, rounded, 3..10. */
export const fedMaxMembers = (state) => clamp(Math.round(living(state) / FED.membersPerRealms), FED.membersMin, FED.membersMax);
export const monthlyIncome = (K) => Math.max(0, (K.stats?.prod?.gold || 0) * 30);

export function ensureFed(f) {
  if (f.cohesion == null) f.cohesion = FEDERATION.cohesionStart;
  if (!f.vault) f.vault = { level: 0, gold: 0, deposits: {} };
  f.contrib = f.contrib || {};   // voluntary share of income, 0..0.25
  f.arrears = f.arrears || {};   // gold owed
  f.withdrawn = f.withdrawn || {};
  f.lastAsk = f.lastAsk || {};
  f.loans = f.loans || [];
  f.votes = f.votes || [];
  return f;
}

// ---------------------------------------------------------------- council
/** Power-weighted vote (plus weight for voluntary deposits). want(m) -> true/false. Records the vote. */
export function fedVote(state, f, what, want) {
  ensureFed(f);
  let yes = 0, tot = 0; const by = {};
  const depTot = Object.values(f.vault?.deposits || {}).reduce((a, b) => a + b, 0) || 1;
  for (const m of f.members) {
    const w = powerScore(state, m) + 0.5 * ((f.vault?.voluntary?.[m] || 0) / depTot) * f.members.length;
    const v = !!want(m); by[m] = v; tot += w; if (v) yes += w;
  }
  const share = tot ? yes / tot : 0, passed = share > 0.5;
  f.votes.push({ day: state.day, what, share: Math.round(share * 100), passed, by });
  if (f.votes.length > 10) f.votes.splice(0, f.votes.length - 10);
  return { share, passed, by };
}

// ---------------------------------------------------------------- founding and joining
/** Two realms may found a federation: allied, or each thinks +50 of the other; not rivals; neither in one already. */
export function canFound(state, a, b) {
  const A = state.kingdoms[a], B = state.kingdoms[b];
  if (!A?.alive || !B?.alive || a === b || b < 0) return { ok: false, reason: 'Invalid realm.' };
  if (federationOf(state, a)) return { ok: false, reason: 'You already belong to a federation.' };
  if (federationOf(state, b)) return { ok: false, reason: 'They already belong to a federation.' };
  if (areRivals(state, a, b)) return { ok: false, reason: 'You cannot sign a treaty with a rival.' };
  const allied = state.treaties.some((t) => t.type === 'alliance' && ((t.a === a && t.b === b) || (t.a === b && t.b === a)));
  if (!allied && (opinion(state, a, b) < FED.foundOpinion || opinion(state, b, a) < FED.foundOpinion)) return { ok: false, reason: `Allied, or opinion of +${FED.foundOpinion} both ways, is needed.` };
  return { ok: true };
}
/** May `by` invite `kid` into its federation? (the council vote and the invitee's answer come after) */
export function canInvite(state, by, kid) {
  const f = federationOf(state, by); if (!f) return { ok: false, reason: 'Not in a federation.' };
  const K = state.kingdoms[kid]; if (!K?.alive || kid < 0) return { ok: false, reason: 'Invalid realm.' };
  if (f.members.includes(kid)) return { ok: false, reason: 'Already a member.' };
  if (federationOf(state, kid)) return { ok: false, reason: 'They already belong to a federation.' };
  const cap = fedMaxMembers(state); if (f.members.length >= cap) return { ok: false, reason: `The federation is full (${f.members.length}/${cap}).` };
  const r = f.members.find((m) => areRivals(state, m, kid)); if (r != null) return { ok: false, reason: `${K.short || K.name} is the rival of ${state.kingdoms[r].short || state.kingdoms[r].name}.` };
  return { ok: true };
}
/** The invitation vote: members who think well of the invitee vote yes (the proposer always does). */
export const inviteVote = (state, f, by, kid) => fedVote(state, f, `admit ${state.kingdoms[kid].name}`, (m) => m === by || opinion(state, m, kid) > 0);

// ---------------------------------------------------------------- money
export const vaultCapOf = (f) => (fedLevel(f) ? FED.capacity[fedLevel(f) - 1] : FED.capacity0);
export const fedArmyCapOf = (f) => FEDERATION.armyBase + FEDERATION.armyPerVault * fedLevel(f);
/** Monthly dues (5%) and voluntary contributions (0-25%); what cannot be paid of the dues is owed (arrears). */
function dues(state, f) {
  for (const m of f.members) {
    const K = state.kingdoms[m]; const inc = monthlyIncome(K);
    const room = () => Math.max(0, vaultCapOf(f) - f.vault.gold);
    // arrears first
    let owe = f.arrears[m] || 0;
    if (owe > 0) { const g = Math.min(owe, Math.max(0, K.res.gold), room()); if (g > 0) { pay(state, f, K, g, false); owe -= g; } f.arrears[m] = owe > 0.5 ? owe : 0; }
    if (room() <= 0) continue; // vault full: dues stop, nothing is owed
    const due = Math.min(inc * FED.dues, room());
    const paid = Math.min(due, Math.max(0, K.res.gold));
    if (paid > 0) pay(state, f, K, paid, false);
    if (due - paid > 0.5) f.arrears[m] = (f.arrears[m] || 0) + (due - paid);
    const vol = Math.min(inc * clamp(f.contrib[m] || 0, 0, FED.voluntaryMax), room(), Math.max(0, K.res.gold));
    if (vol > 0 && !(f.arrears[m] > 0)) pay(state, f, K, vol, true);
  }
}
function pay(state, f, K, g, voluntary) {
  book(state, K, -g); f.vault.gold += g; f.vault.deposits[K.id] = (f.vault.deposits[K.id] || 0) + g;
  if (voluntary) (f.vault.voluntary = f.vault.voluntary || {})[K.id] = (f.vault.voluntary[K.id] || 0) + g;
}
export const inArrears = (f, kid) => (f.arrears?.[kid] || 0) > 0.5;
/** Set a member's voluntary contribution (0-25% of income). */
export function setContribution(state, k, share) {
  const f = federationOf(state, k.id); if (!f) return { ok: false, reason: 'Not in a federation.' };
  ensureFed(f); f.contrib[k.id] = clamp(Math.round(share * 100) / 100, 0, FED.voluntaryMax);
  return { ok: true };
}

// ---------------------------------------------------------------- vault levels
export function canRaiseVault(state, k) {
  const f = federationOf(state, k.id); if (!f) return { ok: false, reason: 'Not in a federation.' };
  ensureFed(f); const L = fedLevel(f); if (L >= FED.levels) return { ok: false, reason: 'The vault is at its highest level.' };
  if (f.vault.gold < FED.cost[L]) return { ok: false, reason: `The vault needs ${FED.cost[L]} gold (holds ${Math.round(f.vault.gold)}).` };
  return { ok: true, cost: FED.cost[L], level: L + 1 };
}
/** A member proposes the next vault level; the council votes (members vote yes when the vault is 80% full or they proposed). */
export function proposeVaultLevel(state, k) {
  const c = canRaiseVault(state, k); if (!c.ok) return c;
  const f = federationOf(state, k.id);
  const full = f.vault.gold >= vaultCapOf(f) * FED.aiLevelAt;
  const v = fedVote(state, f, `raise the vault to level ${c.level}`, (m) => m === k.id || full || opinion(state, m, k.id) > 20);
  if (!v.passed) return { ok: false, reason: `The council voted it down (${Math.round(v.share * 100)}% in favour).` };
  f.vault.gold -= c.cost; toPeople(state, state.kingdoms[f.leader], c.cost); f.vault.level = c.level;
  chronicle(state, 'federation', `The ${f.name} raised its vault to level ${c.level}: ${FED.milestones[c.level - 1]}.`, f.members, 2);
  return { ok: true, msg: `The vault is now level ${c.level}.` };
}

// ---------------------------------------------------------------- withdrawals
/** The most a member may ask for: 30% of the vault for the strongest, scaled by power for the others. */
export function withdrawLimit(state, f, kid) {
  const strongest = Math.max(...f.members.map((m) => powerScore(state, m)), 1e-9);
  return Math.floor(f.vault.gold * FED.withdrawShare * Math.min(1, powerScore(state, kid) / strongest));
}
export function canWithdraw(state, k, amount) {
  const f = federationOf(state, k.id); if (!f) return { ok: false, reason: 'Not in a federation.' };
  ensureFed(f);
  if (inArrears(f, k.id)) return { ok: false, reason: 'You are in arrears: pay what you owe first.' };
  const since = state.day - (f.lastAsk[k.id] ?? -1e9); if (since < FED.withdrawCooldown) return { ok: false, reason: `You may ask again in ${FED.withdrawCooldown - since} days.` };
  const lim = withdrawLimit(state, f, k.id);
  if (!(amount > 0)) return { ok: false, reason: 'Ask for some gold.' };
  if (amount > lim) return { ok: false, reason: `At most ${lim} gold.` };
  return { ok: true, limit: lim };
}
/** How a member votes on a withdrawal: yes if it thinks well of the asker and the asker has paid in at least that much. */
const withdrawYes = (state, f, m, asker, amount) => m === asker || (opinion(state, m, asker) > 0 && (f.vault.deposits[asker] || 0) - (f.withdrawn[asker] || 0) >= amount);
export function requestWithdrawal(state, k, amount) {
  const c = canWithdraw(state, k, amount); if (!c.ok) return c;
  const f = federationOf(state, k.id);
  f.lastAsk[k.id] = state.day;
  if (amount > f.vault.gold * FED.bigShare) f.cohesion = clamp(f.cohesion + FED.bigCohesion, 0, 100);
  const v = fedVote(state, f, `${k.name} withdraws ${Math.round(amount)} gold`, (m) => withdrawYes(state, f, m, k.id, amount));
  if (!v.passed) {
    for (const m of f.members) if (m !== k.id && !v.by[m]) remember(state, k.id, m, 'vault_refused');
    return { ok: false, reason: `The council refused (${Math.round(v.share * 100)}% in favour).` };
  }
  f.vault.gold -= amount; book(state, k, amount); f.withdrawn[k.id] = (f.withdrawn[k.id] || 0) + amount;
  if (state.stats) { const st = state.stats.fed || (state.stats.fed = {}); st.withdrawals = (st.withdrawals || 0) + 1; st.withdrawn = (st.withdrawn || 0) + amount; }
  chronicle(state, 'federation', `The ${f.name} paid ${Math.round(amount)} gold from its vault to ${k.name}.`, [k.id], 1);
  return { ok: true, msg: `The council agreed: ${Math.round(amount)} gold.` };
}

// ---------------------------------------------------------------- loans (vault level 6)
export function canBorrow(state, k, amount) {
  const f = federationOf(state, k.id); if (!f) return { ok: false, reason: 'Not in a federation.' };
  ensureFed(f);
  if (!hasMilestone(f, FED.at.loans)) return { ok: false, reason: `Loans need vault level ${FED.at.loans}.` };
  if (inArrears(f, k.id)) return { ok: false, reason: 'You are in arrears.' };
  if (f.loans.some((l) => l.kid === k.id)) return { ok: false, reason: 'You already have a loan.' };
  const max = Math.floor(f.vault.gold * FED.loanShare);
  if (!(amount > 0) || amount > max) return { ok: false, reason: `Up to ${max} gold.` };
  return { ok: true, max };
}
export function takeLoan(state, k, amount) {
  const c = canBorrow(state, k, amount); if (!c.ok) return c;
  const f = federationOf(state, k.id);
  const total = amount * (1 + FED.loanRate * FED.loanMonths / 12);
  f.loans.push({ kid: k.id, principal: amount, monthly: total / FED.loanMonths, left: FED.loanMonths, day: state.day });
  f.vault.gold -= amount; book(state, k, amount);
  if (state.stats) { const st = state.stats.fed || (state.stats.fed = {}); st.loans = (st.loans || 0) + 1; }
  chronicle(state, 'federation', `${k.name} borrowed ${Math.round(amount)} gold from the vault of the ${f.name}.`, [k.id], 1);
  return { ok: true, msg: `Borrowed ${Math.round(amount)} gold, ${Math.round(total / FED.loanMonths)} a month for ${FED.loanMonths} months.` };
}
function loansMonthly(state, f) {
  for (const l of f.loans) {
    const K = state.kingdoms[l.kid]; if (!K?.alive || !f.members.includes(l.kid)) { l.left = 0; continue; }
    const g = Math.min(l.monthly, Math.max(0, K.res.gold));
    if (g > 0) { book(state, K, -g); f.vault.gold += g; }
    if (l.monthly - g > 0.5) f.arrears[l.kid] = (f.arrears[l.kid] || 0) + (l.monthly - g);
    l.left--;
  }
  f.loans = f.loans.filter((l) => l.left > 0);
}

// ---------------------------------------------------------------- embezzlement (player president only; vault level 7 exposes it always)
export function canEmbezzle(state, k) {
  const f = federationOf(state, k.id); if (!f || f.leader !== k.id) return { ok: false, reason: 'Only the president can reach the vault.' };
  if (!(f.vault.gold > 1000)) return { ok: false, reason: 'The vault is nearly empty.' };
  if (state.day - (f.lastEmbezzle?.[k.id] ?? -1e9) < DAYS_PER_YEAR) return { ok: false, reason: 'Once a year at most.' };
  return { ok: true, caught: hasMilestone(f, FED.at.exposed) ? 1 : FED.embezzleCatch };
}
export function embezzle(state, k, rng) {
  const c = canEmbezzle(state, k); if (!c.ok) return c;
  const f = federationOf(state, k.id);
  const share = FEDERATION.embezzle[0] + rng.next() * (FEDERATION.embezzle[1] - FEDERATION.embezzle[0]);
  const g = Math.round(f.vault.gold * share);
  f.vault.gold -= g; book(state, k, g); (f.lastEmbezzle = f.lastEmbezzle || {})[k.id] = state.day;
  if (rng.next() < c.caught) {
    f.cohesion = clamp(f.cohesion + FEDERATION.embezzleCohesion, 0, 100);
    addHonor(state, k, FED.embezzleHonour, 'caught embezzling from the federation vault');
    f.disgraced = { kid: k.id, until: state.day + 5 * DAYS_PER_YEAR }; if (f.elected?.kid === k.id) f.elected = null;
    for (const m of f.members) if (m !== k.id) remember(state, m, k.id, 'broke_treaty', 0.5);
    chronicle(state, 'federation', `${k.name} was caught embezzling ${g} gold from the vault of the ${f.name} and lost the presidency.`, f.members, 3);
    return { ok: true, msg: `You took ${g} gold, and were caught.` };
  }
  return { ok: true, msg: `You took ${g} gold unseen.` };
}

// ---------------------------------------------------------------- federation wars
/** Targets: 'realm' (one realm), 'coalition' (every member of the coalition against `target`), 'federation' (target's whole federation). */
export function fedWarTargets(state, f, kind, target) {
  if (kind === 'coalition') { const co = state.coalitions.find((c) => c.target === target); return co ? co.members.filter((m) => !f.members.includes(m)) : []; }
  if (kind === 'federation') { const g = federationOf(state, target); return g && g !== f ? g.members.slice() : []; }
  return [target];
}
export function canFedWar(state, k, kind, target) {
  const f = federationOf(state, k.id); if (!f) return { ok: false, reason: 'Not in a federation.' };
  const ts = fedWarTargets(state, f, kind, target);
  if (!ts.length) return { ok: false, reason: kind === 'federation' ? 'They are not in another federation.' : kind === 'coalition' ? 'No such coalition.' : 'Invalid target.' };
  if (ts.some((t) => f.members.includes(t))) return { ok: false, reason: 'A federation never fights its own members.' };
  if (ts.some((t) => alliesOf(state, k.id).includes(t) && !f.members.includes(t))) return { ok: false, reason: 'One of them is your ally.' };
  if (warsOf(state, k.id).some((w) => ts.some((t) => w.att.includes(t) || w.def.includes(t)))) return { ok: false, reason: 'Already at war with them.' };
  return { ok: true, targets: ts };
}
/** A member proposes; the council votes (members who dislike the target vote yes). The proposer leads the war; every member marches. */
export function proposeFedWar(state, k, kind, target, opts = {}) {
  const c = canFedWar(state, k, kind, target); if (!c.ok) return c;
  const f = federationOf(state, k.id);
  const lead = kind === 'realm' ? target : kind === 'coalition' ? c.targets[0] : (federationOf(state, target)?.leader ?? target);
  const v = fedVote(state, f, `war on ${state.kingdoms[lead].name}${kind === 'realm' ? '' : kind === 'coalition' ? ' and its coalition' : ' and its federation'}`,
    (m) => m === k.id || (opinion(state, m, lead) < 0 && !alliesOf(state, m).some((a) => c.targets.includes(a) && !f.members.includes(a))));
  if (!v.passed) return { ok: false, reason: `The council voted it down (${Math.round(v.share * 100)}% in favour).` };
  const r = declareWar(state, k.id, lead, opts.goal || 'conquest', { ...opts, name: opts.name || `${f.name} War` });
  if (!r.ok) return r;
  r.war.fed = f.id;
  for (const m of f.members) if (m !== k.id && !r.war.att.includes(m) && !r.war.def.includes(m)) joinWar(state, r.war, m, 'att');
  for (const t of c.targets) if (t !== lead && !r.war.att.includes(t) && !r.war.def.includes(t)) joinWar(state, r.war, t, 'def');
  if (state.stats) { const st = state.stats.fed || (state.stats.fed = {}); st.wars = (st.wars || 0) + 1; st['wars_' + kind] = (st['wars_' + kind] || 0) + 1; }
  return r;
}
/** Vault level 8, common defence: a member attacked brings every member in at once (clashing treaties lapse without honour cost). */
export function commonDefence(state, w, defender) {
  const f = federationOf(state, defender); if (!f || !hasMilestone(f, FED.at.commonDefence)) return;
  for (const m of f.members) if (m !== defender && !w.att.includes(m) && !w.def.includes(m)) joinWar(state, w, m, 'def', { obligated: true });
}

// ---------------------------------------------------------------- rival federations
const rivalCache = new WeakMap();
/** Every federation is the rival of every other: members of two different federations. */
export function inRivalFeds(state, a, b) {
  let c = rivalCache.get(state);
  const sig = state.day + '|' + state.federations.length + '|' + state.federations.reduce((s, f) => s * 31 + f.members.length, 7);
  if (!c || c.sig !== sig) { c = { sig, of: new Map() }; for (const f of state.federations) for (const m of f.members) c.of.set(m, f.id); rivalCache.set(state, c); }
  const fa = c.of.get(a), fb = c.of.get(b);
  return fa != null && fb != null && fa !== fb;
}

// ---------------------------------------------------------------- monthly
export function fedMonthly(state, f) {
  ensureFed(f);
  dues(state, f);
  loansMonthly(state, f);
  // arrears cost cohesion
  const owing = f.members.filter((m) => inArrears(f, m)).length;
  if (owing) f.cohesion = clamp(f.cohesion - owing * FED.arrearsCohesion, 0, 100);
  // vault level 3: the war fund pays a quarter of members' army upkeep in federation wars
  if (hasMilestone(f, FED.at.warFund)) for (const m of f.members) {
    if (!warsOf(state, m).some((w) => w.fed === f.id)) continue;
    const K = state.kingdoms[m]; const g = Math.min(f.vault.gold, (K.stats?.armyUpkeep?.gold || 0) * 30 * FED.warFund);
    if (g > 0) { f.vault.gold -= g; book(state, K, g); }
  }
  // vault level 10: cohesion never falls below 40
  if (hasMilestone(f, FED.at.cohesionFloor)) f.cohesion = Math.max(f.cohesion, FED.cohesionFloor);
  if (state.stats) { const st = state.stats.fed || (state.stats.fed = {}); st.maxLevel = Math.max(st.maxLevel || 0, fedLevel(f)); st.maxMembers = Math.max(st.maxMembers || 0, f.members.length); }
}

// ---------------------------------------------------------------- AI
/** AI members: contributions, vault levels, withdrawals and loans when the coin is needed. */
export function fedAiMonthly(state, f) {
  for (const m of f.members) {
    const K = state.kingdoms[m]; if (!aiControlled(K) || !K.mind) continue;
    // voluntary: a weighty voice when the federation's vote matters to it (a planned war or a coming withdrawal); else none
    const want = K.mind.plan?.type === 'prepare' && K.res.gold > monthlyIncome(K) * 6 ? 0.05 : 0;
    f.contrib[m] = want;
    // vault level: proposed at 80% of capacity
    if (canRaiseVault(state, K).ok && f.vault.gold >= vaultCapOf(f) * FED.aiLevelAt) proposeVaultLevel(state, K);
    // coin needed now: a debt, or a war chest the plan still lacks
    const need = Math.max(0, -K.res.gold, (K.mind.warChest || 0) - K.res.gold);
    if (need > 0 && !inArrears(f, m)) {
      const lim = withdrawLimit(state, f, m), net = (f.vault.deposits[m] || 0) - (f.withdrawn[m] || 0);
      const ask = Math.floor(Math.min(need, lim, Math.max(0, net)));
      if (ask >= 500 && canWithdraw(state, K, ask).ok) requestWithdrawal(state, K, ask);
      else if (K.res.gold < 0 && canBorrow(state, K, Math.min(-K.res.gold, Math.floor(f.vault.gold * FED.loanShare))).ok) takeLoan(state, K, Math.min(-K.res.gold, Math.floor(f.vault.gold * FED.loanShare)));
    }
  }
}
export const playerNotify = (state, k, text) => { if (k?.isPlayer) notify(state, text, 'diplomacy', 'realm'); };
