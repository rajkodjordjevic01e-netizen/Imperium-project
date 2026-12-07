import { crownName, crownLands, crownSlots } from '../../territory/crown.js';
// 1.3 Nobles & Realm: the noble houses screen (council, gifts, titles, marriages, prison, exile, Royal Court,
// succession law, family tree) and the Realm Ledger (internal, nobles, external at a glance, admin budget).
import { h, confirmDialog, toast } from '../dom.js';
import { section, kv, bar, charLabel } from '../common.js';
import { fmtNum, fmtDate, DAYS_PER_YEAR } from '../../core/util.js';
import { portrait } from '../icons.js';
import { SPECIALTY_NAMES, GIFTS, DOWRIES, SUCCESSION_LAWS, LAW_CHANGE, COURT, COUNCIL, LEGIT, COMMONWEALTH } from '../../data/nobles.js';
import {
  housesOf, headOf, membersOf, baronies, houseLoyalty, houseColor, isLoyal, isDisloyal, councilSeats, setSeat, giftHouse, grantTitle, revokeTitle,
  marriageCandidatesFor, marriageableKin, arrangeMarriage, imprison, release, exile, setCourtSpend, courtCost, legitimacyBreakdown, lawOf, canChangeLaw, changeLaw,
  directSlots, directUsed, commonwealthReady, housePower,
} from '../../nobles/houses.js';
import { adminBreakdown, adminUsed, overextension, stabilityBreakdown } from '../../economy/economy.js';
import { age } from '../../dynasty/characters.js';
import { warsOf } from '../../diplomacy/wars.js';
import { isGreatPower, powerShare } from '../../diplomacy/standing.js';
import { envoysFree, envoyCap } from '../../diplomacy/greatpowers.js';
import { privateWarsOf } from '../../nobles/privatewars.js';
import { retinueUsed, retinueCap } from '../../territory/tribes.js';

const tipRows = (rows) => rows.map(([l, v]) => `${l}: ${v > 0 ? '+' : ''}${Math.round(v * 100) / 100}`).join('<br>');
const loyCls = (hh) => (isLoyal(hh) ? 'good' : isDisloyal(hh) ? 'bad' : '');

