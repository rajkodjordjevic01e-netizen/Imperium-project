// 1.1 UI overhaul: top-bar resources with labels, trend colours and itemised monthly breakdown tooltips.
// Figures are shown per month, matching the approved rule that every expense except food is charged monthly.
import { h } from './dom.js';
import { icon } from './icons.js';
import { fmtNum } from '../core/util.js';
import { TAX_LEVELS } from '../data/politics.js';
import { stabilityBreakdown } from '../economy/economy.js';
import { pietyBreakdown } from '../faith/faith.js';
import { nobles } from '../economy/strata.js';
import { armyCaps } from '../military/armies.js';
import { federationOf } from '../diplomacy/treaties.js';
import { vaultCap } from '../diplomacy/subjects.js';

const M = 30; // days per month
const popMarks = new WeakMap();
const sign = (v) => (v > 0.5 ? '+' : v < -0.5 ? '−' : '') + fmtNum(Math.abs(Math.round(v)));

/** Itemised breakdown table for a tooltip: rows of [label, value]; a total row is added. */
export function breakdown(title, rows, { total = true, unit = 'month', note = '' } = {}) {
  const shown = rows.filter(([, v]) => Math.abs(v) >= 0.5);
  const sum = rows.reduce((a, [, v]) => a + v, 0);
  return `<h4>${title}</h4><table class="bd">` + shown.map(([n, v]) => `<tr><td>${n}</td><td class="${v >= 0 ? 'good' : 'bad'}">${sign(v)}</td></tr>`).join('')
    + (total ? `<tr class="sum"><td>Net${unit ? ' per month' : ''}</td><td class="${sum >= 0 ? 'good' : 'bad'}">${sign(sum)}</td></tr>` : '') + '</table>' + (note ? `<div class="small" style="margin-top:4px">${note}</div>` : '');
}

/** Trend class: up, down, or critical when the stock runs out within `critDays`. */
function trend(stock, perMonth, critDays) {
  if (perMonth > 0.5) return 'trend-up';
  if (perMonth < -0.5) return stock + perMonth * (critDays / M) < 0 ? 'trend-crit' : 'trend-down';
  return '';
}

// 1.4.6.1: label on top, value, monthly change under it (the tooltip says "per month"); no "/mo" on the bar itself.
function chip(ic, label, value, perMonth, cls, tip, onclick) {
  return h('div', { class: 'res ' + cls, tip, onclick, style: onclick ? { cursor: 'pointer' } : null }, icon(ic),
    h('div', { class: 'rl' }, h('span', { class: 'lbl' }, label), h('span', { class: 'v' }, value),
      perMonth !== undefined ? h('span', { class: 'd ' + (perMonth >= 0 ? 'good' : 'bad') }, sign(perMonth)) : h('span', { class: 'd' }, '\u00a0')));
}
const group = (...chips) => h('div', { class: 'resgrp' }, chips);
const CRIT = 90; // a stock that runs out within 3 months turns dark red

export function goldRows(k) {
  const st = k.stats;
  return [
    [`Taxes (${TAX_LEVELS[k.taxLevel].name})`, st.tax * M],
    ['Markets & harbours', (st.prod.gold - st.tax) * M],
    ['Trade agreements (last month)', k.lastTradeIncome || 0],
    ['Field armies', -(st.fieldGold || 0) * M],
    ['Paid garrisons', -(st.garrisonGold || 0) * M],
    ['Fleets', -(st.fleetUpkeep || 0) * M],
    ['Building maintenance', -(st.maintenance || 0) * M],
    ['Corruption (hoard)', -(st.treasuryLoss || 0) * M],
  ];
}
export function foodRows(k) {
  const st = k.stats;
  return [['Farms & fishing', st.prod.food * M], ['Eaten by people', -st.foodUse * M], ['Eaten by troops', -st.armyUpkeep.food * M], ['Spoilage (last month)', -(k.lastSpoiled || 0)]];
}

