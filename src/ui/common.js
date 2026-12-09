// Shared UI fragments: kingdom chips, cost lists, bars, tabs, rng helper for player actions.
import { h } from './dom.js';
import { icon } from './icons.js';
import { fmtNum, clamp } from '../core/util.js';
import { rngFromState } from '../core/rng.js';
import { BARBARIAN } from '../military/armies.js';
import { flagSVG } from '../data/flags.js';
import { lineOf, kinLabel, isRivalOf } from '../dynasty/kin.js';
import { TRAITS } from '../data/characters.js';
/** small flag element for a kingdom (falls back to its colour dot) */
export function flagEl(k, w = 15, hgt = 10) {
  if (!k?.flag) return h('span', { class: 'dot', style: { background: k?.color || '#777' } });
  return h('span', { class: 'flagbox', html: flagSVG(k.flag, w, hgt) });
}

export function kchip(app, kid, opts = {}) {
  const s = app.state;
  if (kid === BARBARIAN) return h('span', { class: 'kchip' }, h('span', { class: 'dot', style: { background: '#5a1a14' } }), 'Barbarians');
  if (kid == null) return h('span', { class: 'kchip muted' }, opts.none || '—');
  const k = s.kingdoms[kid]; if (!k) return h('span', null, '?');
  return h('span', { class: 'kchip', onclick: (e) => { e.stopPropagation(); app.openScreen('kingdom', kid); }, tip: `${k.name}${k.alive ? '' : ' (fallen)'}` },
    flagEl(k), h('span', { style: { textDecoration: k.alive ? 'none' : 'line-through' } }, opts.short ? k.short : k.name), kid === s.playerId ? h('span', { class: 'pill' }, 'you') : null);
}
/** cost list with red marks for what the player can't afford */
export function costList(cost, have) {
  if (!cost) return h('span', { class: 'muted' }, 'free');
  const parts = [];
  for (const r of ['gold', 'food', 'wood', 'stone', 'iron']) if (cost[r]) {
    const short = have && (have[r] || 0) < cost[r];
    parts.push(h('span', { class: 'nowrap' + (short ? ' bad' : ''), style: { marginRight: '6px' } }, icon(r, 'ic'), ' ', fmtNum(cost[r])));
  }
  return h('span', { class: 'cost' }, parts.length ? parts : h('span', { class: 'muted' }, 'free'));
}
export function bar(v, max = 100, cls = '', tip) {
  return h('div', { class: 'bar ' + cls, tip }, h('div', { style: { width: clamp((v / max) * 100, 0, 100) + '%' } }));
}
export const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';
export const signed = (x, d = 0) => (x >= 0 ? '+' : '') + (typeof x === 'number' ? x.toFixed(d) : x);
export function tabs(app, key, list, def) {
  const cur = app.sideTab[key] && list.some((t) => t[0] === app.sideTab[key]) ? app.sideTab[key] : (def || list[0][0]);
  const el = h('div', { class: 'tabs' }, list.map(([id, label]) => h('button', { class: cur === id ? 'on' : '', onclick: () => { app.sideTab[key] = id; app.refreshAll(); } }, label)));
  return { el, cur };
}
/** Run a player action that needs randomness, keeping the saved RNG stream deterministic */
export function withRng(state, fn) { const rng = rngFromState(state.rngState); const r = fn(rng); state.rngState = rng.s; return r; }
export function kv(...pairs) { const el = h('div', { class: 'kv' }); for (let i = 0; i < pairs.length; i += 2) if (pairs[i] !== null) el.append(h('div', null, pairs[i]), h('div', null, pairs[i + 1])); return el; }
export function section(title, ...kids) { return h('div', { class: 'card' }, h('h4', null, title), ...kids); }
export function unitsLine(units) {
  const parts = Object.entries(units || {}).filter(([, n]) => n > 0).map(([t, n]) => `${fmtNum(n)} ${t.replace(/_/g, ' ')}`);
  return parts.length ? parts.join(', ') : 'none';
}
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const nice = (id) => cap(String(id).replace(/_/g, ' '));
/**
 * 1.4.2 (Rajko): every character picker names the candidate's family line, its loyalty and kinship, so the player
 * knows whom he appoints. One shared label keeps all pickers alike.
 * skill: which skill to show ('admin' | 'martial' | 'diplomacy' | 'intrigue' | null).
 */
export function charLabel(s, k, c, skill = null) {
  const line = lineOf(s, k, c);
  const loyal = line.kind === 'house' ? `${line.name}, house loyalty ${Math.round(line.house.loyalty)}` : `${line.name}, loyalty ${Math.round(c.loyalty)}`;
  const kin = kinLabel(s, k, c);
  const rival = k && (isRivalOf(s, c, s.chars[k.rulerId])) ? 'RIVAL of the ruler' : '';
  const sk = skill ? `${skill} ${c.skills[skill]}` : '';
  return [c.name, `— ${loyal}`, kin && `· ${kin}`, sk && `· ${sk}`, c.traits?.length ? `· ${c.traits.map((t) => TRAITS[t]?.name.toLowerCase() || t).join(', ')}` : '', rival && `· ${rival}`].filter(Boolean).join(' ');
}
