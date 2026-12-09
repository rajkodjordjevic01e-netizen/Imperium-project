// Game <-> audio glue. Listens to the UI and watches the game state from the outside; it never changes
// the state or uses the simulation's random numbers, so the game plays exactly the same with sound on or off.
// Entry point: installAudio(app) from main.js. Battle views call battleAudio()/navalAudio() (see battle.js).
import { AudioEngine } from './engine.js';
import { loadPrefs, savePrefs } from '../ui/storage.js';
import { seasonOf, SEASON_FX } from '../world/seasons.js';
import { UNITS } from '../data/units.js';

export let audio = null; // the shared engine (null in Node)

/** Which sound a notification gets. Returns [soundId, priority] or null. Pure: tested in Node. */
export function noteSound(n) {
  const t = n.type, k = n.kind;
  if (t === 'war' && (k === 'major' || /declared war|holy war/i.test(n.text || ''))) return ['ev.war', 9];
  if (t === 'victory') return ['ev.victory', 9];
  if (t === 'rebellion' || t === 'private_war') return ['ev.rebellion', 8];
  if (t === 'conquest' || t === 'occupation' || t === 'capital' || t === 'annexation' || t === 'fall') return ['ev.bell', 8];
  if (t === 'peace') return ['ev.peace', 7];
  if (t === 'siege') return ['map.siege', 6];
  if (t === 'battle') return ['map.battle', 6];
  if (t === 'death' || t === 'succession' || t === 'regency' || t === 'assassination') return ['ev.knell', 6];
  if (t === 'marriage' || t === 'royal_marriage' || t === 'title' || t === 'crown' || t === 'festival') return ['ev.wedding', 5];
  if (t === 'treaty' || t === 'vassal' || t === 'federation' || t === 'tribute' || t === 'independence' || t === 'coalition' || t === 'great_power') return ['ev.treaty', 5];
  if (t === 'research') return ['ev.research', 5];
  if (t === 'construction') return k === 'build' ? ['ev.built', 4] : ['ev.alert', 4];
  if (t === 'fleet') return k === 'build' ? ['ev.launch', 4] : ['ev.alert', 4];
  if (t === 'proposal' || t === 'event') return ['ev.decision', 4];
  if (k === 'major') return ['ev.alert', 5];
  if (k === 'warning' || k === 'warn' || k === 'bad') return ['ev.alert', 3];
  if (k === 'world') return ['ev.chime', 1];
  return ['ev.chime', 2];
}

/** Ambience mix for a spot on the map: season, climate, terrain, rain, zoom. Pure: tested in Node. */
export function ambienceMix({ season, climate = 'temperate', water = false, coastal = false, terrain = '', raining = false, zoom = 0, city = 0, paused = false }) {
  const m = { 'amb.wind': 0.5, 'amb.rain': 0, 'amb.birds': 0, 'amb.winter': 0, 'amb.market': 0, 'amb.sea': 0 };
  const cold = climate === 'arctic' || climate === 'cold';
  const snowy = season === 'winter' && (cold || (climate === 'temperate' && raining));
  if (snowy) { m['amb.winter'] = 0.9; m['amb.wind'] = 0.35; }
  else if (raining) { m['amb.rain'] = 0.85; m['amb.wind'] = 0.45; }
  if (!snowy && !raining && !water && climate !== 'arctic') {
    const b = { spring: 1, summer: 0.8, autumn: 0.35, winter: climate === 'hot' || climate === 'warm' ? 0.3 : 0 }[season] || 0;
    m['amb.birds'] = b * (terrain === 'forest' ? 1 : terrain === 'mountains' || terrain === 'desert' ? 0.4 : 0.7);
  }
  if (water) { m['amb.sea'] = 0.9; m['amb.birds'] = 0; m['amb.wind'] = Math.max(m['amb.wind'], 0.55); }
  else if (coastal) m['amb.sea'] = 0.35;
  if (terrain === 'mountains' || terrain === 'hills') m['amb.wind'] = Math.min(1, m['amb.wind'] + 0.25);
  // zoomed in on a town: market murmur grows with zoom and the size of the town
  const near = Math.max(0, Math.min(1, (zoom - 4) / 6));
  m['amb.market'] = !water && city > 0 ? near * Math.min(1, city) * (raining || snowy ? 0.5 : 1) : 0;
  // zoomed out: the world is distant, only wind and weather
  if (zoom < 3) { m['amb.birds'] *= 0.4; m['amb.sea'] *= 0.6; }
  if (paused) for (const k in m) m[k] = 0;
  return m;
}

