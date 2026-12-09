import { setLang, nextLang, currentLang } from '../i18n/i18n.js';
const LANG_SHORT = { en: 'EN', 'sr-Cyrl': 'СР', 'sr-Latn': 'SR' };
// Application controller: menus, game shell, simulation clock, selection, side panel, notifications, decisions.
import { openDevPanel } from './devpanel.js';
import { knowsKingdom } from '../intel/fog.js';
import { seasonOf, SEASONS } from '../world/seasons.js';
import { fogged, seenOwner } from '../intel/fog.js';
import { h, modal, toast, setToastBox, confirmDialog, hideTip, morphChildren } from './dom.js';
import { icon, setPortraitDay } from './icons.js';
import { MapView, MAP_MODES } from './map.js';
import { tick } from '../sim/engine.js';
import { fmtDate, fmtNum, isMonthStart, monthOf, DAYS_PER_YEAR } from '../core/util.js';
import { autosave, loadPrefs, savePrefs } from './storage.js';
import { renderSide } from './side.js';
import { SCREENS } from './screens/index.js';
import { showMainMenu } from './menu.js';
import { pendingDialog } from './decisions.js';
import { battlePrompt, prisonerPrompt } from './battleview.js';
import { navalPrompt } from './navalview.js';
import { openSettlement } from './settlement.js';
import { HUBS, hubOf, tabsFor } from './hubs.js';
import { topResources } from './topbar.js';
import { rulerTitle } from '../culture/culture.js';
import { mapContextMenu } from './contextmenu.js';
import { orderMove } from '../military/armies.js';
import { orderSail } from '../naval/fleets.js';
import { TAX_LEVELS } from '../data/politics.js';
import { flagEl } from './common.js';

export const SPEEDS = [0, 1, 3, 8, 20]; // days per second

export class App {
  constructor(root) {
    this.root = root; this.prefs = { autosaveMonths: 6, pauseOnEvents: true, pauseOnWar: true, pauseOnResearch: true, edgeLabels: true, askBattles: true, ...loadPrefs() };
    this.state = null; this.speed = 0; this.lastSpeed = 2; this.screen = null; this.screenArg = null;
    this.selectedProvince = null; this.selectedKingdom = null; this.selectedArmy = null; this.sideTab = {};
    this.lastNote = 0; this.acc = 0; this.lastFrame = 0; this.lastUi = 0; this.dialogOpen = false;
    window.addEventListener('keydown', (e) => this.onKey(e));
  }
  get me() { return this.state && this.state.playerId != null ? this.state.kingdoms[this.state.playerId] : null; }
  savePrefs() { savePrefs(this.prefs); }
  menu() { this.stop(); this.state = null; showMainMenu(this); }

