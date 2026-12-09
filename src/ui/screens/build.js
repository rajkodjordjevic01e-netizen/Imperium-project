// Realm-wide construction planner and the research tree.
import { h } from '../dom.js';
import { t as tr } from '../../i18n/i18n.js';
import { kv, section, costList, bar, nice } from '../common.js';
import { fmtNum, fmtDate } from '../../core/util.js';
import { BUILDINGS, BUILDING_IDS } from '../../data/buildings.js';
import { techLevelFactor, techTotal, MOD_CAPS } from '../../data/techs.js';
import { TECHS, TECH_IDS } from '../../data/techs.js';
import { canBuild, queueBuilding, cancelBuilding, MAX_QUEUE } from '../../economy/construction.js';
import { canResearch, startResearch, cancelResearch, researchRates, nextLevel } from '../../economy/research.js';
import { lvl } from '../../economy/economy.js';

let chosenBuilding = 'farm';
export const build = {
  title: 'Construction',
  render(app) {
    const s = app.state, k = app.me;
    const root = h('div', { class: 'cols' });
    const left = h('div');
    left.append(h('div', { class: 'small muted' }, `Each province builds one project at a time (queue of up to ${MAX_QUEUE}). Resources are paid when you queue an order. Cancelling refunds 100% of waiting orders and 60% of the one under way.`));
    const picker = h('div', { class: 'col', style: { marginTop: '8px' } });
    for (const cat of ['economy', 'admin', 'research', 'military', 'special']) {
      picker.append(h('h4', { style: { marginTop: '6px' } }, nice(cat)), h('div', { class: 'choice' }, BUILDING_IDS.filter((b) => BUILDINGS[b].cat === cat).map((b) => h('button', { class: 'btn small' + (chosenBuilding === b ? ' active' : ''), tip: BUILDINGS[b].desc, onclick: () => { chosenBuilding = b; app.renderScreen(); } }, BUILDINGS[b].name))));
    }
    left.append(picker);
    const d = BUILDINGS[chosenBuilding];
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Province', 'Level', 'Next level cost', 'Days', ''].map((t) => h('th', null, t))));
    for (const pid of k.provinces) {
      const p = s.provinces[pid]; if (k.isPlayer && !k.autoManage && pid !== k.capital) continue; // 1.4.2: only the capital is built by hand
      const c = canBuild(s, k, p, chosenBuilding);
      if (!c.ok && /capital|coastal/i.test(c.reason)) continue;
      tbl.append(h('tr', null, h('td', null, p.name), h('td', null, lvl(p, chosenBuilding), p.queue.some((q) => q.b === chosenBuilding) ? h('span', { class: 'muted' }, ' (+queued)') : null), h('td', null, costList(c.cost, k.res)), h('td', null, c.days),
        h('td', null, h('button', { class: 'btn small' + (c.ok ? ' primary' : ''), disabled: !c.ok, tip: c.ok ? '' : c.reason, onclick: () => app.act(queueBuilding(s, k, p, chosenBuilding), `${d.name} ${c.level} queued in ${p.name}.`) }, 'Build'))));
    }
    left.append(section(d.name, h('div', { class: 'small' }, d.desc), tbl));
    root.append(left);
    const right = h('div');
    for (const pid of k.provinces) {
      const p = s.provinces[pid]; if (!p.queue.length) continue;
      right.append(h('div', { class: 'card' }, h('b', null, p.name), p.queue.map((q, i) => h('div', { class: 'row small' }, h('span', { class: 'grow' }, `${BUILDINGS[q.b].name} → ${q.level}`, i === 0 ? bar(q.days - q.left, q.days, 'green') : null), h('span', null, `${Math.ceil(q.left)}d`), h('button', { class: 'btn small', onclick: () => app.act(cancelBuilding(s, k, p, i)) }, '✕')))));
    }
    const idle = k.provinces.filter((pid) => !s.provinces[pid].queue.length).map((pid) => s.provinces[pid].name);
    root.append(h('div', null, h('h3', null, 'Under construction'), right.childNodes.length ? right : h('div', { class: 'muted' }, 'Nothing is being built.'), idle.length ? h('div', { class: 'small muted', style: { marginTop: '8px' } }, 'Idle provinces: ' + idle.join(', ')) : null));
    return root;
  },
};