/** Same-region weather for the ambience only (not the game's weather): rain comes and goes every few days. */
export function ambientRain(day, region, season, climate) {
  const base = 0.16 * (SEASON_FX.rain[season] || 1) * ({ arctic: 0.8, cold: 1, temperate: 1, warm: 0.7, hot: 0.35 }[climate] ?? 1);
  let h = (Math.floor(day / 3) * 374761393 + region * 668265263) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; h = (h ^ (h >>> 16)) >>> 0;
  return (h % 10000) / 10000 < base;
}

export function installAudio(app) {
  if (typeof window === 'undefined' || audio) return audio;
  const prefs = loadPrefs();
  audio = new AudioEngine(prefs.audio || {});
  app.audio = audio;
  const save = () => { const p = loadPrefs(); p.audio = { ...audio.settings }; savePrefs(p); if (app.prefs) app.prefs.audio = p.audio; };
  audio.save = save;
  // browsers only allow sound after the player has interacted with the page
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, true); window.addEventListener('keydown', unlock, true);
  document.addEventListener('visibilitychange', () => audio.pageVisible(!document.hidden));

  // ---- interface clicks
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('button, .btn, select, input[type=checkbox], input[type=radio], .tab, [data-sfx]');
    if (!el || el.disabled || el.classList.contains('disabled')) return;
    const sfx = el.dataset?.sfx; if (sfx === 'none') return;
    if (sfx) return audio.play(sfx);
    if (el.classList.contains('primary') || el.classList.contains('danger')) audio.play('ui.confirm');
    else if (el.closest('.nav, .tabs, .hub-tabs, .mapmodes')) audio.play('ui.tab');
    else audio.play('ui.click');
  }, true);
  // a refused action (greyed-out button clicked) gets a dull knock
  document.addEventListener('pointerdown', (e) => { const el = e.target.closest?.('button[disabled], .btn.disabled, .disabled'); if (el) audio.play('ui.deny'); }, true);
  // dialogs and screens: parchment sounds
  new MutationObserver((list) => {
    for (const m of list) {
      for (const n of m.addedNodes) if (n.nodeType === 1 && (n.classList.contains('modal-back') || n.classList.contains('ctxmenu') || n.classList.contains('ctx-menu'))) audio.play(n.classList.contains('modal-back') ? 'ui.open' : 'ui.tab', { vol: n.classList.contains('modal-back') ? 1 : 0.6 });
      for (const n of m.removedNodes) if (n.nodeType === 1 && n.classList.contains('modal-back')) audio.play('ui.close');
    }
  }).observe(document.body, { childList: true });
  wrap(app, 'openScreen', function (orig, args) { const was = this.screen; const r = orig.apply(this, args); if (!was) audio.play('ui.open', { vol: 0.8 }); else if (was !== this.screen) audio.play('ui.tab'); return r; });
  wrap(app, 'closeScreen', function (orig, args) { const was = this.screen; const r = orig.apply(this, args); if (was) audio.play('ui.close', { vol: 0.8 }); return r; });
  wrap(app, 'buildNav', function (orig, args) { const r = orig.apply(this, args); addMuteButton(app); return r; });

  // ---- watching the game
  const w = new Watcher(app);
  setInterval(() => { try { w.poll(); } catch (err) { console.warn('audio watcher', err); } }, 150);
  return audio;
}

