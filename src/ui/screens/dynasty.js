import { rulerTitle } from '../../culture/culture.js';
import { lineOf, kinLabel, rivalOf } from '../../dynasty/kin.js';
// Dynasty & court: ruler, heir, succession, family tree, nobles and posts.
import { h } from '../dom.js';
import { portrait } from '../icons.js';
import { section, kv, nice } from '../common.js';
import { fmtDate } from '../../core/util.js';
import { TRAITS } from '../../data/characters.js';
import { GOVERNMENTS } from '../../data/politics.js';
import { courtOf, findHeir, age, isAdult, charLevel, genderLawText } from '../../dynasty/characters.js';
import { lawOf } from '../../nobles/houses.js';
import { SUCCESSION_LAWS } from '../../data/nobles.js';

const traitPills = (c) => c.traits.map((t) => h('span', { class: 'pill', tip: `<h4>${TRAITS[t]?.name}</h4>${TRAITS[t]?.desc}` }, TRAITS[t]?.name || t));
function personCard(app, c, ruler) {
  const s = app.state;
  return h('div', { class: 'person' + (c.id === ruler ? ' ruler' : '') + (c.alive ? '' : ' dead'), tip: () => charTip(s, c) },
    h('div', { class: 'row' }, portrait(c, 34), h('div', null, h('div', { class: 'nm' }, c.name), h('div', { class: 'muted' }, c.alive ? `age ${age(s, c)}` : `died ${fmtDate(c.died)}${c.deathCause ? ' (' + c.deathCause + ')' : ''}`))),
    h('div', null, traitPills(c)), c.post ? h('div', { class: 'small' }, postName(s, c)) : null);
}
function postName(s, c) {
  if (!c.post) return '';
  if (c.post.type === 'ruler') return '♛ Ruler';
  if (c.post.type === 'governor') return `Governor of ${s.provinces[c.post.pid]?.name}`;
  if (c.post.type === 'general') return `General of ${s.armies[c.post.army]?.name || 'an army'}`;
  if (c.post.type === 'admiral') return `Admiral of ${s.fleets?.[c.post.fleet]?.name || 'a fleet'}`;
  return c.post.type;
}
function charTip(s, c) {
  const k = s.kingdoms[c.kingdomId], line = lineOf(s, k, c), kin = kinLabel(s, k, c), rv = rivalOf(s, c);
  return `<h4>${c.name}</h4>${line.name}${line.kind === 'house' ? ` (house loyalty ${Math.round(line.house.loyalty)})` : ''}${kin ? ' · ' + kin : ''}<br>${rv ? `Rival: ${rv.name}${c.rivalWhy ? ' (' + c.rivalWhy + ')' : ''}<br>` : ''}Administration ${c.skills.admin} · Martial ${c.skills.martial} · Diplomacy ${c.skills.diplomacy} · Intrigue ${c.skills.intrigue}<br>Loyalty ${Math.round(c.loyalty)} · Health ${Math.round(c.health)}<br>Governor rank ${charLevel(c.xp.gov)} · General rank ${charLevel(c.xp.gen)}${c.spouse != null && s.chars[c.spouse] ? '<br>Married to ' + s.chars[c.spouse].name : ''}`;
}

export const dynasty = {
  title: 'Dynasty & Court',
  render(app) {
    const s = app.state, k = app.me;
    const ruler = s.chars[k.rulerId]; const { heir, claim: heirClaim } = findHeir(s, k);
    const root = h('div', { class: 'cols' });
    const left = h('div');
    left.append(section('The crown', h('div', { class: 'row' }, ruler ? personCard(app, ruler, k.rulerId) : h('div', { class: 'muted' }, 'The throne is empty.'), heir ? h('div', null, h('div', { class: 'small muted' }, `Heir (${heirClaim})`), personCard(app, heir, -1)) : h('div', { class: 'bad' }, 'No heir! The realm faces a succession crisis.')),
      kv('Title', rulerTitle(s, k), 'Gender law', genderLawText(k.culture), 'House', k.dynasty, 'Succession law', SUCCESSION_LAWS[lawOf(k)]?.name || nice(GOVERNMENTS[k.government].succession), 'Legitimacy', Math.round(k.legitimacy), 'Regent', k.regent != null && s.chars[k.regent] ? s.chars[k.regent].name : 'none'),
      h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'When the ruler dies, the heir inherits. A child heir rules under a regent. With no heir, a noble claims the throne or the realm passes through marriage to another dynasty. Disputed successions can spark civil war.')));
    // family tree: ruler's parents, ruler+spouse, children, grandchildren
    const tree = h('div', { class: 'tree' });
    if (ruler) {
      const parents = [ruler.father, ruler.mother].map((id) => s.chars[id]).filter(Boolean);
      if (parents.length) tree.append(h('div', null, h('div', { class: 'small muted' }, 'Parents'), h('div', { class: 'gen' }, parents.map((c) => personCard(app, c, k.rulerId)))));
      const spouse = s.chars[ruler.spouse];
      tree.append(h('div', null, h('div', { class: 'small muted' }, 'Ruler'), h('div', { class: 'gen' }, personCard(app, ruler, k.rulerId), spouse ? personCard(app, spouse, -1) : null)));
      const kids = ruler.children.map((id) => s.chars[id]).filter(Boolean);
      if (kids.length) tree.append(h('div', null, h('div', { class: 'small muted' }, 'Children'), h('div', { class: 'gen' }, kids.map((c) => personCard(app, c, k.rulerId)))));
      const grand = kids.flatMap((c) => c.children).map((id) => s.chars[id]).filter(Boolean);
      if (grand.length) tree.append(h('div', null, h('div', { class: 'small muted' }, 'Grandchildren'), h('div', { class: 'gen' }, grand.map((c) => personCard(app, c, k.rulerId)))));
    }
    left.append(section('Royal family', tree));
    root.append(left);
    const court = courtOf(s, k).filter((c) => c.alive).sort((a, b) => (b.post ? 1 : 0) - (a.post ? 1 : 0));
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['', 'Name', 'Family', 'Age', 'Adm', 'Mar', 'Dip', 'Int', 'Loyalty', 'Traits', 'Post'].map((t) => h('th', null, t))));
    for (const c of court) tbl.append(h('tr', { tip: () => charTip(s, c) }, h('td', null, portrait(c, 24)), h('td', null, c.name, c.dynasty === k.dynasty ? ' ⚜' : '', rivalOf(s, c)?.id === k.rulerId ? h('span', { class: 'bad', tip: 'Rival of the ruler' }, ' ⚔') : null), h('td', { class: 'small' }, [lineOf(s, k, c).name, kinLabel(s, k, c)].filter(Boolean).join(' · ')), h('td', null, age(s, c)), ['admin', 'martial', 'diplomacy', 'intrigue'].map((x) => h('td', null, c.skills[x])),
      h('td', { class: c.loyalty < 35 ? 'bad' : '' }, Math.round(c.loyalty)), h('td', null, traitPills(c)), h('td', { class: 'small' }, c.post ? postName(s, c) : isAdult(s, c) ? h('span', { class: 'muted' }, 'available') : h('span', { class: 'muted' }, 'child'))));
    root.append(h('div', null, section(`Court (${court.length})`, tbl, h('div', { class: 'small muted' }, 'Appoint governors from a province panel and generals from an army panel. Disloyal ambitious nobles may plot. ⚜ marks members of the royal house.'))));
    return root;
  },
};
