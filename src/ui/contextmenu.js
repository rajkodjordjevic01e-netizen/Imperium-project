import { rivalOf, canChooseRival, setRival } from '../diplomacy/rivals.js';
import { isCrownLand, crownName, canTakeCrown, takeCrown, releaseCrown, crownPrice } from '../territory/crown.js';
// 1.1 UI overhaul: right-click context menu on the map. With an army or fleet selected, right-click still
// orders it straight away (fast play); with nothing selected it opens this menu of province actions.
import { houseOf, housesOf, setFocus, grantProvince } from '../nobles/houses.js';
import { investSlider } from './side.js';
import { FOCUS } from '../data/nobles.js';
import { canHoldFestival, holdFestival, festivalCost, FESTIVAL } from '../economy/festival.js';
import { isAccepted, canAcceptCulture, acceptCulture, cultureName } from '../culture/culture.js';
import { canSendMissionaries, sendMissionaries, canHolyWar, declareHolyWar, holyWarCost, canExcommunicate, excommunicate, faithName } from '../faith/faith.js';
import { FAITH } from '../data/faiths.js';
import { h, hideTip } from './dom.js';
import { fogged, knowsKingdom } from '../intel/fog.js';
import { canColonize, colonize } from '../territory/expansion.js';
import { landArmiesOf } from './ctxhelpers.js';
import { ctx14 } from './ctx14.js';

let open = null;
export function closeContextMenu() { if (open) { open.remove(); open = null; } }