function houseCard(app, hh) {
  const s = app.state, k = app.me, head = headOf(s, hh);
  const L = houseLoyalty(s, hh), lands = baronies(s, hh);
  const act = (fn) => () => { const r = fn(); if (r && r.ok === false && r.reason) toast(r.reason, 'warn'); app.refreshAll(); };
  const kin = marriageableKin(s, k); const relId = app.ui?.marryRel?.[hh.id] ?? kin.find((c) => c.id !== k.rulerId)?.id ?? kin[0]?.id ?? null;
  const pair = relId != null ? marriageCandidatesFor(s, k, hh, relId) : null;
  const seatsFull = housesOf(s, k).filter((x) => x.seat).length >= councilSeats(s, k);
  const el = h('div', { class: 'card' },
    h('div', { class: 'row' },
      h('span', { style: { display: 'inline-block', width: '12px', height: '22px', background: houseColor(hh), marginRight: '6px', borderRadius: '2px' } }),
      head ? portrait(head, 30) : null,
      h('div', { class: 'grow' }, h('b', null, `${hh.name}`), hh.title ? h('span', { class: 'pill' }, hh.title) : null, hh.seat ? h('span', { class: 'pill' }, 'Council') : null, hh.imprisoned ? h('span', { class: 'pill war' }, 'Head imprisoned') : null, hh.feud ? h('span', { class: 'pill war' }, 'Feud') : null,
        h('div', { class: 'small muted' }, `${head ? `${head.name}, ${age(s, head)}` : 'no head'} · ${SPECIALTY_NAMES[hh.specialty] || hh.specialty} · goal: ${hh.goal} · renown ${Math.round(hh.renown)}`)),
      h('div', { class: 'small ' + loyCls(hh), style: { minWidth: '110px' }, tip: `<h4>Loyalty ${L.value}</h4>${tipRows(L.parts)}<br><br>Loyal at ${60}+, disloyal under 35, plotting under 30.` }, `Loyalty ${Math.round(hh.loyalty)}`, bar(hh.loyalty, 100, isLoyal(hh) ? 'good' : isDisloyal(hh) ? 'bad' : ''))),
    h('div', { class: 'small' }, `Lands: ${lands.length ? lands.map((p) => p.name).join(', ') : 'none (landless)'} · share of the realm's nobles ${Math.round(housePower(s, hh, k) * 100)}% · members ${membersOf(s, hh).length}`,
      hh.conspiracy > 0 ? h('span', { class: 'bad' }, ` · conspiracy ${Math.round(hh.conspiracy)}%`) : null,
      hh.demand ? h('span', { class: 'warn' }, ' · has a demand pending') : null));
  if (k.isPlayer) {
    const row = h('div', { class: 'row wrap', style: { marginTop: '4px' } });
    row.append(h('button', { class: 'btn small', disabled: !hh.seat && (seatsFull || hh.imprisoned), tip: hh.seat ? 'Dismissing a councillor angers the house.' : seatsFull ? `All ${councilSeats(s, k)} seats are taken.` : `+${COUNCIL.loyalty} loyalty; the council gives a bonus by the house's specialty.`, onclick: act(() => setSeat(s, k, hh, !hh.seat)) }, hh.seat ? 'Dismiss from council' : 'Give council seat'));
    for (let i = 0; i < GIFTS.length; i++) row.append(h('button', { class: 'btn small', disabled: k.res.gold < GIFTS[i], tip: `+${[5, 10, 15][i]} loyalty, fading over 5 years.`, onclick: act(() => giftHouse(s, k, hh, GIFTS[i])) }, `Gift ${fmtNum(GIFTS[i])}`));
    row.append(hh.title ? h('button', { class: 'btn small', tip: 'Revoking a title is a grievance.', onclick: act(() => revokeTitle(s, k, hh)) }, 'Revoke title') : h('button', { class: 'btn small', tip: '+5 loyalty and renown. At most half the houses hold titles.', onclick: act(() => grantTitle(s, k, hh)) }, 'Grant title'));
    if (!hh.marriage && kin.length) row.append(h('select', { tip: 'Which of your kin to marry into this house. The house chooses whom it offers.', onchange: (e) => { app.ui = app.ui || {}; (app.ui.marryRel = app.ui.marryRel || {})[hh.id] = +e.target.value; app.renderScreen(); } }, kin.map((c) => h('option', { value: c.id, selected: c.id === relId }, charLabel(s, k, c)))));
    if (!hh.marriage) for (let i = 0; i < DOWRIES.length; i++) row.append(h('button', { class: 'btn small', disabled: !pair || k.res.gold < DOWRIES[i], tip: pair ? `Marry ${pair[0].name} to ${pair[1].name}. Dowry ${DOWRIES[i]} gold: +${[10, 15, 20][i]} loyalty while the marriage lasts; ends a feud.` : 'This house has no unmarried adult of the opposite sex to offer.', onclick: act(() => arrangeMarriage(s, k, hh, DOWRIES[i], relId)) }, `Marriage (${fmtNum(DOWRIES[i])})`));
    row.append(hh.imprisoned ? h('button', { class: 'btn small', onclick: act(() => release(s, k, hh)) }, 'Release head')
      : h('button', { class: 'btn small', tip: 'Stops a conspiracy at once, but the house feuds with you and the others are alarmed.', onclick: act(() => imprison(s, k, hh)) }, 'Imprison head'));
    row.append(h('button', { class: 'btn small danger', tip: 'The house leaves the realm; its lands go to other houses. −5 legitimacy and every house is alarmed.', onclick: async () => { if (await confirmDialog('Exile house', `Exile ${hh.name}? Its lands pass to other houses, legitimacy falls by 5 and every other house takes a grievance.`, 'Exile', true)) { const r = exile(s, k, hh); if (!r.ok) toast(r.reason, 'warn'); app.refreshAll(); } } }, 'Exile'));
    el.append(row);
  }
  return el;
}

function familyTree(app, hh) {
  const s = app.state, head = headOf(s, hh);
  if (!head) return h('div', { class: 'muted small' }, 'No head.');
  const kids = (c) => Object.values(s.chars).filter((x) => x.father === c.id || x.mother === c.id);
  const node = (c, depth) => h('div', { style: { marginLeft: depth * 14 + 'px' }, class: 'small' + (c.alive ? '' : ' muted') },
    `${depth ? '└ ' : ''}${c.name}${c.alive ? `, ${age(s, c)}` : ` († ${fmtDate(c.died)})`}${c.spouse != null && s.chars[c.spouse] ? ` ⚭ ${s.chars[c.spouse].name}` : ''}${c.id === hh.headId ? ' (head)' : ''}`);
  const out = h('div');
  const walk = (c, d) => { out.append(node(c, d)); if (d < 3) for (const x of kids(c)) walk(x, d + 1); };
  walk(head, 0);
  return out;
}

