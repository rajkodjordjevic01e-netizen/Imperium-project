import { federationOf } from '../diplomacy/treaties.js';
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
import { h, hideTip, confirmDialog , promptDialog } from './dom.js';
import { fmtNum } from '../core/util.js';
import { withRng } from './common.js';
import { ACTIONS, canPropose, propose, evaluateProposal, marriageCandidates } from '../diplomacy/actions.js';
import { isAtWar, warsOf, canDeclareWar, declareWar, sideOf } from '../diplomacy/wars.js';
import { TREATY_TYPES, alliesOf } from '../diplomacy/treaties.js';
import { casusBelli } from '../diplomacy/casusbelli.js';
import { CB } from '../data/diplo.js';
import { opinion } from '../diplomacy/relations.js';
import { age, isAdult } from '../dynasty/characters.js';
import { armiesAt, mergeArmies, splitArmy, disband, toGarrison } from '../military/armies.js';
import { unitCount } from '../military/combat.js';
import { fogged, knowsKingdom } from '../intel/fog.js';
import { canColonize, colonize } from '../territory/expansion.js';
import { landArmiesOf } from './ctxhelpers.js';
import { ctx14 } from './ctx14.js';

let open = null, subOpen = null, subTimer = null;
// hover opens a side menu after a short pause, so moving the mouse diagonally into an open side menu doesn't switch it
const hoverSub = (fn) => { clearTimeout(subTimer); subTimer = setTimeout(fn, subOpen ? 220 : 60); };
export function closeContextMenu() { clearTimeout(subTimer); subOpen?.remove(); subOpen = null; if (open) { open.remove(); open = null; } }

// 1.4.6.1 menu v2: the most likely action first, long groups folded into side menus, every greyed-out item says why
// right under it, and every diplomatic action reachable from here (standing rule: right-click is the main way to act).
function place(el, x, y) {
  document.body.append(el);
  const r = el.getBoundingClientRect();
  el.style.left = Math.max(4, Math.min(x, window.innerWidth - r.width - 6)) + 'px';
  el.style.top = Math.max(4, Math.min(y, window.innerHeight - r.height - 6)) + 'px';
}
function showSub(anchor, title, kids) {
  subOpen?.remove(); subOpen = null;
  for (const b of anchor.parentNode.querySelectorAll('.ctx-subbtn.on')) b.classList.remove('on');
  anchor.classList.add('on');
  const el = h('div', { class: 'ctxmenu ctx-side', onmouseenter: () => clearTimeout(subTimer) }, h('div', { class: 'ctx-h' }, title), ...kids);
  const r = anchor.getBoundingClientRect();
  document.body.append(el);
  const w = el.getBoundingClientRect().width;
  const x = r.right + w + 4 > window.innerWidth ? r.left - w - 2 : r.right + 2;
  el.remove(); place(el, x, r.top - 6); subOpen = el;
}
/** Item builders writing into the current list; `submenu` collects its items into a side menu. */
function makeKit() {
  let cur = [];
  const kit = {
    get items() { return cur; },
    add(label, fn, cls, right) { cur.push(h('button', { class: cls || '', onclick: () => { closeContextMenu(); fn(); } }, h('span', { class: 'grow' }, label), right ? h('span', { class: 'ctx-k' }, right) : null)); },
    btn(label, c, tip, fn, right) {
      cur.push(h('button', { disabled: !c.ok, tip: c.ok ? tip : null, onclick: () => { closeContextMenu(); fn(); } },
        h('span', { class: 'ctx-l' }, h('span', { class: 'grow' }, label), right ? h('span', { class: 'ctx-k ' + (right[1] || '') }, right[0] || right) : null),
        !c.ok && c.reason ? h('span', { class: 'ctx-why' }, c.reason) : null));
    },
    note(t) { cur.push(h('div', { class: 'ctx-sub small muted' }, t)); },
    node(n) { cur.push(n); },
    sep() { if (cur.length && !cur[cur.length - 1].classList.contains('ctx-sep')) cur.push(h('div', { class: 'ctx-sep' })); },
    submenu(label, fn, right) {
      const saved = cur; const mine = []; cur = mine; fn(); cur = saved;
      while (mine.length && mine[mine.length - 1].classList.contains('ctx-sep')) mine.pop();
      if (!mine.length) return;
      const b = h('button', { class: 'ctx-subbtn', onmouseenter: () => hoverSub(() => showSub(b, label, mine)), onclick: (e) => { e.stopPropagation(); clearTimeout(subTimer); showSub(b, label, mine); } }, h('span', { class: 'grow' }, label), right ? h('span', { class: 'ctx-k' }, right) : null, h('span', { class: 'ctx-arrow' }, '▸'));
      cur.push(b);
    },
  };
  return kit;
}
const menOf = (a) => Object.values(a.units).reduce((t, n) => t + n, 0);

