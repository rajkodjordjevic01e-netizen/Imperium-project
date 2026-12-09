// Military overview, battle reports list and single battle report.
import { fogOn, isVisible, knowsKingdom } from '../../intel/fog.js';
import { SHIPS, WATER_NAMES } from '../../data/ships.js';
import { unitCard } from '../unitcard.js';
import { h } from '../dom.js';
import { portrait, UNIT_GLYPH } from '../icons.js';
import { kchip, section, bar, unitsLine, kv, nice } from '../common.js';
import { fmtNum, fmtDate } from '../../core/util.js';
import { UNITS, UNIT_IDS, FORMATIONS } from '../../data/units.js';
import { armiesOf, estimateDays, armySpeed, BARBARIAN, armyCaps } from '../../military/armies.js';
import { strength, unitCount } from '../../military/combat.js';
import { garrisonSize, lvl } from '../../economy/economy.js';
import { warsOf } from '../../diplomacy/wars.js';

export const military = {
  title: 'Military',
  render(app) {
    const s = app.state, k = app.me;
    const root = h('div');
    const armies = armiesOf(s, k.id);
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Army', 'Location', 'Men', 'Strength', 'Morale', 'Supply', 'General', 'Status'].map((t) => h('th', null, t))));
    for (const a of armies) {
      const g = a.general != null ? s.chars[a.general] : null;
      const status = a.path.length ? `→ ${s.provinces[a.path[a.path.length - 1]].name} (${estimateDays(s, a)}d)` : a.siegeOf != null ? `besieging ${s.provinces[a.siegeOf].name}` : a.task?.type === 'pillage' ? 'pillaging' : a.stance === 'attack' ? 'aggressive' : 'holding';
      tbl.append(h('tr', { class: 'click', onclick: () => { app.closeScreen(); app.selectedArmy = a.id; app.map.centerOn(a.loc, 7); app.refreshSide(); } },
        h('td', null, a.name), h('td', null, s.provinces[a.loc].name), h('td', null, fmtNum(unitCount(a.units))), h('td', null, fmtNum(strength(a.units, k.mods))),
        h('td', { class: a.morale < 40 ? 'bad' : '' }, Math.round(a.morale)), h('td', { class: a.supply < 0.4 ? 'bad' : '' }, Math.round(a.supply * 100) + '%'), h('td', null, g ? g.name : h('span', { class: 'muted' }, '—')), h('td', { class: 'small' }, status)));
    }
    const cap = armyCaps(s, k);
    root.append(section(`Field armies (${armies.length} of ${cap.count}, up to ${fmtNum(cap.size)} men each)`, armies.length ? tbl : h('div', { class: 'muted' }, 'You have no field armies. Recruit troops in a province (Recruit tab) or form an army from a garrison.'),
      h('div', { class: 'small muted' }, 'Each Palace level adds 1,000 men per army; every 3 War Academy levels add one more army. Recruits with no room in an army join the garrison.'),
      h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Select an army on the map, then right-click a province to march. Marching into enemy land with an aggressive stance besieges fortresses and occupies provinces. Armies outside friendly land pay 50% more upkeep and need supply.')));
    const gt = h('table', { class: 'tbl' }, h('tr', null, ['Province', 'Fortress', 'Garrison', 'Troops', 'Training'].map((t) => h('th', null, t))));
    for (const pid of k.provinces) {
      const p = s.provinces[pid];
      gt.append(h('tr', { class: 'click', onclick: () => { app.closeScreen(); app.sideTab.prov = 'garrison'; app.focusProvince(pid); } }, h('td', null, p.name), h('td', null, lvl(p, 'fortress')), h('td', null, fmtNum(garrisonSize(p))), h('td', { class: 'small' }, unitsLine(p.garrison)),
        h('td', { class: 'small' }, p.recruitQueue.map((q) => `${q.count} ${UNITS[q.type].name} (${Math.ceil(q.left)}d)`).join(', ') || h('span', { class: 'muted' }, '—'))));
    }
    const ups = k.stats.armyUpkeep;
    root.append(h('div', { class: 'cols' }, section('Garrisons & training', gt),
      h('div', null,
        section('Upkeep', kv('Gold per month', fmtNum(ups.gold * 30), 'Food per month', fmtNum(ups.food * 30), 'Share of income', Math.round(ups.gold / Math.max(1, k.stats.prod.gold) * 100) + '%'), h('div', { class: 'small muted' }, 'If the treasury runs dry, troops desert.')),
        section('Wars', warsOf(s, k.id).length ? warsOf(s, k.id).map((w) => h('div', { class: 'row card tight', style: { cursor: 'pointer' }, onclick: () => app.openScreen('war', w.id) }, h('span', { class: 'grow' }, w.name), h('span', { class: (w.att.includes(k.id) ? w.score : -w.score) >= 0 ? 'good' : 'bad' }, `score ${Math.round(w.att.includes(k.id) ? w.score : -w.score)}`))) : h('div', { class: 'muted' }, 'At peace.')),
        section('Formations', Object.values(FORMATIONS).map((f) => h('div', { class: 'small' + ((k.techs.tactics || 0) < f.tactics ? ' muted' : '') }, h('b', null, f.name), ` — ${f.desc}${f.tactics ? ` (Tactics ${f.tactics})` : ''}`))))));
    const ut = h('div', { class: 'ucards' }, UNIT_IDS.map((u) => unitCard(u, { flag: k.flag, have: k.res, mods: k.mods })));
    root.append(section('Unit cards', ut, h('div', { class: 'small muted' }, 'Battles are fought in zones: ranged volleys first, then the centre and flanks clash while reserves refill broken lines. Cavalry flanks, spears and pikes counter cavalry, siege engines break walls. Morale breaks armies before they are destroyed.')));
    return root;
  },
};

let onlyMine = true;
export const battles = {
  title: 'Battle Reports',
  headerExtra(app) { return app.me ? h('label', { class: 'row', style: { color: 'var(--text)' } }, h('input', { type: 'checkbox', checked: onlyMine, onchange: (e) => { onlyMine = e.target.checked; app.renderScreen(); } }), 'Only my battles') : null; },
  render(app) {
    const s = app.state; const me = s.playerId;
    const list = s.reports.slice().reverse().filter((r) => (!onlyMine || me == null || r.attK === me || r.defK === me) && (!fogOn(s) || r.attK === me || r.defK === me || isVisible(s, me, r.pid) || (knowsKingdom(s, r.attK) && knowsKingdom(s, r.defK))));
    if (!list.length) return h('div', { class: 'muted' }, 'No battles recorded yet.');
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Date', 'Battle', 'Attacker', 'Defender', 'Losses', 'Victor'].map((t) => h('th', null, t))));
    for (const r of list.slice(0, 300)) {
      const won = r.winner === 'attacker' ? r.attK : r.defK;
      tbl.append(h('tr', { class: 'click' + (me != null && won === me ? ' me' : ''), onclick: () => app.openScreen('report', r.id) }, h('td', { class: 'nowrap' }, fmtDate(r.day)), h('td', null, r.kind === 'naval' ? `⛵ Sea battle off ${r.place}` : `${r.kind === 'assault' ? 'Assault on' : 'Battle of'} ${r.place}`),
        h('td', null, r.attName), h('td', null, r.defName), h('td', null, r.kind === 'naval' ? `${shipsN(r.attacker.lost)} / ${shipsN(r.defender.lost)} ships` : `${fmtNum(unitCount(r.attacker.losses))} / ${fmtNum(unitCount(r.defender.losses))}`), h('td', null, r.winner === 'attacker' ? r.attName : r.defName)));
    }
    return tbl;
  },
};

export const report = {
  title: 'Battle Report',
  render(app, id) {
    const s = app.state; const r = s.reports.find((x) => x.id === id);
    if (!r) return h('div', { class: 'muted' }, 'This report has been archived.');
    if (r.kind === 'naval') return navalReport(app, r);
    const root = h('div');
    root.append(h('h3', null, `${r.kind === 'assault' ? 'Assault on' : 'Battle of'} ${r.place}`), h('div', { class: 'muted' }, `${fmtDate(r.day)} · ${nice(r.terrain || '')} · ${r.rounds} rounds${r.fort ? ` · fortress level ${r.fort.level}, walls at ${Math.round(r.fort.wallRatio * 100)}%` : ''}`));
    root.append(h('p', null, h('b', null, (r.winner === 'attacker' ? r.attName : r.defName) + ' won'), r.reason ? ` — ${r.reason}` : ''));
    const side = (title, x, who) => {
      const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Unit', 'Before', 'Lost', 'After'].map((t) => h('th', null, t))));
      const types = new Set([...Object.keys(x.start || {}), ...Object.keys(x.losses || {})]);
      for (const t of types) { const before = x.start?.[t] || 0; const lost = x.losses?.[t] || 0; if (!before && !lost) continue; tbl.append(h('tr', null, h('td', null, (UNIT_GLYPH[t] || '') + ' ' + (UNITS[t]?.name || t)), h('td', null, fmtNum(before)), h('td', { class: 'bad' }, fmtNum(lost)), h('td', null, fmtNum(x.survivors?.[t] ?? before - lost)))); }
      return section(title, h('div', { style: { marginBottom: '4px' } }, who), kv('Strength', fmtNum(x.strength || 0), 'Final morale', x.morale), tbl);
    };
    root.append(h('div', { class: 'cols' }, side('Attacker', r.attacker, r.attK >= 0 && r.attK != null ? kchip(app, r.attK) : r.attName), side('Defender', r.defender, r.defK != null && r.defK >= 0 ? kchip(app, r.defK) : r.defName)));
    if (r.roundLog?.length) {
      const W = 600, H = 120; const n = r.roundLog.length;
      const svg = h('svg:svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', style: { maxWidth: W + 'px' } });
      const path = (key, col) => h('svg:path', { d: r.roundLog.map((l, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, n - 1) * (W - 10) + 5).toFixed(1)},${(H - 5 - l[key] / 100 * (H - 10)).toFixed(1)}`).join(''), fill: 'none', stroke: col, 'stroke-width': 2 });
      svg.append(path('a', '#e2a35a'), path('d', '#6aa0d8'));
      root.append(section(r.manual ? 'Average morale every 15 seconds (orange: attacker, blue: defender)' : 'Morale by round (orange: attacker, blue: defender)', svg));
    }
    if (r.manual) root.append(section(`Fought by your command · ${Math.floor((r.duration || 0) / 60)} min ${(r.duration || 0) % 60} s${r.generalSlain ? ` · the ${r.generalSlain} general fell` : ''}`, h('div', { class: 'small' }, foldEvents(r.events || []).map((e) => h('div', null, e)))));
    if (r.recovered && Object.keys(r.recovered).length) root.append(h('div', { class: 'small good' }, 'Field surgeons saved: ' + unitsLine(r.recovered)));
    root.append(h('button', { class: 'btn', onclick: () => app.openScreen('battles') }, '← All reports'), ' ', h('button', { class: 'btn', onclick: () => { app.closeScreen(); app.focusProvince(r.pid); } }, 'Show on map'));
    return root;
  },
};
export { portrait, bar, armySpeed, BARBARIAN };

const shipsN = (o) => (o ? (o.light || 0) + (o.medium || 0) + (o.heavy || 0) : 0);
function navalReport(app, r) {
  const root = h('div');
  root.append(h('h3', null, `Sea battle off ${r.place}`), h('div', { class: 'muted' }, `${fmtDate(r.day)} · ${WATER_NAMES[r.water] || r.water}${r.manual ? ' · fought by hand' : ' · auto-resolved'}${r.wind ? ` · ${r.wind.level} wind` : r.gauge ? ` · weather gauge: ${r.gauge === 'attacker' ? r.attName : r.defName}` : ''}`));
  root.append(h('p', null, h('b', null, (r.winner === 'attacker' ? r.attName : r.defName) + ' won')));
  const side = (title, x, who) => {
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Ship', 'Before', 'Sunk', 'After'].map((t) => h('th', null, t))));
    for (const t of ['heavy', 'medium', 'light']) { const before = x.start?.[t] || 0, lost = x.lost?.[t] || 0; if (!before) continue; tbl.append(h('tr', null, h('td', null, SHIPS[t].name), h('td', null, before), h('td', { class: 'bad' }, lost), h('td', null, before - lost))); }
    return section(title, h('div', { style: { marginBottom: '4px' } }, who), kv('Flagship', x.flagshipSunk ? 'sunk' : 'afloat', 'Soldiers drowned', fmtNum(x.drowned || 0)), tbl);
  };
  root.append(h('div', { class: 'cols' }, side('Attacker', r.attacker, r.attK >= 0 ? kchip(app, r.attK) : r.attName), side('Defender', r.defender, r.defK >= 0 ? kchip(app, r.defK) : r.defName)));
  return root;
}
/** 1.4.6.1: "0:18 X: Spearmen break and run!" repeated -> "0:18–0:24 X: Spearmen break and run! ×9" */
function foldEvents(ev) {
  const out = [];
  for (const e of ev) {
    const m = /^(\d+:\d+) (.*)$/.exec(e); const t = m ? m[1] : '', text = m ? m[2] : e;
    const last = out[out.length - 1];
    if (last && last.text === text) { last.n++; last.t2 = t; } else out.push({ t, t2: t, text, n: 1 });
  }
  return out.map((x) => `${x.t}${x.n > 1 && x.t2 !== x.t ? '–' + x.t2 : ''} ${x.text}${x.n > 1 ? ` ×${x.n}` : ''}`.trim());
}