export const nobles = {
  title: 'Noble Houses',
  render(app) {
    const s = app.state, k = app.me, hs = housesOf(s, k);
    const root = h('div', { class: 'cols' });
    const left = h('div'), right = h('div');
    left.append(h('div', { class: 'small muted' }, `${hs.length} houses · council ${hs.filter((x) => x.seat).length} / ${councilSeats(s, k)} seats (3 + 1 per 2 Palace levels) · direct rule ${directUsed(s, k)} / ${directSlots(s, k)} provinces. Barons run every province except the capital and those under direct rule; they pass on 90% of its yield.`));
    if (!hs.length) left.append(h('p', { class: 'muted' }, k.tribal ? 'Tribes have clans, not noble houses.' : 'The realm has no noble houses.'));
    for (const hh of hs.slice().sort((a, b) => a.loyalty - b.loyalty)) left.append(houseCard(app, hh));
    // Royal Court slider
    const court = h('div', { class: 'choice' }, [0, 3, 5, 7, 10].map((pct) => h('button', { class: 'btn small' + ((k.courtSpend || 0) === pct ? ' active' : ''), tip: pct ? `Spend ${pct}% of income on the court: +${(pct * LEGIT.courtPerPct).toFixed(2)} legitimacy a month, +${pct * COURT.loyaltyPerPct} loyalty for every house.` : 'No court spending.', onclick: () => { setCourtSpend(s, k, pct); app.refreshAll(); } }, pct ? `${pct}%` : 'None')));
    right.append(section('Royal Court', h('div', { class: 'small muted' }, 'A gold sink that buys legitimacy and house loyalty.'), court, k.courtSpend ? h('div', { class: 'small' }, `About ${fmtNum(courtCost(k))} gold a month.`) : null));
    // legitimacy
    const lb = legitimacyBreakdown(s, k), drift = lb.reduce((a, [, v]) => a + v, 0);
    right.append(section('Legitimacy', h('div', { tip: tipRows(lb) }, `${Math.round(k.legitimacy)} (${drift >= 0 ? '+' : ''}${drift.toFixed(2)} a month)`, bar(k.legitimacy, 100, k.legitimacy >= LEGIT.high ? 'good' : k.legitimacy < LEGIT.low ? 'bad' : '')),
      h('div', { class: 'small muted' }, `80+: +2 stability, +5% tax, fewer demands. Under 50: −2 stability and conspiracies grow twice as fast. Under 30: pretenders may rise in civil war.`)));
    // succession law
    const cur = lawOf(k);
    const laws = h('div', { class: 'choice' }, Object.entries(SUCCESSION_LAWS).filter(([, d]) => !d.tribalOnly || k.tribal).map(([id, d]) => {
      const c = canChangeLaw(s, k, id);
      return h('button', { class: 'btn small' + (cur === id ? ' active' : ''), disabled: cur !== id && !c.ok, tip: `<h4>${d.name}</h4>${d.desc}${cur === id ? '' : c.ok ? `<br>Changing costs ${-LAW_CHANGE.legitimacy} legitimacy and ${-LAW_CHANGE.stability} stability; once every ${LAW_CHANGE.cooldownDays / DAYS_PER_YEAR} years.` : '<br>' + c.reason}`, onclick: () => { if (cur !== id) { changeLaw(s, k, id); app.refreshAll(); } } }, d.name);
    }));
    right.append(section('Succession law', laws));
    if (k.government !== 'commonwealth') {
      const ready = commonwealthReady(s, k);
      right.append(section('Path to the Commonwealth', h('div', { class: 'small' + (ready ? ' good' : ' muted') }, `Needs Civil Law ${COMMONWEALTH.civilLaw}, University ${COMMONWEALTH.university} in the capital and ${COMMONWEALTH.loyalHouses}+ houses loyal for ${COMMONWEALTH.loyalDays / DAYS_PER_YEAR} years. Houses loyal that long: ${hs.filter((x) => x.loyalSince != null && s.day - x.loyalSince >= COMMONWEALTH.loyalDays).length}.`)));
    }
    // family trees
    const pick = app.sideTab.nobleTree && hs.find((x) => x.id === app.sideTab.nobleTree) ? app.sideTab.nobleTree : hs[0]?.id;
    if (hs.length) right.append(section('Family trees', h('div', { class: 'row wrap' }, hs.map((x) => h('button', { class: 'btn small' + (x.id === pick ? ' active' : ''), onclick: () => { app.sideTab.nobleTree = x.id; app.refreshAll(); } }, x.name))), familyTree(app, hs.find((x) => x.id === pick))));
    root.append(left, right);
    return root;
  },
};