/** Diplomacy side menu: every proposal from the realm screen, with the same likely/unlikely read. */
function diplomacyItems(app, K, kit) {
  const s = app.state, me = app.me, kid = K.id;
  for (const w of warsOf(s, me.id).filter((w) => sideOf(w, kid) && sideOf(w, kid) !== sideOf(w, me.id))) kit.add(`War & peace terms: ${w.name}…`, () => app.openScreen('war', w.id), 'primary');
  for (const [type, a] of Object.entries(ACTIONS)) {
    if (type === 'peace') continue;
    if (type === 'transfer' || type === 'coalition') { kit.add(`${a.name}…`, () => app.openScreen('kingdom', kid)); continue; }
    let data = {}, label = a.name;
    if (type === 'gift') { data = { gold: 300 }; label = 'Send a gift (300 gold)'; }
    if (type === 'tribute') { data = { gold: 50 }; label = 'Demand tribute (50 gold a month)'; }
    if (type === 'marriage') {
      const kin = Object.values(s.chars).filter((c) => c.alive && c.kingdomId === me.id && c.dynasty === me.dynasty && c.spouse == null && isAdult(s, c) && age(s, c) < 40 && !c.captive);
      if (!kin.length) { kit.btn(a.name, { ok: false, reason: 'No unmarried family member of age' }, '', () => {}); continue; }
      const pair = marriageCandidates(s, me.id, kid, kin[0].id);
      data = { rel: kin[0].id }; label = pair ? `Marry ${kin[0].name} to ${pair[1].name}` : a.name;
      if (kin.length > 1) kit.add(`${a.name} (choose who)…`, () => app.openScreen('kingdom', kid));
    }
    const c = canPropose(s, me.id, kid, type, data);
    let ev = null; if (c.ok && !['gift', 'guarantee'].includes(type)) { try { ev = evaluateProposal(s, me.id, kid, type, data); } catch { ev = null; } }
    const chance = ev ? (ev.score > 15 ? ['likely', 'good'] : ev.score > 0 ? ['possible', 'warn'] : ['unlikely', 'bad']) : null;
    if (type === 'federation') label = federationOf(s, me.id) ? `Invite ${K.short} to the ${federationOf(s, me.id).name}` : `Found a federation with ${K.short}`; // 1.4.7
    kit.btn(label, c, a.desc, async () => {
      if (type === 'federation' && !federationOf(s, me.id)) { const nm = await promptDialog('Name the federation', 'Name', `League of ${me.short}`); if (!nm) return; data = { ...data, name: nm.trim().slice(0, 40) }; }
      const res = withRng(s, (rng) => propose(s, me.id, kid, type, data, rng)); app.act(res, res.msg || (res.accepted ? 'Accepted.' : 'Rejected.'));
    }, chance);
  }
  // 1.4.6 rivals: every realm keeps one; the rivalry sours relations and war score against it counts 20% more
  if (rivalOf(s, me.id) !== kid) { kit.sep(); kit.btn(`Name ${K.short} our rival`, canChooseRival(s, me, kid), 'Relations -30 both ways; no alliance, pact or marriage with them; war score against them counts 20% more. A rival can be changed once in 10 years. Without a rival the crown loses 0.5 legitimacy and 1 prestige a month.', () => { setRival(s, me, kid); app.act({ ok: true }, `${K.name} is now your rival.`); }); }
  else kit.note(`${K.short || K.name} is your rival.`);
  kit.sep(); kit.add('Realm screen…', () => app.openScreen('kingdom', kid));
}
/** War side menu: declare war under each casus belli you hold (Conquest), or go to the realm screen for other goals. */
function warItems(app, K, kit) {
  const s = app.state, me = app.me, kid = K.id;
  if (isAtWar(s, me.id, kid)) return;
  const cw = canDeclareWar(s, me.id, kid);
  const go = async (goal, opts, what) => {
    if (!(await confirmDialog(`Declare war on ${K.name}?`, `${what}. Your armies must march into their land to besiege and occupy it. Peace is negotiated from the war screen.` + (cw.breaks?.length ? ` This breaks: ${cw.breaks.map((t) => TREATY_TYPES[t.type].name).join(', ')}.` : ''), 'Declare war', true))) return;
    const res = declareWar(s, me.id, kid, goal, opts); app.act(res, res.ok === false ? null : `War declared on ${K.name}!`); if (res.war) app.openScreen('war', res.war.id);
  };
  if (cw.independence) { kit.add('War of independence', () => go('independence', {}, 'Fight for your independence'), 'danger'); return; }
  const cbs = casusBelli(s, me.id, kid);
  if (!cw.ok) { kit.btn('Declare war', cw, '', () => {}); return; }
  for (const c of cbs) { const d = CB[c.type]; kit.add(`Conquest: ${d.name}`, () => go('conquest', { cb: c }, `${d.name}: ${c.why}`), 'danger', `threat +${d.threat}${c.type === 'none' ? ' · −10 legit.' : ''}`); }
  kit.add('Other war goals…', () => app.openScreen('kingdom', kid));
  kit.note(`Their allies who may join: ${alliesOf(s, kid).map((x) => s.kingdoms[x].short || s.kingdoms[x].name).join(', ') || 'none known'}`);
}
/** Side menu for one of your armies standing in the province. */
function armyItems(app, a, kit) {
  const s = app.state, loc = s.provinces[a.loc];
  kit.add('Select (then right-click a destination)', () => { app.selectedArmy = a.id; app.selectedFleet = null; app.refreshSide(); app.map.dirty = true; });
  if (a.path.length) kit.add('Halt', () => { a.path = []; a.progress = 0; a.task = null; app.refreshAll(); });
  const others = armiesAt(s, a.loc).filter((b) => b !== a && b.owner === a.owner && !b.path.length);
  if (others.length) kit.add(others.length > 1 ? `Merge ${others.length} other armies into it` : 'Merge 1 other army into it', () => { for (const b of others) mergeArmies(s, a, b); app.refreshAll(); });
  if (unitCount(a.units) > 1) kit.add('Split in half', () => { const u = {}; for (const t in a.units) u[t] = Math.floor(a.units[t] / 2); const r = app.act(splitArmy(s, a, u)); if (r.ok) { app.selectedArmy = r.army.id; app.refreshSide(); } });
  if (loc.owner === a.owner) kit.add('Put into the garrison', () => { app.act(toGarrison(s, a, { ...a.units })); if (!s.armies[a.id]) app.selectedArmy = null; app.refreshAll(); });
  kit.add('Set general, formation, stance…', () => { app.selectedArmy = a.id; app.selectedFleet = null; app.refreshSide(); });
  kit.add('Disband…', async () => { if (await confirmDialog('Disband army?', `${fmtNum(menOf(a))} soldiers will go home${loc.owner === a.owner ? ' and rejoin the population' : ''}.`, 'Disband', true)) { disband(s, a, loc.owner === a.owner); app.selectedArmy = null; app.refreshAll(); } }, 'danger');
}

