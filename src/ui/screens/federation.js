// 1.4.6.1: Federation screen - vault, cohesion and what drives it, council weight and how members would vote,
// members, Federation Army and recent decisions. Shows the rules as they are (src/diplomacy/subjects.js, FEDERATION
// in src/data/diplo.js); it changes none of them.
import { h, confirmDialog } from '../dom.js';
import { kchip, section, bar, kv } from '../common.js';
import { fmtNum, fmtDate } from '../../core/util.js';
import { FEDERATION } from '../../data/diplo.js';
import { federationOf, leaveFederation } from '../../diplomacy/treaties.js';
import { initFederation, vaultCap, fedArmyCap, fedArmy, councilVote, deposit, federationWar } from '../../diplomacy/subjects.js';
import { powerScore } from '../../diplomacy/standing.js';
import { opinion } from '../../diplomacy/relations.js';
import { warsOf } from '../../diplomacy/wars.js';
import { knowsKingdom } from '../../intel/fog.js';
import { unitCount } from '../../military/combat.js';

const F = FEDERATION;
let warTarget = null;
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
        h('div', { class: 'small muted', style: { marginTop: '4px' } }, 'A federation is a permanent league of allied realms. Propose one to an ally (right-click their land → Diplomacy → Invite to Federation). Each realm can belong to one.')));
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
    const depTbl = h('table', { class: 'tbl' }, h('tr', null, ['Member', 'Paid in', 'of which voluntary', 'Share', 'Mandatory / month'].map((t) => h('th', null, t))));
    for (const m of f.members) {
      const K = s.kingdoms[m]; const inc = Math.max(0, (K.stats?.prod?.gold || 0) * 30);
      depTbl.append(h('tr', { class: m === me?.id ? 'me' : '' }, h('td', null, kchip(app, m)), h('td', null, fmtNum(v.deposits[m] || 0)), h('td', null, fmtNum(v.voluntary?.[m] || 0)), h('td', null, totDep ? pct((v.deposits[m] || 0) / totDep) : '—'), h('td', null, fmtNum(inc * F.deposit))));
    }
    const next = L < F.vaultLevels ? F.vaultCost[L] : null;
    const depBtns = mine ? h('div', { class: 'row', style: { marginTop: '6px' } }, h('span', { class: 'small' }, 'Deposit:'), [500, 1000, 5000].map((g) => { const room = cap - v.gold; return h('button', { class: 'btn small', disabled: me.res.gold < g || room <= 0, tip: room <= 0 ? 'The vault is full.' : me.res.gold < g ? `You have ${fmtNum(me.res.gold)} gold.` : `Voluntary deposits add to your weight in the council and to your share if the federation breaks up.`, onclick: () => app.act(deposit(s, me, g), `${fmtNum(Math.min(g, room))} gold deposited.`) }, fmtNum(g)); })) : null;
    left.append(section('Vault',
      kv('Gold', h('div', null, `${fmtNum(v.gold)} / ${fmtNum(cap)}`, bar(v.gold, cap, 'gold')),
        'Level', `${L} / ${F.vaultLevels}`,
        'Next level', next ? `${fmtNum(next)} gold → capacity ${fmtNum(F.vaultCapacity[L])}` : 'highest level',
        'Kept at', h('span', null, s.provinces[pres.capital]?.name || '?', h('span', { class: 'small muted' }, ` (the president's capital)`)),
        v.looted ? 'Last sacked' : null, v.looted ? fmtDate(v.looted) : null),
      h('div', { class: 'small muted', style: { margin: '6px 0' } },
        // three sentences in their own spans so each is translated on its own (1.4.6.4)
        h('span', null, `The vault is not a building: every federation has one from its founding (level 0 holds ${fmtNum(5000)}). Each month every member pays ${pct(F.deposit)} of its gold income into it (merchant-minded AI realms pay double); anyone may add more.`), ' ',
        h('span', null, `When the vault holds at least ${next ? fmtNum(Math.max(next, cap * 0.8)) : '—'} gold (the next level's cost or 80% of capacity, whichever is more), the council raises it a level and pays for it from the vault.`), ' ',
        h('span', null, `It pays for the Federation Army, bails out a member in debt (up to 25%), and adds cohesion. If the president's capital falls, the conqueror loots ${pct(F.sackShare)}. If the federation breaks up, the gold is shared out by what each paid in.`)),
      depTbl, depBtns));

    // ---- cohesion
    const cTbl = h('table', { class: 'tbl' }); for (const [n, x] of coh.rows) cTbl.append(h('tr', null, h('td', null, n), h('td', { class: 'right ' + (x >= 0 ? 'good' : 'bad') }, sgn(x))));
    cTbl.append(h('tr', null, h('td', null, h('b', null, 'Per month')), h('td', { class: 'right ' + (coh.total >= 0 ? 'good' : 'bad') }, h('b', null, sgn(coh.total)))));
    left.append(section('Cohesion', h('div', { class: 'row' }, h('b', null, Math.round(f.cohesion)), h('div', { class: 'grow' }, bar(f.cohesion, 100, f.cohesion < 40 ? 'red' : 'green'))),
      h('div', { class: 'small muted', style: { margin: '4px 0' } }, `It breaks apart below ${F.splitBelow}. A caught embezzler costs ${-F.embezzleCohesion}.`), cTbl));

    // ---- members
    const mTbl = h('table', { class: 'tbl' }, h('tr', null, ['Member', 'Power', 'Council vote', 'Opinion of president', 'Rivals in the federation'].map((t) => h('th', null, t))));
    for (const m of f.members.slice().sort((a, b) => w[b] - w[a])) {
      const riv = coh.rivals.filter((p) => p.includes(m)).map((p) => s.kingdoms[p[0] === m ? p[1] : p[0]].short || s.kingdoms[p[0] === m ? p[1] : p[0]].name);
      mTbl.append(h('tr', { class: 'click' + (m === me?.id ? ' me' : ''), onclick: () => app.openScreen('kingdom', m) }, h('td', null, kchip(app, m), m === f.leader ? h('span', { class: 'pill' }, 'president') : null),
        h('td', null, powerScore(s, m).toFixed(2)), h('td', null, pct(w[m])), h('td', null, m === f.leader ? '—' : Math.round(opinion(s, m, f.leader))), h('td', { class: riv.length ? 'bad small' : 'muted small' }, riv.join(', ') || 'none')));
    }
    right.append(section(`Members (${f.members.length})`, mTbl, mine ? h('button', { class: 'btn small danger', style: { marginTop: '6px' }, onclick: async () => { if (await confirmDialog(`Leave the ${f.name}?`, 'You give up your share of the vault and its protection.', 'Leave', true)) { leaveFederation(s, me.id); app.refreshAll(); } } }, 'Leave the federation') : null));

    // ---- council
    const cands = s.kingdoms.filter((k) => k.alive && k.id >= 0 && !f.members.includes(k.id) && (!me || knowsKingdom(s, k.id))).sort((a, b) => powerScore(s, b.id) - powerScore(s, a.id)).slice(0, 25);
    if (warTarget == null || !cands.some((k) => k.id === warTarget)) warTarget = cands[0]?.id ?? null;
    const council = h('div');
    council.append(h('div', { class: 'small muted' }, 'The council votes when a question comes up; there are no standing votes. Weight = power, plus a bonus for voluntary deposits. A motion passes above 50%. It decides federation wars (the president asks), new members, and bail-outs of members in debt.'));
    if (warTarget != null) {
      const T = s.kingdoms[warTarget];
      const yes = councilVote(s, f, (m) => m === f.leader || opinion(s, m, warTarget) < 0);
      const vt = h('table', { class: 'tbl', style: { marginTop: '4px' } }, h('tr', null, ['Member', 'Weight', 'Would vote'].map((t) => h('th', null, t))));
      for (const m of f.members) { const y = m === f.leader || opinion(s, m, warTarget) < 0; vt.append(h('tr', null, h('td', null, kchip(app, m)), h('td', null, pct(w[m])), h('td', { class: y ? 'good' : 'bad' }, y ? 'yes' : `no (opinion of ${T.short || T.name} ${Math.round(opinion(s, m, warTarget))})`))); }
      council.append(h('div', { class: 'row', style: { marginTop: '6px' } }, h('span', { class: 'small' }, 'Federation war against'), h('select', { onchange: (e) => { warTarget = +e.target.value; app.renderScreen(); } }, cands.map((k) => h('option', { value: k.id, selected: k.id === warTarget }, k.name)))),
        h('div', { class: 'small', style: { margin: '4px 0' } }, 'The council would say ', h('b', { class: yes > 0.5 ? 'good' : 'bad' }, `${pct(yes)} yes`), yes > 0.5 ? ' (passes).' : ' (fails).'), vt,
        me && f.leader === me.id ? h('button', { class: 'btn small danger', style: { marginTop: '6px' }, onclick: async () => { if (await confirmDialog(`Call a federation war on ${T.name}?`, 'The council votes now. If it passes, members join and the Federation Army is raised from the vault.', 'Put it to the council', true)) app.act(federationWar(s, me, warTarget)); } }, 'Put it to the council')
          : h('div', { class: 'small muted', style: { marginTop: '4px' } }, mine ? 'Only the president can call a federation war. You can raise your weight with voluntary deposits.' : ''));
    }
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
