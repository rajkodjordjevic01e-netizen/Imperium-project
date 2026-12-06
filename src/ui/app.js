// Application controller: menus, game shell, simulation clock, selection, side panel, notifications, decisions.
import { knowsKingdom } from '../intel/fog.js';
import { seasonOf, SEASONS } from '../world/seasons.js';
import { fogged, seenOwner } from '../intel/fog.js';
import { h, modal, toast, setToastBox, confirmDialog, hideTip } from './dom.js';
import { icon, setPortraitDay } from './icons.js';
import { MapView, MAP_MODES } from './map.js';
import { tick } from '../sim/engine.js';
import { fmtDate, fmtNum } from '../core/util.js';
import { autosave, loadPrefs, savePrefs } from './storage.js';
import { renderSide } from './side.js';
import { SCREENS } from './screens/index.js';
import { showMainMenu } from './menu.js';
import { pendingDialog } from './decisions.js';
import { battlePrompt, prisonerPrompt } from './battleview.js';
import { navalPrompt } from './navalview.js';
import { openSettlement } from './settlement.js';
import { orderMove } from '../military/armies.js';
import { orderSail } from '../naval/fleets.js';
import { TAX_LEVELS } from '../data/politics.js';
import { flagEl } from './common.js';

export const SPEEDS = [0, 1, 3, 8, 20]; // days per second

export class App {
  constructor(root) {
    this.root = root; this.prefs = { autosaveMonths: 6, pauseOnEvents: true, pauseOnWar: true, edgeLabels: true, askBattles: true, ...loadPrefs() };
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
    const items = [
      ['realm', 'realm', 'Kingdom overview (K)'], ['economy', 'economy', 'Economy & population (E)'], ['build', 'build', 'Construction (B)'], ['research', 'research', 'Research (R)'],
      ['military', 'military', 'Military & armies (M)'], ['battles', 'battle', 'Battle reports'], ['diplomacy', 'diplomacy', 'Diplomacy (D)'], ['vassals', 'vassal', 'Vassals, federations & coalitions'],
      ['market', 'trade', 'Trade market (T)'], ['espionage', 'spy', 'Espionage'], ['dynasty', 'dynasty', 'Dynasty & court (Y)'], ['government', 'government', 'Government & religion'],
      ['rankings', 'rankings', 'World rankings'], ['history', 'history', 'World chronicle'], ['log', 'log', 'Event log & notifications (L)'], ['saves', 'save', 'Save / load'], ['settings', 'settings', 'Settings'], ['help', 'help', 'How to play (H)'],
    ];
    this.el.nav.innerHTML = '';
    this.navBtns = {};
    this.el.nav.append(h('button', { tip: 'Main menu', onclick: async () => { if (await confirmDialog('Return to main menu?', 'Unsaved progress since your last save will be lost (autosaves are kept).', 'Leave')) this.menu(); } }, icon('menu')));
    this.el.nav.append(h('button', { tip: 'World map (Esc)', onclick: () => this.closeScreen() }, icon('map')));
    for (const [id, ic, tip] of items) {
      if (!this.me && ['realm', 'economy', 'build', 'research', 'military', 'market', 'espionage', 'dynasty', 'government', 'vassals'].includes(id)) continue;
      const b = h('button', { tip, onclick: () => this.toggleScreen(id) }, icon(ic));
      this.navBtns[id] = b; this.el.nav.append(b);
    }
  }
  buildModes() {
    this.el.modes.innerHTML = '';
    for (const [m, name] of Object.entries(MAP_MODES)) this.el.modes.append(h('button', { class: 'btn small' + (this.map.mode === m ? ' active' : ''), onclick: () => this.setMapMode(m) }, name));
    this.el.legend.innerHTML = this.map.legend();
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
      top.append(h('div', { class: 'realm-badge', onclick: () => this.toggleScreen('realm'), tip: () => `<h4>${k.name}</h4>Ruled by ${s.chars[k.rulerId]?.name || '?'} of ${k.dynasty}.<br>Stability ${Math.round(k.stability)} · Legitimacy ${Math.round(k.legitimacy)} · War exhaustion ${Math.round(k.warExhaustion)}` },
        h('span', { class: 'kchip' }, flagEl(k, 27, 18)), h('span', { class: 'name' }, k.name)));
      const net = k.lastNet || {};
      const res = (r, v, d, tip) => h('div', { class: 'res', tip }, icon(r), h('span', { class: 'v' }, fmtNum(v)), d !== undefined ? h('span', { class: 'd ' + (d >= 0 ? 'good' : 'bad') }, (d >= 0 ? '+' : '') + fmtNum(d)) : null);
      const st = k.stats;
      top.append(res('gold', k.res.gold, net.gold, () => `<h4>Gold</h4>Treasury: ${fmtNum(k.res.gold)}<br>Taxes: +${fmtNum(st.tax)}/day (${TAX_LEVELS[k.taxLevel].name})<br>Markets & trade: +${fmtNum(st.prod.gold - st.tax + (k.tradeIncome || 0) / 30)}/day<br>Army upkeep: −${fmtNum(st.armyUpkeep.gold)}/day<br>${st.treasuryLoss > 0.5 ? `Treasury waste: −${fmtNum(st.treasuryLoss)}/day (hoard above ${fmtNum(st.treasuryCap)})<br>` : `Treasury soft cap: ${fmtNum(st.treasuryCap || 0)} (gold above it slowly leaks away)<br>`}${k.res.gold < 0 ? '<span class="bad">In debt: construction, research and recruitment are suspended; troops desert.</span>' : ''}`));
      top.append(res('food', k.res.food, net.food, () => `<h4>Food</h4>Stored: ${fmtNum(k.res.food)} / ${fmtNum(k.storage)}<br>Produced: +${fmtNum(st.prod.food)}/day<br>Eaten by people: −${fmtNum(st.foodUse)}/day<br>Eaten by troops: −${fmtNum(st.armyUpkeep.food)}/day${k.foodShortageDays ? `<br><span class="bad">Famine for ${k.foodShortageDays} days!</span>` : ''}`));
      for (const r of ['wood', 'stone', 'iron']) top.append(res(r, k.res[r], net[r], `<h4>${r[0].toUpperCase() + r.slice(1)}</h4>Stored: ${fmtNum(k.res[r])} / ${fmtNum(k.storage)}<br>Production: +${fmtNum(st.prod[r])}/day<br>Build Warehouses to store more.`));
      top.append(h('div', { class: 'res', tip: `<h4>Population</h4>${fmtNum(st.pop)} people<br>Employed: ${fmtNum(st.employed)} · Unemployed: ${fmtNum(st.unemployed)}<br>Average happiness: ${Math.round(st.happiness)}` }, icon('pop'), h('span', { class: 'v' }, fmtNum(st.pop))));
      top.append(h('div', { class: 'res', tip: `<h4>Military</h4>Field troops: ${fmtNum(st.soldiers)}<br>Garrisons: ${fmtNum(st.garrison)}<br>Upkeep: ${fmtNum(st.armyUpkeep.gold)} gold, ${fmtNum(st.armyUpkeep.food)} food per day` }, icon('military'), h('span', { class: 'v' }, fmtNum(st.soldiers + st.garrison))));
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
    if (e.code === 'Space') { e.preventDefault(); this.togglePause(); }
    else if (/^Digit[1-4]$/.test(e.code)) this.setSpeed(+e.code.slice(5));
    else if (e.key === 'Escape') { if (this.moveMode) { this.moveMode = false; this.refreshSide(); } else this.closeScreen(); }
    else { const map = { k: 'realm', e: 'economy', b: 'build', r: 'research', m: 'military', d: 'diplomacy', t: 'market', y: 'dynasty', l: 'log', h: 'help' }; const sc = map[e.key.toLowerCase()]; if (sc && (this.me || ['log', 'help'].includes(sc))) this.toggleScreen(sc); }
  }

