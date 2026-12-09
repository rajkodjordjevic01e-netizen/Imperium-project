// IMPERIUM sound library: every sound is synthesized in code from the recipes below, so nothing is
// downloaded and there are no licences to track. A recording can replace any id later through
// assets/audio/manifest.json (see engine.js). No music and no voice lines, by design.
// Each recipe takes a seeded generator and returns a mono Float32Array at SR. Same seed = same sound.
import {
  SR, len, rng, hashStr, white, pink, brown, osc, additive, modal, filt, lp, hp, bp, shape, ad, ahr, gain, mixAt,
  normalize, drive, fadeEdges, room, loopify, wander,
} from './dsp.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI note -> Hz

// ------------------------------------------------------------------ building blocks
function burst(r, sec, lo, hi, attack = 0.001, decay = sec) { return shape(filt(filt(white(len(sec), r), 'hp', lo), 'lp', hi), ad(attack, decay)); }
function thud(r, f0 = 80, sec = 0.35, drop = 0.5) { // membrane / body hit: falling sine + low noise
  const n = len(sec); const s = shape(osc(n, (t) => f0 * (1 - drop * Math.min(1, t / sec))), ad(0.002, sec * 0.7));
  return mixAt(s, burst(r, Math.min(0.12, sec), 40, 700, 0.001, 0.06), 0, 0.6);
}
/** metal clang (sword on sword / armour). bright = 0..1 */
function clang(r, f0 = 1200, sec = 0.45, bright = 1) {
  const ratios = [1, 1.593, 2.135, 2.653, 3.506, 4.17, 5.24, 6.7];
  const modes = ratios.map((k, i) => ({ f: f0 * k * r.range(0.985, 1.015), a: (i === 0 ? 0.6 : 1 / (1 + i * 0.6)) * (i > 3 ? bright : 1) * r.range(0.6, 1), d: sec * r.range(0.35, 1) / (1 + i * 0.25), p: r.next() * 6.28 }));
  const s = modal(len(sec), modes, 0.0006);
  mixAt(s, burst(r, 0.012, 2500, 12000, 0.0003, 0.006), 0, 0.9); // contact tick
  mixAt(s, burst(r, 0.07, 3000, 9000, 0.002, 0.05), r.range(0, 0.01), 0.25 * bright); // scrape
  return s;
}
function woodKnock(r, f0 = 300, sec = 0.16) {
  const s = modal(len(sec), [{ f: f0, a: 1, d: sec * 0.6 }, { f: f0 * 2.31, a: 0.5, d: sec * 0.35 }, { f: f0 * 3.89, a: 0.3, d: sec * 0.2 }, { f: f0 * 5.2, a: 0.15, d: sec * 0.12 }], 0.0005);
  return mixAt(s, burst(r, 0.03, 400, 4000, 0.0005, 0.015), 0, 0.5);
}
function bellModes(f, a = 1, d = 4) { // church-bell partials: hum, prime, tierce (minor third), quint, nominal, upper
  return [[0.5, 0.5, 1.2], [1, 0.9, 1], [1.19, 0.55, 0.8], [1.5, 0.35, 0.6], [2, 0.6, 0.55], [2.51, 0.25, 0.35], [2.99, 0.2, 0.3], [4.08, 0.12, 0.2]].map(([k, aa, dd]) => ({ f: f * k, a: a * aa, d: d * dd }));
}
function glock(f, a = 1, d = 1) { return [{ f, a, d }, { f: f * 2.76, a: a * 0.35, d: d * 0.45 }, { f: f * 5.4, a: a * 0.12, d: d * 0.2 }, { f: f * 8.93, a: a * 0.05, d: d * 0.1 }]; }
/** brass horn note with swell and slight vibrato. pitch may be a function */
function horn(r, f, sec, { bright = 0.6, vib = 0.004, attack = 0.12, release = 0.25 } = {}) {
  const parts = [[1, 1], [2, 0.75 * bright + 0.2], [3, 0.55 * bright], [4, 0.35 * bright], [5, 0.22 * bright], [6, 0.13 * bright], [7, 0.07 * bright], [8, 0.04 * bright]];
  const vr = r.range(4.5, 5.5), fn = typeof f === 'function' ? f : () => f;
  const s = additive(len(sec), (t) => fn(t) * (1 + vib * Math.sin(2 * Math.PI * vr * t) * Math.min(1, t / 0.3)), parts);
  shape(s, (t) => (t < attack ? (t / attack) ** 1.5 : 1) * (t > sec - release ? Math.max(0, (sec - t) / release) : 1));
  mixAt(s, shape(bp(white(len(sec), r), fn(0) * 3, 2), ahr(0.04, sec - 0.3, 0.2)), 0, 0.03); // breath
  return lp(s, 3200);
}
function drumHit(r, f0 = 95, sec = 0.6) { return mixAt(thud(r, f0, sec, 0.45), burst(r, 0.05, 200, 2500, 0.001, 0.03), 0, 0.3); }
function snare(r, sec = 0.12) { const s = burst(r, sec, 900, 6000, 0.001, sec * 0.7); return mixAt(s, shape(osc(len(sec), 190), ad(0.001, 0.05)), 0, 0.4); }
function whoosh(r, sec, f0, f1, q = 4) { return shape(bp(white(len(sec), r), (t) => f0 + (f1 - f0) * (t / sec), q), (t) => Math.sin(Math.PI * Math.min(1, t / sec)) ** 2); }
function coin(r) { const f = r.range(3600, 5600); return modal(len(0.35), [1, 2.32, 4.25, 6.63].map((k, i) => ({ f: f * k * r.range(0.99, 1.01) / (i ? 1.3 : 1), a: 1 / (1 + i), d: r.range(0.12, 0.3) / (1 + i * 0.4) })), 0.0003); }
function step(r, crunch = 1) { const s = burst(r, 0.07, 80, 900, 0.004, 0.05); return mixAt(s, burst(r, 0.05, 1500, 6000, 0.002, 0.03), 0.005, 0.35 * crunch); }
function clop(r) { const s = woodKnock(r, r.range(220, 320), 0.09); return mixAt(s, burst(r, 0.06, 60, 600, 0.002, 0.04), 0, 0.7); }
function debris(r, sec, count, lo = 400, hi = 3000) { const s = new Float32Array(len(sec)); for (let i = 0; i < count; i++) { const t = sec * Math.pow(r.next(), 1.6); mixAt(s, woodKnock(r, r.range(lo, hi) / 3, r.range(0.03, 0.08)), t, r.range(0.1, 0.5) * (1 - t / sec)); } return s; }
const VOWELS = [[800, 1200, 2500], [450, 1900, 2550], [300, 2300, 3000], [500, 850, 2500], [350, 700, 2450], [650, 1100, 2400]];
/** a crowd of indistinct voices (murmur or battle roar). No words: formant-filtered buzz with syllable rhythm. */
function voices(r, sec, count, { f0 = [110, 230], syll = [3.5, 6], loud = 0.5, phrase = 0.6, cutoff = 1800 } = {}) {
  const out = new Float32Array(len(sec));
  for (let v = 0; v < count; v++) {
    const base = r.range(f0[0], f0[1]), wob = wander(r, 3, sec + 1), sr = r.range(syll[0], syll[1]);
    const segs = []; let t = r.range(-0.5, 0.5); // syllables: [start, dur, vowel]
    while (t < sec) { if (r.chance(phrase)) { const n = 2 + Math.floor(r.next() * 6); for (let i = 0; i < n && t < sec; i++) { const d = r.range(0.6, 1.4) / sr; segs.push([t, d, r.pick(VOWELS), r.range(0.6, 1)]); t += d; } } t += r.range(0.2, 1.2); }
    const n = out.length, seg = new Int32Array(n).fill(-1); // per-sample syllable index
    segs.forEach((sg, k) => { const a0 = Math.max(0, Math.round(sg[0] * SR)), a1 = Math.min(n, Math.round((sg[0] + sg[1]) * SR)); for (let i = a0; i < a1; i++) seg[i] = k; });
    const src = osc(n, (tt) => base * (0.92 + 0.16 * wob(tt)) * (1 + loud * 0.25 * Math.sin(tt * 2)), 'saw', r.next());
    const f = (k) => (tt) => { const j = seg[Math.min(n - 1, Math.round(tt * SR))]; return j >= 0 ? segs[j][2][k] * (base / 160) ** 0.15 : VOWELS[0][k]; };
    const a = filt(src.slice(), 'bp', f(0), 5), b2 = filt(src.slice(), 'bp', f(1), 7), c = filt(src, 'bp', f(2), 9);
    const g = r.range(0.4, 1) * (v < count * 0.3 ? 1 : 0.6); // nearer and farther voices
    for (let i = 0; i < n; i++) {
      const j = seg[i]; if (j < 0) continue; const sg = segs[j];
      const u = Math.min(1, Math.max(0, (i / SR - sg[0]) / sg[1])), env = Math.sin(Math.PI * u) ** 0.8 * sg[3];
      out[i] += (a[i] + b2[i] * 0.6 + c[i] * 0.25) * env * g;
    }
  }
  return lp(out, cutoff);
}
function bird(r, kind) { // one short phrase
  if (kind === 0) { // descending chirps
    const n = 3 + Math.floor(r.next() * 5), f = r.range(3500, 6000), s = new Float32Array(len(0.13 * n + 0.1));
    for (let i = 0; i < n; i++) { const d = r.range(0.04, 0.08); mixAt(s, shape(osc(len(d), (t) => f * (1 - 0.45 * t / d) * (1 - i * 0.03)), (t) => Math.sin(Math.PI * t / d)), i * r.range(0.1, 0.14), r.range(0.6, 1)); }
    return s;
  }
  if (kind === 1) { // trill
    const d = r.range(0.5, 1.1), f = r.range(3800, 5200), rate = r.range(22, 34);
    return shape(osc(len(d), (t) => f * (1 + 0.06 * Math.sin(2 * Math.PI * rate * t))), (t) => (0.5 + 0.5 * Math.sin(2 * Math.PI * rate * t)) ** 2 * Math.sin(Math.PI * t / d));
  }
  // two-note whistle "tee-oo"
  const f1 = r.range(2600, 3600), f2 = f1 * r.range(0.7, 0.85), s = new Float32Array(len(0.6));
  mixAt(s, shape(osc(len(0.18), (t) => f1 * (1 + 0.04 * t / 0.18)), (t) => Math.sin(Math.PI * t / 0.18)), 0);
  mixAt(s, shape(osc(len(0.26), (t) => f2 * (1 - 0.05 * t / 0.26)), (t) => Math.sin(Math.PI * t / 0.26)), 0.24);
  return s;
}
function pinkWash(r, sec, lo, hi) { return filt(filt(pink(len(sec), r), 'hp', lo), 'lp', hi); }