  // ------------------------------------------------------------- game shell
  start(state) {
    this.state = state; this.speed = 0; this.screen = null; this.selectedArmy = null;
    state.manualBattles = state.playerId != null && this.prefs.askBattles !== false; // 1.1 battle prompt
    this.selectedProvince = state.playerId != null ? state.kingdoms[state.playerId].capital : null;
    this.selectedKingdom = state.playerId;
    this.lastNote = state.notes.length ? state.notes[state.notes.length - 1].id : 0;
    this.buildShell();
    this.map.setState(state);
    if (this.selectedProvince != null) this.map.centerOn(this.selectedProvince, 7);
    this.refreshAll();
    this.running = true; this.lastFrame = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    if (state.day === 0 && state.playerId != null) this.openScreen('help');
    if (state.pendingBattle) setTimeout(() => this.showBattlePrompt(), 300);
    else if (state.pendingNaval) setTimeout(() => this.showNavalPrompt(), 300);
    else if (state.pendingPrisoners) setTimeout(() => this.showPrisoners(), 300);
  }
  stop() { this.running = false; }
  buildShell() {
    this.root.innerHTML = '';
    this.el = {};
    const top = h('div', { class: 'topbar' });
    const nav = h('div', { class: 'nav' });
    const mapwrap = h('div', { class: 'mapwrap' });
    const side = h('div', { class: 'side' });
    const cv = h('canvas'); mapwrap.append(cv);
    this.el.modes = h('div', { class: 'mapmodes' }); mapwrap.append(this.el.modes);
    this.el.legend = h('div', { class: 'maplegend' }); mapwrap.append(this.el.legend);
    this.el.hover = h('div', { class: 'hovercard', style: { display: 'none' } }); mapwrap.append(this.el.hover);
    mapwrap.append(h('div', { class: 'minimap-zoom' },
      h('button', { class: 'btn icon', tip: 'Zoom in', onclick: () => this.zoom(1.4) }, '+'),
      h('button', { class: 'btn icon', tip: 'Zoom out', onclick: () => this.zoom(1 / 1.4) }, '−'),
      h('button', { class: 'btn icon', tip: 'Show whole world', onclick: () => { this.map.fit(); this.map.dirty = true; } }, '⤢'),
      this.me ? h('button', { class: 'btn icon', tip: 'Go to your capital', onclick: () => this.focusProvince(this.me.capital) }, '♛') : null));
    // 1.1 minimap with a province / realm search box
    const mm = h('canvas', { class: 'minimap-cv', tip: 'Click or drag to move the view.' });
    const search = h('input', { class: 'mapsearch', placeholder: 'Find province or realm…', oninput: () => this.searchMap(search, results), onkeydown: (e) => { if (e.key === 'Enter') results.firstChild?.click(); if (e.key === 'Escape') { search.value = ''; results.innerHTML = ''; search.blur(); } e.stopPropagation(); } });
    const results = h('div', { class: 'mapsearch-results' });
    mapwrap.append(h('div', { class: 'minimap' }, results, search, mm));
    this.el.minimap = mm;
    const toasts = h('div', { class: 'toasts' }); mapwrap.append(toasts); setToastBox(toasts);
    this.el.screenHost = mapwrap;
    const game = h('div', { class: 'game' }, top, nav, mapwrap, side);
    this.root.append(game);
    Object.assign(this.el, { top, nav, side, game });
    this.map = new MapView(cv, this);
    this.buildNav(); this.buildModes();
    requestAnimationFrame(() => { this.map.resize(); this.map.fit(); if (this.selectedProvince != null) this.map.centerOn(this.selectedProvince, 7); });
  }
  buildNav() {
    this.el.nav.innerHTML = '';
    this.navBtns = {}; this.hubBtns = {};
    const btn = (ic, label, tip, onclick) => h('button', { tip, onclick }, icon(ic), h('span', { class: 'nav-l' }, label));
    this.el.nav.append(btn('menu', 'Menu', 'Main menu', async () => { if (await confirmDialog('Return to main menu?', 'Unsaved progress since your last save will be lost (autosaves are kept).', 'Leave')) this.menu(); }));
    this.el.nav.append(btn('map', 'Map', 'World map (Esc)', () => this.closeScreen()));
    for (const hb of HUBS) {
      const tabs = tabsFor(hb, !!this.me); if (!tabs.length) continue;
      const b = btn(hb.icon, hb.label, `<h4>${hb.label} (${hb.key})</h4>` + tabs.map(([, n]) => n).join(' · '), () => this.toggleHub(hb));
      this.hubBtns[hb.id] = b; for (const [id] of hb.tabs) this.navBtns[id] = b; this.el.nav.append(b);
    }
    this.el.nav.append(h('div', { class: 'nav-sep' }));
    for (const [id, ic, label, tip] of [['saves', 'save', 'Saves', 'Save / load'], ['settings', 'settings', 'Options', 'Settings'], ['help', 'help', 'Help', 'How to play (H)']]) {
      const b = btn(ic, label, tip, () => this.toggleScreen(id)); this.navBtns[id] = b; this.hubBtns[id] = b; this.el.nav.append(b);
    }
    // 1.4.2 quick language switch: English -> Српски (Cyrillic) -> Srpski (Latin)
    const lb = h('button', { class: 'nav-btn lang-btn', 'data-no-i18n': '', tip: 'Language: English / Српски / Srpski', onclick: () => { setLang(nextLang()); lb.textContent = LANG_SHORT[currentLang()]; } }, LANG_SHORT[currentLang()]);
    this.el.nav.append(lb);
  }
  toggleHub(hb) {
    const cur = this.screen && hubOf(this.screen);
    if (cur && cur.id === hb.id) return this.closeScreen();
    const tabs = tabsFor(hb, !!this.me);
    const last = this.lastTab?.[hb.id]; this.openScreen(tabs.some(([id]) => id === last) ? last : tabs[0][0]);
  }
  buildModes() {
    this.el.modes.innerHTML = '';
    Object.entries(MAP_MODES).forEach(([m, name], i) => this.el.modes.append(h('button', { class: 'btn small' + (this.map.mode === m ? ' active' : ''), tip: `${name} map (Shift+${(i + 1) % 10})`, onclick: () => this.setMapMode(m) }, name)));
    // 1.4.6.1: each swatch stays on one line with its label
    this.el.legend.innerHTML = this.map.legend().split('<span class="sw"').map((seg, i) => (i ? `<span class="lgi"><span class="sw"${seg.trimEnd()}</span> ` : seg)).join('');
  }
  setMapMode(m) { this.map.mode = m; this.map.dirty = true; this.buildModes(); }
  searchMap(input, out) {
    const q = input.value.trim().toLowerCase(); out.innerHTML = ''; if (q.length < 2) return;
    const s = this.state; const hits = [];
    for (const k of s.kingdoms) if (k.alive && knowsKingdom(s, k.id) && (k.name.toLowerCase().includes(q) || (k.short || '').toLowerCase().includes(q))) hits.push(['k', k]);
    for (const p of s.provinces) if (p.name.toLowerCase().includes(q)) hits.push(['p', p]);
    for (const [t, x] of hits.slice(0, 8)) out.append(h('div', { class: 'mapsearch-hit', onclick: () => { out.innerHTML = ''; input.value = ''; if (t === 'k') { this.selectedKingdom = x.id; this.focusProvince(x.capital); } else this.focusProvince(x.id); } }, t === 'k' ? '♛ ' + x.name : x.name, t === 'p' ? h('span', { class: 'muted small' }, ' · ' + x.terrain) : null));
  }
  zoom(f) { const v = this.map.view; const W = this.map.cv.width / this.map.dpr / 2, H = this.map.cv.height / this.map.dpr / 2; const wx = W / v.s + v.x, wy = H / v.s + v.y; v.s = Math.min(40, Math.max(2, v.s * f)); v.x = wx - W / v.s; v.y = wy - H / v.s; this.map.dirty = true; }
  focusProvince(pid) { this.selectedProvince = pid; this.selectedArmy = null; this.map.centerOn(pid, 8); this.refreshSide(); }

