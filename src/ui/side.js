// Right-hand context panel: selected army, or selected province (with build/recruit/garrison tabs for own provinces).
import { t as i18nT } from '../i18n/i18n.js';
import { faithName, faithColor, conversionRate } from '../faith/faith.js';
import { CULTURE_GROUPS, groupOf } from '../data/cultures.js';
import { cultureName, isAccepted, assimilationRate } from '../culture/culture.js';
import { fogged, seenOwner } from '../intel/fog.js';
import { h, confirmDialog, promptDialog } from './dom.js';
import { icon, portrait, UNIT_GLYPH } from './icons.js';
import { unitThumb } from './unitcard.js';
import { freeGarrisonOf } from '../military/freegarrison.js';
import { nobles, peasants, recruitPool, isNobleUnit, courtLevels } from '../economy/strata.js';
import { kchip, costList, bar, tabs, kv, unitsLine, withRng, nice, charLabel } from './common.js';
import { fmtNum, fmtDate } from '../core/util.js';
import { houseOf, housesOf, headOf, crownShare, grantProvince, setFocus, levyFactor, houseColor } from '../nobles/houses.js';
import { isCrownLand, crownName, crownLands, crownSlots, crownSlotRows, canTakeCrown, takeCrown, releaseCrown, crownPrice } from '../territory/crown.js';
import { isAutonomous, managedReason, setInvest, investOf, investGold, provinceGoldMonth } from '../territory/autonomy.js';
import { FOCUS } from '../data/nobles.js';
import { BUILDINGS, BUILDING_IDS } from '../data/buildings.js';
import { UNITS, UNIT_IDS, TRAIN_BUILDING, FORMATIONS, fortressStats } from '../data/units.js';
import { TERRAIN } from '../data/terrain.js';
import { RELIGIONS, SPECIAL_RESOURCES, TAX_LEVELS, PERSONALITIES, GOVERNMENTS } from '../data/politics.js';
import { canBuild, queueBuilding, maxLevel, cancelBuilding, MAX_QUEUE, hurryCost, hurryConstruction } from '../economy/construction.js';
import { WORK, SECTORS, SECTOR_NAME, SECTOR_GOOD, workforceOf, ensureWork, setShare, autoShares, marginalOf, crowdOf } from '../economy/workforce.js';
import { lvl, isCapital, garrisonSize, happinessBreakdown, housingOf, guildOf } from '../economy/economy.js';
import { ROLES } from '../data/balance.js';
import { canRecruit, recruit, cancelRecruit, trainingCapacity, armiesAt, armySpeed, estimateDays, mergeArmies, splitArmy, disband, toGarrison, fromGarrison, assignGeneral, releaseGeneral, hostile, canAttackProvince, BARBARIAN, drawPool } from '../military/armies.js';
import { strength, unitCount } from '../military/combat.js';
import { canAnnex, annex, canColonize, colonize } from '../territory/expansion.js';
import { availableForPost, age, mayCommand } from '../dynasty/characters.js';
import { appointGovernor } from '../territory/governors.js';
import { opinion } from '../diplomacy/relations.js';
import { isAtWar } from '../diplomacy/wars.js';
import { fleetPanel, shipyardTab, armyNavalRows } from './fleetui.js';
import { fleetsAt, shipCount } from '../naval/fleets.js';

export function renderSide(app) {
  const s = app.state;
  if (app.selectedArmy != null && s.armies[app.selectedArmy]) return armyPanel(app, s.armies[app.selectedArmy]);
  app.selectedArmy = null;
  if (app.selectedFleet != null && s.fleets?.[app.selectedFleet]) return fleetPanel(app, s.fleets[app.selectedFleet]);
  app.selectedFleet = null;
  if (app.selectedProvince != null) return provincePanel(app, s.provinces[app.selectedProvince]);
  return h('div', { class: 'muted' }, 'Click a province or army on the map.');
}

