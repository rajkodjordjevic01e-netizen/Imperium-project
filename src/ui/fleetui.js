// Fleet UI (1.1): fleet side panel, harbor shipyard tab, embark/land buttons for armies.
import { h, confirmDialog, promptDialog } from './dom.js';
import { portrait } from './icons.js';
import { kchip, costList, bar, kv, nice, charLabel } from './common.js';
import { fmtNum } from '../core/util.js';
import { SHIPS, SHIP_TYPES, WATER_NAMES, NAVAL } from '../data/ships.js';
import { lvl } from '../economy/economy.js';
import { unitCount } from '../military/combat.js';
import { availableForPost } from '../dynasty/characters.js';
import { fleetsAt, capacity, carried, shipCount, fleetSpeed, fleetPower, sailDays, canBuildShips, buildShips, cancelShips, embark, canEmbark, land, canLand,
  assignAdmiral, releaseAdmiral, flagshipType, waterAt, orderSail, retreatFleet } from '../naval/fleets.js';

export function shipGlyph(t) { return t === 'heavy' ? '⛵⛵' : t === 'medium' ? '⛵' : '⛴'; }

export function fleetPanel(app, f) {
  const s = app.state, me = app.me, mine = me && f.owner === me.id;
  const loc = s.provinces[f.loc];
  const el = h('div');
  el.append(h('h2', null, f.name), h('div', { class: 'sub' }, kchip(app, f.owner), ' · off ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); app.selectedFleet = null; app.focusProvince(f.loc); } }, loc.name), ` (${WATER_NAMES[waterAt(loc)]})`));
  let status = 'At anchor';
  if (f.path.length) status = `Sailing to ${s.provinces[f.path[f.path.length - 1]].name} · ${sailDays(s, f)} days`;
  else if (loc.controller === f.owner && lvl(loc, 'harbor') > 0) status = 'In harbor (repairing)';
  el.append(h('div', { class: 'card tight' }, status, f.task ? h('span', { class: 'pill' }, f.task.type) : null));
  const fl = flagshipType(f);
  el.append(kv('Ships', fmtNum(shipCount(f)), 'Fighting power', fmtNum(Math.round(fleetPower(s, f, null))), 'Speed', `${fleetSpeed(s, f).toFixed(1)} leagues/day`,
    'Morale', h('div', null, Math.round(f.morale), bar(f.morale, 100, f.morale < 40 ? 'red' : 'green')),
    'Troops aboard', `${fmtNum(carried(s, f))} / ${fmtNum(capacity(f))}`,
    'Flagship', fl ? h('span', { tip: `The flagship has +${NAVAL.flagshipHull * 100}% hull and steadies the crews (+${NAVAL.flagshipMorale} morale). If it sinks, the fleet breaks off the battle.` }, `${SHIPS[fl].name}${f.flagshipAfloat ? '' : ' (lost, a new one is named)'}`) : '—'));
  const tbl = h('table', { class: 'tbl', style: { marginTop: '6px' } }, h('tr', null, h('th', null, 'Ship'), h('th', { class: 'right' }, 'Count'), h('th', { class: 'right' }, 'Hull'), h('th', null, 'Best in')));
  for (const t of SHIP_TYPES) if (f.ships[t] > 0) {
    const hp = f.ships[t] * SHIPS[t].hull - (f.dmg[t] || 0);
    tbl.append(h('tr', null, h('td', { tip: SHIPS[t].desc }, shipGlyph(t) + ' ' + SHIPS[t].name), h('td', { class: 'right' }, f.ships[t]), h('td', { class: 'right' }, `${Math.round(100 * hp / (f.ships[t] * SHIPS[t].hull))}%`), h('td', null, WATER_NAMES[SHIPS[t].home])));
  }
  el.append(tbl);
  if (f.cargo.length) el.append(h('div', { class: 'small', style: { marginTop: '6px' } }, 'Aboard: ', f.cargo.map((id) => s.armies[id]).filter(Boolean).map((a) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); app.selectedFleet = null; app.selectedArmy = a.id; app.refreshSide(); } }, `${a.name} (${fmtNum(unitCount(a.units))})`)).flatMap((x, i) => (i ? [', ', x] : [x]))));
  if (!mine) return el;
  // admiral
  const adm = f.admiral != null ? s.chars[f.admiral] : null;
  const asel = h('select', { onchange: () => { if (asel.value === '') { releaseAdmiral(s, f); app.refreshAll(); } else app.act(assignAdmiral(s, f, +asel.value), 'Admiral appointed.'); } },
    h('option', { value: '' }, '— no admiral —'), adm ? h('option', { value: adm.id, selected: true }, charLabel(s, me, adm, 'martial')) : null,
    availableForPost(s, me, 'command').map((c) => h('option', { value: c.id }, charLabel(s, me, c, 'martial'))));
  el.append(h('div', { class: 'field', style: { marginTop: '8px' } }, h('label', { tip: `Each point of martial skill adds ${NAVAL.admiralPerMartial * 100}% fighting power.` }, 'Admiral'), h('div', { class: 'row' }, adm ? portrait(adm, 28) : null, asel)));
  // orders
  const armiesHere = Object.values(s.armies).filter((a) => a.owner === f.owner && a.loc === f.loc && a.embarked == null);
  const box = h('div', { class: 'row wrap' },
    h('button', { class: 'btn primary' + (app.moveMode ? ' active' : ''), tip: 'Click a coastal or river province on the map (or right-click it while the fleet is selected).', onclick: () => { app.moveMode = !app.moveMode; app.refreshSide(); } }, app.moveMode ? 'Pick destination… (Esc)' : 'Sail'),
    f.path.length ? h('button', { class: 'btn', onclick: () => { f.path = []; f.progress = 0; f.task = null; app.refreshAll(); } }, 'Drop anchor') : null,
    f.cargo.length && !f.path.length ? h('button', { class: 'btn', tip: canLand(s, f).reason || 'Put the troops ashore here.', disabled: !canLand(s, f).ok, onclick: () => { app.act(land(s, f), 'Troops landed.'); app.refreshAll(); } }, 'Land troops') : null,
    ...armiesHere.map((a) => { const c = canEmbark(s, a, f); return h('button', { class: 'btn', tip: c.ok ? `Take ${fmtNum(unitCount(a.units))} soldiers aboard.` : c.reason, disabled: !c.ok, onclick: () => { app.act(embark(s, a, f), `${a.name} embarked.`); app.refreshAll(); } }, `Embark ${a.name}`); }),
    h('button', { class: 'btn', tip: 'Sail to the nearest own harbor.', onclick: () => { retreatFleet(s, f); app.refreshAll(); } }, 'Return to port'),
    h('button', { class: 'btn', onclick: async () => { const nm = await promptDialog('Rename fleet', 'Name', f.name); if (nm) { f.name = nm.slice(0, 40); app.refreshAll(); } } }, 'Rename'),
    h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Scuttle fleet?', `${shipCount(f)} ships will be broken up.${f.cargo.length ? ' Troops aboard are put ashore first.' : ''}`, 'Scuttle', true)) { if (f.cargo.length) land(s, f); for (const id of f.cargo) { const a = s.armies[id]; if (a) a.embarked = null; } releaseAdmiral(s, f); delete s.fleets[f.id]; app.selectedFleet = null; app.refreshAll(); } } }, 'Scuttle'));
  el.append(h('h4', { style: { marginTop: '8px' } }, 'Orders'), box);
  if (f.path.length) el.append(h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Route: ' + f.path.map((pid) => s.provinces[pid].name).join(' → ')));
  return el;
}

const shipAmount = {};
export function shipyardTab(app, p) {
  const s = app.state, me = app.me; const el = h('div');
  const H = lvl(p, 'harbor');
  el.append(h('div', { class: 'small muted' }, `Harbor level ${H}. Light ships need Harbor 1, Medium 4, Heavy 7. Ship upkeep is paid monthly in gold. A hostile fleet in port blockades the yard.`));
  if (p.shipQueue?.length) {
    el.append(h('h4', null, 'On the slipways'));
    p.shipQueue.forEach((q, i) => el.append(h('div', { class: 'card tight row' }, h('span', { class: 'grow' }, `${q.count} × ${SHIPS[q.type].name}`, bar(SHIPS[q.type].days - q.left, SHIPS[q.type].days, 'green')), h('span', { class: 'small' }, `${Math.ceil(q.left)}d`), h('button', { class: 'btn small', tip: 'Cancel (75% refund)', onclick: () => { cancelShips(s, me, p, i); app.refreshAll(); } }, '✕'))));
  }
  for (const t of SHIP_TYPES) {
    const S = SHIPS[t]; const n = shipAmount[t] ?? 1; const c = canBuildShips(s, me, p, t, n);
    const inp = h('input', { type: 'number', min: 1, max: 20, value: n, style: { width: '52px' }, oninput: () => { shipAmount[t] = Math.max(1, Math.min(20, +inp.value || 1)); app.refreshSide(); } });
    el.append(h('div', { class: 'card tight' },
      h('div', { class: 'row' }, h('b', { class: 'grow', tip: S.desc }, shipGlyph(t) + ' ' + S.name), h('span', { class: 'small muted' }, `Harbor ${S.harbor}`)),
      h('div', { class: 'small' }, `Attack ${S.att} · Hull ${S.hull} · Carries ${S.carry} · ${S.speed} leagues/day · ${S.days} days · upkeep ${S.upkeep} gold/month · best on ${WATER_NAMES[S.home].toLowerCase()} (×${NAVAL.homeWaterMult})`),
      h('div', { class: 'row' }, inp, costList(c.cost || scale(S.cost, n), me.res), h('button', { class: 'btn small primary', disabled: !c.ok, tip: c.ok ? 'Lay down the keels.' : c.reason, onclick: () => { app.act(buildShips(s, me, p, t, n), `${n} ${S.name}${n > 1 ? 's' : ''} ordered at ${p.name}.`); app.refreshAll(); } }, 'Build'))));
  }
  const docked = fleetsAt(s, p.id).filter((f) => f.owner === me.id);
  if (docked.length) el.append(h('h4', null, 'Fleets here'), ...docked.map((f) => h('div', { class: 'card tight row', style: { cursor: 'pointer' }, onclick: () => { app.selectedFleet = f.id; app.selectedArmy = null; app.map.dirty = true; app.refreshSide(); } }, h('span', { class: 'grow' }, f.name), `${shipCount(f)} ships`)));
  return el;
}
const scale = (c, n) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v * n]));