  // ------------------------------------------------------------- screens
  toggleScreen(id, arg) { if (this.screen === id && arg === undefined) this.closeScreen(); else this.openScreen(id, arg); }
  openScreen(id, arg) {
    this.screen = id; this.screenArg = arg;
    for (const b in this.navBtns) this.navBtns[b].classList.toggle('on', b === id);
    this.renderScreen();
  }
  closeScreen() { this.screen = null; this.screenEl?.remove(); this.screenEl = null; for (const b in this.navBtns) this.navBtns[b].classList.remove('on'); hideTip(); }
  renderScreen() {
    const def = SCREENS[this.screen]; if (!def) return;
    const scrollTop = this.screenEl?.querySelector('.body')?.scrollTop || 0;
    const body = h('div', { class: 'body' }, def.render(this, this.screenArg));
    const el = h('div', { class: 'screen' }, h('header', null, h('h2', null, def.title), def.headerExtra ? def.headerExtra(this) : null, h('button', { class: 'btn close', onclick: () => this.closeScreen() }, '✕ Close')), body);
    if (this.screenEl) this.screenEl.replaceWith(el); else this.el.screenHost.append(el);
    this.screenEl = el; body.scrollTop = scrollTop;
  }
  refreshSide() { if (!this.state) return; const st = this.el.side.scrollTop; this.el.side.innerHTML = ''; this.el.side.append(renderSide(this)); this.el.side.scrollTop = st; }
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
  onMapRightClick(hit) {
    if (this.selectedArmy != null && hit?.province != null) this.orderArmy(hit.province);
    else if (this.selectedFleet != null && hit?.province != null) this.orderFleet(hit.province);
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
      for (const n of fresh.slice(-4)) toast(n.text, n.kind, () => n.data?.pid != null && this.focusProvince(n.data.pid));
      if (this.prefs.pauseOnWar && fresh.some((n) => n.type === 'war' && n.kind === 'major')) { this.setSpeed(0); }
    }
    // 1.1: a battle involving the player -> pause and ask Auto-resolve or Manual
    if (s.pendingBattle && !this.dialogOpen) { this.setSpeed(0); this.showBattlePrompt(); return true; }
    if (s.pendingNaval && !this.dialogOpen) { this.setSpeed(0); this.showNavalPrompt(); return true; }
    if (s.pendingPrisoners && !this.dialogOpen) { this.setSpeed(0); this.showPrisoners(); return true; }
    // pending decisions -> modal (auto-pause)
    if (s.pending.length && !this.dialogOpen && this.prefs.pauseOnEvents) { this.showPending(); return true; }
    // autosave
    if (this.prefs.autosaveMonths > 0 && s.day % (30 * this.prefs.autosaveMonths) === 0) autosave(s).then(() => toast('Autosaved.', 'info')).catch((e) => toast('Autosave failed: ' + e.message, 'warning'));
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