export function topResources(s, k, app) {
  const st = k.stats; if (!st) return [];
  const out = [];
  const gRows = goldRows(k), gNet = gRows.reduce((a, [, v]) => a + v, 0);
  out.push(chip('gold', 'Gold', fmtNum(k.res.gold), gNet, trend(k.res.gold, gNet, CRIT),
    () => breakdown('Gold', gRows, { note: `Treasury ${fmtNum(k.res.gold)}. Upkeep is paid at the end of each month (${fmtNum(k.upkeepDue || 0)} owed so far).` + (k.res.gold < 0 ? '<br><span class="bad">In debt: construction, research and recruitment are suspended; troops desert.</span>' : '') }),
    app && (() => app.openScreen('economy'))));
  const fRows = foodRows(k), fNet = fRows.reduce((a, [, v]) => a + v, 0);
  const daysLeft = fNet < 0 ? Math.floor(k.res.food / (-fNet / M)) : null;
  out.push(chip('food', 'Food', fmtNum(k.res.food), fNet, trend(k.res.food, fNet, CRIT),
    () => breakdown('Food', fRows, { note: `Stored ${fmtNum(k.res.food)} / ${fmtNum(k.storage)}. Food is eaten daily.` + (daysLeft != null ? ` <span class="bad">Runs out in ~${daysLeft} days.</span>` : '') + (k.foodShortageDays ? `<br><span class="bad">Famine for ${k.foodShortageDays} days!</span>` : '') })));
  for (const [r, name, extra] of [['wood', 'Wood', []], ['stone', 'Stone', []], ['iron', 'Iron', [['Armour & shot upkeep', -(st.armyUpkeep.iron || 0) * M]]]]) {
    const rows = [[r === 'wood' ? 'Lumber mills' : r === 'stone' ? 'Quarries' : 'Iron mines', st.prod[r] * M], ...extra];
    const net = rows.reduce((a, [, v]) => a + v, 0);
    out.push(chip(r, name, fmtNum(k.res[r]), net, trend(k.res[r], net, CRIT), () => breakdown(name, rows, { note: `Stored ${fmtNum(k.res[r])} / ${fmtNum(k.storage)}. Build Warehouses to store more.` + (r === 'iron' ? ' Any iron shortfall is bought by the smiths at 1.5× market price.' : '') })));
  }
  let nob = 0; for (const pid of k.provinces) nob += nobles(s.provinces[pid]);
  const peas = st.pop - nob;
  // 1.4.6.1: People split into Nobles and Peasants. Trend = change against the figure about a month ago (UI side only, not saved)
  let mk = popMarks.get(k); if (!mk || s.day < mk.day) { mk = { day: s.day, nob, peas, pNob: nob, pPeas: peas }; popMarks.set(k, mk); }
  if (s.day - mk.day >= M) { mk.pNob = mk.nob; mk.pPeas = mk.peas; mk.nob = nob; mk.peas = peas; mk.day = s.day; }
  const dN = nob - mk.pNob, dP = peas - mk.pPeas;
  const tr = (d) => (d > 0 ? 'trend-up' : d < 0 ? 'trend-down' : '');
  const people = [
    chip('crown', 'Nobles', fmtNum(nob), mk.pNob !== nob ? dN : undefined, tr(dN),
      () => breakdown('Nobles', [], { total: false, note: `${fmtNum(nob)} nobles, ${(nob / Math.max(1, st.pop) * 100).toFixed(1)}% of your ${fmtNum(st.pop)} people. Noble troops such as Pikemen and Knights are recruited from them. Change over the last month: ${sign(dN)}.` })),
    chip('pop', 'Peasants', fmtNum(peas), mk.pPeas !== peas ? dP : undefined, tr(dP),
      () => breakdown('Peasants', [['Working', st.employed], ['Idle', st.unemployed]], { total: false, note: `${fmtNum(peas)} peasants. Average happiness ${Math.round(st.happiness)}. Change over the last month: ${sign(dP)}.` })),
  ];
  const cap = armyCaps(s, k);
  people.push(chip('military', 'Troops', fmtNum(st.soldiers + st.garrison), undefined, '',
    () => breakdown('Military', [['Field armies', st.soldiers], ['Garrisons', st.garrison]], { total: false, note: `Up to ${cap.count} field armies of ${fmtNum(cap.size)} men each. Gold upkeep ${fmtNum(st.armyUpkeep.gold * M)} per month including fleets; food ${fmtNum(st.armyUpkeep.food * M)} per month.` }),
    app && (() => app.openScreen('military'))));
  const sb = stabilityBreakdown(s, k); const target = k.stabilityTarget ?? sb.reduce((a, [, v]) => a + v, 0);
  const realm = [];
  realm.push(chip('realm', 'Stability', Math.round(k.stability), undefined, target > k.stability + 1 ? 'trend-up' : target < k.stability - 1 ? (k.stability < 30 ? 'trend-crit' : 'trend-down') : '',
    () => breakdown('Stability', sb, { total: false, unit: '', note: `Current ${Math.round(k.stability)}, drifting toward ${Math.round(Math.max(0, Math.min(100, target)))}.` }),
    app && (() => app.openScreen('realm'))));
  const pb = pietyBreakdown(s, k), pn = pb.reduce((a, [, v]) => a + v, 0); // 1.2 faith
  realm.push(chip('piety', 'Piety', fmtNum(Math.floor(k.piety || 0)), pn, '', () => breakdown('Piety per month', pb, { unit: '' }), app && (() => app.openScreen('government'))));
  // 1.4.6.1: the federation (only for members) - cohesion, with the vault in the tooltip; opens the Federation screen
  const fed = federationOf(s, k.id);
  if (fed && fed.vault) realm.push(chip('diplomacy', 'Federation', Math.round(fed.cohesion ?? 70), undefined, (fed.cohesion ?? 70) < 40 ? 'trend-crit' : '',
    () => `<h4>${fed.name}</h4>Cohesion ${Math.round(fed.cohesion ?? 70)} (breaks apart below 30).<br>Vault ${fmtNum(fed.vault.gold)} / ${fmtNum(vaultCap(fed))}, level ${fed.vault.level}.<br>${fed.members.length} members; president ${s.kingdoms[fed.leader]?.name}.<br><span class="muted">Click for the Federation screen.</span>`,
    app && (() => app.openScreen('federation'))));
  // 1.4.6.1: four groups - Treasury · Goods · People · Realm
  return [group(out[0]), group(...out.slice(1, 5)), group(...people), group(...realm)];
}
