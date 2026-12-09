// Realm overview, economy & population, government & religion screens.

import { canHoldFestival, holdFestival, festivalCost, festivalActive, FESTIVAL } from '../../economy/festival.js';
import { h, modal } from '../dom.js';
import { flagEditor } from '../menu.js';
import { sanitizeFlag } from '../../data/flags.js';
import { icon, portrait } from '../icons.js';
import { flagEl, kchip, bar, kv, section, costList, nice, pct } from '../common.js';
import { fmtNum, fmtDate, DAYS_PER_YEAR } from '../../core/util.js';
import { TAX_LEVELS, GOVERNMENTS, GOV_CHANGE, RELIGIONS, SPECIAL_RESOURCES } from '../../data/politics.js';
import { realmPrice, baseUse } from '../../economy/realmmarket.js';
import { stabilityBreakdown, overextension, lvl, isCapital, spoilRate } from '../../economy/economy.js';
import { victoryProgress, VICTORIES } from '../../sim/victory.js';
import { changeGovernment, govRequirementsMet } from '../../economy/government.js';
import { age, findHeir } from '../../dynasty/characters.js';
import { warsOf } from '../../diplomacy/wars.js';
import { TECHS } from '../../data/techs.js';
import { BUILDINGS } from '../../data/buildings.js';
import { lineChart } from './charts.js';
import { CULTURE_GROUPS, groupOf } from '../../data/cultures.js';
import { faithName, faithColor, identityOf, pietyBreakdown, holySitesHeld, headOfFaith, isExcommunicated, setTolerance, canFoundLeague, foundLeague, canJoinLeague, joinLeague, leaveLeague, inLeague } from '../../faith/faith.js';
import { FAITH, FOUNDING, TENETS } from '../../data/faiths.js';
import { canFoundFaith, foundFaith } from '../../faith/faith.js';
import { cultureName, isAccepted, acceptedSlots, canAcceptCulture, acceptCulture, revokeCulture, realmCultures } from '../../culture/culture.js';

const breakdownTip = (title, rows) => `<h4>${title}</h4>` + rows.map(([n, v]) => `${n}: <b>${v > 0 ? '+' : ''}${v}</b>`).join('<br>');