// ------------------------------------------------------------------ province
function provincePanel(app, p) {
  const s = app.state, me = app.me, mine = me && p.owner === me.id;
  const root = h('div');
  if (fogged(s, p.id)) { // fog of war: only terrain and what was last seen
    const so = seenOwner(s, p.id);
    root.append(h('h2', null, p.name), h('div', { class: 'sub' }, `${nice(p.terrain)}${p.river ? ' · river' : ''}${p.coastal ? ' · coast' : ''}`),
      h('div', { class: 'card' }, h('b', null, 'Hidden by the fog of war. '), so ? (so.owner != null ? ['Last seen held by ', kchip(app, so.owner), ` (${fmtDate(so.day)}).`] : `Last seen unclaimed (${fmtDate(so.day)}).`) : 'Never seen by your people.',
        h('div', { class: 'small muted' }, 'You see land within two provinces of your own, around your armies and fleets, the land of your allies and vassals, and realms your spies have scouted in the last three months.')));
    return root;
  }
  const ownerK = p.owner != null ? s.kingdoms[p.owner] : null;
  const typeLabel = p.owner != null ? (isCapital(s, p) ? 'Capital' : p.colony ? 'Colony' : 'Province') : p.type === 'independent' ? `Free city (level ${p.city?.level})` : p.type === 'barbarian' ? 'Barbarian camp' : 'Unclaimed wilderness';
  root.append(h('h2', null, p.name, isCapital(s, p) ? h('span', { tip: 'Capital', style: { marginLeft: '6px' } }, icon('crown')) : null));
  root.append(h('div', { class: 'sub' }, `${typeLabel} · ${nice(p.terrain)}${p.river ? ' · river' : ''}${p.coastal ? ' · coast' : ''}${p.pass ? ' · mountain pass' : ''}`));
  if (ownerK) root.append(h('div', { class: 'row', style: { marginBottom: '6px' } }, kchip(app, p.owner), p.controller !== p.owner && p.controller != null ? h('span', { class: 'bad small' }, 'occupied by ', kchip(app, p.controller, { short: true })) : null));
  if (p.siege) {
    const sg = p.siege;
    root.append(h('div', { class: 'card', style: { borderColor: '#c0503c' } }, h('b', { class: 'bad' }, 'Under siege'), ' by ', kchip(app, sg.by), h('div', { class: 'small' }, `Since ${fmtDate(sg.start)} · walls ${fmtNum(p.wallHp)} / ${fmtNum(sg.wallMax)} · supplies ${Math.round(sg.supplies)} days`), bar(p.wallHp, Math.max(1, sg.wallMax), 'red')));
  }
  // 1.4.6.1: status chips (the full table stays on Overview)
  if (ownerK && p.owner != null) {
    const housing = housingOf(s, p, ownerK); const here0 = armiesAt(s, p.id).filter((a) => a.owner === p.owner);
    root.append(h('div', { class: 'pchips' },
      h('span', { class: 'pchip', tip: 'Population / shelter' }, icon('pop', 'ic'), ` ${fmtNum(p.pop)}`, housing ? h('span', { class: p.pop > housing ? 'warn' : 'muted' }, ` / ${fmtNum(housing)}`) : null),
      h('span', { class: 'pchip ' + (p.happiness < 25 ? 'bad' : p.happiness > 60 ? 'good' : ''), tip: () => happyTip(s, p, ownerK) }, `☺ ${Math.round(p.happiness)}`),
      h('span', { class: 'pchip ' + (p.unrest > 50 ? 'bad' : ''), tip: 'Unrest: above 50 risks riots and revolt.' }, `⚑ unrest ${Math.round(p.unrest)}`),
      h('span', { class: 'pchip', tip: 'Fortress level · garrison' }, icon('military', 'ic'), ` fort ${lvl(p, 'fortress')} · ${fmtNum(garrisonSize(p))}`),
      here0.length ? h('span', { class: 'pchip', tip: here0.map((a) => a.name).join(', ') }, `⚔ ${here0.length > 1 ? here0.length + ' armies' : here0[0].name}`) : null));
  }
  let tab = 'overview';
  if (mine) { const t = tabs(app, 'prov', [['overview', 'Overview'], ['build', `Build${p.queue.length ? ` (${p.queue.length})` : ''}`], ['work', 'Work'], ['recruit', `Recruit${p.recruitQueue.length ? ` (${p.recruitQueue.length})` : ''}`], ['garrison', 'Garrison'], ...(p.coastal ? [['ships', `Ships${p.shipQueue?.length ? ` (${p.shipQueue.length})` : ''}`]] : [])]); root.append(t.el); tab = t.cur; }
  if (mine && tab !== 'build' && p.queue.length) root.append(queueCard(app, p, true)); // 1.4.6.1: the queue shows on every tab
  if (tab === 'overview') root.append(provinceOverview(app, p));
  if (tab === 'build') root.append(buildTab(app, p));
  if (tab === 'work') root.append(workTab(app, p));
  if (tab === 'recruit') root.append(recruitTab(app, p));
  if (tab === 'garrison') root.append(garrisonTab(app, p));
  if (tab === 'ships') root.append(shipyardTab(app, p));
  // armies here
  const here = armiesAt(s, p.id).filter((a) => app.map.visibleArmy ? app.map.visibleArmy(a) : true);
  if (here.length) root.append(h('div', { class: 'card' }, h('h4', null, 'Armies here'), here.map((a) => armyRow(app, a))));
  const fl = fleetsAt(s, p.id).filter((f) => !app.map.visibleFleet || app.map.visibleFleet(f));
  if (fl.length) root.append(h('div', { class: 'card' }, h('h4', null, 'Fleets here'), fl.map((f) => h('div', { class: 'row card tight', style: { cursor: 'pointer' }, onclick: () => { app.selectedFleet = f.id; app.selectedArmy = null; app.map.dirty = true; app.refreshSide(); } }, kchip(app, f.owner, { short: true }), h('span', { class: 'grow' }, ' ' + f.name), `${shipCount(f)} ships`))));
  if (ownerK && !mine) root.append(kingdomCard(app, ownerK));
  return root;
}
// 1.1 workforce sliders: set the share of the province's workforce in each kind of work
function workTab(app, p) {
  const s = app.state, k = app.me;
  ensureWork(p, k);
  const el = h('div');
  el.append(baronCard(app, p));
  if (lvl(p, 'guildhall')) {
    const g = guildOf(p);
    el.append(h('div', { class: 'row wrap card tight' }, h('span', { class: 'small', tip: 'A Guildhall houses one guild that boosts one product per Guildhall level.' }, `Guild: `),
      h('button', { class: 'btn small' + (!p.guild ? ' active' : ''), tip: `Follow what the province makes most (now ${ROLES.guilds[g].name}).`, onclick: () => { p.guild = null; app.refreshSide(); } }, 'Auto'),
      Object.entries(ROLES.guilds).map(([id, d]) => h('button', { class: 'btn small' + (p.guild === id ? ' active' : ''), tip: `+${Math.round(d.per * 100)}% ${d.res} per Guildhall level (now +${Math.round(d.per * lvl(p, 'guildhall') * 100)}%).`, onclick: () => { p.guild = id; app.refreshSide(); } }, d.name))));
  }
  if (p.id !== k.capital) { el.append(h('div', { class: 'small muted' }, 'Its manager staffs the jobs by the province focus. Only the capital\'s work sliders are set by hand.')); return el; }
  const W = workforceOf(p);
  const used = SECTORS.reduce((a, x) => a + (p.work[x] || 0), 0);
  el.append(h('div', { class: 'small' }, `Workforce: ${fmtNum(W)} (60% of ${fmtNum(peasants(p))} peasants; nobles never work). Idle: ${Math.round(Math.max(0, 1 - used) * 100)}% planned, ${fmtNum(Math.max(0, W - SECTORS.reduce((a, x) => a + (p.workers[x] || 0), 0)))} now. Idle hands are the pool for recruits. Workers move 15% of the way to new targets each day.`));
  el.append(h('div', { class: 'row', style: { margin: '6px 0' } },
    h('button', { class: 'btn small' + (p.workAuto ? ' active' : ''), tip: 'Enough food for the realm first, then each worker where the next one is worth most at realm prices. Re-planned every month.', onclick: () => { p.work = autoShares(p, k); p.workAuto = true; app.refreshSide(); } }, p.workAuto ? 'Auto (on)' : 'Auto'),
    h('span', { class: 'small muted' }, p.workAuto ? 'Sliders are planned automatically each month. Moving one switches this province to manual.' : 'Manual plan.')));
  const tbl = h('div', { class: 'col' });
  for (const x of SECTORS) {
    const g = SECTOR_GOOD[x], n = p.workers[x] || 0;
    const val = h('span', { class: 'small', style: { minWidth: '92px', textAlign: 'right' } }, `${fmtNum(n)} · ${fmtNum(p.stats?.out?.[x] || 0)} ${g}`);
    const r = h('input', { type: 'range', min: 0, max: 100, step: 1, value: Math.round((p.work[x] || 0) * 100),
      oninput: () => { setShare(p, x, +r.value / 100); app.refreshSide(); } });
    tbl.append(h('div', { class: 'row', tip: `<h4>${SECTOR_NAME[x]}</h4>The first worker makes ${marginalOf(p, x, 0, k).toFixed(3)} ${g} a day; the next one now adds ${marginalOf(p, x, n, k).toFixed(3)}. The land here takes about ${fmtNum(Math.round(crowdOf(p, x)))} workers before each new one adds less than 40%.${x === 'quarry' ? '<br>−1 happiness per 1,000 workers.' : x === 'iron_mine' ? '<br>−2 happiness per 1,000 workers.' : ''}` },
      h('span', { style: { minWidth: '86px' } }, SECTOR_NAME[x]), r, h('span', { class: 'small', style: { minWidth: '36px' } }, Math.round((p.work[x] || 0) * 100) + '%'), val));
  }
  el.append(tbl);
  return el;
}
/** 1.4.2 investment slider (gold only): share of the province's own gold income the crown pays into its building fund. */
export function investSlider(app, k, p) {
  const s = app.state; const lbl = h('span', { class: 'small', style: { minWidth: '150px' } });
  const show = () => { lbl.textContent = `${Math.round(investOf(p) * 100)}% = ${fmtNum(investGold(p))} gold/month`; };
  const r = h('input', { type: 'range', min: 0, max: 200, step: 5, value: Math.round(investOf(p) * 100), oninput: () => { setInvest(s, k, p, +r.value / 100); p.investSetByPlayer = true; show(); } });
  show();
  return h('div', { class: 'row', tip: `<h4>Investment</h4>Each month the crown pays this share of the province's gold income (${fmtNum(provinceGoldMonth(p))} gold/month) into its building fund. The manager buys materials with it: your wood, stone and iron are never used. Fund now: ${fmtNum(p.purse || 0)} gold.` },
    h('span', { class: 'small muted' }, 'Investment: '), r, lbl);
}
// 1.3 barons / 1.4.2 autonomy: who runs this province and its policy (focus, investment, tax band)
export function baronCard(app, p) {
  const s = app.state, k = s.kingdoms[p.owner];
  if (!k) return h('span');
  if (p.id === k.capital) return h('div', { class: 'card tight small' }, h('b', null, 'Crown land'), ' — the capital is the only province you manage directly.');
  const hs = housesOf(s, k), hh = houseOf(s, p.baron);
  const el = h('div', { class: 'card tight' });
  const slotTip = () => `<h4>${crownName(k)}: ${crownLands(s, k).length} of ${crownSlots(s, k)}</h4>` + crownSlotRows(s, k).filter(([, v]) => v).map(([n, v]) => `${n}: ${v > 0 ? '+' : ''}${v}`).join('<br>');
  if (isCrownLand(k, p)) { // 1.4.2 crown lands: ruled by hand like the capital
    el.append(h('div', { class: 'small', tip: slotTip }, h('b', null, crownName(k)), ' — ruled by the crown like the capital: you build, staff and tax it yourself. Full yield.'));
    if (k === app.me) el.append(h('button', { class: 'btn small', tip: `Grant it to the least loyal house: +${15} loyalty for that house.`, onclick: () => { app.act(releaseCrown(s, k, p, null)); app.map.dirty = true; } }, 'Grant to a house'));
    return el;
  }
  if (k === app.me) { const c = canTakeCrown(s, k, p); const price = crownPrice(s, k, p);
    el.append(h('button', { class: 'btn small', style: { float: 'right' }, disabled: !c.ok, tip: c.ok ? `Rule ${p.name} yourself. Costs ${price.gold ? price.gold + ' gold' : price.piety + ' piety'}${hh ? `; ${hh.name} takes a grievance and the other houses resent it` : ''}.` : c.reason, onclick: () => { app.act(takeCrown(s, k, p)); app.map.dirty = true; } }, `Make ${crownName(k)}`)); }
  if (!hh) {
    el.append(h('div', { class: 'small' }, h('b', null, 'Crown governor'), ' — no house holds this land; a crown official runs it by its policy. Full yield to the crown.'));
    if (k === app.me && hs.length) el.append(h('div', { class: 'row wrap' }, h('span', { class: 'small muted' }, 'Grant to: '), hs.filter((x) => !x.gone).map((x) => h('button', { class: 'btn small', tip: `${x.name}: loyalty ${Math.round(x.loyalty)}. The house is grateful.`, onclick: () => { grantProvince(s, k, p, x.id); app.refreshSide(); app.map.dirty = true; } }, x.name))));
  } else {
    const head = headOf(s, hh), share = crownShare(s, p);
    el.append(h('div', { class: 'small', tip: `The baron keeps 10% to build with (purse ${fmtNum(p.purse || 0)} gold) and skims more when disloyal. Noble levies: ${Math.round(levyFactor(s, p) * 100)}%.` },
      h('span', { class: 'dot', style: { background: houseColor(hh), display: 'inline-block', width: '9px', height: '9px', borderRadius: '50%', marginRight: '4px' } }),
      h('b', null, `Baron: ${head ? head.name + ' of ' : ''}${hh.name}`), ` — loyalty ${Math.round(hh.loyalty)}, crown receives ${Math.round(share * 100)}%.`));
  }
  if (k === app.me) {
    el.append(h('div', { class: 'row wrap' }, h('span', { class: 'small muted' }, 'Focus: '), Object.entries(FOCUS).map(([f, d]) => h('button', { class: 'btn small' + (p.focus === f ? ' active' : ''), tip: `Builds first: ${d.builds.map((b) => BUILDINGS[b]?.name || b).join(', ')}.`, onclick: () => { setFocus(s, k, p, f); p.focusSetByAi = false; app.refreshSide(); } }, d.name))));
    el.append(investSlider(app, k, p));
  }
  return el;
}
function armyRow(app, a) {
  const s = app.state;
  return h('div', { class: 'row card tight', style: { cursor: 'pointer' }, onclick: () => { app.selectedArmy = a.id; app.map.dirty = true; app.refreshSide(); } },
    a.owner === BARBARIAN ? h('span', { class: 'kchip' }, h('span', { class: 'dot', style: { background: '#5a1a14' } })) : h('span', { class: 'kchip' }, h('span', { class: 'dot', style: { background: s.kingdoms[a.owner].color } })),
    h('span', { class: 'grow' }, a.name || 'Army'), h('span', { class: 'muted' }, fmtNum(unitCount(a.units))),
    a.path.length ? h('span', { class: 'pill' }, 'moving') : a.siegeOf != null ? h('span', { class: 'pill war' }, 'siege') : null);
}
function provinceOverview(app, p) {
  const s = app.state, me = app.me, mine = me && p.owner === me.id;
  const el = h('div');
  const k = p.owner != null ? s.kingdoms[p.owner] : null;
  const t = TERRAIN[p.terrain];
  const st = p.stats;
  const housing = k ? housingOf(s, p, k) : null;
  el.append(kv(
    'Population', h('span', { tip: k ? `No ceiling: food decides how many people the province can keep. Shelter (base + 2,500 per Houses level): ${fmtNum(housing)}; above it people are unhappier, have fewer children and catch disease more easily.` : '' }, fmtNum(p.pop), housing ? h('span', { class: p.pop > housing ? 'warn' : 'muted' }, ` / ${fmtNum(housing)} shelter`) : null),
    'Nobility · Peasants', h('span', { tip: 'Nobles pay twice the tax of a peasant but are few and have fewer children. Pikemen, Knights and Holy Order Knights can only be raised from the nobility. Palace, Fortress, University and War Academy levels here add +0.2% noble growth per month each. Nobles never work in the fields or workshops.' }, `${fmtNum(nobles(p))} · ${fmtNum(peasants(p))}${courtLevels(p) ? ` (+${(courtLevels(p) * 0.2).toFixed(1)}%/month)` : ''}`),
    'Happiness', k ? h('div', { tip: () => happyTip(s, p, k) }, h('span', { class: p.happiness < 25 ? 'bad' : p.happiness > 60 ? 'good' : '' }, Math.round(p.happiness)), bar(p.happiness, 100, p.happiness < 25 ? 'red' : 'green')) : '—',
    'Unrest', k ? h('div', null, h('span', { class: p.unrest > 50 ? 'bad' : '' }, Math.round(p.unrest)), bar(p.unrest, 100, 'red')) : '—',
    'Faith', faithCell(s, p, k),
    'Culture', cultureCell(s, p, k),
    'Terrain', h('span', { tip: `Food ×${t.food}, wood ×${t.wood}, stone ×${t.stone}, iron ×${t.iron}, housing ×${t.housing}, defence ×${t.defense ?? 1}, movement cost ×${t.move ?? 1}` }, nice(p.terrain)),
    'Special resource', p.special ? h('span', { tip: Object.entries(SPECIAL_RESOURCES[p.special].mods).map(([m, v]) => `${m} ${v > 0 ? '+' : ''}${v}`).join(', ') }, SPECIAL_RESOURCES[p.special].icon + ' ' + SPECIAL_RESOURCES[p.special].name) : 'none',
    'Fortress', `level ${lvl(p, 'fortress')}`,
    'Garrison', fmtNum(garrisonSize(p)),
    p.devastation > 0.01 ? 'Devastation' : null, h('span', { class: 'bad' }, Math.round(p.devastation * 100) + '%'),
  ));
  if (st && k) {
    el.append(h('div', { class: 'sep' }));
    el.append(h('h4', null, 'Output per month'));
    const g = h('div', { class: 'row wrap' });
    for (const r of ['food', 'wood', 'stone', 'iron', 'gold']) g.append(h('span', { class: 'res', tip: r === 'gold' ? `Per month: tax ${fmtNum(st.tax * 30)} + markets ${fmtNum((st.prod.gold - st.tax) * 30)}` : null }, icon(r), h('span', { class: 'v' }, fmtNum(st.prod[r] * 30))));
    el.append(g);
    el.append(h('div', { class: 'small muted', style: { marginTop: '4px' } }, `Workers ${fmtNum(st.employed)} of ${fmtNum(st.labor)} able · idle ${fmtNum(st.unemployed)} · eats ${fmtNum(st.consumption.food * 30)} food · output worth ${fmtNum((st.value || 0) * 30)} gold a month`));
    if (st.riot) el.append(h('div', { class: 'bad small' }, 'Riots: no taxes are collected.'));
  }
  if (mine) {
    // governor
    const gov = p.governor != null ? s.chars[p.governor] : null;
    if (isAutonomous(me, p) && !me.autoManage) { // 1.4.2: the manager appoints the governor
      el.append(h('div', { class: 'sep' }), h('div', { class: 'field' }, h('label', null, 'Governor'), h('div', { class: 'row small' }, gov ? portrait(gov, 28) : null, gov ? charLabel(s, me, gov, 'admin') : 'none yet (the manager will appoint one)')));
    }
    const sel = isAutonomous(me, p) && !me.autoManage ? null : h('select', { onchange: () => { const v = sel.value; if (v === '') { if (gov) { gov.post = null; p.governor = null; } app.refreshAll(); } else app.act(appointGovernor(s, me, p, s.chars[v]), 'Governor appointed.'); } },
      h('option', { value: '' }, '— no governor —'), gov ? h('option', { value: gov.id, selected: true }, charLabel(s, me, gov, 'admin')) : null,
      availableForPost(s, me, 'governor').map((c) => h('option', { value: c.id }, charLabel(s, me, c, 'admin'))));
    if (sel) el.append(h('div', { class: 'sep' }), h('div', { class: 'field' }, h('label', null, 'Governor'), h('div', { class: 'row' }, gov ? portrait(gov, 28) : null, sel)));
    const tax = h('select', { onchange: () => { p.taxOverride = tax.value === '' ? null : +tax.value; app.refreshAll(); } }, h('option', { value: '' }, `Realm default (${TAX_LEVELS[me.taxLevel].name})`), TAX_LEVELS.map((t, i) => h('option', { value: i, selected: p.taxOverride === i }, `${t.name} (${t.happy >= 0 ? '+' : ''}${t.happy} happiness)`)));
    el.append(h('div', { class: 'field' }, h('label', null, 'Local tax rate'), tax));
  }
  // free city / wilderness / camp actions
  if (me && p.owner === null) {
    el.append(h('div', { class: 'sep' }));
    if (p.type === 'independent') {
      el.append(h('div', { class: 'small' }, `Free city level ${p.city.level}. Defended by ${unitsLine(p.garrison)} behind a level ${lvl(p, 'fortress')} fortress.`));
      const c = canAnnex(s, me, p);
      el.append(h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { class: 'btn primary', disabled: !c.ok, tip: c.ok ? 'Buy the loyalty of the city council.' : c.reason, onclick: () => app.act(annex(s, me, p), `${p.name} joins your realm.`) }, 'Annex peacefully'), costList(c.cost, me.res)));
      if (!c.ok) el.append(h('div', { class: 'small bad' }, c.reason));
      el.append(h('div', { class: 'small muted' }, 'Or conquer it: select an army and right-click the city.'));
    } else if (p.type === 'wild') {
      const c = canColonize(s, me, p);
      el.append(h('div', { class: 'row' }, h('button', { class: 'btn primary', disabled: !c.ok, tip: c.ok ? `Colonists leave from ${s.provinces[c.src].name} and arrive in about ${c.days} days.` : c.reason, onclick: () => app.act(colonize(s, me, p), `Colonists set out for ${p.name}.`) }, 'Found a colony'), costList(c.cost, me.res)));
      if (!c.ok) el.append(h('div', { class: 'small bad' }, c.reason));
    } else if (p.type === 'barbarian' && p.camp) {
      el.append(h('div', null, h('b', null, p.camp.name), ` · ${nice(p.camp.kind)} · level ${p.camp.level}`), h('div', { class: 'small' }, `Warriors: ${unitsLine(p.camp.units)}`), h('div', { class: 'small' }, 'Threat'), bar(p.camp.threat, 100, 'red'),
        h('div', { class: 'small muted' }, 'Destroy the camp with an army for loot and prestige. Barbarians raid nearby realms when their threat is high.'));
    }
  }
  return el;
}
function happyTip(s, p, k) {
  const b = happinessBreakdown(s, p, k);
  const rows = (Array.isArray(b) ? b : Object.entries(b)).map((x) => Array.isArray(x) ? x : [x.name, x.value]);
  return '<h4>Happiness target</h4>' + rows.map(([n, v]) => `${n}: <b>${typeof v === 'number' ? (v > 0 ? '+' : '') + v.toFixed(1) : v}</b>`).join('<br>');
}
/** 1.4.6.1: construction queue card (full on the Build tab, compact on the others). */
function queueCard(app, p, compact) {
  const s = app.state, me = app.me; const el = h('div', { class: compact ? 'card tight qcard' : '' });
  el.append(h(compact ? 'div' : 'h4', compact ? { class: 'small', style: { color: 'var(--gold2)' } } : null, `Construction queue (${p.queue.length}/${MAX_QUEUE})`));
  if (!p.queue.length) el.append(h('div', { class: 'muted small' }, 'Nothing under construction.'));
  p.queue.forEach((q, i) => el.append(h('div', { class: 'card tight row' }, h('span', { class: 'grow' }, `${BUILDINGS[q.b].name} → ${q.level}`, i === 0 ? bar(q.days - q.left, q.days, 'green') : h('div', { class: 'small muted' }, 'waiting')),
    h('span', { class: 'small' }, `${Math.ceil(q.left)}d`), i === 0 && !(isAutonomous(me, p) && !me.autoManage) ? h('button', { class: 'btn small', tip: `Hurry: pay ${fmtNum(hurryCost(s, me, p))} gold to finish now (1.5× the value of the remaining work).`, onclick: () => app.act(hurryConstruction(s, me, p), 'Construction hurried.') }, '⚡') : null, h('button', { class: 'btn small', tip: i === 0 ? 'Cancel (60% refund)' : 'Cancel (full refund)', onclick: () => app.act(cancelBuilding(s, me, p, i)) }, '✕'))));
  return el;
}
const shortEffect = (d) => { const ds = i18nT(d.desc || ''); // translated first, so the cut-down line is Serbian too (1.4.6.4)
  const m = /:\s*(.+?)(?:\.\s|\.$|$)/.exec(ds); const t = (m && ds.indexOf(':') < 40 ? m[1] : ds.split(/\.\s/)[0]).trim(); return t.length > 70 ? t.slice(0, 68) + '…' : t; };