export const ledger = {
  title: 'Realm Ledger',
  render(app) {
    const s = app.state, k = app.me, hs = housesOf(s, k), st = k.stats || {};
    const root = h('div', { class: 'cols' });
    const ab = adminBreakdown(s, k), used = adminUsed(s, k), cap = k.mods.adminCapTotal || 0, ox = overextension(s, k);
    const internal = section('Internal',
      h('div', { tip: tipRows(ab) + `<br><br>Capacity ${Math.round(cap * 10) / 10} (Palace, Town Hall, techs, ruler).` }, h('b', null, `Admin budget ${Math.round(used * 10) / 10} / ${Math.round(cap * 10) / 10}`), bar(used, Math.max(1, cap), ox > 0 ? 'bad' : 'good'),
        ox > 0 ? h('div', { class: 'small bad' }, `Over budget by ${Math.round(ox * 10) / 10}: lower output and growing unrest.`) : null),
      kv('Stability', h('span', { tip: tipRows(stabilityBreakdown(s, k)) }, Math.round(k.stability)), 'Legitimacy', Math.round(k.legitimacy), 'Provinces', k.provinces.length,
        'Unrest > 50', k.provinces.filter((pid) => s.provinces[pid].unrest > 50).length, 'Gold a month', fmtNum(Math.round((st.prod?.gold || 0) * 30)), 'Treasury', fmtNum(Math.round(k.res.gold))));
    const nob = section('Nobles',
      kv('Houses', hs.length, 'Loyal (60+)', hs.filter(isLoyal).length, 'Disloyal (<35)', hs.filter(isDisloyal).length, 'Plotting', hs.filter((x) => x.conspiracy > 0).length,
        'Council', `${hs.filter((x) => x.seat).length} / ${councilSeats(s, k)}`, crownName(k), `${crownLands(s, k).length} / ${crownSlots(s, k)}`, 'Royal Court', k.courtSpend ? `${k.courtSpend}%` : 'none', 'Succession', SUCCESSION_LAWS[lawOf(k)]?.name),
      h('button', { class: 'btn small', onclick: () => app.openScreen('nobles') }, 'Open noble houses'));
    const vassals = s.treaties.filter((t) => t.type === 'vassal' && t.a === k.id).map((t) => s.kingdoms[t.b]).filter((v) => v?.alive);
    const ext = section('External',
      kv('Wars', warsOf(s, k.id).length, 'Vassals', vassals.length ? vassals.map((v) => `${v.short || v.name} (liberty ${Math.round(v.liberty)})`).join(', ') : 'none', 'Overlord', k.overlord != null ? s.kingdoms[k.overlord]?.name : 'none', 'Prestige', Math.round(k.prestige), 'Honour', Math.round(k.honor),
        // 1.4 standing, envoys, claims and the private wars inside the realm
        'Threat', Math.round(k.threat || 0), 'Great Power', isGreatPower(s, k.id) ? 'yes' : 'no', 'Power share', `${(powerShare(s, k.id) * 100).toFixed(1)}%`,
        'Envoys free', `${envoysFree(s, k)} / ${envoyCap(s, k)}`, 'Claims held', (s.claims || []).filter((c) => c.holder === k.id && c.until > s.day).length,
        'Claims against you', (s.claims || []).filter((c) => c.target === k.id && c.until > s.day).length, 'Spy networks', Object.keys(k.spyNet || {}).length,
        'Private wars', privateWarsOf(s, k).length, "King's Peace", k.kingsPeace ? 'proclaimed' : 'no', 'Retinue', `${retinueUsed(s, k)} / ${retinueCap(s, k)}`));
    root.append(h('div', null, internal), h('div', null, nob, ext));
    return root;
  },
};