export const realm = {
  title: 'Kingdom Overview',
  render(app) {
    const s = app.state, k = app.me, ruler = s.chars[k.rulerId];
    const { heir, claim: heirClaim } = findHeir(s, k);
    const root = h('div', { class: 'cols' });
    const left = h('div');
    left.append(h('div', { class: 'card row' }, ruler ? portrait(ruler, 64) : null, h('div', { class: 'grow' },
      h('h3', null, flagEl(k, 36, 24), k.name, k.isPlayer && h('button', { class: 'btn small', style: { marginLeft: '8px' }, tip: 'Redesign your flag (purely cosmetic).', onclick: () => editFlag(app, k) }, 'Change flag')), h('div', null, ruler ? `${ruler.name} of ${k.dynasty}, age ${age(s, ruler)}` : 'Interregnum', k.regent ? h('span', { class: 'pill' }, 'regency') : null),
      h('div', { class: 'small muted' }, `${GOVERNMENTS[k.government].name} · ${faithName(s, k.religion)} · capital ${s.provinces[k.capital].name}`),
      h('div', { class: 'small muted' }, `Heir: ${heir ? heir.name + ' (age ' + age(s, heir) + ', ' + heirClaim + ')' : 'none — a succession crisis looms!'}`))));
    const sb = stabilityBreakdown(s, k);
    const ox = overextension(s, k);
    left.append(section('State of the realm', kv(
      'Stability', h('div', { tip: breakdownTip('Stability target', sb) }, Math.round(k.stability), bar(k.stability, 100, k.stability < 30 ? 'red' : 'green')),
      'Legitimacy', h('div', null, Math.round(k.legitimacy), bar(k.legitimacy, 100, 'blue')),
      'War exhaustion', h('div', null, Math.round(k.warExhaustion), bar(k.warExhaustion, 100, 'red')),
      'Prestige', Math.round(k.prestige), 'Honour', h('span', { class: (k.honor ?? 50) < 30 ? 'bad' : '' }, Math.round(k.honor ?? 50)), 'Threat', h('span', { class: (k.threat || 0) >= 15 ? 'bad' : '' }, Math.round(k.threat || 0)),
      'Administration', h('span', { tip: 'Provinces beyond your administrative capacity reduce production and stability (overextension). Raise it with Centralization, Palace and Town Halls.' }, `${k.provinces.length} provinces / capacity ${Math.round(k.mods.adminCapTotal)}`, ox > 0 ? h('span', { class: 'bad' }, ` (overextended ${pct(ox)})`) : null),
      'Wars', warsOf(s, k.id).length ? warsOf(s, k.id).map((w) => h('span', { class: 'pill war', style: { cursor: 'pointer' }, onclick: () => app.openScreen('war', w.id) }, w.name)) : 'at peace')));
    // taxation
    const taxRow = h('div', { class: 'choice' }, TAX_LEVELS.map((t, i) => h('button', { class: 'btn small' + (k.taxLevel === i ? ' active' : ''), tip: `Tax rate ${(t.rate * 1000).toFixed(0)}‰ of workers' output per day · happiness ${t.happy >= 0 ? '+' : ''}${t.happy}`, onclick: () => { k.taxLevel = i; app.refreshAll(); } }, t.name)));
    left.append(section('Taxation', taxRow, h('div', { class: 'small muted', style: { marginTop: '4px' } }, `Tax income: ${fmtNum(k.stats.tax * 30)} gold per month. Higher taxes lower happiness; unhappy provinces riot and stop paying.`),
      (() => { const c = canHoldFestival(s, k); return h('button', { class: 'btn small', style: { marginTop: '6px' }, disabled: !c.ok, tip: c.ok ? `+${FESTIVAL.happiness} happiness in every province for a year.` : c.reason, onclick: () => app.act(holdFestival(s, k), 'A year of festivals begins.') }, festivalActive(s, k) ? 'Festival under way' : `Hold a festival (${fmtNum(festivalCost(k))} gold)`); })()));
    // special resources
    const specials = [...new Set(k.provinces.map((pid) => s.provinces[pid].special).filter(Boolean))];
    left.append(section('Special resources', specials.length ? specials.map((id) => h('div', { tip: Object.entries(SPECIAL_RESOURCES[id].mods).map(([m, v]) => `${m} ${v > 0 ? '+' : ''}${v}`).join(', ') }, SPECIAL_RESOURCES[id].icon + ' ' + SPECIAL_RESOURCES[id].name)) : h('div', { class: 'muted small' }, 'None. Conquer or colonise provinces with special resources for realm-wide bonuses (identical ones do not stack).')));
    // modifiers
    if (k.modifiers.length) left.append(section('Active effects', k.modifiers.map((m) => h('div', { class: 'small' }, h('b', null, m.name), ' — ', Object.entries(m.mods || {}).map(([a, v]) => `${a} ${v > 0 ? '+' : ''}${v}`).join(', '), m.until ? h('span', { class: 'muted' }, ` until ${fmtDate(m.until)}`) : null))));
    // victory
    const vp = victoryProgress(s, k.id);
    const vbox = h('div');
    for (const id in VICTORIES) {
      if (!s.settings.victory[id]) continue; const v = vp[id]; if (!v) continue;
      const done = s.victory.achieved.some((a) => a.type === id);
      const val = id === 'diplomatic' ? `${v.value} / ${v.target} realms` : id === 'dynastic' ? `${Math.floor(v.years)} / 60 years, ${v.thrones} / 3 thrones` : `${pct(v.value)} / ${pct(v.target)}`;
      vbox.append(h('div', { tip: VICTORIES[id].desc, style: { marginBottom: '5px' } }, h('div', { class: 'row' }, h('span', { class: 'grow' }, VICTORIES[id].name, done ? h('span', { class: 'pill ally' }, 'achieved') : null), h('span', { class: 'small muted' }, val)), bar(Math.min(1, v.value / v.target), 1, done ? 'green' : '')));
    }
    left.append(section('Path to victory', vbox));
    root.append(left);
    // provinces
    const right = h('div');
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Province', 'Pop', 'Happy', 'Unrest', 'Food/mo', 'Gold/mo', 'Fort', 'Building'].map((t) => h('th', null, t))));
    for (const pid of k.provinces) {
      const p = s.provinces[pid]; const st = p.stats || { prod: {} };
      tbl.append(h('tr', { class: 'click', onclick: () => { app.closeScreen(); app.focusProvince(pid); } },
        h('td', null, p.name, isCapital(s, p) ? ' ♛' : '', p.controller !== k.id ? h('span', { class: 'pill war' }, 'occupied') : null, p.siege ? h('span', { class: 'pill war' }, 'siege') : null),
        h('td', null, fmtNum(p.pop)), h('td', { class: p.happiness < 25 ? 'bad' : '' }, Math.round(p.happiness)), h('td', { class: p.unrest > 50 ? 'bad' : '' }, Math.round(p.unrest)),
        h('td', null, fmtNum((st.prod.food || 0) * 30)), h('td', null, fmtNum((st.prod.gold || 0) * 30)), h('td', null, lvl(p, 'fortress')),
        h('td', { class: 'small' }, p.queue.length ? `${BUILDINGS[p.queue[0].b].name} ${p.queue[0].level} (${Math.ceil(p.queue[0].left)}d)` : h('span', { class: 'muted' }, 'idle'))));
    }
    right.append(h('h3', null, `Provinces (${k.provinces.length})`), tbl);
    root.append(right);
    return root;
  },
};