  // ------------------------------------------------------------- top bar
  renderTop() {
    const s = this.state, k = this.me, top = this.el.top; top.innerHTML = '';
    if (k) {
      top.append(h('div', { class: 'realm-badge', onclick: () => this.toggleScreen('realm'), tip: () => `<h4>${k.name}</h4>Ruled by ${rulerTitle(s, k)} ${s.chars[k.rulerId]?.name || '?'} of ${k.dynasty}.<br>Stability ${Math.round(k.stability)} · Legitimacy ${Math.round(k.legitimacy)} · War exhaustion ${Math.round(k.warExhaustion)}` },
        h('span', { class: 'kchip' }, flagEl(k, 27, 18)), h('span', { class: 'name' }, k.name), h('span', { class: 'small muted' }, ' · ' + rulerTitle(s, k))));
      top.append(...topResources(s, k, this));
    } else top.append(h('div', { class: 'realm-badge' }, h('span', { class: 'name' }, 'Observer mode')));
    const clock = h('div', { class: 'clock' });
    if (this.speed === 0) clock.append(h('span', { class: 'paused-flag' }, 'PAUSED'));
    { const se = SEASONS[seasonOf(s.day)]; clock.append(h('span', { class: 'date', tip: `${se.name}: ${se.desc}` }, `${se.icon} ${fmtDate(s.day)}`)); }
    const sp = h('div', { class: 'speed' });
    sp.append(h('button', { class: 'btn' + (this.speed === 0 ? ' active' : ''), tip: 'Pause (Space)', onclick: () => this.togglePause() }, icon('pause')));
    for (let i = 1; i < SPEEDS.length; i++) sp.append(h('button', { class: 'btn' + (this.speed === i ? ' active' : ''), tip: `Speed ${i}: ${SPEEDS[i]} days per second (key ${i})`, onclick: () => this.setSpeed(i) }, '▶'.repeat(Math.min(i, 3)) + (i === 4 ? '+' : '')));
    clock.append(sp);
    top.append(clock);
  }
  setSpeed(i) { this.speed = i; if (i > 0) this.lastSpeed = i; this.renderTop(); }
  togglePause() { this.setSpeed(this.speed === 0 ? this.lastSpeed : 0); }
  onKey(e) {
    if (!this.state || e.target.matches('input, textarea, select')) return;
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyD') { e.preventDefault(); openDevPanel(this); return; } // developer mode (1.2)
    if (e.code === 'Space') { e.preventDefault(); this.togglePause(); }
    else if (e.shiftKey && /^Digit[0-9]$/.test(e.code)) { const ids = Object.keys(MAP_MODES); const i = (+e.code.slice(5) + 9) % 10; if (ids[i]) this.setMapMode(ids[i]); } // map modes Shift+1-0 (Diplomacy Shift+5)
    else if (/^Digit[1-4]$/.test(e.code)) this.setSpeed(+e.code.slice(5));
    else if (e.key === 'Escape') { if (this.moveMode) { this.moveMode = false; this.refreshSide(); } else this.closeScreen(); }
    else { const map = { k: 'realm', e: 'economy', b: 'build', r: 'research', m: 'military', d: 'diplomacy', t: 'market', y: 'dynasty', l: 'log', h: 'help' }; const sc = map[e.key.toLowerCase()]; if (sc && (this.me || ['log', 'help'].includes(sc))) this.toggleScreen(sc); }
  }

