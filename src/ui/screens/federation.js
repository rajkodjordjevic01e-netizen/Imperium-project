// 1.4.6.1: Federation screen - vault, cohesion and what drives it, council weight and how members would vote,
// members, Federation Army and recent decisions. Shows the rules as they are (src/diplomacy/subjects.js, FEDERATION
// in src/data/diplo.js); it changes none of them.
import { h, confirmDialog } from '../dom.js';
import { kchip, section, bar, kv } from '../common.js';
import { fmtNum, fmtDate } from '../../core/util.js';
import { FEDERATION, FED } from '../../data/diplo.js';
import { fedMaxMembers, setContribution, canRaiseVault, proposeVaultLevel, withdrawLimit, canWithdraw, requestWithdrawal, canBorrow, takeLoan, canEmbezzle, embezzle, canFedWar, proposeFedWar, inArrears, vaultCapOf, monthlyIncome } from '../../diplomacy/federation.js';
import { withRng } from '../common.js';
import { federationOf, leaveFederation } from '../../diplomacy/treaties.js';
import { initFederation, vaultCap, fedArmyCap, fedArmy, councilVote, deposit, federationWar } from '../../diplomacy/subjects.js';
import { powerScore } from '../../diplomacy/standing.js';
import { opinion } from '../../diplomacy/relations.js';
import { warsOf } from '../../diplomacy/wars.js';
import { knowsKingdom } from '../../intel/fog.js';
import { unitCount } from '../../military/combat.js';

const F = FEDERATION;
let warTarget = null, warKind = 'realm', askGold = 1000, loanGold = 1000;
const pct = (x) => Math.round(x * 100) + '%';
const sgn = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);

/** Monthly cohesion drivers, the same sums federationsMonthly makes. */
export function cohesionDrivers(s, f) {
  const rows = [['Base', F.baseGain], [`Vault level ${f.vault.level}`, F.perVault * f.vault.level / 5]];
  const rivals = [];
  for (let i = 0; i < f.members.length; i++) for (let j = i + 1; j < f.members.length; j++) if (opinion(s, f.members[i], f.members[j]) < -20) rivals.push([f.members[i], f.members[j]]);
  for (const [a, b] of rivals) rows.push([`Rivalry: ${s.kingdoms[a].short || s.kingdoms[a].name} vs ${s.kingdoms[b].short || s.kingdoms[b].name}`, F.rivalry]);
  const tp = f.members.reduce((a, m) => a + powerScore(s, m), 0) || 1;
  const dom = f.members.find((m) => powerScore(s, m) / tp > F.dominantShare);
  if (dom != null) rows.push([`Dominant member: ${s.kingdoms[dom].short || s.kingdoms[dom].name} (${pct(powerScore(s, dom) / tp)} of the power)`, F.dominant]);
  return { rows, rivals, total: rows.reduce((a, [, v]) => a + v, 0) };
}
/** Council weight per member: power, plus a bonus for voluntary deposits. */
function weights(s, f) {
  const depTot = Object.values(f.vault?.deposits || {}).reduce((a, b) => a + b, 0) || 1;
  const w = {}; let tot = 0;
  for (const m of f.members) { w[m] = powerScore(s, m) + 0.5 * ((f.vault?.voluntary?.[m] || 0) / depTot) * f.members.length; tot += w[m]; }
  for (const m in w) w[m] /= tot || 1;
  return w;
}