/** Extra rows for the army panel: aboard status and embark buttons. */
export function armyNavalRows(app, a) {
  const s = app.state; const out = [];
  if (a.embarked != null) {
    const f = s.fleets?.[a.embarked];
    out.push(h('div', { class: 'card tight' }, 'Aboard ', f ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); app.selectedArmy = null; app.selectedFleet = f.id; app.refreshSide(); } }, f.name) : 'a fleet',
      f && !f.path.length ? h('button', { class: 'btn small', style: { marginLeft: '8px' }, disabled: !canLand(s, f, a).ok, tip: canLand(s, f, a).reason || 'Put this army ashore here.', onclick: () => { app.act(land(s, f, a.id), `${a.name} landed.`); app.refreshAll(); } }, 'Land here') : null));
    return out;
  }
  for (const f of fleetsAt(s, a.loc).filter((x) => x.owner === a.owner)) {
    const c = canEmbark(s, a, f);
    out.push(h('button', { class: 'btn', disabled: !c.ok, tip: c.ok ? `Board ${f.name} (${capacity(f) - carried(s, f)} berths free).` : c.reason, onclick: () => { app.act(embark(s, a, f), `${a.name} embarked on ${f.name}.`); app.refreshAll(); } }, `Embark on ${f.name}`));
  }
  return out;
}
void orderSail; void nice;