  // ------------------------------------------------------------- screens
  toggleScreen(id, arg) { if (this.screen === id && arg === undefined) this.closeScreen(); else this.openScreen(id, arg); }
  openScreen(id, arg) {
    this.screen = id; this.screenArg = arg;
    const hb = hubOf(id); if (hb) { this.lastTab = this.lastTab || {}; if (hb.tabs.some(([t]) => t === id)) this.lastTab[hb.id] = id; }
    for (const b in this.hubBtns) this.hubBtns[b].classList.toggle('on', b === (hb ? hb.id : id));
    this.renderScreen();
  }
  closeScreen() { this.screen = null; this.screenEl?.remove(); this.screenEl = null; for (const b in this.hubBtns || {}) this.hubBtns[b].classList.remove('on'); hideTip(); }
  renderScreen() {
    const def = SCREENS[this.screen]; if (!def) return;
    const scrollTop = this.screenEl?.querySelector('.body')?.scrollTop || 0;
    const body = h('div', { class: 'body' }, def.render(this, this.screenArg));
    const hb = hubOf(this.screen); const tabs = hb ? tabsFor(hb, !!this.me) : [];
    const tabBar = tabs.length > 1 || (hb && !tabs.some(([t]) => t === this.screen)) ? h('nav', { class: 'hub-tabs' }, h('span', { class: 'hub-name' }, hb.label), ...tabs.map(([t, n]) => h('button', { class: 'hub-tab' + (t === this.screen ? ' on' : ''), onclick: () => this.openScreen(t) }, n)), !tabs.some(([t]) => t === this.screen) ? h('button', { class: 'hub-tab on' }, def.title) : null) : null;
    const el = h('div', { class: 'screen' }, tabBar, h('header', null, h('h2', null, def.title), def.headerExtra ? def.headerExtra(this) : null, h('button', { class: 'btn close', onclick: () => this.closeScreen() }, '✕ Close')), body);
    // 1.4.6.1: the same screen is patched in place (keeps typing, drop-downs and scroll); a new screen replaces it
    if (this.screenEl && this.screenEl._id === this.screen + '|' + this.screenArg) { morphChildren(this.screenEl, h('div', null, [...el.childNodes])); return; }
    el._id = this.screen + '|' + this.screenArg;
    if (this.screenEl) this.screenEl.replaceWith(el); else this.el.screenHost.append(el);
    this.screenEl = el; body.scrollTop = scrollTop;
  }
  refreshSide() { if (!this.state) return; morphChildren(this.el.side, h('div', null, renderSide(this))); } // 1.4.6.1: patched in place, never wiped
  refreshAll() { if (!this.state) return; setPortraitDay(this.state.day); this.renderTop(); this.refreshSide(); if (this.screen) this.renderScreen(); this.updateBadges(); this.map.dirty = true; }
  /** call after any player action */
  act(result, okMsg) {
    if (result && result.ok === false) toast(result.reason || result.msg || 'Not possible.', 'warning');
    else if (okMsg || result?.msg) toast(okMsg || result.msg, 'info');
    if (this.state.notes.length) this.lastNote = this.state.notes[this.state.notes.length - 1].id; // the player's own action needs no toast/pause
    this.refreshAll();
    return result;
  }
  updateBadges() {
    const s = this.state; const unread = s.notes.filter((n) => !n.read).length;
    const b = this.navBtns.log; if (b) { b.querySelector('.badge')?.remove(); if (unread) b.append(h('span', { class: 'badge' }, unread > 99 ? '99+' : unread)); }
    const d = this.navBtns.diplomacy; if (d) { d.querySelector('.badge')?.remove(); const n = s.pending.filter((p) => p.type === 'proposal' || p.type === 'call_to_arms').length; if (n) d.append(h('span', { class: 'badge' }, n)); }
  }

