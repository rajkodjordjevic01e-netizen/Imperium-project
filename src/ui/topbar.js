// 1.1 UI overhaul: top-bar resources with labels, trend colours and itemised monthly breakdown tooltips.
// Figures are shown per month, matching the approved rule that every expense except food is charged monthly.
import { h } from './dom.js';
import { icon } from './icons.js';
import { fmtNum } from '../core/util.js';
import { TAX_LEVELS } from '../data/politics.js';
import { stabilityBreakdown } from '../economy/economy.js';
import { pietyBreakdown } from '../faith/faith.js';
import { nobles, recruitPool } from '../economy/strata.js';
const strataMarks = new WeakMap(); // UI-only monthly marks for the nobles/peasants trend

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

function chip(ic, label, value, perMonth, cls, tip, onclick) {
  return h('div', { class: 'res ' + cls, tip, onclick, style: onclick ? { cursor: 'pointer' } : null }, icon(ic),
    h('div', { class: 'rl' }, h('span', { class: 'lbl' }, label), h('span', { class: 'v' }, value)),
    perMonth !== undefined ? h('span', { class: 'd ' + (perMonth >= 0 ? 'good' : 'bad') }, sign(perMonth) + '/mo') : null);
}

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
  out.push(chip('gold', 'Gold', fmtNum(k.res.gold), gNet, trend(k.res.gold, gNet, 90),
    () => breakdown('Gold', gRows, { note: `Treasury ${fmtNum(k.res.gold)}. Upkeep is paid at the end of each month (${fmtNum(k.upkeepDue || 0)} owed so far).` + (k.res.gold < 0 ? '<br><span class="bad">In debt: construction, research and recruitment are suspended; troops desert.</span>' : '') }),
    app && (() => app.openScreen('economy'))));
  const fRows = foodRows(k), fNet = fRows.reduce((a, [, v]) => a + v, 0);
  const daysLeft = fNet < 0 ? Math.floor(k.res.food / (-fNet / M)) : null;
  out.push(chip('food', 'Food', fmtNum(k.res.food), fNet, trend(k.res.food, fNet, 60),
    () => breakdown('Food', fRows, { note: `Stored ${fmtNum(k.res.food)} / ${fmtNum(k.storage)}. Food is eaten daily.` + (daysLeft != null ? ` <span class="bad">Runs out in ~${daysLeft} days.</span>` : '') + (k.foodShortageDays ? `<br><span class="bad">Famine for ${k.foodShortageDays} days!</span>` : '') })));
  for (const [r, name, extra] of [['wood', 'Wood', []], ['stone', 'Stone', []], ['iron', 'Iron', [['Armour & shot upkeep', -(st.armyUpkeep.iron || 0) * M]]]]) {
    const rows = [[r === 'wood' ? 'Lumber mills' : r === 'stone' ? 'Quarries' : 'Iron mines', st.prod[r] * M], ...extra];
    const net = rows.reduce((a, [, v]) => a + v, 0);
    out.push(chip(r, name, fmtNum(k.res[r]), net, trend(k.res[r], net, 60), () => breakdown(name, rows, { note: `Stored ${fmtNum(k.res[r])} / ${fmtNum(k.storage)}. Build Warehouses to store more.` + (r === 'iron' ? ' Any iron shortfall is bought by the smiths at 1.5× market price.' : '') })));
  }
  let nob = 0; for (const pid of k.provinces) nob += nobles(s.provinces[pid]);
  // population trend: compared with the figure about a month ago (kept on the UI side, not in the save)
  let mk = popMarks.get(k); if (!mk || s.day < mk.day) { mk = { day: s.day, pop: st.pop, prev: st.pop }; popMarks.set(k, mk); }
  if (s.day - mk.day >= M) { mk.prev = mk.pop; mk.pop = st.pop; mk.day = s.day; }
  const popDelta = st.pop - mk.prev;
  out.push(chip('pop', 'People', fmtNum(st.pop), mk.prev !== st.pop ? popDelta : undefined, popDelta > 0 ? 'trend-up' : popDelta < 0 ? 'trend-down' : '',
    () => breakdown('Population', [['Peasants', st.pop - nob], ['Nobles', nob], ['Working', st.employed], ['Idle', st.unemployed]], { total: false, note: `Average happiness ${Math.round(st.happiness)}.` })));
  // 1.4.6 (Rajko): nobles and peasants as their own counters, with what each can still give to the army
  {
    let nobAvail = 0, peaAvail = 0; const rowsN = [], rowsP = [];
    for (const pid of k.provinces) {
      const p = s.provinces[pid]; const n = nobles(p), pe = Math.max(0, p.pop - n);
      const an = recruitPool(p, 'knight'), ap = recruitPool(p, 'spearman'); nobAvail += an; peaAvail += ap;
      rowsN.push([p.name, n, an]); rowsP.push([p.name, pe, ap]);
    }
    const sm = strataMarks.get(k) || { day: s.day, nob, pea: st.pop - nob, prevN: nob, prevP: st.pop - nob };
    if (s.day - sm.day >= M || s.day < sm.day) { sm.prevN = sm.nob; sm.prevP = sm.pea; sm.nob = nob; sm.pea = st.pop - nob; sm.day = s.day; }
    strataMarks.set(k, sm);
    const top = (rows) => rows.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, v, a]) => [`${name} (${fmtNum(a)} free to recruit)`, v]);
    out.push(chip('crown', 'Nobles', fmtNum(nob), sm.prevN !== nob ? nob - sm.prevN : undefined, '',
      () => breakdown('Nobles', top(rowsN), { total: false, unit: '', note: `${fmtNum(nobAvail)} nobles can still be raised as noble troops (pikemen, men-at-arms, knights). Nobles pay more tax. Each Palace level makes room for 150 more nobles in its province, each Fortress level 100, each University level 75.` })));
    out.push(chip('pop', 'Peasants', fmtNum(st.pop - nob), sm.prevP !== st.pop - nob ? (st.pop - nob) - sm.prevP : undefined, '',
      () => breakdown('Peasants', top(rowsP), { total: false, unit: '', note: `${fmtNum(peaAvail)} peasants can still be recruited (idle hands first, then a quarter of the working crews, who leave their jobs).` })));
  }
  out.push(chip('military', 'Troops', fmtNum(st.soldiers + st.garrison), undefined, '',
    () => breakdown('Military', [['Field armies', st.soldiers], ['Garrisons', st.garrison]], { total: false, note: `Gold upkeep ${fmtNum(st.armyUpkeep.gold * M)}/month including fleets; food ${fmtNum(st.armyUpkeep.food * M)}/month.` })));
  const sb = stabilityBreakdown(s, k); const target = k.stabilityTarget ?? sb.reduce((a, [, v]) => a + v, 0);
  out.push(chip('realm', 'Stability', Math.round(k.stability), undefined, target > k.stability + 1 ? 'trend-up' : target < k.stability - 1 ? (k.stability < 30 ? 'trend-crit' : 'trend-down') : '',
    () => breakdown('Stability', sb, { total: false, unit: '', note: `Current ${Math.round(k.stability)}, drifting toward ${Math.round(Math.max(0, Math.min(100, target)))}.` }),
    app && (() => app.openScreen('realm'))));
  const pb = pietyBreakdown(s, k), pn = pb.reduce((a, [, v]) => a + v, 0); // 1.2 faith
  out.push(chip('piety', 'Piety', fmtNum(Math.floor(k.piety || 0)), pn, '', () => breakdown('Piety per month', pb, { unit: '' }), app && (() => app.openScreen('government'))));
  return out;
}