// 1.4.2 research screen (Rajko: organise it better): one column per track; the current study with progress and ETA,
// its queue, then the technologies grouped as Available (cheapest first), Locked (with what is missing) and Complete.
const CAT_NAME = { economy: 'Economy', military: 'Military', admin: 'Administration', intel: 'Diplomacy & Intelligence' };
export const research = {
  title: 'Research',
  render(app) {
    const s = app.state, k = app.me;
    const rates = researchRates(s, k);
    const root = h('div');
    root.append(h('div', { class: 'small muted' }, 'Civil points come from Universities, military points from the War Academy and Barracks (the capital counts fully, other provinces at half). Each track studies one technology at a time; queued ones start by themselves. From level 4 a technology needs a University or War Academy one level below it.'));
    const cols = h('div', { class: 'cols' });
    for (const [tr, label] of [['civil', 'Civil'], ['military', 'Military']]) {
      const rate = rates[tr], r = k.research[tr], col = h('div');
      const eta = (need) => Math.ceil(need / Math.max(0.01, rate));
      // current study
      col.append(section(`${label} research · ${rate.toFixed(1)} points a day`, r
        ? h('div', null, h('div', { class: 'row' }, h('b', { class: 'grow' }, `${TECHS[r.id].name} ${r.level}`), h('span', { class: 'small' }, `${fmtNum(Math.floor(r.progress))} / ${fmtNum(r.need)} · ${eta(r.need - r.progress)} days (${fmtDate(s.day + eta(r.need - r.progress))})`)),
          bar(r.progress, r.need, 'green'), h('div', { class: 'small muted' }, techEffectLine(r.id, r.level - 1)),
          h('button', { class: 'btn small', tip: 'Half of the resources are refunded.', onclick: () => { cancelResearch(s, k, tr); app.refreshAll(); } }, 'Cancel'))
        : h('div', { class: 'warn' }, 'Idle: choose a technology below.')));
      const q = k.researchQueue.filter((t) => TECHS[t]?.track === tr);
      if (q.length) col.append(h('div', { class: 'card tight' }, h('b', null, 'Queue: '), q.map((t) => h('span', { class: 'pill', style: { cursor: 'pointer' }, tip: 'Click to remove', onclick: () => { k.researchQueue.splice(k.researchQueue.indexOf(t), 1); app.refreshAll(); } }, `${TECHS[t].name} ✕`))));
      const avail = [], locked = [], done = [];
      for (const t of TECH_IDS) {
        const d = TECHS[t]; if (d.track !== tr) continue;
        const L = k.techs[t] || 0, c = canResearch(s, k, t);
        if (L >= d.max) { done.push(t); continue; }
        const busy = !c.ok && /busy/.test(c.reason || '');
        if (c.ok || busy || /Not enough resources|debt/.test(c.reason || '')) avail.push({ t, d, L, c, busy }); else locked.push({ t, d, L, c });
      }
      avail.sort((a, b) => a.c.pts - b.c.pts || a.t.localeCompare(b.t));
      const row = ({ t, d, L, c, busy }) => h('div', { class: 'card tight' },
        h('div', { class: 'row' }, h('b', { class: 'grow', tip: `<h4>${d.name}</h4>${d.desc}` }, d.name), h('span', { class: 'small muted' }, `${CAT_NAME[d.cat] || d.cat} · level ${L} / ${d.max}`)),
        h('div', { class: 'small muted' }, techEffectLine(t, L)),
        h('div', { class: 'row small', style: { marginTop: '3px' } }, costList(c.cost, k.res), h('span', { class: 'muted grow' }, `${fmtNum(c.pts)} points · about ${eta(c.pts)} days`),
          busy ? h('button', { class: 'btn small', disabled: k.researchQueue.includes(t), onclick: () => { k.researchQueue.push(t); app.refreshAll(); } }, k.researchQueue.includes(t) ? 'Queued' : 'Queue')
            : h('button', { class: 'btn small' + (c.ok ? ' primary' : ''), disabled: !c.ok, tip: c.ok ? '' : c.reason, onclick: () => app.act(startResearch(s, k, t), `Research started: ${d.name} ${c.level}.`) }, `Research ${nextLevel(k, t)}`)),
        !c.ok && !busy ? h('div', { class: 'small bad' }, c.reason) : null);
      col.append(section(`Available (${avail.length})`, ...avail.map(row)));
      if (locked.length) col.append(section(`Locked (${locked.length})`, ...locked.map(({ t, d, L, c }) => h('div', { class: 'row small', style: { padding: '2px 0', opacity: 0.75 }, tip: `<h4>${d.name}</h4>${d.desc}` }, h('span', { class: 'grow' }, `${d.name} ${L + 1}`), h('span', { class: 'bad' }, c.reason)))));
      if (done.length) col.append(section(`Complete (${done.length})`, h('div', { class: 'row wrap' }, done.map((t) => h('span', { class: 'pill', tip: TECHS[t].desc }, `${TECHS[t].name} ${TECHS[t].max}`)))));
      cols.append(col);
    }
    root.append(cols);
    return root;
  },
};

