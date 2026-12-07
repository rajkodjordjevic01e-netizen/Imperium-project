// Realm-wide construction planner and the research tree.
import { h } from '../dom.js';
import { kv, section, costList, bar, nice } from '../common.js';
import { fmtNum } from '../../core/util.js';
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

export const research = {
  title: 'Research',
  render(app) {
    const s = app.state, k = app.me;
    const rates = researchRates(s, k);
    const root = h('div');
    const track = (tr, label, rate) => {
      const r = k.research[tr];
      return section(`${label} research · ${rate.toFixed(1)} points/day`, r ? h('div', null, h('div', { class: 'row' }, h('b', { class: 'grow' }, `${TECHS[r.id].name} ${r.level}`), h('span', { class: 'small' }, `${Math.floor(r.progress)} / ${r.need} · ${Math.ceil((r.need - r.progress) / Math.max(0.1, rate))} days`), h('button', { class: 'btn small', tip: 'Cancel (50% refund)', onclick: () => app.act(cancelResearch(s, k, tr)) }, '✕')), bar(r.progress, r.need, 'green'))
        : h('div', { class: 'muted' }, 'Idle — choose a technology below.'));
    };
    root.append(h('div', { class: 'cols' }, track('civil', 'Civil', rates.civil), track('military', 'Military', rates.military)));
    root.append(h('div', { class: 'small muted' }, 'Civil points come from Universities; military points from the War Academy and Barracks. Each track researches one technology at a time; you may queue more and they start automatically when affordable.'));
    if (k.researchQueue.length) root.append(h('div', { class: 'card' }, h('b', null, 'Queue: '), k.researchQueue.map((t, i) => h('span', { class: 'pill', style: { cursor: 'pointer' }, tip: 'Click to remove', onclick: () => { k.researchQueue.splice(i, 1); app.refreshAll(); } }, TECHS[t].name + ' ✕'))));
    const cols = h('div', { class: 'cols' });
    const grid = { economy: 'Economy', military: 'Military', admin: 'Administration', intel: 'Diplomacy & Intelligence' };
    const boxes = {};
    for (const c in grid) boxes[c] = section(grid[c]);
    for (const t of TECH_IDS) {
      const d = TECHS[t]; const L = k.techs[t] || 0; const c = canResearch(s, k, t);
      const busy = !c.ok && /busy/.test(c.reason);
      const req = d.req ? Object.entries(d.req).map(([q, l]) => `${(TECHS[q] || BUILDINGS[q]).name} ${l}`).join(', ') : '';
      boxes[d.cat].append(h('div', { class: 'card tight' },
        h('div', { class: 'row' }, h('b', { class: 'grow', tip: `<h4>${d.name}</h4>${d.desc}<br>Track: ${d.track}${req ? '<br>Requires: ' + req : ''}` }, d.name), h('span', { class: 'small muted' }, `${L} / ${d.max}`)),
        h('div', { class: 'small' }, d.desc),
        h('div', { class: 'small muted' }, techEffectLine(t, L)),
        L < d.max ? h('div', { class: 'row small', style: { marginTop: '3px' } }, costList(c.cost, k.res), h('span', { class: 'muted grow' }, `${c.pts} pts`),
          busy ? h('button', { class: 'btn small', disabled: k.researchQueue.includes(t), onclick: () => { k.researchQueue.push(t); app.refreshAll(); } }, k.researchQueue.includes(t) ? 'Queued' : 'Queue')
            : h('button', { class: 'btn small' + (c.ok ? ' primary' : ''), disabled: !c.ok, tip: c.ok ? '' : c.reason, onclick: () => app.act(startResearch(s, k, t), `Research started: ${d.name} ${c.level}.`) }, `Research ${nextLevel(k, t)}`)) : h('div', { class: 'small good' }, 'Mastered'),
        !c.ok && !busy && L < d.max ? h('div', { class: 'small bad' }, c.reason) : null));
    }
    cols.append(h('div', null, boxes.economy, boxes.admin), h('div', null, boxes.military, boxes.intel));
    root.append(cols);
    return root;
  },
};

// 1.1: show the real per-level values under diminishing returns (approved research rebalance)
const MOD_LABEL = { infAtt: 'infantry attack', rangedAtt: 'ranged attack', cavAtt: 'cavalry attack', unitHp: 'troop hit points', morale: 'morale', trainTime: 'training time', food: 'food', wood: 'wood', stone: 'stone', iron: 'iron', storage: 'storage', trade: 'trade', marketFee: 'market fee', speed: 'army speed', transport: 'transport', buildTime: 'build time', buildCost: 'build cost', popGrowth: 'births', mortality: 'mortality', antiCav: 'damage vs cavalry', siegeDmg: 'wall damage', fortHp: 'wall strength', upkeep: 'upkeep', supply: 'supply range', recover: 'casualty recovery', flank: 'flanking', tax: 'tax', overextension: 'overextension penalty', colonyEff: 'colony efficiency', stability: 'stability', rebellion: 'rebellion risk', housing: 'housing', tribute: 'tribute', relations: 'relation growth', acceptance: 'acceptance', peaceTerms: 'peace terms', intelDecay: 'intel decay', intelAccuracy: 'intel accuracy', colonyRange: 'colony range' };
const FLAT = new Set(['morale', 'stability', 'acceptance', 'adminCap', 'colonies', 'vassals', 'spyAtt', 'spyDef', 'fleeThreshold']);
const LINEAR = new Set(['adminCap', 'colonies', 'vassals', 'spyAtt', 'spyDef', 'fleeThreshold']);
function techEffectLine(t, L) {
  const d = TECHS[t]; if (L >= d.max) return `Total now: ${fmtPer(d, L)}.`;
  const f = techLevelFactor(L + 1);
  const next = Object.entries(d.per).map(([k, v]) => { const x = v * (LINEAR.has(k) ? 1 : f); return `${x > 0 ? '+' : ''}${FLAT.has(k) ? (Math.round(x * 10) / 10) : (Math.round(x * 1000) / 10) + '%'} ${MOD_LABEL[k] || k}`; }).join(', ');
  const caps = Object.keys(d.per).filter((k) => MOD_CAPS[k]).map((k) => `${MOD_LABEL[k]} capped at ${Math.round((MOD_CAPS[k][0] < 0 && d.per[k] < 0 ? MOD_CAPS[k][0] : MOD_CAPS[k][1]) * 100)}% overall`);
  return `Next level: ${next}.${L ? ' Total now: ' + fmtPer(d, L) + '.' : ''}${caps.length ? ' ' + caps.join('; ') + '.' : ''}`;
}
function fmtPer(d, L) { return Object.entries(d.per).map(([k, v]) => { const x = v * (LINEAR.has(k) ? L : techTotal(L)); return `${x > 0 ? '+' : ''}${FLAT.has(k) ? Math.round(x * 10) / 10 : Math.round(x * 1000) / 10 + '%'} ${MOD_LABEL[k] || k}`; }).join(', '); }