// ------------------------------------------------------------------ the library
// meta: v = variants rendered, bus = ui | sfx | amb, vol = base volume, rev = reverb send, loop = loops, lim = max concurrent
export const SOUNDS = {
  // --- interface (short, quiet)
  'ui.click': { v: 4, bus: 'ui', vol: 0.5, lim: 3, make: (r) => normalize(fadeEdges(mixAt(woodKnock(r, r.range(900, 1150), 0.05), burst(r, 0.015, 2000, 9000, 0.0005, 0.008), 0, 0.4)), 0.8) },
  'ui.confirm': { v: 3, bus: 'ui', vol: 0.55, lim: 2, make: (r) => normalize(fadeEdges(mixAt(woodKnock(r, r.range(420, 480), 0.12), woodKnock(r, r.range(840, 960), 0.06), 0.045, 0.45)), 0.85) },
  'ui.tab': { v: 3, bus: 'ui', vol: 0.4, lim: 2, make: (r) => normalize(fadeEdges(mixAt(burst(r, 0.04, 1500, 6000, 0.001, 0.02), modal(len(0.05), [{ f: r.range(2200, 2600), a: 0.4, d: 0.03 }]), 0, 1)), 0.7) },
  'ui.open': { v: 3, bus: 'ui', vol: 0.45, lim: 1, make: (r) => normalize(fadeEdges(mixAt(shape(bp(pink(len(0.32), r), (t) => 700 + 3200 * t / 0.32, 1.2), ahr(0.06, 0.1, 0.16)), debris(r, 0.3, 6, 3000, 9000), 0.02, 0.15)), 0.75) },
  'ui.close': { v: 3, bus: 'ui', vol: 0.4, lim: 1, make: (r) => normalize(fadeEdges(shape(bp(pink(len(0.24), r), (t) => 3200 - 2400 * t / 0.24, 1.2), ahr(0.03, 0.08, 0.13))), 0.7) },
  'ui.deny': { v: 2, bus: 'ui', vol: 0.5, lim: 1, make: (r) => { const s = new Float32Array(len(0.3)); mixAt(s, thud(r, 160, 0.12, 0.2)); mixAt(s, thud(r, 130, 0.14, 0.2), 0.1); return normalize(fadeEdges(s), 0.8); } },
  // --- events and notifications
  'ev.chime': { v: 2, bus: 'sfx', vol: 0.42, rev: 0.35, lim: 1, make: (r) => { const s = new Float32Array(len(1.6)); mixAt(s, modal(s.length, glock(NOTE(76), 1, 1.2)), 0); mixAt(s, modal(len(1.4), glock(NOTE(r.pick([81, 83])), 0.8, 1.2)), 0.14); return normalize(fadeEdges(s), 0.7); } },
  'ev.alert': { v: 2, bus: 'sfx', vol: 0.5, rev: 0.3, lim: 1, make: (r) => { const s = new Float32Array(len(1.6)); for (const [t, n] of [[0, 69], [0.16, 65], [0.42, 69], [0.58, 65]]) mixAt(s, modal(len(1), glock(NOTE(n), 0.9, 0.9)), t, t > 0.3 ? 0.6 : 1); return normalize(fadeEdges(s), 0.75); } },
  'ev.war': { v: 2, bus: 'sfx', vol: 0.8, rev: 0.4, lim: 1, make: (r) => {
    const s = new Float32Array(len(3)); for (const t of [0, 0.42, 0.84, 1.05]) mixAt(s, drumHit(r, r.range(70, 85), 0.7), t, t === 1.05 ? 0.7 : 1);
    mixAt(s, horn(r, (t) => (t < 0.9 ? NOTE(50) : NOTE(57)), 2.1, { bright: 0.8 }), 0.3, 0.55); return normalize(fadeEdges(s, 0.002, 0.3), 0.9); } },
  'ev.rebellion': { v: 2, bus: 'sfx', vol: 0.7, rev: 0.3, lim: 1, make: (r) => {
    const s = new Float32Array(len(2.6)); mixAt(s, gain(voices(r, 2.4, 14, { f0: [150, 300], syll: [5, 8], loud: 1, phrase: 0.9, cutoff: 2600 }), 0.9), 0.1);
    for (let i = 0; i < 10; i++) mixAt(s, modal(len(0.6), bellModes(NOTE(72), 0.25, 0.5)), i * 0.22); // alarm bell
    for (const t of [0, 0.3, 0.6, 0.9, 1.2]) mixAt(s, drumHit(r, 90, 0.4), t, 0.6); return normalize(fadeEdges(s, 0.002, 0.4), 0.9); } },
  'ev.treaty': { v: 2, bus: 'sfx', vol: 0.65, rev: 0.25, lim: 1, make: (r) => { const s = new Float32Array(len(0.8)); mixAt(s, thud(r, 95, 0.25, 0.4)); mixAt(s, woodKnock(r, 180, 0.12), 0, 0.6); mixAt(s, shape(bp(pink(len(0.3), r), 2500, 1), ahr(0.05, 0.1, 0.15)), 0.3, 0.25); return normalize(fadeEdges(s), 0.85); } },
  'ev.peace': { v: 1, bus: 'sfx', vol: 0.55, rev: 0.5, lim: 1, make: (r) => { const s = new Float32Array(len(4)); mixAt(s, modal(s.length, bellModes(NOTE(64), 1, 3.5))); mixAt(s, modal(len(2.4), glock(NOTE(79), 0.25, 1.5)), 0.5); return normalize(fadeEdges(s, 0.001, 0.5), 0.8); } },
  'ev.build': { v: 3, bus: 'sfx', vol: 0.5, rev: 0.2, lim: 1, make: (r) => { const s = new Float32Array(len(0.9)); let t = 0; for (let i = 0; i < 3; i++) { mixAt(s, woodKnock(r, r.range(260, 330), 0.14), t); mixAt(s, clang(r, r.range(1800, 2300), 0.12, 0.3), t, 0.25); t += r.range(0.2, 0.27); } return normalize(fadeEdges(s), 0.85); } },
  'ev.built': { v: 2, bus: 'sfx', vol: 0.55, rev: 0.35, lim: 1, make: (r) => { const s = new Float32Array(len(1.8)); mixAt(s, woodKnock(r, 300, 0.14)); mixAt(s, woodKnock(r, 290, 0.14), 0.22); for (const [i, n] of [72, 76, 79].entries()) mixAt(s, modal(len(1.2), glock(NOTE(n), 0.6, 1)), 0.45 + i * 0.09); return normalize(fadeEdges(s), 0.8); } },
  'ev.research': { v: 2, bus: 'sfx', vol: 0.5, rev: 0.45, lim: 1, make: (r) => { const s = new Float32Array(len(2.2)); const sc = r.chance(0.5) ? [74, 79, 81, 86] : [72, 76, 79, 84]; sc.forEach((n, i) => mixAt(s, modal(len(1.5), glock(NOTE(n), 0.7 + i * 0.1, 1.3)), i * 0.11)); mixAt(s, shape(bp(pink(len(0.4), r), 3500, 1.5), ahr(0.05, 0.15, 0.2)), 0, 0.08); return normalize(fadeEdges(s, 0.001, 0.3), 0.75); } },
  'ev.coins': { v: 4, bus: 'sfx', vol: 0.45, rev: 0.15, lim: 1, make: (r) => { const s = new Float32Array(len(0.7)); mixAt(s, burst(r, 0.06, 100, 900, 0.003, 0.04), 0, 0.5); const n = 5 + Math.floor(r.next() * 5); for (let i = 0; i < n; i++) mixAt(s, coin(r), r.range(0.01, 0.32), r.range(0.3, 0.8)); return normalize(fadeEdges(s), 0.7); } },
  'ev.recruit': { v: 2, bus: 'sfx', vol: 0.55, rev: 0.25, lim: 1, make: (r) => { const s = new Float32Array(len(1.3)); for (let i = 0; i < 14; i++) mixAt(s, snare(r, 0.08), i * 0.045, 0.25 + 0.6 * i / 14); mixAt(s, drumHit(r, 90, 0.5), 0.66); for (let i = 0; i < 9; i++) mixAt(s, clang(r, r.range(2500, 4000), 0.12, 0.6), 0.7 + r.range(0, 0.35), 0.12); return normalize(fadeEdges(s, 0.002, 0.2), 0.85); } },
  'ev.bell': { v: 1, bus: 'sfx', vol: 0.7, rev: 0.5, lim: 1, make: (r) => { const s = new Float32Array(len(6)); for (const t of [0, 1.7, 3.4]) mixAt(s, modal(len(2.6), bellModes(NOTE(55), 1, 3)), t, 1); return normalize(fadeEdges(s, 0.001, 0.8), 0.85); } },
  'ev.knell': { v: 1, bus: 'sfx', vol: 0.55, rev: 0.5, lim: 1, make: (r) => normalize(fadeEdges(modal(len(4), bellModes(NOTE(50), 1, 4)), 0.001, 0.6), 0.8) },
  'ev.wedding': { v: 1, bus: 'sfx', vol: 0.5, rev: 0.5, lim: 1, make: (r) => { const s = new Float32Array(len(3)); [79, 77, 76, 74, 72, 71, 69, 67].forEach((n, i) => mixAt(s, modal(len(1.6), bellModes(NOTE(n), 0.6, 1.4)), i * 0.2)); return normalize(fadeEdges(s, 0.001, 0.5), 0.8); } },
  'ev.victory': { v: 1, bus: 'sfx', vol: 0.7, rev: 0.45, lim: 1, make: (r) => { const s = new Float32Array(len(3)); [[0, 67, 0.3], [0.3, 72, 0.3], [0.6, 76, 0.3], [0.9, 79, 1.6]].forEach(([t, n, d]) => mixAt(s, horn(r, NOTE(n - 12), d + 0.1, { attack: 0.04, release: 0.12, bright: 0.9 }), t)); for (const t of [0, 0.3, 0.6, 0.9]) mixAt(s, drumHit(r, 85, 0.5), t, 0.5); return normalize(fadeEdges(s, 0.002, 0.4), 0.85); } },
  'ev.defeat': { v: 1, bus: 'sfx', vol: 0.6, rev: 0.5, lim: 1, make: (r) => { const s = new Float32Array(len(3.2)); [[0, 55, 0.7], [0.7, 53, 0.7], [1.4, 50, 1.6]].forEach(([t, n, d]) => mixAt(s, horn(r, NOTE(n - 12), d + 0.15, { bright: 0.5 }), t)); mixAt(s, drumHit(r, 70, 0.9), 1.4, 0.7); return normalize(fadeEdges(s, 0.002, 0.5), 0.85); } },
  'ev.decision': { v: 2, bus: 'sfx', vol: 0.45, rev: 0.25, lim: 1, make: (r) => { const s = new Float32Array(len(0.9)); mixAt(s, shape(bp(pink(len(0.35), r), (t) => 900 + 2500 * t / 0.35, 1), ahr(0.05, 0.12, 0.18)), 0, 0.6); mixAt(s, modal(len(0.8), glock(NOTE(72), 0.5, 0.8)), 0.2); return normalize(fadeEdges(s), 0.7); } },
  'ev.launch': { v: 2, bus: 'sfx', vol: 0.55, rev: 0.25, lim: 1, make: (r) => { const s = new Float32Array(len(1.8)); mixAt(s, shape(lp(brown(len(1.6), r), (t) => 2500 - 1800 * t / 1.6), ahr(0.02, 0.2, 1.2)), 0, 1.2); mixAt(s, creak(r, 0.9), 0.3, 0.5); return normalize(fadeEdges(s, 0.002, 0.3), 0.8); } },
  // --- world map
  'map.march': { v: 3, bus: 'sfx', vol: 0.45, lim: 1, make: (r) => { const s = new Float32Array(len(2.4)); for (let m = 0; m < 36; m++) { let t = r.range(0, 0.55); const per = r.range(0.5, 0.6), g = r.range(0.15, 0.5); while (t < 2.3) { mixAt(s, step(r, 1), t, g); t += per * r.range(0.95, 1.05); } } for (let i = 0; i < 8; i++) mixAt(s, clang(r, r.range(2500, 4200), 0.1, 0.5), r.range(0.1, 2.1), 0.05); mixAt(s, lp(brown(s.length, r), 120), 0, 0.5); return normalize(fadeEdges(shape(s, ahr(0.5, 1.2, 0.7)), 0.01, 0.1), 0.8); } },
  'map.ride': { v: 3, bus: 'sfx', vol: 0.45, lim: 1, make: (r) => hoofMass(r, 2.4, 10, true) },
  'map.sail': { v: 2, bus: 'sfx', vol: 0.5, lim: 1, make: (r) => { const s = new Float32Array(len(2.6)); mixAt(s, shape(lp(brown(s.length, r), (t) => 500 + 700 * Math.sin(t * 2.4) ** 2), (t) => 0.6 + 0.4 * Math.sin(t * 2.4) ** 2), 0, 1.4); mixAt(s, creak(r, 1.2), 0.2, 0.5); mixAt(s, shape(lp(white(len(0.9), r), 2200), (t) => (0.5 + 0.5 * Math.sin(2 * Math.PI * 11 * t)) * Math.sin(Math.PI * t / 0.9)), 1.2, 0.2); return normalize(fadeEdges(shape(s, ahr(0.3, 1.6, 0.7)), 0.01, 0.1), 0.8); } },
  'map.battle': { v: 2, bus: 'sfx', vol: 0.7, rev: 0.35, lim: 1, make: (r) => { const s = new Float32Array(len(3.2)); mixAt(s, horn(r, (t) => (t < 0.5 ? NOTE(50) : NOTE(57)), 1.4, { bright: 0.9 }), 0, 0.6); mixAt(s, gain(voices(r, 2, 16, { f0: [130, 260], syll: [4, 7], loud: 1, phrase: 0.95, cutoff: 2200 }), 0.6), 1.0); for (let i = 0; i < 14; i++) mixAt(s, clang(r, r.range(900, 1600), 0.35), 1.2 + r.range(0, 1.8), r.range(0.1, 0.35)); return normalize(fadeEdges(s, 0.002, 0.4), 0.9); } },
  'map.siege': { v: 2, bus: 'sfx', vol: 0.65, rev: 0.3, lim: 1, make: (r) => { const s = new Float32Array(len(3)); for (const t of [0, 0.9, 1.8]) { mixAt(s, thud(r, 55, 0.7, 0.4), t); mixAt(s, woodKnock(r, 150, 0.25), t, 0.7); } mixAt(s, debris(r, 1.1, 40, 300, 2400), 1.85, 0.6); return normalize(fadeEdges(s, 0.002, 0.3), 0.9); } },
  // --- tactical and naval battles
  'b.clash': { v: 8, bus: 'sfx', vol: 0.5, lim: 6, make: (r) => normalize(fadeEdges(clang(r, r.range(850, 1500), r.range(0.3, 0.55), r.range(0.6, 1))), 0.9) },
  'b.shield': { v: 4, bus: 'sfx', vol: 0.45, lim: 4, make: (r) => normalize(fadeEdges(mixAt(woodKnock(r, r.range(160, 220), 0.18), thud(r, 85, 0.15, 0.3), 0, 0.6)), 0.9) },
  'b.arrows': { v: 4, bus: 'sfx', vol: 0.55, lim: 3, make: (r) => { const s = new Float32Array(len(1.5)); for (let i = 0; i < 6; i++) mixAt(s, shape(bp(osc(len(0.12), r.range(95, 130), 'saw'), 500, 3), ad(0.002, 0.08)), r.range(0, 0.12), 0.25); for (let i = 0; i < 18; i++) { const d = r.range(0.25, 0.45); const f = r.range(1600, 3200); mixAt(s, whoosh(r, d, f, f * 0.6, 5), r.range(0.15, 0.75), r.range(0.3, 0.8)); } for (let i = 0; i < 10; i++) mixAt(s, woodKnock(r, r.range(150, 260), 0.05), r.range(0.9, 1.35), r.range(0.05, 0.15)); return normalize(fadeEdges(s, 0.002, 0.15), 0.85); } },
  'b.bolt': { v: 3, bus: 'sfx', vol: 0.5, lim: 3, make: (r) => { const s = new Float32Array(len(0.9)); mixAt(s, modal(len(0.15), [{ f: 1900, a: 1, d: 0.05 }, { f: 3100, a: 0.5, d: 0.03 }])); mixAt(s, shape(osc(len(0.2), (t) => 110 * (1 - t)), ad(0.001, 0.12)), 0, 0.6); for (let i = 0; i < 6; i++) mixAt(s, whoosh(r, 0.2, 2600, 1600, 6), r.range(0.05, 0.25), 0.5); return normalize(fadeEdges(s), 0.85); } },
  'b.gun': { v: 4, bus: 'sfx', vol: 0.6, rev: 0.3, lim: 3, make: (r) => { const s = new Float32Array(len(1)); mixAt(s, burst(r, 0.006, 200, 12000, 0.0002, 0.003), 0, 1.4); mixAt(s, burst(r, 0.18, 150, 3000, 0.001, 0.12), 0, 0.9); mixAt(s, thud(r, 75, 0.3, 0.5), 0, 0.8); mixAt(s, shape(lp(white(len(0.9), r), 900), ad(0.01, 0.7)), 0.02, 0.25); return normalize(fadeEdges(drive(s, 2.5), 0.0005, 0.2), 0.9); } },
  'b.cannon': { v: 3, bus: 'sfx', vol: 0.8, rev: 0.4, lim: 2, make: (r) => { const s = new Float32Array(len(2.6)); mixAt(s, burst(r, 0.01, 100, 9000, 0.0002, 0.006), 0, 1.5); mixAt(s, thud(r, 62, 0.9, 0.55), 0, 1.4); mixAt(s, shape(lp(white(len(1.4), r), 700), ad(0.003, 1.0)), 0, 1); mixAt(s, shape(lp(brown(len(2.5), r), 260), ad(0.05, 2.0)), 0.05, 1.3); return normalize(fadeEdges(drive(s, 3), 0.0005, 0.4), 0.95); } },
  'b.catapult': { v: 3, bus: 'sfx', vol: 0.55, rev: 0.3, lim: 2, make: (r) => { const s = new Float32Array(len(1.8)); mixAt(s, woodKnock(r, 140, 0.3)); mixAt(s, creak(r, 0.25), 0, 0.5); mixAt(s, whoosh(r, 0.7, 500, 260, 2), 0.1, 0.5); mixAt(s, thud(r, 60, 0.5), 1.0, 0.8); mixAt(s, debris(r, 0.6, 12, 300, 1800), 1.02, 0.4); return normalize(fadeEdges(s, 0.002, 0.2), 0.9); } },
  'b.impact': { v: 3, bus: 'sfx', vol: 0.75, rev: 0.25, lim: 2, make: (r) => { const s = new Float32Array(len(1.2)); mixAt(s, thud(r, 70, 0.6, 0.5), 0, 1.2); mixAt(s, burst(r, 0.4, 150, 3000, 0.002, 0.3), 0, 0.8); for (let i = 0; i < 5; i++) mixAt(s, clang(r, r.range(800, 1500), 0.4), r.range(0, 0.15), 0.5); for (let i = 0; i < 4; i++) mixAt(s, woodKnock(r, r.range(150, 220), 0.15), r.range(0, 0.12), 0.6); return normalize(fadeEdges(drive(s, 1.5), 0.0005, 0.2), 0.95); } },
  'b.rout': { v: 2, bus: 'sfx', vol: 0.45, rev: 0.5, lim: 1, make: (r) => normalize(fadeEdges(horn(r, (t) => NOTE(57) * Math.pow(2, -5 / 12 * Math.min(1, t / 1.2)), 1.5, { bright: 0.5 }), 0.002, 0.3), 0.8) },
  'b.fallen': { v: 1, bus: 'sfx', vol: 0.6, rev: 0.5, lim: 1, make: (r) => { const s = new Float32Array(len(2.8)); mixAt(s, horn(r, NOTE(45), 2.4, { bright: 0.4 })); mixAt(s, drumHit(r, 65, 1), 0, 0.8); return normalize(fadeEdges(s, 0.002, 0.4), 0.85); } },
  'b.breach': { v: 2, bus: 'sfx', vol: 0.75, rev: 0.35, lim: 1, make: (r) => { const s = new Float32Array(len(2.4)); mixAt(s, thud(r, 50, 1, 0.5), 0, 1.3); mixAt(s, debris(r, 2.1, 70, 250, 2200), 0.02, 1); mixAt(s, shape(lp(brown(len(2.2), r), 400), ad(0.05, 1.8)), 0, 0.9); return normalize(fadeEdges(s, 0.001, 0.3), 0.9); } },
  'b.sink': { v: 2, bus: 'sfx', vol: 0.6, rev: 0.3, lim: 2, make: (r) => { const s = new Float32Array(len(2.4)); for (let i = 0; i < 12; i++) mixAt(s, burst(r, 0.05, 400, 2500, 0.001, 0.03), r.range(0, 0.5), r.range(0.3, 0.7)); mixAt(s, shape(lp(white(len(1.6), r), (t) => 3000 - 2600 * t / 1.6), ad(0.05, 1.2)), 0.35, 1); for (let i = 0; i < 16; i++) { const d = r.range(0.03, 0.07), f = r.range(300, 700); mixAt(s, shape(osc(len(d), (t) => f * (1 + 2 * t / d)), (t) => Math.sin(Math.PI * t / d)), r.range(0.8, 2.2), 0.2); } return normalize(fadeEdges(s, 0.001, 0.3), 0.85); } },
  'b.victory': { v: 1, bus: 'sfx', vol: 0.6, rev: 0.45, alias: 'ev.victory' },
  'b.defeat': { v: 1, bus: 'sfx', vol: 0.55, rev: 0.45, alias: 'ev.defeat' },
  'b.horn': { v: 2, bus: 'sfx', vol: 0.55, rev: 0.45, lim: 1, make: (r) => normalize(fadeEdges(horn(r, (t) => (t < 0.45 ? NOTE(50) : NOTE(57)), 1.4, { bright: 0.9 }), 0.002, 0.3), 0.85) },
  // --- loops (battle beds and ambience)
  'loop.melee': { v: 1, bus: 'sfx', vol: 0.5, loop: true, make: (r) => { const L = 8, s = new Float32Array(len(L + 1)); for (let i = 0; i < L * 14; i++) mixAt(s, clang(r, r.range(800, 1700), r.range(0.15, 0.4), r.range(0.3, 0.9)), r.range(0, L + 0.6), r.range(0.05, 0.35)); for (let i = 0; i < L * 7; i++) mixAt(s, woodKnock(r, r.range(140, 240), 0.12), r.range(0, L + 0.8), r.range(0.1, 0.35)); mixAt(s, gain(pinkWash(r, L + 1, 100, 1400), 0.4)); return normalize(loopify(s, 1), 0.8); } },
  'loop.roar': { v: 1, bus: 'sfx', vol: 0.45, loop: true, make: (r) => { const L = 10, s = voices(r, L + 1.5, 26, { f0: [120, 280], syll: [3, 6], loud: 1, phrase: 0.85, cutoff: 1600 }); mixAt(s, gain(pinkWash(r, L + 1.5, 150, 900), 0.35)); return normalize(loopify(s, 1.5), 0.8); } },
  'loop.hooves': { v: 1, bus: 'sfx', vol: 0.5, loop: true, make: (r) => normalize(loopify(hoofMass(r, 5, 14, false), 1), 0.8) },
  'loop.waves': { v: 1, bus: 'sfx', vol: 0.45, loop: true, make: (r) => sea(r, 14) },
  'amb.wind': { v: 1, bus: 'amb', vol: 0.4, loop: true, make: (r) => { const L = 16, n = len(L + 2), w = wander(r, 0.35, L + 3), g = wander(r, 0.8, L + 3); const s = filt(brown(n, r), 'bp', (t) => 220 + 650 * w(t), 0.7); shape(s, (t) => 0.35 + 0.65 * g(t) ** 1.5); const wh = filt(white(n, r), 'bp', (t) => 800 + 900 * w(t), 14); shape(wh, (t) => 0.15 * g(t) ** 3); mixAt(s, wh); return normalize(loopify(s, 2), 0.8); } },
  'amb.rain': { v: 1, bus: 'amb', vol: 0.4, loop: true, make: (r) => { const L = 12, s = gain(pinkWash(r, L + 1.5, 700, 6500), 0.7); for (let i = 0; i < L * 600; i++) { const d = r.range(0.004, 0.01), f = r.range(2200, 7000); mixAt(s, shape(osc(len(d), f), ad(0.0003, d)), r.range(0, L + 1.4), r.range(0.02, 0.12)); } for (let i = 0; i < L * 25; i++) mixAt(s, woodKnock(r, r.range(500, 900), 0.03), r.range(0, L + 1.4), r.range(0.03, 0.12)); return normalize(loopify(s, 1.5), 0.75); } },
  'amb.birds': { v: 1, bus: 'amb', vol: 0.32, loop: true, make: (r) => { const L = 18, s = new Float32Array(len(L + 1)); for (let i = 0; i < 16; i++) { const k = Math.floor(r.next() * 3), far = r.chance(0.6); let b = bird(r, k); if (far) b = lp(b, 3500); mixAt(s, b, r.range(0, L), far ? r.range(0.08, 0.2) : r.range(0.25, 0.5)); } mixAt(s, gain(pinkWash(r, L + 1, 300, 2500), 0.03)); return normalize(loopify(s, 1), 0.6); } },
  'amb.winter': { v: 1, bus: 'amb', vol: 0.3, loop: true, make: (r) => { const L = 16, n = len(L + 2), g = wander(r, 0.4, L + 3); const s = shape(filt(pink(n, r), 'bp', (t) => 1800 + 1500 * g(t), 0.6), (t) => 0.4 + 0.6 * g(t)); mixAt(s, shape(filt(brown(n, r), 'lp', 300), (t) => 0.5 + 0.5 * g(t)), 0, 0.6); return normalize(loopify(s, 2), 0.6); } },
  'amb.market': { v: 1, bus: 'amb', vol: 0.3, loop: true, make: (r) => { const L = 14, s = voices(r, L + 1.5, 20, { f0: [100, 240], syll: [4, 6.5], loud: 0.2, phrase: 0.55, cutoff: 1500 }); for (let i = 0; i < 6; i++) mixAt(s, coin(r), r.range(0, L), 0.05); for (let i = 0; i < 4; i++) { const t = r.range(0, L - 1); for (let j = 0; j < 3; j++) mixAt(s, clang(r, 1900, 0.2, 0.4), t + j * 0.35, 0.04); } for (let i = 0; i < 3; i++) { const t0 = r.range(0, L - 2); for (let j = 0; j < 8; j++) mixAt(s, woodKnock(r, 200, 0.08), t0 + j * 0.18, 0.06); } return normalize(loopify(s, 1.5), 0.6); } },
  'b.rain': { v: 1, bus: 'sfx', vol: 0.35, loop: true, alias: 'amb.rain' },
  'amb.sea': { v: 1, bus: 'amb', vol: 0.35, loop: true, alias: 'loop.waves' },
};
function creak(r, sec) { const s = filt(osc(len(sec), (t) => r.range(70, 90) * (1 + 0.3 * Math.sin(t * 9)), 'saw'), 'bp', 700, 4); return shape(s, (t) => Math.sin(Math.PI * t / sec) * (0.5 + 0.5 * Math.sin(t * 37) ** 2)); }
function hoofMass(r, sec, horses, envelope) {
  const s = new Float32Array(len(sec + (envelope ? 0 : 1)));
  for (let h = 0; h < horses; h++) { let t = r.range(0, 0.45); const per = r.range(0.38, 0.46), g = r.range(0.2, 0.6); while (t < s.length / SR - 0.1) { for (const off of [0, 0.08, 0.16]) mixAt(s, clop(r), t + off * r.range(0.9, 1.1), g * (off ? 0.7 : 1)); t += per; } }
  mixAt(s, gain(lp(brown(s.length, r), 150), 0.8));
  if (envelope) shape(s, ahr(0.5, sec - 1.2, 0.7));
  return normalize(fadeEdges(s, 0.01, envelope ? 0.1 : 0.001), 0.8);
}
function sea(r, L) {
  const n = len(L + 2); const s = brown(n, r); const per = [5.5, 7, 6.2]; const swell = (t) => { let acc = 0, x = t; for (const p of per) { if (x < p) { const u = x / p; return (Math.sin(Math.PI * u) ** 2) * (0.7 + 0.3 * acc); } x -= p; acc = (acc + 0.5) % 1; } return 0; };
  filt(s, 'lp', (t) => 250 + 1600 * swell(t)); shape(s, (t) => 0.25 + 0.75 * swell(t));
  const foam = filt(pink(n, r), 'hp', 2000); shape(foam, (t) => 0.25 * swell(Math.max(0, t - 0.4)) ** 3); mixAt(s, foam);
  return normalize(loopify(s, 2), 0.75);
}

/** render all variants of a sound id: [Float32Array, ...] */
export function renderSound(id) {
  const def = SOUNDS[id]; if (!def) throw new Error('unknown sound ' + id);
  if (def.alias) return renderSound(def.alias);
  const out = []; for (let v = 0; v < (def.v || 1); v++) out.push(def.make(rng(hashStr(id) + v * 7919)));
  return out;
}
export const SOUND_IDS = Object.keys(SOUNDS);