  // ------------------------------------------------------------- map callbacks
  onMapClick(hit) {
    if (!hit) return;
    if (this.moveMode && this.selectedArmy != null && hit.province != null) { this.orderArmy(hit.province); this.moveMode = false; return; }
    if (this.moveMode && this.selectedFleet != null && hit.province != null) { this.orderFleet(hit.province); this.moveMode = false; return; }
    if (hit.army != null) { this.selectedArmy = hit.army; this.selectedFleet = null; const a = this.state.armies[hit.army]; if (a) this.selectedProvince = a.loc; }
    else if (hit.fleet != null) { this.selectedFleet = hit.fleet; this.selectedArmy = null; const f = this.state.fleets[hit.fleet]; if (f) this.selectedProvince = f.loc; }
    else { this.selectedProvince = hit.province; this.selectedArmy = null; this.selectedFleet = null; const p = this.state.provinces[hit.province]; this.selectedKingdom = p.owner ?? this.selectedKingdom; }
    this.map.dirty = true; this.refreshSide();
  }
  onMapRightClick(hit, x, y) {
    const ownArmy = this.selectedArmy != null && this.state.armies[this.selectedArmy]?.owner === this.state.playerId;
    const ownFleet = this.selectedFleet != null && this.state.fleets?.[this.selectedFleet]?.owner === this.state.playerId;
    if (ownArmy && hit?.province != null) this.orderArmy(hit.province);
    else if (ownFleet && hit?.province != null) this.orderFleet(hit.province);
    else if (hit?.province != null && x != null) mapContextMenu(this, hit, x, y);
  }
  orderFleet(pid) {
    const f = this.state.fleets?.[this.selectedFleet]; if (!f || f.owner !== this.state.playerId) return;
    const p = this.state.provinces[pid];
    const r = orderSail(this.state, f, pid);
    this.act(r, r.ok ? `${f.name} sailing to ${p.name} (${r.days} days).` : null);
  }
  orderArmy(pid, task) {
    const a = this.state.armies[this.selectedArmy]; if (!a || a.owner !== this.state.playerId) return;
    const p = this.state.provinces[pid];
    const t = task || (p.owner !== a.owner ? { type: 'attack', target: pid } : null);
    if (t) a.stance = 'attack';
    const r = orderMove(this.state, a, pid, t);
    this.act(r, r.ok ? `${a.name} marching to ${p.name} (${r.days} days).` : null);
  }
  onMapHover(hit, x, y) {
    const el = this.el.hover; if (!hit || hit.province == null) { el.style.display = 'none'; return; }
    const s = this.state, p = s.provinces[hit.province];
    if (fogged(s, p.id)) { const so = seenOwner(s, p.id); el.innerHTML = `<b>${p.name}</b> <span class="muted">${p.terrain}${p.river ? ', river' : ''}${p.coastal ? ', coast' : ''}</span><br><span class="muted">Fog of war${so ? ` · last seen ${so.owner != null ? 'held by ' + s.kingdoms[so.owner].name : 'unclaimed'}` : ' · never seen'}</span>`; el.style.display = 'block'; el.style.left = Math.min(x + 14, this.map.cv.clientWidth - 270) + 'px'; el.style.top = (y + 14) + 'px'; return; }
    const owner = p.owner !== null ? s.kingdoms[p.owner].name : p.type === 'independent' ? 'Free city' : p.type === 'barbarian' ? (p.camp?.name || 'Barbarians') : 'Unclaimed wilderness';
    el.innerHTML = `<b>${p.name}</b> <span class="muted">${p.terrain}${p.river ? ', river' : ''}${p.coastal ? ', coast' : ''}${p.pass ? ', mountain pass' : ''}</span><br>${owner}${p.controller !== p.owner && p.controller != null ? ` <span class="bad">(occupied by ${s.kingdoms[p.controller].short})</span>` : ''}<br>Pop ${fmtNum(p.pop)}${p.siege ? ' · <span class="bad">under siege</span>' : ''}`;
    el.style.display = 'block'; el.style.left = Math.min(x + 14, this.map.cv.clientWidth - 270) + 'px'; el.style.top = (y + 14) + 'px';
  }

