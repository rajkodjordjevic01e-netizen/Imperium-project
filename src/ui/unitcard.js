// Unit cards (1.1, reworked in 1.4.2): illustrated card used in recruitment, the military roster and battles.
// 1.4.2 information rules (review item 5): every number comes from the unit catalogue; bars compare a unit with its own
// class (infantry with infantry, engines with engines) and an exact zero shows an empty bar; upkeep is always per month
// (per 100 men, or per engine) and lists gold, food, iron and piety; crew, carry, gunpowder slots and requirements are
// shown; base and effective (after your research) values are kept apart. Descriptions live in data/unitdesc.js.
import { h } from './dom.js';
import { UNITS, UNIT_IDS } from '../data/units.js';
import { UNIT_DESC } from '../data/unitdesc.js';
import { BUILDINGS } from '../data/buildings.js';
import { TECHS } from '../data/techs.js';
import { unitArt } from './unitart.js';
import { costList } from './common.js';
import { fmtNum } from '../core/util.js';

const STATS = ['att', 'def', 'hp', 'speed', 'bspeed'];
/** Largest value of each stat within each class (bars are class-relative). */
const MAX = {};
for (const id of UNIT_IDS) {
  const d = UNITS[id]; const m = MAX[d.cls] || (MAX[d.cls] = {});
  for (const s of STATS) m[s] = Math.max(m[s] || 0, d[s]);
}
const CLS = { infantry: 'Infantry', ranged: 'Ranged', cavalry: 'Cavalry', siege: 'Siege' };
const CLS_PL = { infantry: 'infantry', ranged: 'ranged units', cavalry: 'cavalry', siege: 'engines' };
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const isEngine = (d) => d.cls === 'siege';

function statBar(label, v, max, cls, eff) {
  const w = v > 0 && max > 0 ? Math.max(3, Math.round(v / max * 100)) : 0; // exact zero: empty bar
  return h('div', { class: 'ustat' }, h('span', null, label), h('span', { class: 'ubar' }, h('i', { class: cls, style: { width: w + '%' } })),
    h('b', { tip: eff != null && eff !== v ? `Base ${v}; with your research ${eff}` : null }, eff != null && eff !== v ? h('span', { class: 'ueff' }, String(eff)) : String(v)));
}
/** Monthly upkeep text: per 100 men for troops, per engine for siege units. */
export function upkeepText(d) {
  const per = isEngine(d) ? 1 : 100, m = 30 * per;
  const parts = [];
  if (d.upkeep.gold) parts.push(`${fmtNum(+(d.upkeep.gold * m).toFixed(1))} gold`);
  if (d.upkeep.food) parts.push(`${fmtNum(+(d.upkeep.food * m).toFixed(1))} food`);
  if (d.upkeep.iron) parts.push(`${fmtNum(+(d.upkeep.iron * m).toFixed(1))} iron`);
  if (d.pietyUpkeep) parts.push(`${fmtNum(+(d.pietyUpkeep * per).toFixed(1))} piety`);
  return `Upkeep a month, ${isEngine(d) ? 'each' : 'per 100'}: ${parts.join(', ') || 'none'}`;
}
/** Requirements as text: buildings and techs. */
export function reqText(d) {
  const r = [];
  for (const [b, l] of Object.entries(d.req?.b || {})) r.push(`${BUILDINGS[b]?.name || b} ${l}`);
  for (const [t, l] of Object.entries(d.req?.t || {})) r.push(`${TECHS[t]?.name || t} ${l}`);
  return r.join(', ');
}
/** Effective values for a realm: class attack research, health research. Same modifiers combat uses. */
function effective(d, mods) {
  if (!mods) return null;
  const am = d.cls === 'infantry' ? mods.infAtt : d.cls === 'ranged' ? mods.rangedAtt : d.cls === 'cavalry' ? mods.cavAtt : 0;
  return { att: Math.round(d.att * (1 + (am || 0)) * 10) / 10, hp: Math.round(d.hp * (1 + (mods.unitHp || 0))), morale: mods.morale || 0 };
}

/** Full illustrated card. opts: flag (tints the art), count (strength badge), have (resources, marks shortfalls),
 *  mods (realm modifiers: shows effective values), extra (node), locked (reason text). */