function buildTab(app, p) {
  const s = app.state, me = app.me; const el = h('div');
  el.append(queueCard(app, p, false));
  el.append(h('div', { class: 'sep' }));
  if (!me.autoManage && isAutonomous(me, p)) { // 1.4.2: the manager builds by the province's policy
    el.append(h('div', { class: 'small muted' }, managedReason(s, p)), baronCard(app, p));
    return el;
  }
  const flt = app.sideTab.buildFilter || 'now';
  el.append(h('div', { class: 'row wrap', style: { marginBottom: '6px', gap: '4px' } }, [['now', 'Can build now'], ['all', 'All'], ['economy', 'Economy'], ['admin', 'Admin'], ['research', 'Research'], ['military', 'Military'], ['special', 'Special']].map(([id, l]) => h('button', { class: 'btn small' + (flt === id ? ' active' : ''), onclick: () => { app.sideTab.buildFilter = id; app.refreshSide(); } }, l))));
  let shown = 0;
  for (const cat of ['economy', 'admin', 'research', 'military', 'special']) {
    if (!['now', 'all', cat].includes(flt)) continue;
    const ids = BUILDING_IDS.filter((b) => BUILDINGS[b].cat === cat);
    const box = h('div', { class: 'card' }, h('h4', null, nice(cat)));
    let n = 0;
    for (const b of ids) {
      const d = BUILDINGS[b]; const L = lvl(p, b), M = maxLevel(s, p, b);
      const c = canBuild(s, me, p, b);
      if (!c.ok && L === 0 && /capital|coastal/i.test(c.reason)) continue;
      if (flt === 'now' && !c.ok) continue;
      const other = { ...(c.cost || {}) }; delete other.gold;
      const pips = h('span', { class: 'pips', tip: `Level ${L} of ${M}` }, '●'.repeat(Math.min(L, M)), h('i', null, '●'.repeat(Math.max(0, M - L))));
      box.append(h('div', { class: 'brow' + (c.ok ? '' : ' off') },
        h('div', { class: 'grow', tip: `<h4>${d.name}</h4>${d.desc}<br>Highest level ${d.max}; ${d.max + 1} in the capital (level ${d.max + 1} also gives +2 prestige).` },
          h('div', { class: 'row', style: { gap: '6px' } }, h('span', null, d.name), pips),
          h('div', { class: 'small muted' }, shortEffect(d)),
          h('div', { class: 'small' }, costList(Object.keys(other).length ? other : null, me.res)),
          !c.ok && c.reason ? h('div', { class: 'small bad' }, c.reason) : null),
        h('button', { class: 'btn small' + (c.ok ? ' primary' : ''), disabled: !c.ok, tip: c.ok ? `Build level ${c.level}` : c.reason, onclick: () => app.act(queueBuilding(s, me, p, b), `${d.name} level ${c.level} queued.`) },
          `${L ? '▲' : 'Build'} ${fmtNum(c.cost?.gold || 0)}g · ${c.days}d`)));
      n++;
    }
    if (n) { el.append(box); shown += n; }
  }
  if (!shown) el.append(h('div', { class: 'small muted' }, flt === 'now' ? 'Nothing can be built here right now (see All for the reasons).' : 'Nothing here.'));
  return el;
}
const recruitAmount = {};
const recruitFrom = {}; // muster province id -> provinces giving the manpower
function recruitTab(app, p) {
  const s = app.state, me = app.me; const el = h('div');
  const caps = ['barracks', 'archery_range', 'stables', 'siege_workshop', 'arsenal'].filter((b) => b !== 'arsenal' || lvl(p, b)).map((b) => `${BUILDINGS[b].name}: ${fmtNum(trainingCapacity(p, b))}`).join(' · ');
  el.append(h('div', { class: 'small muted' }, 'Training capacity at once — ', caps));
  if (p.recruitQueue.length) {
    el.append(h('h4', { style: { marginTop: '8px' } }, 'In training'));
    p.recruitQueue.forEach((q, i) => el.append(h('div', { class: 'card tight row' }, h('span', { class: 'grow' }, `${fmtNum(q.count)} ${UNITS[q.type].name} → ${q.dest}`, bar(q.days - q.left, q.days, 'green')), h('span', { class: 'small' }, `${Math.ceil(q.left)}d`), h('button', { class: 'btn small', tip: 'Cancel (75% refund)', onclick: () => app.act(cancelRecruit(s, me, p, i)) }, '✕'))));
  }
  el.append(h('div', { class: 'sep' }));
  // 1.4.2 (Rajko): choose which provinces give the manpower; the troops train and muster here
  const from = (recruitFrom[p.id] = (recruitFrom[p.id] || [p.id]).filter((id) => s.provinces[id]?.owner === me.id));
  if (!from.length) from.push(p.id);
  const box = h('div', { class: 'card tight' }, h('h4', null, 'Draw manpower from'), h('div', { class: 'small muted' }, `Troops train and gather in ${p.name}. Men are taken from the ticked provinces in proportion to what each can spare.`));
  const rows = me.provinces.map((id) => s.provinces[id]).filter((q) => q.controller === me.id).sort((a, b) => (b.id === p.id) - (a.id === p.id) || recruitPool(b, 'spearman') - recruitPool(a, 'spearman'));
  for (const q of rows) {
    const on = from.includes(q.id);
    const hh = q.baron ? houseOf(s, q.baron) : null;
    box.append(h('label', { class: 'row small', style: { gap: '6px' }, tip: `Drafting 100 men here costs about ${(100 / Math.max(1, q.pop) * 100 * 0.3).toFixed(1)} happiness (now ${Math.round(q.happiness)}, unrest ${Math.round(q.unrest || 0)}).${hh ? ` ${hh.name} gives ${Math.round(levyFactor(s, q) * 100)}% of its nobles as levies.` : ''}` },
      h('input', { type: 'checkbox', checked: on, onchange: (e) => { if (e.target.checked) { if (!from.includes(q.id)) from.push(q.id); } else if (from.length > 1) from.splice(from.indexOf(q.id), 1); app.refreshSide(); } }),
      h('span', { class: 'grow' }, q.name, q.id === p.id ? ' (muster)' : ''),
      h('span', null, `peasants ${fmtNum(recruitPool(q, 'spearman'))}`), h('span', null, ` · nobles ${fmtNum(recruitPool(q, 'knight'))}`),
      h('span', { class: q.happiness < 40 ? 'bad' : 'muted' }, ` · happy ${Math.round(q.happiness)}`)));
  }
  el.append(box);
  for (const u of UNIT_IDS) {
    const d = UNITS[u]; if (d.noRecruit) continue; const n = recruitAmount[u] ?? 100;
    const c = canRecruit(s, me, p, u, n, from);
    const locked = !c.ok && /Requires/.test(c.reason);
    const inp = h('input', { type: 'number', value: n, min: 1, step: 10, style: { width: '64px' }, oninput: () => { recruitAmount[u] = Math.max(1, +inp.value | 0); } });
    const go = (dest) => { recruitAmount[u] = Math.max(1, +inp.value | 0); app.act(recruit(s, me, p, u, recruitAmount[u], dest, from), `${recruitAmount[u]} ${d.name} in training.`); };
    el.append(h('div', { class: 'card tight', style: { opacity: locked ? 0.55 : 1 } },
      h('div', { class: 'row', style: { alignItems: 'flex-start' } }, unitThumb(u, me.flag),
        h('div', { class: 'grow' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, d.name), h('span', { class: 'small muted', tip: 'Attack · defence · hit points per man · training time' }, `Atk ${d.att} · Def ${d.def} · HP ${d.hp} · ${c.days || '?'} days`)),
          h('div', { class: 'small' }, 'per unit: ', costList(d.cost, null), d.pietyCost ? ` + ${d.pietyCost} piety` : ''),
          h('div', { class: 'small muted' }, isNobleUnit(u) ? `From the nobility: ${fmtNum(drawPool(s, me, p, u, from))} available` : `From the peasantry: ${fmtNum(drawPool(s, me, p, u, from))} available`))),
      locked ? h('div', { class: 'small bad' }, c.reason) : h('div', { class: 'row', style: { marginTop: '3px' } }, inp,
        h('button', { class: 'btn small primary', disabled: !c.ok, tip: c.ok ? 'Total: ' + Object.entries(c.cost).map(([r, v]) => `${fmtNum(v)} ${r}`).join(', ') : c.reason, onclick: () => go('army') }, 'To army'),
        h('button', { class: 'btn small', disabled: !c.ok, tip: c.ok ? 'Troops join the province garrison.' : c.reason, onclick: () => go('garrison') }, 'To garrison')),
      !locked && !c.ok ? h('div', { class: 'small bad' }, c.reason) : null));
  }
  return el;
}
function garrisonTab(app, p) {
  const s = app.state, me = app.me; const el = h('div');
  const fs = fortressStats(lvl(p, 'fortress'), me.techs.fortification || 0);
  const free = freeGarrisonOf(me, p);
  if (Object.keys(free).length) el.append(h('div', { class: 'small good', tip: 'Each level of Barracks, Archery Range, Stables and Siege Workshop keeps 150 men of its best unit here for free. Lost free troops refill by 10% a month. Other garrison troops cost upkeep.' }, 'Free from buildings: ', unitsLine(free)));
  el.append(kv('Fortress level', lvl(p, 'fortress'), 'Wall integrity', `${fmtNum(p.wallHp)} / ${fmtNum(fs.wallHp)}`, 'Fire from the walls', fs.towers, 'Defence bonus', `×${fs.defBonus.toFixed(2)}`, 'Garrison', `${fmtNum(garrisonSize(p))} / ${fmtNum(fs.garrisonCap)}`));
  el.append(h('div', { class: 'sep' }));
  const sel = {};
  const tbl = h('table', { class: 'tbl' }, h('tr', null, h('th', null, 'Unit'), h('th', { class: 'right' }, 'Count'), h('th', null, 'Move to army')));
  for (const u in p.garrison) if (p.garrison[u] > 0) {
    const inp = h('input', { type: 'number', value: 0, min: 0, max: p.garrison[u], style: { width: '70px' } }); sel[u] = inp;
    tbl.append(h('tr', null, h('td', null, UNITS[u].name), h('td', { class: 'right' }, fmtNum(p.garrison[u])), h('td', null, inp, h('button', { class: 'btn small', onclick: () => { inp.value = p.garrison[u]; } }, 'all'))));
  }
  el.append(tbl);
  el.append(h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { class: 'btn primary', onclick: () => {
    const units = {}; for (const u in sel) { const v = Math.min(p.garrison[u], Math.max(0, +sel[u].value | 0)); if (v) units[u] = v; }
    if (!unitCount(units)) return;
    const r = app.act(fromGarrison(s, me, p, units), 'Troops formed into a field army.'); if (r.ok) { app.selectedArmy = r.army.id; app.refreshSide(); }
  } }, 'Form field army')));
  el.append(h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Garrison troops cost half upkeep and defend the walls during sieges. Field armies can march and fight.'));
  return el;
}
export function kingdomCard(app, k) {
  const s = app.state, me = app.me;
  const r = s.chars[k.rulerId];
  const el = h('div', { class: 'card' }, h('div', { class: 'row' }, r ? portrait(r, 40) : null, h('div', { class: 'grow' }, kchip(app, k.id), h('div', { class: 'small muted' }, `${r ? r.name + ', age ' + age(s, r) : 'no ruler'} · ${GOVERNMENTS[k.government]?.name}`))));
  el.append(kv('Provinces', k.provinces.length, 'Faith', faithName(s, k.religion) + ((k.excommunicated || 0) > s.day ? ' (excommunicated)' : ''), me && me.id !== k.id ? 'Opinion of you' : null, me && me.id !== k.id ? opinion(s, k.id, me.id) : '', me && me.id !== k.id ? 'Status' : null, me && isAtWar(s, me.id, k.id) ? h('span', { class: 'pill war' }, 'AT WAR') : 'peace'));
  el.append(h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { class: 'btn small', onclick: () => app.openScreen('kingdom', k.id) }, 'Details & diplomacy')));
  return el;
}