export const economy = {
  title: 'Economy & Population',
  render(app) {
    const s = app.state, k = app.me, st = k.stats;
    const root = h('div');
    const net = k.lastNet || {};
    const rows = [
      ['Production', st.prod.food, st.prod.wood, st.prod.stone, st.prod.iron, 0],
      ['Taxes', 0, 0, 0, 0, st.prod.gold], // 1.4.4: tax on output value, after barons' share
      ['Trade agreements', 0, 0, 0, 0, (k.tradeIncome || 0) / 30],
      ['Population eats', -st.foodUse, 0, 0, 0, 0],
      ['Army & garrison upkeep', -st.armyUpkeep.food, 0, 0, -(st.armyUpkeep.iron || 0), -st.armyUpkeep.gold],
      ['Building maintenance (2% of build price a month)', 0, 0, 0, 0, -(st.maintenance || 0)],
      ['Corruption (1%/month above ' + fmtNum(st.treasuryCap || 0) + ')', 0, 0, 0, 0, -(st.treasuryLoss || 0)],
      [`Food spoilage (${(spoilRate(s, k) * 100).toFixed(1)}% of stores a month)`, -(k.res.food * spoilRate(s, k)) / 30, 0, 0, 0, 0],
    ].map((r) => [r[0], ...r.slice(1).map((v) => v * 30)]); // 1.1: the economy is shown per month
    const tbl = h('table', { class: 'tbl' }, h('tr', null, h('th', null, 'Per month'), ['food', 'wood', 'stone', 'iron', 'gold'].map((r) => h('th', { class: 'right' }, icon(r), ' ', nice(r)))));
    for (const r of rows) tbl.append(h('tr', null, h('td', null, r[0]), r.slice(1).map((v) => h('td', { class: 'right ' + (v < 0 ? 'bad' : v > 0 ? 'good' : 'muted') }, v ? fmtNum(v) : '—'))));
    tbl.append(h('tr', null, h('td', null, h('b', null, 'Net')), ['food', 'wood', 'stone', 'iron', 'gold'].map((r) => h('td', { class: 'right' }, h('b', { class: (net[r] || 0) < 0 ? 'bad' : 'good' }, fmtNum((net[r] || 0) * 30 - (r === 'food' ? k.res.food * 0.02 : 0)))))));
    // 1.4.4 realm prices and automatic trade
    tbl.append(h('tr', { tip: 'Realm price of each good: the world price times local scarcity (dearer when stores are under 90 days of use, cheaper above). Production is taxed at these prices. Each month the realm sells what is above 150 days of use and buys what falls under 30 days, automatically.' }, h('td', null, 'Realm price'), ['food', 'wood', 'stone', 'iron'].map((r) => h('td', { class: 'right' }, realmPrice(k, r).toFixed(2))), h('td', { class: 'right muted' }, '—')));
    tbl.append(h('tr', { tip: 'Days of use the stores hold (use = people, armies, construction and recruiting, averaged).' }, h('td', null, 'Days of use in store'), ['food', 'wood', 'stone', 'iron'].map((r) => h('td', { class: 'right' }, fmtNum(Math.round(k.res[r] / Math.max(1, k.use?.[r] || 0, baseUse(k, r)))))), h('td', { class: 'right muted' }, '—')));
    if (k.lastTrade) tbl.append(h('tr', null, h('td', null, 'Last month abroad'), ['food', 'wood', 'stone', 'iron'].map((r) => h('td', { class: 'right ' + (k.lastTrade.sold[r] ? 'good' : k.lastTrade.bought[r] ? 'bad' : 'muted') }, k.lastTrade.sold[r] ? '−' + fmtNum(k.lastTrade.sold[r]) : k.lastTrade.bought[r] ? '+' + fmtNum(k.lastTrade.bought[r]) : '—')), h('td', { class: 'right' }, fmtNum(k.lastTrade.duty - k.lastTrade.paid))));
    tbl.append(h('tr', null, h('td', null, 'Stored'), ['food', 'wood', 'stone', 'iron', 'gold'].map((r) => h('td', { class: 'right' }, fmtNum(k.res[r]), r !== 'gold' ? h('span', { class: 'muted small' }, ' / ' + fmtNum(k.storage)) : null))));
    root.append(h('div', { class: 'cols' },
      section('Monthly balance', tbl, h('div', { class: 'small muted' }, `Gold upkeep and corruption are paid on the 30th of each month (due so far: ${fmtNum(k.upkeepDue || 0)}). Food is eaten daily.`), h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Resources above storage capacity are lost. Build Warehouses and research Storage. Sell surpluses on the market.')),
      section('Population', kv('People', fmtNum(st.pop), 'Able to work', fmtNum(st.labor), 'Employed', fmtNum(st.employed), 'Unemployed', h('span', { class: st.unemployed > st.labor * 0.2 ? 'warn' : '' }, fmtNum(st.unemployed)), 'Average happiness', Math.round(st.happiness), 'Soldiers', fmtNum(st.soldiers + st.garrison)),
        h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Workers go where the sliders send them; the first hands on a piece of land produce most and each further one a little less. Food decides how many people a province can keep: a surplus lets it grow, a deficit makes it shrink. Crowding above shelter costs happiness and births.'))));
    // per-province table
    const pt = h('table', { class: 'tbl' }, h('tr', null, ['Province', 'Pop', 'Shelter', 'Workers', 'Unemployed', 'Food', 'Wood', 'Stone', 'Iron', 'Gold', 'Tax'].map((t) => h('th', null, t))));
    for (const pid of k.provinces) {
      const p = s.provinces[pid], e = p.stats; if (!e) continue;
      pt.append(h('tr', { class: 'click', onclick: () => { app.closeScreen(); app.focusProvince(pid); } }, h('td', null, p.name), h('td', null, fmtNum(p.pop)), h('td', { class: p.pop > e.housing ? 'bad' : '' }, fmtNum(e.housing)), h('td', null, fmtNum(e.employed)), h('td', null, fmtNum(e.unemployed)),
        ['food', 'wood', 'stone', 'iron', 'gold'].map((r) => h('td', null, fmtNum(e.prod[r]))), h('td', null, fmtNum(e.tax))));
    }
    root.append(section('Provinces', pt));
    // history chart of world stats
    const ys = s.stats.yearly;
    if (ys.length >= 2) root.append(h('div', { class: 'cols' }, section('World population by year', lineChart(ys.map((y) => [y.year, y.pop]))), section('World soldiers by year', lineChart(ys.map((y) => [y.year, y.soldiers])))));
    return root;
  },
};

export const government = {
  title: 'Government & Religion',
  render(app) {
    const s = app.state, k = app.me;
    const root = h('div', { class: 'cols' });
    const left = h('div');
    const cur = GOVERNMENTS[k.government];
    left.append(section('Current government', h('h3', null, cur.name), h('p', null, cur.desc), h('div', { class: 'small' }, 'Effects: ', Object.entries(cur.mods).map(([m, v]) => h('span', { class: 'pill' }, `${m} ${v > 0 ? '+' : ''}${v}`))), h('div', { class: 'small muted' }, `Succession: ${cur.succession}`)));
    const cool = GOV_CHANGE.cooldownDays - (s.day - k.govChanged);
    left.append(h('h3', null, 'Reforms'), h('div', { class: 'small muted' }, `Changing government costs ${GOV_CHANGE.cost.gold} gold and ${GOV_CHANGE.stabilityHit} stability, and is possible once every ${GOV_CHANGE.cooldownDays / DAYS_PER_YEAR} years.${cool > 0 ? ` Next reform possible in ${Math.ceil(cool / DAYS_PER_YEAR * 10) / 10} years.` : ''}`));
    for (const [id, g] of Object.entries(GOVERNMENTS)) {
      if (id === k.government) continue;
      const met = govRequirementsMet(s, k, id);
      const req = g.req ? [...Object.entries(g.req.techs || {}).map(([t, l]) => `${TECHS[t].name} ${l}`), ...Object.entries(g.req.buildings || {}).map(([b, l]) => `${BUILDINGS[b].name} ${l} in capital`), ...(g.req.loyalHouses ? [`${g.req.loyalHouses} noble houses loyal for 10 years`] : [])].join(', ') : 'none';
      left.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, g.name), h('button', { class: 'btn small' + (met ? ' primary' : ''), disabled: !met || cool > 0, onclick: () => app.act(changeGovernment(s, k, id), `Your realm is now a ${g.name}.`) }, 'Reform')),
        h('div', { class: 'small' }, g.desc), h('div', { class: 'small' }, Object.entries(g.mods).map(([m, v]) => h('span', { class: 'pill' }, `${m} ${v > 0 ? '+' : ''}${v}`))), h('div', { class: 'small ' + (met ? 'good' : 'bad') }, 'Requires: ' + req)));
    }
    root.append(left);
    const right = h('div');
    const counts = {}; let total = 0;
    for (const pid of k.provinces) { const p = s.provinces[pid]; counts[p.religion] = (counts[p.religion] || 0) + p.pop; total += p.pop; }
    // 1.2 faith: identity, piety, holy sites, tolerance, league, excommunication
    const pb = pietyBreakdown(s, k), net = pb.reduce((a, [, v]) => a + v, 0);
    const head = headOfFaith(s, k.religion), L = s.leagues?.[k.religion];
    const sites = (s.holySites || []).filter((x) => x.faith === k.religion);
    right.append(section('State faith: ' + faithName(s, k.religion),
      h('div', { class: 'small muted' }, identityOf(s, k.religion)?.desc || ''),
      kv('Piety', h('span', { tip: pb.map(([l, v]) => `${l}: ${v > 0 ? '+' : ''}${v}`).join('\n') }, `${fmtNum(Math.floor(k.piety || 0))} (${net >= 0 ? '+' : ''}${Math.round(net)}/month)`)),
      kv('Holy sites', sites.map((x) => s.provinces[x.pid].name + (x.holder === k.id ? ' ✓' : x.holder != null ? ` (${s.kingdoms[x.holder].short})` : '')).join(', ') || 'none'),
      kv('Head of the faith', head ? head.name : 'none (no realm holds a holy site)'),
      isExcommunicated(s, k) ? h('div', { class: 'small bad' }, `Excommunicated until ${fmtDate(k.excommunicated)}.`) : null,
      Object.entries(counts).map(([r, n]) => h('div', null, h('div', { class: 'row' }, h('span', { class: 'grow', style: { color: faithColor(s, r) } }, faithName(s, r)), h('span', null, pct(n / Math.max(1, total)))), bar(n, total))),
      h('div', { class: 'row', style: { marginTop: '6px', gap: '6px', flexWrap: 'wrap' } },
        h('button', { class: 'btn small', tip: k.tolerant ? 'End tolerance: temples convert again; foreign-faith unhappiness back to full.' : 'Tolerance: no conversion at home, foreign-faith unhappiness halved, -25% piety.', onclick: () => app.act(setTolerance(s, k, !k.tolerant), k.tolerant ? 'Other faiths are now tolerated.' : 'Tolerance revoked.') }, k.tolerant ? 'Revoke tolerance' : 'Proclaim tolerance'),
        L ? (inLeague(s, k.id, k.religion) ? h('button', { class: 'btn small', onclick: () => app.act(leaveLeague(s, k), 'You left the league.') }, 'Leave league') : (() => { const c = canJoinLeague(s, k); return h('button', { class: 'btn small', disabled: !c.ok, tip: c.ok ? 'Members defend each other in holy wars and like each other more.' : c.reason, onclick: () => app.act(joinLeague(s, k), 'You joined the league.') }, 'Join league'); })())
          : (() => { const c = canFoundLeague(s, k); return h('button', { class: 'btn small', disabled: !c.ok, tip: c.ok ? 'Members defend each other in holy wars and like each other more.' : c.reason, onclick: () => app.act(foundLeague(s, k), 'League founded.') }, `Found a league (${FAITH.cost.league} piety)`); })()),
      (() => { const c = canFoundFaith(s, k); return h('button', { class: 'btn small', style: { marginTop: '4px' }, disabled: !c.ok, tip: c.ok ? 'Found your own faith: your provinces convert, and the strongest realm of every other faith declares a holy war on you.' : c.reason, onclick: () => foundFaithDialog(app, k) }, `Found a new faith… (${fmtNum(FOUNDING.cost)} piety)`); })(),
      k.founding && !k.founding.done ? h('div', { class: 'small bad' }, 'Founding wars in progress: lose one and your realm returns to its old faith with half its piety.') : null,
      L ? h('div', { class: 'small' }, `League of the ${faithName(s, k.religion)}: ${L.members.map((id) => s.kingdoms[id].short).join(', ')}`) : null,
      h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Temples give 60 piety a month per level and keep clergy (about 1% of the people, no tax, a little happiness) who convert foreign believers. Right-click a province or realm for missionaries, holy war and excommunication.')));
    { // 1.4.2: the full culture view moved to its own Cultures tab
      const pop = realmCultures(s, k), tot = Object.values(pop).reduce((x, y) => x + y, 0) || 1;
      right.append(section(`Culture: ${cultureName(k.culture)} (${CULTURE_GROUPS[groupOf(k.culture)].name})`,
        h('div', { class: 'small' }, `${Math.round((pop[k.culture] || 0) / tot * 100)}% of your people share your culture; ${Object.keys(pop).length} cultures in the realm.`),
        h('button', { class: 'btn small', onclick: () => app.openScreen('cultures') }, 'Open Cultures')));
    }
    const world = {}; for (const kk of s.kingdoms) if (kk.alive) world[kk.religion] = (world[kk.religion] || 0) + 1;
    right.append(section('Faiths of the world', Object.entries(world).map(([r, n]) => h('div', { style: { color: faithColor(s, r) } }, `${faithName(s, r)}: ${n} realms`))));
    right.append(section('Stability factors', h('table', { class: 'tbl' }, stabilityBreakdown(s, k).map(([n, v]) => h('tr', null, h('td', null, n), h('td', { class: 'right ' + (v < 0 ? 'bad' : 'good') }, (v > 0 ? '+' : '') + v))))));
    root.append(right);
    return root;
  },
};

function editFlag(app, k) {
  const st = { playerFlag: JSON.parse(JSON.stringify(k.flag || { colors: ['blue', 'gold'], div: 'plain', sym: 'crown', symColor: 'gold' })) };
  let m;
  m = modal(h('div', null, h('h2', null, 'Your flag'), flagEditor(st),
    h('div', { class: 'row', style: { marginTop: '10px', justifyContent: 'flex-end' } },
      h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => { const f = sanitizeFlag(st.playerFlag); if (f) k.flag = f; m.close(); app.refreshAll(); } }, 'Raise this flag'))));
}