  // ------------------------------------------------------------- clock
  frame(t) {
    if (!this.running) return;
    const dt = Math.min(0.25, (t - this.lastFrame) / 1000); this.lastFrame = t;
    let ticked = 0;
    if (this.speed > 0 && !this.dialogOpen) {
      this.acc += dt * SPEEDS[this.speed];
      const t0 = performance.now();
      while (this.acc >= 1 && performance.now() - t0 < 40) { tick(this.state); this.acc -= 1; ticked++; if (this.afterTick()) break; }
      if (this.acc > 3) this.acc = 3; // don't spiral if the machine can't keep up
    }
    if (ticked) { this.map.dirty = true; }
    if (ticked && t - this.lastUi > 250) { this.lastUi = t; this.refreshAll(); }
    if (this.map.dirty) this.map.render();
    requestAnimationFrame((tt) => this.frame(tt));
  }
  /** returns true if the clock should stop for this frame (pause or dialog) */
  afterTick() {
    const s = this.state;
    // notifications -> toasts
    const fresh = s.notes.filter((n) => n.id > this.lastNote);
    if (fresh.length) {
      this.lastNote = fresh[fresh.length - 1].id;
      for (const n of fresh.slice(-4)) toast(n.type === 'research' ? `${n.text} Click to choose the next.` : n.text, n.kind, () => (n.type === 'research' ? this.openScreen('research') : n.data?.pid != null && this.focusProvince(n.data.pid)));
      if (this.prefs.pauseOnResearch && fresh.some((n) => n.type === 'research')) this.setSpeed(0); // 1.4.2 (Rajko): pause when a study completes
      if (this.prefs.pauseOnWar && fresh.some((n) => n.type === 'war' && n.kind === 'major')) { this.setSpeed(0); }
    }
    // 1.1: a battle involving the player -> pause and ask Auto-resolve or Manual
    if (s.pendingBattle && !this.dialogOpen) { this.setSpeed(0); this.showBattlePrompt(); return true; }
    if (s.pendingNaval && !this.dialogOpen) { this.setSpeed(0); this.showNavalPrompt(); return true; }
    if (s.pendingPrisoners && !this.dialogOpen) { this.setSpeed(0); this.showPrisoners(); return true; }
    // pending decisions -> modal (auto-pause)
    if (s.pending.length && !this.dialogOpen && this.prefs.pauseOnEvents) { this.showPending(); return true; }
    // autosave
    if (this.prefs.autosaveMonths > 0 && isMonthStart(s.day) && (Math.floor(s.day / DAYS_PER_YEAR) * 12 + monthOf(s.day)) % this.prefs.autosaveMonths === 0) autosave(s).then(() => toast('Autosaved.', 'info')).catch((e) => toast('Autosave failed: ' + e.message, 'warning'));
    return false;
  }
  openSettlement(pid) { if (this.state && this.state.provinces[pid]) openSettlement(this, pid); }
  showNavalPrompt() {
    if (this.dialogOpen || !this.state.pendingNaval) return;
    this.dialogOpen = true;
    navalPrompt(this, () => { this.dialogOpen = false; this.map.dirty = true; this.refreshAll(); });
  }
  showBattlePrompt() {
    if (this.dialogOpen || !this.state.pendingBattle) return;
    this.dialogOpen = true;
    battlePrompt(this, () => { this.dialogOpen = false; this.map.dirty = true; this.refreshAll(); });
  }
  showPrisoners() {
    if (this.dialogOpen || !this.state.pendingPrisoners) return;
    this.dialogOpen = true;
    prisonerPrompt(this, () => { this.dialogOpen = false; this.refreshAll(); });
  }
  showPending() {
    const s = this.state; const p = s.pending[0]; if (!p) return;
    this.dialogOpen = true;
    pendingDialog(this, p, () => { this.dialogOpen = false; this.refreshAll(); if (s.pending.length && this.prefs.pauseOnEvents) setTimeout(() => this.showPending(), 50); });
  }
}