export function mapContextMenu(app, hit, x, y) {
  closeContextMenu(); hideTip();
  const s = app.state; if (!hit || hit.province == null) return;
  const p = s.provinces[hit.province], me = app.me, hidden = fogged(s, p.id);
  const mine = me && p.owner === me.id;
  const ownerK = p.owner != null ? s.kingdoms[p.owner] : null;
  const foreign = me && ownerK && ownerK.id !== me.id;
  const known = foreign && knowsKingdom(s, ownerK.id);
  const kit = makeKit(); const { add, btn, sep, submenu } = kit;
  const atWar = foreign && isAtWar(s, me.id, ownerK.id);
  const sub = hidden ? 'Hidden by the fog of war' : ownerK ? ownerK.name + (foreign && known ? (atWar ? ' · at war with you' : ` · opinion of you ${Math.round(opinion(s, ownerK.id, me.id))}`) : '') : p.type === 'independent' ? 'Free city' : p.type === 'barbarian' ? 'Barbarians' : 'Unclaimed';
  const armies = me ? landArmiesOf(s, me.id).filter((a) => a.loc !== p.id) : [];
  // the most likely action first
  const primary = me && armies.length && p.owner !== me.id && (atWar || p.type === 'barbarian');
  if (primary) { const a = armies[0]; add(`Attack with ${a.name} (${fmtNum(menOf(a))})`, () => { app.selectedArmy = a.id; app.selectedFleet = null; app.orderArmy(p.id); }, 'primary'); }
  add('Province details', () => app.focusProvince(p.id));
  add('View settlement', () => app.openSettlement(p.id));
  if (mine) {
    sep();
    for (const [tab, label] of [['build', 'Build here…'], ['recruit', 'Recruit here…'], ['work', 'Assign workers…'], ['garrison', 'Garrison…']]) add(label, () => { app.sideTab.prov = tab; app.focusProvince(p.id); });
    if (p.coastal) add('Shipyard…', () => { app.sideTab.prov = 'ships'; app.focusProvince(p.id); });
    if (p.culture && !isAccepted(me, p.culture)) { // 1.2 culture
      const c = canAcceptCulture(s, me, p.culture);
      btn(`Accept ${cultureName(p.culture)} culture`, c, 'Removes the foreign-culture penalty (-5 happiness, -10% tax) in every province of this culture.', () => app.act(acceptCulture(s, me, p.culture), `The ${cultureName(p.culture)} culture is now accepted.`));
    }
    sep();
    // 1.3 barons / 1.4.2 autonomy: the province's policy (focus, investment); grant crown-governed land to a house
    if (isCrownLand(me, p)) submenu('Province policy', () => btn(`Grant to a house (leave the ${crownName(me)})`, { ok: true }, '+15 loyalty for the least loyal house.', () => app.act(releaseCrown(s, me, p, null))));
    else if (p.id !== me.capital && !me.tribal) {
      const hh = houseOf(s, p.baron);
      submenu('Province policy', () => {
        const c = canTakeCrown(s, me, p), price = crownPrice(s, me, p);
        btn(`Make ${crownName(me)} (${price.gold ? price.gold + ' gold' : price.piety + ' piety'})`, c, 'Rule it yourself like the capital; the house that held it resents it.', () => app.act(takeCrown(s, me, p)));
        kit.note(`${hh ? `Baron: ${hh.name} (loyalty ${Math.round(hh.loyalty)})` : 'Crown governor'} · ${FOCUS[p.focus]?.name || 'Economy'} focus`);
        for (const [f, d] of Object.entries(FOCUS)) if (f !== p.focus) add(`Focus: ${d.name}`, () => { setFocus(s, me, p, f); p.focusSetByAi = false; app.refreshSide(); });
        kit.node(investSlider(app, me, p));
        if (!hh) { const hs = housesOf(s, me).filter((x) => !x.imprisoned); btn('Grant to the least loyal house', { ok: hs.length > 0, reason: 'No house can take it.' }, 'Goodwill for the house; it keeps 10% of the yield.', () => { const x = hs.sort((a, b) => a.loyalty - b.loyalty)[0]; app.act(grantProvince(s, me, p, x.id), `${p.name} granted to ${x.name}.`); }); }
      }, FOCUS[p.focus]?.name);
    }
    if (p.id === me.capital) submenu('Crown & court', () => {
      const c = canHoldFestival(s, me); btn(`Hold a festival (${fmtNum(festivalCost(me))} gold)`, c, `+${FESTIVAL.happiness} happiness in every province for a year.`, () => app.act(holdFestival(s, me), 'A year of festivals begins.'));
      ctx14(app, p, ownerK, hidden, kit, 'crown');
    });
    const here = landArmiesOf(s, me.id).filter((a) => a.loc === p.id);
    for (const a of here.slice(0, 4)) submenu(`${a.name}`, () => armyItems(app, a, kit), fmtNum(menOf(a)));
  }
  // diplomacy, war, prestige, spies, faith, vassal, federation, tribe
  if (foreign && !hidden && known && ownerK.alive) {
    sep();
    submenu('Diplomacy', () => diplomacyItems(app, ownerK, kit));
    if (!atWar) submenu('Declare war', () => warItems(app, ownerK, kit));
  }
  if (me) ctx14(app, p, ownerK, hidden, kit, 'foreign');
  if (me && !hidden && p.religion && (p.religion !== me.religion || foreign)) submenu('Faith', () => {
    if (p.religion !== me.religion && (mine || p.neighbors.some((n) => s.provinces[n.id]?.owner === me.id))) btn(`Send missionaries (${FAITH.cost.missionary} piety)`, canSendMissionaries(s, me, p), `+25% conversion of ${p.name} toward the ${faithName(s, me.religion)}.`, () => app.act(sendMissionaries(s, me, p), `Missionaries set out for ${p.name}.`));
    if (foreign) {
      if (ownerK.religion !== me.religion || (ownerK.excommunicated || 0) > s.day) btn(`Declare holy war on ${ownerK.short} (${holyWarCost(s, me)} piety)`, canHolyWar(s, me, ownerK.id), 'No prestige loss; co-religionists and your league may join; +10 morale, +5% attack, half war exhaustion.', () => app.act(declareHolyWar(s, me, ownerK.id), `Holy war proclaimed against ${ownerK.name}.`));
      else btn(`Excommunicate ${ownerK.short} (${FAITH.cost.excommunicate} piety)`, canExcommunicate(s, me, ownerK.id), 'For five years they count as a foreign faith: -10 stability, open to holy war by co-religionists.', () => app.act(excommunicate(s, me, ownerK.id), `${ownerK.name} has been excommunicated.`));
    }
  });
  if (me && !hidden && p.owner == null && p.type === 'wild') {
    const c = canColonize(s, me, p);
    if (c.ok) { sep(); add(`Found a colony (${c.days} days)`, () => app.act(colonize(s, me, p), `Colonists set out for ${p.name}.`)); }
  }
  const rest = primary ? armies.slice(1) : armies;
  if (me && rest.length) {
    sep();
    submenu(p.owner != null && p.owner !== me.id ? (primary ? 'Attack with another army' : 'Attack with') : 'Move here', () => { for (const a of rest.slice(0, 8)) add(a.name, () => { app.selectedArmy = a.id; app.selectedFleet = null; app.orderArmy(p.id); }, '', `${fmtNum(menOf(a))} men`); }, `${rest.length} ${rest.length > 1 ? 'armies' : 'army'}`);
  }
  sep();
  if (known) add(`Realm screen: ${ownerK.name}`, () => app.openScreen('kingdom', ownerK.id));
  add('Centre map here', () => app.map.centerOn(p.id));
  const items = kit.items; while (items.length && items[items.length - 1].classList.contains('ctx-sep')) items.pop();
  const menu = h('div', { class: 'ctxmenu' }, h('div', { class: 'ctx-h' }, p.name, h('small', null, sub)), ...items);
  for (const b of menu.querySelectorAll(':scope > button:not(.ctx-subbtn)')) b.addEventListener('mouseenter', () => hoverSub(() => { subOpen?.remove(); subOpen = null; for (const x of menu.querySelectorAll('.ctx-subbtn.on')) x.classList.remove('on'); }));
  place(menu, x, y); open = menu;
}

if (typeof window !== 'undefined') {
  window.addEventListener('mousedown', (e) => { if (open && !open.contains(e.target) && !subOpen?.contains(e.target)) closeContextMenu(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeContextMenu(); });
  window.addEventListener('wheel', () => closeContextMenu(), { passive: true });
}