/** 1.2: name, colour and two tenets for a player-founded faith. */
function foundFaithDialog(app, k) {
  const s = app.state; const pick = new Set(); let m;
  const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Name of the faith', style: { width: '100%' } });
  const color = h('input', { type: 'color', value: '#b07ad8' });
  const err = h('div', { class: 'small bad' });
  const boxes = Object.entries(TENETS).map(([id, t]) => { const cb = h('input', { type: 'checkbox', onchange: () => { if (cb.checked) pick.add(id); else pick.delete(id); if (pick.size > FOUNDING.tenetCount) { cb.checked = false; pick.delete(id); } } }); return h('label', { class: 'row small', style: { gap: '6px' } }, cb, h('b', null, t.name), h('span', { class: 'muted' }, t.desc)); });
  m = modal(h('div', { style: { minWidth: '420px' } }, h('h2', null, 'Found a new faith'),
    h('div', { class: 'small muted' }, `Costs ${fmtNum(FOUNDING.cost)} piety. Your realm and all provinces of your current faith convert at once and your capital becomes its first holy site. The strongest realm of every other faith will declare a holy war on you. Survive them all: 5 years of +10 happiness and faster spread, +20 legitimacy, and others hesitate to attack. Lose one: you return to your old faith and lose half your piety.`),
    h('div', { class: 'row', style: { gap: '8px', margin: '8px 0' } }, name, color),
    h('div', { class: 'small' }, `Choose ${FOUNDING.tenetCount} tenets:`), ...boxes, err,
    h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '6px', marginTop: '8px' } },
      h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => { const r = foundFaith(s, k, { name: name.value, color: color.value, tenets: [...pick] }); if (!r.ok) { err.textContent = r.reason; return; } m.close(); app.act(r, `The ${name.value} is founded.`); } }, 'Found it'))));
}