function wrap(obj, name, fn) { const orig = obj[name]; if (typeof orig !== 'function') return; obj[name] = function (...args) { return fn.call(this, orig, args); }; }

function addMuteButton(app) {
  const nav = app.el?.nav; if (!nav || nav.querySelector('.mute-btn')) return;
  const b = document.createElement('button'); b.className = 'nav-btn mute-btn'; b.dataset.sfx = 'none'; b.setAttribute('data-no-i18n', '');
  const show = () => { b.textContent = audio.settings.muted ? '🔇' : '🔊'; b.dataset.tip = audio.settings.muted ? 'Sound is off (click to turn on)' : 'Sound is on (click to mute). Volumes in Options.'; };
  b.onclick = () => { audio.set('muted', !audio.settings.muted); audio.save(); show(); if (!audio.settings.muted) audio.play('ui.click'); };
  show(); nav.append(b);
}

class Watcher {
  constructor(app) { this.app = app; this.state = null; this.lastAmb = 0; this.lastChime = 0; this.lastCoins = 0; this.lastRecruit = 0; }
  reset(s) {
    this.state = s; this.lastNote = s && s.notes.length ? s.notes[s.notes.length - 1].id : 0;
    this.armyPath = new Map(); this.fleetPath = new Map(); this.month = null; this.gold = null; this.recruits = null; this.builds = null;
    this.battle = !!s?.pendingBattle; this.naval = !!s?.pendingNaval;
    if (s) this.scanOwn(s, true);
  }
  poll() {
    const app = this.app, s = app.state, a = audio;
    if (s !== this.state) this.reset(s);
    const now = performance.now();
    if (!s) { a.duckAmbience(1); if (now - this.lastAmb > 500) { this.lastAmb = now; this.setAmbience({ 'amb.wind': 0.45 }); } return; } // main menu: soft wind
    const paused = app.speed === 0 || app.dialogOpen;
    const me = s.playerId != null ? s.kingdoms[s.playerId] : null;
    // notifications since last poll: play the most important one
    if (s.notes.length && s.notes[s.notes.length - 1].id > this.lastNote) {
      let best = null;
      for (let i = s.notes.length - 1; i >= 0 && s.notes[i].id > this.lastNote; i--) { const r = noteSound(s.notes[i]); if (r && (!best || r[1] > best[1])) best = r; }
      this.lastNote = s.notes[s.notes.length - 1].id;
      if (best && !(best[0] === 'map.battle' && now - (this.battleAt || 0) < 8000)) {
        if (best[1] <= 2 && now - this.lastChime < 2500) { /* minor news: no more than one chime every few seconds */ }
        else { a.play(best[0], { vol: best[1] <= 2 ? 0.7 : 1 }); if (best[1] <= 2) this.lastChime = now; }
      }
    }
    // a battle or naval battle waiting for the player's decision
    if (!!s.pendingBattle !== this.battle) { this.battle = !!s.pendingBattle; if (this.battle) { a.play(s.pendingBattle?.siege ? 'map.siege' : 'map.battle'); this.battleAt = now; } }
    if (!!s.pendingNaval !== this.naval) { this.naval = !!s.pendingNaval; if (this.naval) { a.play('map.battle'); this.battleAt = now; } }
    if (me) this.scanOwn(s, false, me, now);
    if (now - this.lastAmb > 400) { this.lastAmb = now; this.ambience(s, paused); }
  }
  /** the player's own armies, fleets, recruits, construction and treasury */
  scanOwn(s, quiet, me = s.playerId != null ? s.kingdoms[s.playerId] : null, now = 0) {
    if (!me) return;
    const a = audio;
    let marched = null, sailed = false;
    for (const id in s.armies) {
      const ar = s.armies[id]; if (ar.owner !== me.id) continue;
      const dest = ar.path?.length ? ar.path[ar.path.length - 1] : -1, prev = this.armyPath.get(ar.id);
      if (!quiet && dest >= 0 && prev !== dest && ar.embarked == null) { let cav = 0, tot = 0; for (const t in ar.units) { const n = ar.units[t] || 0; tot += n; if (UNITS[t]?.cls === 'cavalry') cav += n; } marched = tot && cav / tot > 0.5 ? 'map.ride' : 'map.march'; }
      this.armyPath.set(ar.id, dest);
    }
    for (const id in s.fleets || {}) {
      const f = s.fleets[id]; if (f.owner !== me.id) continue;
      const dest = f.path?.length ? f.path[f.path.length - 1] : -1, prev = this.fleetPath.get(f.id);
      if (!quiet && dest >= 0 && prev !== dest) sailed = true;
      this.fleetPath.set(f.id, dest);
    }
    if (marched) a.play(marched); if (sailed) a.play('map.sail');
    // recruitment finished / construction started, from the queues of the player's provinces
    let rq = 0, bq = 0;
    for (const pid of me.provinces) { const p = s.provinces[pid]; rq += p.recruitQueue?.length || 0; bq += p.queue?.length || 0; }
    if (!quiet && this.recruits != null && rq < this.recruits && now - this.lastRecruit > 3000) { a.play('ev.recruit', { vol: 0.8 }); this.lastRecruit = now; }
    if (!quiet && this.builds != null && bq > this.builds) a.play('ev.build');
    this.recruits = rq; this.builds = bq;
    // monthly income: a purse of coins, at most every 15 seconds so fast speeds don't jingle constantly
    const month = Math.floor(s.day / 30), gold = me.res?.gold ?? 0;
    if (this.month != null && month !== this.month && gold > (this.gold ?? gold) && now - this.lastCoins > 15000 && !quiet) { a.play('ev.coins', { vol: 0.8 }); this.lastCoins = now; }
    if (month !== this.month) { this.month = month; this.gold = gold; }
  }
  /** ambience follows what the camera looks at: the province at the centre of the map view */
  ambience(s, paused) {
    const map = this.app.map; let spot = { season: seasonOf(s.day), zoom: 0 };
    if (map?.view && map.cv) {
      const v = map.view, dpr = map.dpr || 1, cw = map.cv.width / dpr, ch = map.cv.height / dpr;
      const x = Math.floor(cw / 2 / v.s + v.x), y = Math.floor(ch / 2 / v.s + v.y), M = s.map;
      if (x >= 0 && y >= 0 && x < M.w && y < M.h) {
        const i = y * M.w + x, water = M.terr[i] <= 1, pid = M.owner[i], p = pid >= 0 ? s.provinces[pid] : null;
        const near = p || nearestProvince(s, x, y);
        const climate = near?.climate || 'temperate', region = Math.floor(x / 40) * 997 + Math.floor(y / 40);
        spot = { season: spot.season, climate, water, coastal: !!p?.coastal, terrain: p?.terrain || '', raining: ambientRain(s.day, region, spot.season, climate), zoom: v.s, city: p && p.owner != null ? Math.min(1, (p.pop || 0) / 20000 + 0.25) : 0 };
      }
    }
    this.setAmbience(ambienceMix({ ...spot, paused: false }));
    audio.duckAmbience(paused ? 0 : 1); // sound pauses with the game
  }
  setAmbience(mix) { for (const id of ['amb.wind', 'amb.rain', 'amb.birds', 'amb.winter', 'amb.market', 'amb.sea']) audio.loop(id, mix[id] || 0, 3); }
}
function nearestProvince(s, x, y) { let best = null, bd = Infinity; for (const p of s.provinces) { const d = (p.cx - x) ** 2 + (p.cy - y) ** 2; if (d < bd) { bd = d; best = p; } } return best; }