// ------------------------------------------------------------------ army
function armyPanel(app, a) {
  const s = app.state, me = app.me, mine = me && a.owner === me.id;
  const el = h('div');
  const loc = s.provinces[a.loc];
  el.append(h('h2', null, a.name || 'Army'), h('div', { class: 'sub' }, a.owner === BARBARIAN ? 'Barbarian warband' : kchip(app, a.owner), ' · at ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); app.selectedArmy = null; app.focusProvince(a.loc); } }, loc.name)));
  const k = a.owner >= 0 ? s.kingdoms[a.owner] : null;
  const n = unitCount(a.units);
  let status = 'Holding position';
  if (a.path.length) status = `Marching to ${s.provinces[a.path[a.path.length - 1]].name} · ${estimateDays(s, a)} days`;
  else if (a.siegeOf != null) status = `Besieging ${s.provinces[a.siegeOf].name}`;
  else if (a.task?.type === 'pillage') status = 'Pillaging';
  el.append(h('div', { class: 'card tight' }, status, a.task ? h('span', { class: 'pill' }, a.task.type) : null));
  if (mine) { const nr = armyNavalRows(app, a); if (nr.length) el.append(h('div', { class: 'row wrap', style: { margin: '4px 0' } }, ...nr)); }
  el.append(kv('Soldiers', fmtNum(n), 'Strength', fmtNum(strength(a.units, k?.mods || {})), 'Speed', `${armySpeed(s, a).toFixed(1)} leagues/day`,
    'Morale', h('div', null, Math.min(100, Math.round(a.morale)), bar(a.morale, 100, a.morale < 40 ? 'red' : 'green')),
    'Supply', h('div', { tip: 'Armies in hostile or barren land run out of supply and lose men to attrition.' }, Math.round(a.supply * 100) + '%', bar(a.supply, 1, a.supply < 0.4 ? 'red' : 'blue'))));
  const tbl = h('table', { class: 'tbl', style: { marginTop: '6px' } }, h('tr', null, h('th', null, 'Unit'), h('th', { class: 'right' }, 'Men')));
  for (const u in a.units) if (a.units[u] > 0) tbl.append(h('tr', null, h('td', null, (UNIT_GLYPH[u] || '') + ' ' + UNITS[u].name), h('td', { class: 'right' }, fmtNum(a.units[u]))));
  el.append(tbl);
  if (!mine) { if (k) el.append(kingdomCard(app, k)); return el; }
  // general
  const g = a.general != null ? s.chars[a.general] : null;
  const gsel = h('select', { onchange: () => { if (gsel.value === '') { releaseGeneral(s, a); app.refreshAll(); } else app.act(assignGeneral(s, a, +gsel.value), 'General assigned.'); } },
    h('option', { value: '' }, '— no general —'), g ? h('option', { value: g.id, selected: true }, charLabel(s, me, g, 'martial')) : null,
    [...availableForPost(s, me, 'command'), ...(s.chars[me.rulerId] && s.chars[me.rulerId].alive && !Object.values(s.armies).some((x) => x.general === me.rulerId) ? [s.chars[me.rulerId]] : [])].filter((c) => c.id !== a.general && mayCommand(s, c, me)).map((c) => h('option', { value: c.id }, charLabel(s, me, c, 'martial'))));
  el.append(h('div', { class: 'field', style: { marginTop: '8px' } }, h('label', null, 'General'), h('div', { class: 'row' }, g ? portrait(g, 28) : null, gsel)));
  // formation & stance
  const fsel = h('select', { onchange: () => { a.formation = fsel.value; app.refreshAll(); } }, Object.entries(FORMATIONS).map(([id, f]) => h('option', { value: id, selected: a.formation === id, disabled: (me.techs.tactics || 0) < f.tactics }, `${f.name}${(me.techs.tactics || 0) < f.tactics ? ` (Tactics ${f.tactics})` : ''}`)));
  const ssel = h('select', { onchange: () => { a.stance = ssel.value; app.refreshAll(); } }, h('option', { value: 'defend', selected: a.stance !== 'attack' }, 'Defensive: only fight when attacked'), h('option', { value: 'attack', selected: a.stance === 'attack' }, 'Aggressive: besiege & occupy hostile land'));
  el.append(h('div', { class: 'field' }, h('label', { tip: FORMATIONS[a.formation]?.desc }, 'Formation'), fsel), h('div', { class: 'field' }, h('label', null, 'Stance'), ssel));
  // orders
  const others = armiesAt(s, a.loc).filter((b) => b !== a && b.owner === a.owner && !b.path.length);
  const ordersBox = h('div', { class: 'row wrap' },
    h('button', { class: 'btn primary' + (app.moveMode ? ' active' : ''), tip: 'Click a destination on the map (or right-click any province while the army is selected).', onclick: () => { app.moveMode = !app.moveMode; app.refreshSide(); } }, app.moveMode ? 'Pick destination… (Esc)' : 'Move'),
    a.path.length ? h('button', { class: 'btn', onclick: () => { a.path = []; a.progress = 0; a.task = null; app.refreshAll(); } }, 'Halt') : null,
    loc.owner !== null && loc.owner !== a.owner && hostile(s, a.owner, loc.owner) ? h('button', { class: 'btn', tip: 'Plunder the province for resources. Angers its people and devastates it.', onclick: () => { a.task = { type: 'pillage', target: loc.id }; app.refreshAll(); } }, 'Pillage') : null,
    canAttackProvince(s, a.owner, loc) && a.siegeOf == null && !a.path.length ? h('button', { class: 'btn', tip: 'Besiege the fortress or occupy the province.', onclick: () => { a.stance = 'attack'; a.task = { type: 'attack', target: loc.id }; app.refreshAll(); } }, 'Besiege / occupy') : null,
    others.length ? h('button', { class: 'btn', tip: `Merge ${others.length} other army(ies) here into this one.`, onclick: () => { for (const b of others) mergeArmies(s, a, b); app.refreshAll(); } }, 'Merge all here') : null,
    unitCount(a.units) > 1 ? h('button', { class: 'btn', tip: 'Split half of every unit type into a new army.', onclick: () => { const u = {}; for (const t in a.units) u[t] = Math.floor(a.units[t] / 2); const r = app.act(splitArmy(s, a, u)); if (r.ok) { app.selectedArmy = r.army.id; app.refreshSide(); } } }, 'Split in half') : null,
    loc.owner === a.owner ? h('button', { class: 'btn', tip: 'Station these troops in the province garrison (up to fortress capacity).', onclick: () => { app.act(toGarrison(s, a, { ...a.units })); if (!s.armies[a.id]) app.selectedArmy = null; app.refreshAll(); } }, 'To garrison') : null,
    h('button', { class: 'btn', onclick: async () => { const nm = await promptDialog('Rename army', 'Name', a.name); if (nm) { a.name = nm.slice(0, 40); app.refreshAll(); } } }, 'Rename'),
    h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Disband army?', `${fmtNum(n)} soldiers will go home${loc.owner === a.owner ? ' and rejoin the population' : ''}.`, 'Disband', true)) { disband(s, a, loc.owner === a.owner); app.selectedArmy = null; app.refreshAll(); } } }, 'Disband'));
  el.append(h('h4', { style: { marginTop: '8px' } }, 'Orders'), ordersBox);
  if (a.path.length) el.append(h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Route: ' + a.path.map((pid) => s.provinces[pid].name).join(' → ')));
  return el;
}
/** 1.2: faith with conversion progress, clergy and holy site. */
function faithCell(s, p, k) {
  const rate = k ? conversionRate(s, p, k) : 0;
  const tip = `<h4>${faithName(s, p.religion)}</h4>` + (p.holySite ? `Holy site of the ${faithName(s, p.holySite)}.<br>` : '') + `Clergy: ${Math.round(p.clergy || 0)} (no tax, a little happiness).` +
    (p.convTo && p.conv > 0 ? `<br>Turning toward the ${faithName(s, p.convTo)}: ${Math.round(p.conv * 100)}%` : '') + (rate > 0 ? `<br>Conversion to the state faith: about ${(rate * 100).toFixed(1)}% a year (temples and clergy; missionaries add 25%).` : k && p.religion !== k.religion && k.tolerant ? '<br>Tolerated: no conversion.' : '');
  return h('span', { style: { color: faithColor(s, p.religion) }, tip }, faithName(s, p.religion) + (p.holySite ? ' ✦' : '') + (p.convTo && p.conv > 0 ? ` (${Math.round(p.conv * 100)}%)` : ''));
}
/** 1.2: culture with its group, whether the owner accepts it, and assimilation progress. */
function cultureCell(s, p, k) {
  const g = CULTURE_GROUPS[groupOf(p.culture)];
  const foreign = k && !isAccepted(k, p.culture);
  const rate = k ? assimilationRate(s, p, k) : 0;
  const tip = `<h4>${cultureName(p.culture)} (${g?.name || '?'} group)</h4>${g?.desc || ''}` + (k ? (p.culture === k.culture ? '<br>The ruler\'s own culture.' : (foreign ? '<br><b>Foreign culture:</b> -5 happiness and -10% tax here until it assimilates or you accept it.' : '<br>Accepted culture: no penalty.') + `<br>Assimilation toward ${cultureName(k.culture)}: ${Math.round((p.assim || 0) * 100)}% (about ${(rate * 100).toFixed(1)}% a year; twice as fast within a group, faster with Temple, Town Hall and nobles).`) : '');
  return h('span', { tip, class: foreign ? 'bad' : '' }, cultureName(p.culture), h('span', { class: 'muted' }, ` · ${g?.name || ''}`));
}
