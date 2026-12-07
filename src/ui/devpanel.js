// Developer mode, in-game view (1.2): a thin window on src/dev/devtools.js. Hidden key: Ctrl+Shift+D.
// Read-only except the god tools, which mark the save as "dev tools used".
import { h, modal } from './dom.js';
import { explainKingdom, explainProvince, snapshot, invariants, enableDevLog } from '../dev/devtools.js';
import { recomputeKingdom } from '../economy/economy.js';

let tab = 'province';
export function openDevPanel(app) {
  const s = app.state; if (!s) return;
  if (!s._dev) enableDevLog(s, 5000);
  const pre = h('pre', { class: 'devpre' });
  const pid = app.selectedProvince ?? s.kingdoms[s.playerId ?? 0]?.capital;
  const kid = app.selectedKingdom ?? s.provinces[pid]?.owner ?? s.playerId ?? 0;
  const show = () => {
    const data = tab === 'province' ? explainProvince(s, s.provinces[pid]) : tab === 'realm' ? explainKingdom(s, s.kingdoms[kid]) : tab === 'world' ? snapshot(s).world : invariants(s);
    pre.textContent = JSON.stringify(data, null, 1);
  };
  const me = s.kingdoms[s.playerId];
  const god = (label, fn) => h('button', { class: 'btn small', onclick: () => { fn(); s.devUsed = true; if (me) recomputeKingdom(s, me); app.refreshAll(); show(); } }, label);
  const tabs = h('div', { class: 'hub-tabs' }, ['province', 'realm', 'world', 'invariants'].map((t) => h('button', { class: 'hub-tab' + (tab === t ? ' active' : ''), onclick: () => { tab = t; m.close(); openDevPanel(app); } }, t)));
  const tools = h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap', margin: '6px 0' } },
    me ? god('+10,000 gold', () => { me.res.gold += 10000; }) : null,
    me ? god('+5,000 of each good', () => { for (const r of ['food', 'wood', 'stone', 'iron']) me.res[r] += 5000; }) : null,
    god(s.settings.fog === false ? 'Fog of war on' : 'Reveal map', () => { s.settings.fog = s.settings.fog === false; }),
    h('button', { class: 'btn small', onclick: () => navigator.clipboard?.writeText(pre.textContent) }, 'Copy JSON'));
  const m = modal(h('div', null, h('h2', null, 'Developer mode'), h('div', { class: 'small muted' }, `Province ${s.provinces[pid]?.name ?? '-'} · realm ${s.kingdoms[kid]?.name ?? '-'} · day ${s.day}. Select something on the map, then reopen with Ctrl+Shift+D.`), tabs, tools, pre));
  m.box.style.width = 'min(900px, 94vw)';
  show();
}