export function mapContextMenu(app, hit, x, y) {
  closeContextMenu(); hideTip();
  const s = app.state; if (!hit || hit.province == null) return;
  const p = s.provinces[hit.province], me = app.me, hidden = fogged(s, p.id);
  const mine = me && p.owner === me.id;
  const ownerK = p.owner != null ? s.kingdoms[p.owner] : null;
  const items = [];
  const add = (label, fn, cls) => items.push(h('button', { class: cls || '', onclick: () => { closeContextMenu(); fn(); } }, label));
  const sep = () => items.length && !items[items.length - 1].classList.contains('ctx-sep') && items.push(h('div', { class: 'ctx-sep' }));
  const sub = hidden ? 'Hidden by the fog of war' : ownerK ? ownerK.name : p.type === 'independent' ? 'Free city' : p.type === 'barbarian' ? 'Barbarians' : 'Unclaimed';
  add('Province details', () => app.focusProvince(p.id));
  add('View settlement', () => app.openSettlement(p.id));
  const btn = (label, c, tip, fn) => items.push(h('button', { disabled: !c.ok, tip: c.ok ? tip : c.reason, onclick: () => { closeContextMenu(); fn(); } }, label));
  if (mine) {
    sep();
    for (const [tab, label] of [['build', 'Build here…'], ['recruit', 'Recruit here…'], ['work', 'Assign workers…'], ['garrison', 'Garrison…']]) add(label, () => { app.sideTab.prov = tab; app.focusProvince(p.id); });
    { const c = canHoldFestival(s, me); items.push(h('button', { disabled: !c.ok, tip: c.ok ? `+${FESTIVAL.happiness} happiness in every province for a year.` : c.reason, onclick: () => { closeContextMenu(); app.act(holdFestival(s, me), 'A year of festivals begins.'); } }, `Hold a festival (${festivalCost(me)} gold)`)); } // 1.2.1
    if (p.coastal) add('Shipyard…', () => { app.sideTab.prov = 'ships'; app.focusProvince(p.id); });
    // 1.3 barons / 1.4.2 autonomy: the province's policy (focus, investment); grant crown-governed land to a house
    if (isCrownLand(me, p)) { sep(); btn(`Grant to a house (leave the ${crownName(me)})`, { ok: true }, '+15 loyalty for the least loyal house.', () => app.act(releaseCrown(s, me, p, null))); }
    else if (p.id !== me.capital && !me.tribal) {
      sep();
      { const c = canTakeCrown(s, me, p), price = crownPrice(s, me, p); btn(`Make ${crownName(me)} (${price.gold ? price.gold + ' gold' : price.piety + ' piety'})`, c, 'Rule it yourself like the capital; the house that held it resents it.', () => app.act(takeCrown(s, me, p))); }
      const hh = houseOf(s, p.baron);
      items.push(h('div', { class: 'ctx-sub small muted' }, `${hh ? `Baron: ${hh.name} (loyalty ${Math.round(hh.loyalty)})` : 'Crown governor'} · ${FOCUS[p.focus]?.name || 'Economy'} focus`));
      for (const [f, d] of Object.entries(FOCUS)) if (f !== p.focus) add(`Focus: ${d.name}`, () => { setFocus(s, me, p, f); p.focusSetByAi = false; app.refreshSide(); });
      items.push(investSlider(app, me, p));
      if (!hh) {
        const hs = housesOf(s, me).filter((x) => !x.imprisoned);
        btn('Grant to the least loyal house', { ok: hs.length > 0, reason: 'No house can take it.' }, 'Goodwill for the house; it keeps 10% of the yield.', () => { const x = hs.sort((a, b) => a.loyalty - b.loyalty)[0]; app.act(grantProvince(s, me, p, x.id), `${p.name} granted to ${x.name}.`); });
      }
    }
    if (p.culture && !isAccepted(me, p.culture)) { // 1.2 culture: greyed with the reason when no slot is free
      const c = canAcceptCulture(s, me, p.culture);
      items.push(h('button', { disabled: !c.ok, tip: c.ok ? 'Removes the foreign-culture penalty (-5 happiness, -10% tax) in every province of this culture.' : c.reason, onclick: () => { closeContextMenu(); app.act(acceptCulture(s, me, p.culture), `The ${cultureName(p.culture)} culture is now accepted.`); } }, `Accept ${cultureName(p.culture)} culture`));
    }
  }
  // 1.2 faith actions (greyed with the reason; piety cost inline)
  if (me && !hidden && p.religion && p.religion !== me.religion && (mine || p.neighbors.some((n) => s.provinces[n.id]?.owner === me.id))) {
    sep(); btn(`Send missionaries (${FAITH.cost.missionary} piety)`, canSendMissionaries(s, me, p), `+25% conversion of ${p.name} toward the ${faithName(s, me.religion)}.`, () => app.act(sendMissionaries(s, me, p), `Missionaries set out for ${p.name}.`));
  }
  if (me && ownerK && ownerK.id !== me.id && !hidden) {
    if (ownerK.religion !== me.religion || (ownerK.excommunicated || 0) > s.day) { sep(); btn(`Declare holy war on ${ownerK.short} (${holyWarCost(s, me)} piety)`, canHolyWar(s, me, ownerK.id), 'No prestige loss; co-religionists and your league may join; +10 morale, +5% attack, half war exhaustion.', () => app.act(declareHolyWar(s, me, ownerK.id), `Holy war proclaimed against ${ownerK.name}.`)); }
    else { sep(); btn(`Excommunicate ${ownerK.short} (${FAITH.cost.excommunicate} piety)`, canExcommunicate(s, me, ownerK.id), 'For five years they count as a foreign faith: -10 stability, open to holy war by co-religionists.', () => app.act(excommunicate(s, me, ownerK.id), `${ownerK.name} has been excommunicated.`)); }
  }
  // 1.4 diplomacy & intrigue: Great Power actions, prestige, vassals, federation, tribes, private wars, spy networks
  if (me) ctx14(app, p, ownerK, hidden, { btn, sep, note: (t) => items.push(h('div', { class: 'ctx-sub small muted' }, t)) });
  if (me && !hidden && p.owner == null && p.type === 'wild') {
    const c = canColonize(s, me, p);
    if (c.ok) { sep(); add(`Found a colony (${c.days} days)`, () => app.act(colonize(s, me, p), `Colonists set out for ${p.name}.`)); }
  }
  if (me && ownerK && ownerK.id !== me.id && knowsKingdom(s, ownerK.id)) {
    sep();
    add(`Realm: ${ownerK.name}`, () => app.openScreen('kingdom', ownerK.id));
    // 1.4.6 rivals: every realm keeps one; the rivalry sours relations and war score against it counts 20% more
    if (rivalOf(s, me.id) !== ownerK.id) btn(`Name ${ownerK.short} our rival`, canChooseRival(s, me, ownerK.id), 'Relations -30 both ways; no alliance, pact or marriage with them; war score against them counts 20% more. A rival can be changed once in 10 years.', () => { setRival(s, me, ownerK.id); app.act({ ok: true }, `${ownerK.name} is now your rival.`); });
    add('Send spies…', () => app.openScreen('espionage', ownerK.id));
  }
  if (me) {
    const armies = landArmiesOf(s, me.id).filter((a) => a.loc !== p.id).slice(0, 6);
    if (armies.length) {
      sep(); items.push(h('div', { class: 'ctx-h', style: { borderBottom: 'none', fontSize: '12px', padding: '2px 8px' } }, p.owner != null && p.owner !== me.id ? 'Attack with' : 'Move here'));
      for (const a of armies) add(`  ${a.name} (${Object.values(a.units).reduce((t, n) => t + n, 0)} men)`, () => { app.selectedArmy = a.id; app.selectedFleet = null; app.orderArmy(p.id); });
    }
  }
  sep();
  add('Centre map here', () => app.map.centerOn(p.id));
  const menu = h('div', { class: 'ctxmenu' }, h('div', { class: 'ctx-h' }, p.name, h('small', null, sub)), ...items);
  document.body.append(menu); open = menu;
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.min(x, window.innerWidth - r.width - 6) + 'px';
  menu.style.top = Math.min(y, window.innerHeight - r.height - 6) + 'px';
}

if (typeof window !== 'undefined') {
  window.addEventListener('mousedown', (e) => { if (open && !open.contains(e.target)) closeContextMenu(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeContextMenu(); });
  window.addEventListener('wheel', () => closeContextMenu(), { passive: true });
}