export function unitCard(id, opts = {}) {
  const d = UNITS[id], txt = UNIT_DESC[id] || { role: d.desc }, mx = MAX[d.cls], eff = effective(d, opts.mods);
  const abilities = [
    d.stratum === 'noble' ? h('span', { class: 'pill noble', tip: 'Raised only from the nobility' }, 'nobility') : null,
    d.holy ? h('span', { class: 'pill holy', tip: 'Paid in piety; the faith bonus raises attack, toughness and morale' }, 'holy order') : null,
    d.volleys ? h('span', { class: 'pill', tip: 'Ranged volleys before the melee (auto-resolve)' }, `${d.volleys} volleys`) : null,
    d.pierce ? h('span', { class: 'pill', tip: `Ignores ${Math.round(d.pierce * 100)}% of armour in auto-resolved battles and ${Math.round(d.pierce * 50)}% in manual battles` }, d.pierce >= 1 ? 'armour-piercing' : 'partly armour-piercing') : null,
    d.wallDmg >= 1 ? h('span', { class: 'pill', tip: 'Damage to fortress walls per siege round' }, `walls ${d.wallDmg}`) : null,
    ...(d.bonus ? Object.entries(d.bonus).map(([c, v]) => h('span', { class: 'pill good', tip: `Attack ×${v} against ${CLS_PL[c]}` }, `×${v} vs ${CLS_PL[c]}`)) : []),
  ].filter(Boolean);
  const logistics = [isEngine(d) && d.pop > 1 ? `Crew ${d.pop}` : null, d.carry ? `carries ${d.carry} loot` : null, d.gpSlots ? `${d.gpSlots} gunpowder slots` : null, d.days ? `trains in ${d.days} days` : null].filter(Boolean).join(' · ');
  return h('div', { class: 'ucard cls-' + d.cls + (opts.locked ? ' locked' : '') + (d.gunpowder ? ' gunpowder' : '') },
    h('div', { class: 'uart', html: unitArt(id, opts.flag, 200, 137) }, opts.count != null ? h('span', { class: 'ucount' }, fmtNum(opts.count)) : null),
    h('div', { class: 'uhead' }, h('b', null, d.name), h('span', { class: 'pill ucls' }, CLS[d.cls]),
      h('span', { class: 'utier', tip: `Technology tier ${ROMAN[d.tier]}: later tiers need more buildings and research. Not always better: cheap specialists stay useful.` }, 'Tier ' + ROMAN[d.tier])),
    h('div', { class: 'small urole' }, txt.role),
    h('div', { class: 'ustats', tip: `Bars compare with other ${CLS_PL[d.cls]}` },
      statBar('Attack', d.att, mx.att, 'red', eff?.att), statBar('Defence', d.def, mx.def, 'blue'), statBar('Health', d.hp, mx.hp, 'green', eff?.hp),
      statBar('Morale', d.morale, 100, 'purple', eff && eff.morale ? d.morale + eff.morale : null), statBar('March', d.speed, mx.speed, 'gold'), statBar('Battle spd', d.bspeed, mx.bspeed, 'gold')),
    abilities.length ? h('div', { class: 'small utags' }, abilities) : null,
    txt.pros ? h('div', { class: 'small upro' }, h('b', null, 'Strong: '), txt.pros) : null,
    txt.cons ? h('div', { class: 'small ucon' }, h('b', null, 'Weak: '), txt.cons) : null,
    d.noRecruit ? h('div', { class: 'small muted' }, txt.notes || 'Not recruited.') : h('div', { class: 'small ucost' }, 'Cost each: ', costList(d.cost, opts.have), d.pietyCost ? ` + ${d.pietyCost} piety` : ''),
    d.noRecruit ? null : h('div', { class: 'small muted' }, upkeepText(d)),
    d.noRecruit ? null : h('div', { class: 'small muted' }, ...[reqText(d) ? h('span', null, 'Needs ' + reqText(d) + '.') : null, txt.notes ? h('span', null, ' ', txt.notes) : null].filter(Boolean)),
    logistics ? h('div', { class: 'small muted' }, logistics) : null,
    opts.locked ? h('div', { class: 'small bad' }, opts.locked) : null,
    opts.extra || null);
}
/** Small thumbnail with the full card as tooltip. */
export function unitThumb(id, flag, w = 64, hgt = 44) {
  const el = h('span', { class: 'uthumb', html: unitArt(id, flag, w, hgt), tip: ' ' });
  el._tip = () => unitCard(id, { flag });
  return el;
}