// 1.1: show the real per-level values under diminishing returns (approved research rebalance)
export const MOD_LABEL = { recruitCost: 'recruiting cost', templePower: 'temple power', civilResearch: 'civil research', milResearch: 'military research', relationsSameFaith: 'relations with the same faith', happiness: 'happiness', infAtt: 'infantry attack', rangedAtt: 'ranged attack', cavAtt: 'cavalry attack', unitHp: 'troop hit points', morale: 'morale', trainTime: 'training time', food: 'food', wood: 'wood', stone: 'stone', iron: 'iron', storage: 'storage', trade: 'trade', marketFee: 'market fee', speed: 'army speed', transport: 'transport', buildTime: 'build time', buildCost: 'build cost', popGrowth: 'births', mortality: 'mortality', antiCav: 'damage vs cavalry', siegeDmg: 'wall damage', fortHp: 'wall strength', upkeep: 'upkeep', supply: 'supply range', recover: 'casualty recovery', flank: 'flanking', tax: 'tax', overextension: 'overextension penalty', colonyEff: 'colony efficiency', stability: 'stability', rebellion: 'rebellion risk', housing: 'housing', tribute: 'tribute', relations: 'relation growth', acceptance: 'acceptance', peaceTerms: 'peace terms', intelDecay: 'intel decay', intelAccuracy: 'intel accuracy', colonyRange: 'colony range', adminCap: 'administrative capacity', colonies: 'colonies', vassals: 'vassal capacity', spyAtt: 'espionage level', spyDef: 'counter-espionage level', fleeThreshold: 'morale points of staying power' };
// Effect lines are composed from pieces, so the pieces are translated here (the DOM layer only sees the finished sentence).
const lab = (k) => tr(MOD_LABEL[k] || k);
const FLAT = new Set(['morale', 'stability', 'acceptance', 'adminCap', 'colonies', 'vassals', 'spyAtt', 'spyDef', 'fleeThreshold']);
/** One modifier as words, e.g. tax 0.1 -> "+10% tax", stability 3 -> "+3 stability" (1.4.6.4: was "tax +0.1"). */
export function modText(k, v) { const flat = FLAT.has(k) || Number.isInteger(v); return `${v > 0 ? '+' : ''}${flat ? Math.round(v * 10) / 10 : Math.round(v * 1000) / 10 + '%'} ${lab(k)}`; }
const LINEAR = new Set(['adminCap', 'colonies', 'vassals', 'spyAtt', 'spyDef', 'fleeThreshold']);
function techEffectLine(t, L) {
  const d = TECHS[t]; if (L >= d.max) return `${tr('Total now:')} ${fmtPer(d, L)}.`;
  const f = techLevelFactor(L + 1);
  const next = Object.entries(d.per).map(([k, v]) => { const x = v * (LINEAR.has(k) ? 1 : f); return `${x > 0 ? '+' : ''}${FLAT.has(k) ? (Math.round(x * 10) / 10) : (Math.round(x * 1000) / 10) + '%'} ${lab(k)}`; }).join(', ');
  const caps = Object.keys(d.per).filter((k) => MOD_CAPS[k]).map((k) => `${lab(k)} ${tr('capped at')} ${Math.round((MOD_CAPS[k][0] < 0 && d.per[k] < 0 ? MOD_CAPS[k][0] : MOD_CAPS[k][1]) * 100)}% ${tr('overall')}`);
  return `${tr('Next level:')} ${next}.${L ? ' ' + tr('Total now:') + ' ' + fmtPer(d, L) + '.' : ''}${caps.length ? ' ' + caps.join('; ') + '.' : ''}`;
}
function fmtPer(d, L) { return Object.entries(d.per).map(([k, v]) => { const x = v * (LINEAR.has(k) ? L : techTotal(L)); return `${x > 0 ? '+' : ''}${FLAT.has(k) ? Math.round(x * 10) / 10 : Math.round(x * 1000) / 10 + '%'} ${lab(k)}`; }).join(', '); }
