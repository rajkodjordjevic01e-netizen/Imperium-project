// 1.4.2 Cultures tab (Realm hub, approved): the realm's people by culture and by group, accepted-culture slots with
// accept/revoke, and every province's culture mix with its assimilation (extremely slow: 0.25% of the people a year,
// 0.5% within the same group, faster with Temples, Town Halls and a full noble class).
import { h } from '../dom.js';
import { section, kv } from '../common.js';
import { CULTURE_GROUPS, CULTURE_RULES, groupOf } from '../../data/cultures.js';
import { cultureName, isAccepted, acceptedSlots, canAcceptCulture, acceptCulture, revokeCulture, sharesOf, realmCultures, assimilationRate, foreignShare, rulerTitle } from '../../culture/culture.js';
import { fmtNum } from '../../core/util.js';

const pct = (v) => (v >= 0.995 ? '100%' : v < 0.01 && v > 0 ? '<1%' : Math.round(v * 100) + '%');
const colorOf = (c) => CULTURE_GROUPS[groupOf(c)]?.color || '#888';
function bar(parts) { // [[label, value 0-1, colour]]
  return h('div', { class: 'cbar' }, parts.filter(([, v]) => v > 0).map(([l, v, col]) => h('i', { style: { width: (v * 100).toFixed(2) + '%', background: col }, tip: `${l}: ${pct(v)}` })));
}

export const cultures = {
  title: 'Cultures',
  render(app) {
    const s = app.state, k = app.me; const root = h('div', { class: 'cols' });
    const pop = realmCultures(s, k), total = Object.values(pop).reduce((a, b) => a + b, 0) || 1;
    const byCulture = Object.entries(pop).sort((a, b) => b[1] - a[1]);
    const byGroup = {}; for (const [c, n] of byCulture) byGroup[groupOf(c)] = (byGroup[groupOf(c)] || 0) + n;
    const slots = acceptedSlots(s, k), used = (k.acceptedCultures || []).length;
    const G = CULTURE_GROUPS[groupOf(k.culture)];
    const left = h('div');
    left.append(section(`${cultureName(k.culture)} (${G?.name} group)`,
      kv('Ruler\'s title', rulerTitle(s, k), 'Accepted cultures', `${used} of ${slots}`, 'Group homeland', G?.where || '—'),
      h('div', { class: 'small muted' }, G?.desc || '')));
    left.append(section('People by culture',
      bar(byCulture.map(([c, n]) => [cultureName(c), n / total, colorOf(c)])),
      byCulture.map(([c, n]) => {
        const acc = isAccepted(k, c), prim = c === k.culture, can = canAcceptCulture(s, k, c);
        return h('div', { class: 'row crow' },
          h('span', { class: 'cdot', style: { background: colorOf(c) } }),
          h('span', { class: 'grow' + (acc ? '' : ' bad') }, cultureName(c), h('span', { class: 'muted' }, ` · ${CULTURE_GROUPS[groupOf(c)]?.name || ''}${prim ? ' · primary' : acc ? ' · accepted' : ''}`)),
          h('span', { class: 'cnum' }, `${fmtNum(Math.round(n))} (${pct(n / total)})`),
          prim ? h('span', { class: 'cbtn' }) : h('button', { class: 'btn small cbtn', disabled: !acc && !can.ok, tip: acc ? 'Stop accepting this culture.' : can.ok ? 'Accept: its people no longer count as foreign (no happiness or tax penalty).' : can.reason,
            onclick: () => app.act(acc ? revokeCulture(s, k, c) : acceptCulture(s, k, c), acc ? 'Culture no longer accepted.' : 'Culture accepted.') }, acc ? 'Revoke' : 'Accept'));
      }),
      h('div', { class: 'small muted', style: { marginTop: '6px' } }, `Accepted cultures: 1 + 1 per 3 Palace levels. People of a culture you have not accepted give up to ${CULTURE_RULES.foreignHappy} happiness and ${Math.round(CULTURE_RULES.foreignTax * 100)}% tax, in proportion to their share of the province.`)));
    left.append(section('People by culture group',
      bar(Object.entries(byGroup).map(([g, n]) => [CULTURE_GROUPS[g]?.name || g, n / total, CULTURE_GROUPS[g]?.color || '#888'])),
      Object.entries(byGroup).sort((a, b) => b[1] - a[1]).map(([g, n]) => h('div', { class: 'row crow' }, h('span', { class: 'cdot', style: { background: CULTURE_GROUPS[g]?.color } }), h('span', { class: 'grow' }, CULTURE_GROUPS[g]?.name || g), h('span', { class: 'cnum' }, pct(n / total))))));
    // provinces: mix, the owner's share and how fast it grows
    const rows = k.provinces.map((pid) => s.provinces[pid]).sort((a, b) => (sharesOf(a)[k.culture] || 0) - (sharesOf(b)[k.culture] || 0) || b.pop - a.pop);
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Province', 'People', 'Culture mix', `${cultureName(k.culture)}`, 'Per year', 'Not accepted'].map((x) => h('th', null, x))));
    for (const p of rows) {
      const sh = Object.entries(sharesOf(p)).sort((a, b) => b[1] - a[1]);
      const yearly = sh.reduce((t, [c, v]) => t + (c === k.culture ? 0 : Math.min(v, assimilationRate(s, p, k, c))), 0);
      const f = foreignShare(s, p);
      tbl.append(h('tr', { class: 'click', onclick: () => { app.closeScreen(); app.focusProvince(p.id); } },
        h('td', null, p.name), h('td', { class: 'right' }, fmtNum(Math.round(p.pop))),
        h('td', { style: { minWidth: '160px' } }, bar(sh.map(([c, v]) => [cultureName(c), v, colorOf(c)])), h('div', { class: 'small muted' }, sh.slice(0, 3).map(([c, v]) => `${cultureName(c)} ${pct(v)}`).join(' · '))),
        h('td', { class: 'right' }, pct(sharesOf(p)[k.culture] || 0)),
        h('td', { class: 'right small' }, yearly > 0 ? `+${(yearly * 100).toFixed(2)}%` : '—'),
        h('td', { class: 'right ' + (f > 0.005 ? 'bad' : 'muted') }, f > 0.005 ? pct(f) : '—')));
    }
    const right = h('div', null, section('Provinces', tbl,
      h('div', { class: 'small muted', style: { marginTop: '6px' } }, `Assimilation is very slow: each year about ${(CULTURE_RULES.assimilationPerYear * 100).toFixed(2)}% of a province's people take up your culture (${(CULTURE_RULES.assimilationPerYear * CULTURE_RULES.sameGroupMult * 100).toFixed(1)}% within the same group), +${Math.round(CULTURE_RULES.templeMult * 100)}% faster per Temple and Town Hall level, +${Math.round(CULTURE_RULES.nobleMult * 100)}% with a full noble class. A conquered province keeps its people for generations.`)));
    root.append(left, right);
    return root;
  },
};
