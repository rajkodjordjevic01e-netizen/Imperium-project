// Audio engine: Web Audio graph, volume buses, voice limits, loops, and the sound library loader.
// UI-only: the simulation never imports this, so headless runs and determinism are unaffected.
// Graph: [ui bus] -> [effects bus] -> master -> compressor -> speakers;  [ambience bus] -> master;  reverb send -> master.
import { SOUNDS } from './sounds.js';
import { SR } from './dsp.js';

export const AUDIO_DEFAULTS = { master: 0.8, sfx: 0.8, amb: 0.6, ui: 0.7, muted: false };
const MAX_VOICES = 32, MIN_GAP = 0.035;
// rendered first so the earliest clicks and notifications have their sounds ready
const PRIORITY = ['ui.click', 'ui.confirm', 'ui.tab', 'ui.open', 'ui.close', 'ui.deny', 'ev.chime', 'ev.alert', 'ev.coins', 'ev.build', 'ev.built', 'ev.research', 'ev.decision', 'amb.wind'];

export class AudioEngine {
  constructor(settings = {}) {
    this.settings = { ...AUDIO_DEFAULTS, ...settings };
    this.ctx = null; this.buffers = new Map(); this.pending = new Map(); this.active = new Map(); this.voices = 0;
    this.loops = new Map(); this.lastPlay = new Map(); this.overrides = {}; this.worker = null; this.queue = [];
    this.suspendedByPage = false;
  }
  get ready() { return !!this.ctx && this.ctx.state === 'running'; }
  /** create the AudioContext; must be called from a user gesture (browsers block audio until the player interacts) */
  unlock() {
    if (typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    if (!this.ctx) {
      try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch { return; }
      const c = this.ctx;
      this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4; this.comp.attack.value = 0.005; this.comp.release.value = 0.25;
      this.master = c.createGain(); this.master.connect(this.comp); this.comp.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.connect(this.master);
      this.ui = c.createGain(); this.ui.connect(this.sfx);
      this.amb = c.createGain(); this.amb.connect(this.master);
      this.ambDuck = c.createGain(); this.ambDuck.connect(this.amb); // fades ambience when the game is paused
      this.reverb = c.createConvolver(); this.reverb.buffer = this.impulse(2.2); this.reverbIn = c.createGain(); this.reverbIn.gain.value = 0.6;
      this.reverbIn.connect(this.reverb); this.reverb.connect(this.master);
      this.applyVolumes();
      this.loadOverrides();
      this.startRendering();
    }
    if (this.ctx.state === 'suspended' && !this.suspendedByPage) this.ctx.resume().catch(() => {});
  }
  impulse(sec) { const c = this.ctx, n = Math.round(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lpS = 0; for (let i = 0; i < n; i++) { lpS = lpS * 0.55 + (Math.random() * 2 - 1) * 0.45; d[i] = lpS * Math.pow(1 - i / n, 3.2) * (i < 200 ? i / 200 : 1); } } return b; }
  /** page hidden / shown (pauses everything) */
  pageVisible(vis) {
    if (!this.ctx) return;
    this.suspendedByPage = !vis;
    if (vis) this.ctx.resume().catch(() => {}); else this.ctx.suspend().catch(() => {});
  }
  // ---------------------------------------------------------------- volumes
  set(key, v) { this.settings[key] = v; this.applyVolumes(); }
  applyVolumes() {
    if (!this.ctx) return; const s = this.settings, t = this.ctx.currentTime, curve = (v) => Math.max(0, Math.min(1, v)) ** 2;
    this.master.gain.setTargetAtTime(s.muted ? 0 : curve(s.master), t, 0.03);
    this.sfx.gain.setTargetAtTime(curve(s.sfx), t, 0.03);
    this.ui.gain.setTargetAtTime(curve(s.ui ?? 0.7), t, 0.03); // interface sounds sit under the effects slider
    this.amb.gain.setTargetAtTime(curve(s.amb), t, 0.03);
  }
  /** 0..1 multiplier on all ambience (pause fades it out) */
  duckAmbience(level, sec = 1.2) { if (this.ctx) this.ambDuck.gain.setTargetAtTime(level, this.ctx.currentTime, sec / 3); }
  // ---------------------------------------------------------------- library
  startRendering() {
    const ids = [...PRIORITY, ...Object.keys(SOUNDS).filter((id) => !PRIORITY.includes(id))];
    this.queue = ids.filter((id) => !SOUNDS[id].alias);
    try {
      this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this.onRendered(e.data);
      this.worker.onerror = () => { this.worker = null; this.renderNextOnMainThread(); };
      this.pumpWorker();
    } catch { this.worker = null; this.renderNextOnMainThread(); }
  }
  pumpWorker() { if (!this.worker) return; const id = this.queue.shift(); if (id) { this.inFlight = id; this.worker.postMessage({ id }); } }
  async renderNextOnMainThread() { // fallback: one sound per idle slice
    const id = this.queue.shift(); if (!id) return;
    const { renderSound } = await import('./sounds.js');
    try { if (!this.overrides[id]) this.store(id, renderSound(id)); } catch (err) { console.warn('sound', id, err); }
    setTimeout(() => this.renderNextOnMainThread(), 30);
  }
  onRendered({ id, vars, error }) {
    if (error) console.warn('sound', id, error); else if (!this.overrides[id]) this.store(id, vars);
    this.pumpWorker();
  }
  store(id, vars) {
    if (!this.ctx) return;
    this.buffers.set(id, vars.map((v) => { const b = this.ctx.createBuffer(1, v.length, SR); b.copyToChannel(v, 0); return b; }));
    const ids = [id]; for (const [aid, d] of Object.entries(SOUNDS)) if (d.alias === id && !this.overrides[aid]) { this.buffers.set(aid, this.buffers.get(id)); ids.push(aid); }
    for (const x of ids) { const w = this.loops.get(x); if (w && !w.src) this.startLoop(x, w); }
  }
  /** optional recordings: assets/audio/manifest.json maps a sound id to one or more files that replace the synthesized version */
  async loadOverrides() {
    try {
      const base = new URL('../../assets/audio/', import.meta.url);
      const res = await fetch(new URL('manifest.json', base)); if (!res.ok) return;
      const man = await res.json();
      for (const [id, files] of Object.entries(man)) {
        if (!SOUNDS[id]) continue;
        const list = Array.isArray(files) ? files : [files]; const bufs = [];
        for (const f of list) { try { const ab = await (await fetch(new URL(f, base))).arrayBuffer(); bufs.push(await this.ctx.decodeAudioData(ab)); } catch (err) { console.warn('audio file', f, err); } }
        if (bufs.length) { this.overrides[id] = true; this.buffers.set(id, bufs); }
      }
    } catch { /* no manifest: synthesized sounds only */ }
  }
  // ---------------------------------------------------------------- playback
  /** play a one-shot. opts: vol (0..1), pan (-1..1), rate, delay (s) */
  play(id, { vol = 1, pan = 0, rate = 1, delay = 0 } = {}) {
    if (!this.ready || this.settings.muted) return null;
    const def = SOUNDS[id]; const bufs = this.buffers.get(id); if (!def || !bufs) return null;
    const now = this.ctx.currentTime;
    if ((this.active.get(id) || 0) >= (def.lim || 4) || this.voices >= MAX_VOICES) return null;
    if (now - (this.lastPlay.get(id) || -1) < MIN_GAP) return null;
    this.lastPlay.set(id, now);
    const c = this.ctx, src = c.createBufferSource(); src.buffer = bufs[Math.floor(Math.random() * bufs.length)];
    src.playbackRate.value = rate * (def.loop ? 1 : 1 + (Math.random() - 0.5) * 0.07);
    const g = c.createGain(); g.gain.value = Math.max(0, vol) * (def.vol ?? 0.5);
    let node = src; node.connect(g); node = g;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); node = p; }
    const bus = def.bus === 'ui' ? this.ui : def.bus === 'amb' ? this.ambDuck : this.sfx;
    node.connect(bus);
    if (def.rev) { const sg = c.createGain(); sg.gain.value = def.rev; node.connect(sg); sg.connect(this.reverbIn); }
    this.active.set(id, (this.active.get(id) || 0) + 1); this.voices++;
    src.onended = () => { this.active.set(id, Math.max(0, (this.active.get(id) || 1) - 1)); this.voices = Math.max(0, this.voices - 1); try { node.disconnect(); g.disconnect(); } catch { /* already gone */ } };
    src.start(now + delay);
    return src;
  }
  /** keep a looping sound at a level (0 stops it after fading). Call as often as you like; it only ramps. */
  loop(id, level, fade = 1.5) {
    let w = this.loops.get(id);
    if (!w) { if (level <= 0.001) return; w = { level: 0, src: null, gain: null }; this.loops.set(id, w); }
    w.level = level;
    if (!this.ready) return;
    if (!w.src) { if (level > 0.001 && this.buffers.get(id)) this.startLoop(id, w); return; }
    const def = SOUNDS[id];
    w.gain.gain.setTargetAtTime(level * (def.vol ?? 0.5), this.ctx.currentTime, fade / 3);
    clearTimeout(w.stopT);
    if (level <= 0.001) w.stopT = setTimeout(() => { if (w.level <= 0.001) this.stopLoop(id); }, fade * 1000 + 600);
  }
  startLoop(id, w) {
    if (!this.ctx || w.level <= 0.001) return;
    const def = SOUNDS[id], bufs = this.buffers.get(id); if (!bufs) return;
    const c = this.ctx, src = c.createBufferSource(); src.buffer = bufs[0]; src.loop = true;
    const g = c.createGain(); g.gain.value = 0; src.connect(g);
    g.connect(def.bus === 'amb' ? this.ambDuck : this.sfx);
    src.start(c.currentTime, Math.random() * bufs[0].duration); // random start so repeats don't line up
    w.src = src; w.gain = g;
    g.gain.setTargetAtTime(w.level * (def.vol ?? 0.5), c.currentTime, 0.5);
  }
  stopLoop(id) { const w = this.loops.get(id); if (!w) return; try { w.src?.stop(); w.src?.disconnect(); w.gain?.disconnect(); } catch { /* stopped */ } this.loops.delete(id); }
  stopLoops(prefix = '') { for (const id of [...this.loops.keys()]) if (id.startsWith(prefix)) this.loop(id, 0, 0.6); }
}
