// Unit cards (patch 1.1): illustrated card with stats, used in recruitment, the military roster and battles.
import { h } from './dom.js';
import { UNITS, UNIT_IDS } from '../data/units.js';
import { unitArt } from './unitart.js';
import { costList } from './common.js';
import { fmtNum } from '../core/util.js';

const MAX = {}; for (const k of ['att', 'def', 'hp', 'speed', 'morale', 'bspeed']) MAX[k] = Math.max(...UNIT_IDS.map((u) => UNITS[u][k]));
const CLS = { infantry: 'Infantry', ranged: 'Ranged', cavalry: 'Cavalry', siege: 'Siege' };
const statBar = (label, v, max, cls) => h('div', { class: 'ustat' }, h('span', null, label), h('span', { class: 'ubar' }, h('i', { class: cls, style: { width: Math.max(4, Math.round(v / max * 100)) + '%' } })), h('b', null, v));

/** Full illustrated card. opts: flag (tints the art), count (shows a strength badge), have (resources, marks shortfalls), extra (node), locked (reason text) */
export function unitCard(id, opts = {}) {
  const d = UNITS[id];
  const tierStars = '★'.repeat(d.tier) + '☆'.repeat(Math.max(0, 4 - d.tier));
  return h('div', { class: 'ucard cls-' + d.cls + (opts.locked ? ' locked' : '') + (d.tier >= 4 ? ' gunpowder' : '') },
    h('div', { class: 'uart', html: unitArt(id, opts.flag, 200, 137) }, opts.count != null ? h('span', { class: 'ucount' }, fmtNum(opts.count)) : null),
    h('div', { class: 'uhead' }, h('b', null, d.name), h('span', { class: 'pill' }, CLS[d.cls]), h('span', { class: 'utier', tip: `Tier ${d.tier}` }, tierStars)),
    h('div', { class: 'ustats' }, statBar('Attack', d.att, MAX.att, 'red'), statBar('Defence', d.def, MAX.def, 'blue'), statBar('Health', d.hp, MAX.hp, 'green'), statBar('Morale', d.morale, 100, 'purple'), statBar('March', d.speed, MAX.speed, 'gold'), statBar('Battle spd', d.bspeed, MAX.bspeed, 'gold')),
    h('div', { class: 'small utags' },
      d.stratum === 'noble' ? h('span', { class: 'pill', style: { background: '#6a4a8a' }, tip: 'Raised only from the nobility' }, 'nobility') : null,
      d.holy ? h('span', { class: 'pill', style: { background: '#8a7a3a' }, tip: 'Paid in piety; the faith bonus raises attack, toughness and morale' }, 'holy order') : null,
      d.volleys ? h('span', { class: 'pill' }, `${d.volleys} volleys`) : null,
      d.pierce ? h('span', { class: 'pill', tip: 'Ignores part of the target\'s armour' }, `pierces ${Math.round(d.pierce * 100)}% armour`) : null,
      d.wallDmg ? h('span', { class: 'pill' }, `walls ${d.wallDmg}`) : null,
      d.bonus ? Object.entries(d.bonus).map(([c, v]) => h('span', { class: 'pill good' }, `×${v} vs ${c}`)) : null),
    h('div', { class: 'small udesc' }, d.desc),
    d.noRecruit ? h('div', { class: 'small muted' }, 'Accompanies every army led by a general. Not recruited.') : h('div', { class: 'small' }, 'Cost each: ', costList(d.cost, opts.have), d.pietyCost ? ` + ${d.pietyCost} piety` : ''),
    d.noRecruit ? null : h('div', { class: 'small muted' }, d.pietyUpkeep ? `Upkeep each/month: ${d.pietyUpkeep} piety (more with a stronger faith bonus), ${(d.upkeep.food * 30).toFixed(1)} food · trains in ${d.days} days` : `Upkeep per 100/day: ${(d.upkeep.gold * 100).toFixed(1)} gold, ${(d.upkeep.food * 100).toFixed(1)} food · trains in ${d.days} days`),
    opts.locked ? h('div', { class: 'small bad' }, opts.locked) : null,
    opts.extra || null);
}
/** Small thumbnail with the full card as tooltip. */
export function unitThumb(id, flag, w = 64, hgt = 44) {
  const el = h('span', { class: 'uthumb', html: unitArt(id, flag, w, hgt), tip: ' ' });
  el._tip = () => unitCard(id, { flag });
  return el;
}