export const federation = {
  title: 'Federation',
  render(app, arg) {
    const s = app.state, me = app.me;
    const f = (arg != null && s.federations.find((x) => x.id === arg)) || (me && federationOf(s, me.id)) || null;
    const root = h('div');
    if (!f) {
      root.append(h('div', { class: 'card' }, h('div', null, 'You are not in a federation.'),
        h('div', { class: 'small muted', style: { marginTop: '4px' } }, `A federation is a permanent league of realms. Found one with an ally, or a realm that thinks +${FED.foundOpinion} of you and you of them (right-click their land → Diplomacy → Invite to Federation). Each realm can belong to one; a federation has at most ${fedMaxMembers(s)} members in this world.`)));
      root.append(section('Federations of the world', s.federations.length ? s.federations.map((x) => h('div', { class: 'row small', style: { cursor: 'pointer' }, onclick: () => app.openScreen('federation', x.id) }, h('b', null, x.name), h('span', { class: 'muted' }, ` · ${x.members.length} members · cohesion ${Math.round(x.cohesion ?? F.cohesionStart)}`))) : h('div', { class: 'small muted' }, 'None yet.')));
      return root;
    }
    initFederation(f);
    const mine = me && f.members.includes(me.id), pres = s.kingdoms[f.leader];
    const v = f.vault, cap = vaultCap(f), L = v.level;
    const coh = cohesionDrivers(s, f), w = weights(s, f);
    root.append(h('div', { class: 'row', style: { marginBottom: '8px', gap: '12px' } }, h('h3', { style: { margin: 0 } }, f.name),
      h('span', null, 'President ', kchip(app, f.leader), f.elected && f.elected.until > s.day ? h('span', { class: 'small muted' }, ` (elected until ${fmtDate(f.elected.until)})`) : h('span', { class: 'small muted' }, ' (the most powerful member)')),
      mine ? h('span', { class: 'pill ally' }, 'you are a member') : null));
    const left = h('div'), right = h('div');

    // ---- vault
    const totDep = Object.values(v.deposits).reduce((a, b) => a + b, 0) || 0;
    const depTbl = h('table', { class: 'tbl' }, h('tr', null, ['Member', 'Paid in', 'of which voluntary', 'Share', 'Dues / month', 'Arrears'].map((t) => h('th', null, t))));
    for (const m of f.members) {
      const K = s.kingdoms[m]; const inc = Math.max(0, (K.stats?.prod?.gold || 0) * 30);
      depTbl.append(h('tr', { class: m === me?.id ? 'me' : '' }, h('td', null, kchip(app, m)), h('td', null, fmtNum(v.deposits[m] || 0)), h('td', null, fmtNum(v.voluntary?.[m] || 0)), h('td', null, totDep ? pct((v.deposits[m] || 0) / totDep) : '—'), h('td', null, fmtNum(inc * FED.dues)), h('td', { class: inArrears(f, m) ? 'bad' : 'muted' }, inArrears(f, m) ? fmtNum(f.arrears[m]) : '—')));
    }
    const next = L < FED.levels ? FED.cost[L] : null;
    const depBtns = mine ? h('div', { class: 'row', style: { marginTop: '6px' } }, h('span', { class: 'small' }, 'Deposit:'), [500, 1000, 5000].map((g) => { const room = cap - v.gold; return h('button', { class: 'btn small', disabled: me.res.gold < g || room <= 0, tip: room <= 0 ? 'The vault is full.' : me.res.gold < g ? `You have ${fmtNum(me.res.gold)} gold.` : `Voluntary deposits add to your weight in the council and to your share if the federation breaks up.`, onclick: () => app.act(deposit(s, me, g), `${fmtNum(Math.min(g, room))} gold deposited.`) }, fmtNum(g)); })) : null;
    // 1.4.7: your dues, voluntary share, arrears, and what you may take out
    const myBox = h('div');
    if (mine) {
      const inc = monthlyIncome(me), vol = f.contrib?.[me.id] || 0;
      myBox.append(kv('Dues', `${pct(FED.dues)} of income = ${fmtNum(inc * FED.dues)} gold / month`,
        'Voluntary', h('select', { onchange: (e) => app.act(setContribution(s, me, +e.target.value), 'Contribution set.') }, [0, 0.05, 0.10, 0.15, 0.20, 0.25].map((x) => h('option', { value: x, selected: Math.abs(vol - x) < 0.001 }, `${pct(x)} (${fmtNum(inc * x)} / month)`))),
        'Arrears', inArrears(f, me.id) ? h('span', { class: 'bad' }, `${fmtNum(f.arrears[me.id])} gold owed: no withdrawals or loans, cohesion -${FED.arrearsCohesion} a month`) : h('span', { class: 'good' }, 'none')));
      const lim = withdrawLimit(s, f, me.id), cw = canWithdraw(s, me, Math.min(askGold, lim || askGold));
      myBox.append(h('div', { class: 'row small', style: { marginTop: '6px', gap: '6px' } }, 'Withdraw ', h('input', { type: 'number', value: askGold, min: 100, step: 100, style: { width: '90px' }, onchange: (e) => { askGold = Math.max(100, +e.target.value | 0); app.renderScreen(); } }), ` gold (your limit ${fmtNum(lim)})`,
        h('button', { class: 'btn small', disabled: !canWithdraw(s, me, askGold).ok, tip: canWithdraw(s, me, askGold).ok ? `The council votes (power-weighted). Above ${pct(FED.bigShare)} of the vault it costs ${-FED.bigCohesion} cohesion; if refused you think less of those who voted no.` : canWithdraw(s, me, askGold).reason, onclick: () => app.act(requestWithdrawal(s, me, askGold)) }, 'Ask the council')));
      void cw;
      const cb = canBorrow(s, me, loanGold);
      myBox.append(h('div', { class: 'row small', style: { marginTop: '4px', gap: '6px' } }, 'Loan ', h('input', { type: 'number', value: loanGold, min: 100, step: 100, style: { width: '90px' }, onchange: (e) => { loanGold = Math.max(100, +e.target.value | 0); app.renderScreen(); } }), ` gold at ${pct(FED.loanRate)} a year, ${FED.loanMonths} months`,
        h('button', { class: 'btn small', disabled: !cb.ok, tip: cb.ok ? 'Repaid monthly; a missed instalment becomes arrears.' : cb.reason, onclick: () => app.act(takeLoan(s, me, loanGold)) }, 'Borrow')));
      const myLoan = (f.loans || []).find((l) => l.kid === me.id); if (myLoan) myBox.append(h('div', { class: 'small' }, `Your loan: ${fmtNum(myLoan.monthly)} gold a month, ${myLoan.left} months left.`));
      const rv = canRaiseVault(s, me);
      myBox.append(h('button', { class: 'btn small', style: { marginTop: '6px' }, disabled: !rv.ok, tip: rv.ok ? 'The council votes; members vote yes when the vault is 80% full or they like you.' : rv.reason, onclick: () => app.act(proposeVaultLevel(s, me)) }, next ? `Propose vault level ${L + 1} (${fmtNum(next)} gold)` : 'Vault at its highest level'));
      if (f.leader === me.id) { const ce = canEmbezzle(s, me); myBox.append(h('button', { class: 'btn small danger', style: { marginTop: '6px', marginLeft: '6px' }, disabled: !ce.ok, tip: ce.ok ? `Take 5-10% of the vault. Caught ${pct(ce.caught)} of the time: cohesion ${FEDERATION.embezzleCohesion}, honour ${FED.embezzleHonour}, and you lose the presidency.` : ce.reason, onclick: async () => { if (await confirmDialog('Embezzle from the vault?', `You take 5-10% of the vault. The chance of being caught is ${pct(ce.caught)}.`, 'Embezzle', true)) withRng(s, (rng) => app.act(embezzle(s, me, rng))); } }, 'Embezzle')); }
    }
    // the vault ladder: every level, its cost and capacity, and what it gives
    const ladder = h('table', { class: 'tbl', style: { marginTop: '6px' } }, h('tr', null, ['Level', 'Cost', 'Capacity', 'Army', 'Gives'].map((t) => h('th', null, t))));
    for (let i = 0; i < FED.levels; i++) ladder.append(h('tr', { class: i < L ? '' : 'muted' }, h('td', null, i < L ? `✓ ${i + 1}` : String(i + 1)), h('td', null, fmtNum(FED.cost[i])), h('td', null, fmtNum(FED.capacity[i])), h('td', null, fmtNum(F.armyBase + F.armyPerVault * (i + 1))), h('td', { class: 'small' }, FED.milestones[i])));
    left.append(section('Vault',
      kv('Gold', h('div', null, `${fmtNum(v.gold)} / ${fmtNum(cap)}`, bar(v.gold, cap, 'gold')),
        'Level', `${L} / ${FED.levels}`,
        'Next level', next ? `${fmtNum(next)} gold → capacity ${fmtNum(FED.capacity[L])}` : 'highest level',
        'Kept at', h('span', null, s.provinces[pres.capital]?.name || '?', h('span', { class: 'small muted' }, ` (the president's capital)`)),
        v.looted ? 'Last sacked' : null, v.looted ? fmtDate(v.looted) : null),
      h('div', { class: 'small muted', style: { margin: '6px 0' } },
        h('span', null, `Every member pays ${pct(FED.dues)} of its income each month, and may add up to ${pct(FED.voluntaryMax)} more (it adds council weight). Dues that cannot be paid are owed as arrears.`), ' ',
        h('span', null, `Any member may propose the next level once the vault holds its cost; the council votes. Withdrawals: the strongest member may ask up to ${pct(FED.withdrawShare)} of the vault, others less in proportion to their power, once in ${FED.withdrawCooldown} days.`), ' ',
        h('span', null, `If the president's capital falls, the conqueror loots ${pct(F.sackShare)}. If the federation breaks up, the gold is shared out by what each paid in.`)),
      myBox, depTbl, depBtns, ladder));

    // ---- cohesion
    const cTbl = h('table', { class: 'tbl' }); for (const [n, x] of coh.rows) cTbl.append(h('tr', null, h('td', null, n), h('td', { class: 'right ' + (x >= 0 ? 'good' : 'bad') }, sgn(x))));
    cTbl.append(h('tr', null, h('td', null, h('b', null, 'Per month')), h('td', { class: 'right ' + (coh.total >= 0 ? 'good' : 'bad') }, h('b', null, sgn(coh.total)))));
    left.append(section('Cohesion', h('div', { class: 'row' }, h('b', null, Math.round(f.cohesion)), h('div', { class: 'grow' }, bar(f.cohesion, 100, f.cohesion < 40 ? 'red' : 'green'))),
      h('div', { class: 'small muted', style: { margin: '4px 0' } }, `It breaks apart below ${F.splitBelow} (never below ${FED.cohesionFloor} from vault level ${FED.at.cohesionFloor}). A caught embezzler costs ${-F.embezzleCohesion}, a member leaving 10, each member in arrears ${FED.arrearsCohesion} a month.`), cTbl));

    // ---- members
    const mTbl = h('table', { class: 'tbl' }, h('tr', null, ['Member', 'Power', 'Council vote', 'Opinion of president', 'Rivals in the federation'].map((t) => h('th', null, t))));
    for (const m of f.members.slice().sort((a, b) => w[b] - w[a])) {
      const riv = coh.rivals.filter((p) => p.includes(m)).map((p) => s.kingdoms[p[0] === m ? p[1] : p[0]].short || s.kingdoms[p[0] === m ? p[1] : p[0]].name);
      mTbl.append(h('tr', { class: 'click' + (m === me?.id ? ' me' : ''), onclick: () => app.openScreen('kingdom', m) }, h('td', null, kchip(app, m), m === f.leader ? h('span', { class: 'pill' }, 'president') : null),
        h('td', null, powerScore(s, m).toFixed(2)), h('td', null, pct(w[m])), h('td', null, m === f.leader ? '—' : Math.round(opinion(s, m, f.leader))), h('td', { class: riv.length ? 'bad small' : 'muted small' }, riv.join(', ') || 'none')));
    }
    right.append(section(`Members (${f.members.length} / ${fedMaxMembers(s)})`, mTbl, mine ? h('button', { class: 'btn small danger', style: { marginTop: '6px' }, onclick: async () => { if (await confirmDialog(`Leave the ${f.name}?`, 'You give up your share of the vault and its protection.', 'Leave', true)) { leaveFederation(s, me.id); app.refreshAll(); } } }, 'Leave the federation') : null));

    // ---- council
    const cands = s.kingdoms.filter((k) => k.alive && k.id >= 0 && !f.members.includes(k.id) && (!me || knowsKingdom(s, k.id))).sort((a, b) => powerScore(s, b.id) - powerScore(s, a.id)).slice(0, 25);
    if (warTarget == null || !cands.some((k) => k.id === warTarget)) warTarget = cands[0]?.id ?? null;
    const council = h('div');
    council.append(h('div', { class: 'small muted' }, 'The council votes when a question comes up. Weight = power, plus a bonus for voluntary contributions. A motion passes above 50%. Any member may propose a war, a new member, a vault level or a withdrawal.'));
    if (warTarget != null) {
      const T = s.kingdoms[warTarget];
      const kinds = [['realm', T.name], ...(s.coalitions.some((c) => c.target === warTarget) ? [['coalition', `the coalition against ${T.name}`]] : []), ...(federationOf(s, warTarget) && federationOf(s, warTarget) !== f ? [['federation', `the ${federationOf(s, warTarget).name}`]] : [])];
      if (!kinds.some(([k2]) => k2 === warKind)) warKind = 'realm';
      const yes = councilVote(s, f, (m) => (me && m === me.id) || opinion(s, m, warTarget) < 0);
      const vt = h('table', { class: 'tbl', style: { marginTop: '4px' } }, h('tr', null, ['Member', 'Weight', 'Would vote'].map((t) => h('th', null, t))));
      for (const m of f.members) { const y = (me && m === me.id) || opinion(s, m, warTarget) < 0; vt.append(h('tr', null, h('td', null, kchip(app, m)), h('td', null, pct(w[m])), h('td', { class: y ? 'good' : 'bad' }, y ? 'yes' : `no (opinion of ${T.short || T.name} ${Math.round(opinion(s, m, warTarget))})`))); }
      const cf = mine ? canFedWar(s, me, warKind, warTarget) : { ok: false, reason: 'Not a member.' };
      council.append(h('div', { class: 'row', style: { marginTop: '6px', gap: '6px' } }, h('span', { class: 'small' }, 'Federation war against'), h('select', { onchange: (e) => { warTarget = +e.target.value; app.renderScreen(); } }, cands.map((k) => h('option', { value: k.id, selected: k.id === warTarget }, k.name))),
        kinds.length > 1 ? h('select', { onchange: (e) => { warKind = e.target.value; app.renderScreen(); } }, kinds.map(([k2, l]) => h('option', { value: k2, selected: k2 === warKind }, l))) : null),
        h('div', { class: 'small', style: { margin: '4px 0' } }, 'The council would say ', h('b', { class: yes > 0.5 ? 'good' : 'bad' }, `${pct(yes)} yes`), yes > 0.5 ? ' (passes).' : ' (fails).'), vt,
        mine ? h('button', { class: 'btn small danger', style: { marginTop: '6px' }, disabled: !cf.ok, tip: cf.ok ? '' : cf.reason, onclick: async () => { if (await confirmDialog(`Call a federation war?`, 'The council votes now. If it passes, every member marches with you and the Federation Army is raised from the vault.', 'Put it to the council', true)) app.act(proposeFedWar(s, me, warKind, warTarget)); } }, 'Put it to the council') : null);
    }
    if (f.votes?.length) {
      const lt = h('table', { class: 'tbl', style: { marginTop: '8px' } }, h('tr', null, ['Date', 'Motion', 'Yes', 'Result'].map((t) => h('th', null, t))));
      for (const x of f.votes.slice().reverse()) lt.append(h('tr', { tip: f.members.filter((m) => x.by[m] != null).map((m) => `${s.kingdoms[m].short || s.kingdoms[m].name}: ${x.by[m] ? 'yes' : 'no'}`).join(', ') }, h('td', { class: 'small muted' }, fmtDate(x.day)), h('td', { class: 'small' }, x.what), h('td', null, `${x.share}%`), h('td', { class: x.passed ? 'good' : 'bad' }, x.passed ? 'passed' : 'failed')));
      council.append(h('div', { class: 'small', style: { marginTop: '8px' } }, h('b', null, 'Last votes'), ' (hover a row for each member\'s vote)'), lt);
    }
    const rivalsF = s.federations.filter((x) => x !== f);
    if (rivalsF.length) council.append(h('div', { class: 'small', style: { marginTop: '8px' } }, h('b', null, 'Rival federations: '), rivalsF.map((x) => x.name).join(', '), h('div', { class: 'muted' }, `Every federation is the rival of every other: members think ${FED.rivalOpinion} less of each other, and hold a Federation rivalry casus belli.`)));
    right.append(section('Council', council));

    // ---- army
    const a = fedArmy(s, f), n = a ? unitCount(a.units) : 0, up = n * F.upkeepPerMan;
    const fedWar = warsOf(s, f.leader).find((x) => x.fed === f.id);
    right.append(section('Federation Army', kv('Men', `${fmtNum(n)} / ${fmtNum(fedArmyCap(f))}`, 'Where', a ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); app.closeScreen(); app.focusProvince(a.loc); } }, s.provinces[a.loc]?.name) : 'not raised',
      'Upkeep', `${fmtNum(up)} gold / month from the vault`, 'Desertion risk', !a ? '—' : v.gold >= up ? h('span', { class: 'good' }, 'none (the vault pays)') : h('span', { class: 'bad' }, `${pct(F.emptyDesertion)} a month (the vault cannot pay)`), 'At war', fedWar ? fedWar.name : 'no'),
      h('div', { class: 'small muted', style: { marginTop: '4px' } }, `Raised only in a federation war, from members' people in proportion to what they paid in, at ${F.recruitCostPerMan} gold a man from the vault; up to ${fmtNum(F.armyBase)} men plus ${fmtNum(F.armyPerVault)} per vault level. It goes home at peace.`)));

    // ---- decisions
    const log = s.history.filter((e) => e.type === 'federation' && e.text.includes(f.name)).slice(-15).reverse();
    right.append(section('Recent decisions', log.length ? log.map((e) => h('div', { class: 'small' }, h('span', { class: 'muted' }, fmtDate(e.day) + ' '), e.text)) : h('div', { class: 'small muted' }, 'Nothing recorded yet.')));
    root.append(h('div', { class: 'cols' }, left, right));
    return root;
  },
};
