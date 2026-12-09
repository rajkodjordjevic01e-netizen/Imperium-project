// Small offline DSP toolkit for IMPERIUM's synthesized sounds.
// Everything works on plain Float32Arrays so it runs in Node tests as well as the browser. Nothing here touches the
// game state or the game's random numbers: each sound gets its own seeded generator.

export const SR = 44100;
export const len = (sec) => Math.max(1, Math.round(sec * SR));

/** mulberry32: small fast seeded PRNG, separate from the simulation RNG */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, range: (a0, b0) => a0 + (b0 - a0) * next(), pick: (arr) => arr[Math.floor(next() * arr.length)], chance: (p) => next() < p };
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------------------------------------------------------------- sources
export function white(n, r) { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = r.next() * 2 - 1; return o; }
/** pink-ish noise (Paul Kellet's economy filter) */
export function pink(n, r) {
  const o = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) { const w = r.next() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; o[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
  return o;
}
/** brown noise (leaky integrated white) */
export function brown(n, r) { const o = new Float32Array(n); let y = 0; for (let i = 0; i < n; i++) { y = (y + 0.02 * (r.next() * 2 - 1)) * 0.998; o[i] = y * 3.5; } return o; }

/** oscillator with a frequency function f(t) (Hz) and shape: sine | tri | saw | square. Phase-accumulated. */
export function osc(n, freq, shape = 'sine', phase0 = 0) {
  const o = new Float32Array(n); let ph = phase0; const fn = typeof freq === 'function' ? freq : () => freq;
  for (let i = 0; i < n; i++) {
    const p = ph - Math.floor(ph);
    o[i] = shape === 'sine' ? Math.sin(2 * Math.PI * p) : shape === 'tri' ? 1 - 4 * Math.abs(p - 0.5) : shape === 'saw' ? 2 * p - 1 : (p < 0.5 ? 1 : -1);
    ph += fn(i / SR) / SR;
  }
  return o;
}
/** additive tone: harmonics [[ratio, amp], ...] following a pitch function; brass/horn-like when weighted toward low harmonics */
export function additive(n, freq, partials) {
  const o = new Float32Array(n); const fn = typeof freq === 'function' ? freq : () => freq; const ph = new Float64Array(partials.length);
  for (let i = 0; i < n; i++) {
    const f = fn(i / SR); let s = 0;
    for (let k = 0; k < partials.length; k++) { const fk = f * partials[k][0]; if (fk < SR / 2.2) s += partials[k][1] * Math.sin(ph[k]); ph[k] += 2 * Math.PI * fk / SR; }
    o[i] = s;
  }
  return o;
}
/** modal synthesis: sum of exponentially decaying sinusoids (metal, bells, coins, wood). modes: [{f, a, d}] d = decay seconds (to -60 dB) */
export function modal(n, modes, attack = 0.001) {
  const o = new Float32Array(n); const at = Math.max(1, Math.round(attack * SR));
  for (const m of modes) {
    if (m.f >= SR / 2.1) continue;
    const w = 2 * Math.PI * m.f / SR, k = Math.exp(-6.9 / (m.d * SR)); let amp = m.a; const p0 = m.p || 0;
    // recursive sine: y[n] = 2cos(w)y[n-1] - y[n-2]
    const c = 2 * Math.cos(w); let y1 = Math.sin(p0 - w), y2 = Math.sin(p0 - 2 * w);
    const start = Math.round((m.t || 0) * SR);
    for (let i = start; i < n; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; const j = i - start; o[i] += y * amp * (j < at ? j / at : 1); amp *= k; if (amp < 1e-5) break; }
  }
  return o;
}

// ---------------------------------------------------------------- filters (RBJ biquads, optionally time-varying)
function coeffs(type, f, q, gainDb = 0) {
  const w = 2 * Math.PI * Math.min(Math.max(f, 10), SR * 0.49) / SR, cw = Math.cos(w), sw = Math.sin(w), al = sw / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
  else if (type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
  else { const A = Math.pow(10, gainDb / 40); b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; } // peaking
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
/** biquad filter in place; f and q may be functions of time (seconds), recomputed every 64 samples */
export function filt(x, type, f, q = 0.707, gainDb = 0) {
  const ff = typeof f === 'function' ? f : null, qq = typeof q === 'function' ? q : null;
  let c = coeffs(type, ff ? ff(0) : f, qq ? qq(0) : q, gainDb); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    if ((ff || qq) && (i & 63) === 0) c = coeffs(type, ff ? ff(i / SR) : f, qq ? qq(i / SR) : q, gainDb);
    const xi = x[i], y = c[0] * xi + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
    x2 = x1; x1 = xi; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}
export const lp = (x, f, q) => filt(x, 'lp', f, q);
export const hp = (x, f, q) => filt(x, 'hp', f, q);
export const bp = (x, f, q) => filt(x, 'bp', f, q);

// ---------------------------------------------------------------- envelopes and helpers
/** multiply by an envelope function e(t) */
export function shape(x, e) { for (let i = 0; i < x.length; i++) x[i] *= e(i / SR); return x; }
/** attack-decay envelope: linear attack (s), exponential decay to -60 dB after `decay` s */
export const ad = (attack, decay) => (t) => t < attack ? t / attack : Math.exp(-6.9 * (t - attack) / decay);
/** attack-hold-release with linear segments */
export const ahr = (a, hld, r) => (t) => t < a ? t / a : t < a + hld ? 1 : Math.max(0, 1 - (t - a - hld) / r);
export function gain(x, g) { for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
/** add src into dst at offset seconds, with gain */
export function mixAt(dst, src, at = 0, g = 1) { const o = Math.round(at * SR); for (let i = 0; i < src.length && o + i < dst.length; i++) if (o + i >= 0) dst[o + i] += src[i] * g; return dst; }
export function normalize(x, peak = 0.9) { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); if (m > 0) gain(x, peak / m); return x; }
/** soft saturation (tanh) for grit */
export function drive(x, amt = 2) { const k = Math.tanh(amt); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * amt) / k; return x; }
export function fadeEdges(x, inS = 0.003, outS = 0.02) { const a = len(inS), b = len(outS); for (let i = 0; i < a && i < x.length; i++) x[i] *= i / a; for (let i = 0; i < b && i < x.length; i++) x[x.length - 1 - i] *= i / b; return x; }
/** cheap mono "room": a few feedback combs + allpasses (Schroeder). wet 0..1 */
export function room(x, wet = 0.25, size = 1) {
  const combs = [1116, 1188, 1277, 1356].map((d) => Math.round(d * size)), aps = [556, 441];
  const out = new Float32Array(x.length);
  for (const d of combs) { const buf = new Float32Array(d); let idx = 0, lpS = 0; for (let i = 0; i < x.length; i++) { const y = buf[idx]; lpS = y * 0.7 + lpS * 0.3; buf[idx] = x[i] + lpS * 0.78; idx = (idx + 1) % d; out[i] += y * 0.25; } }
  for (const d of aps) { const buf = new Float32Array(d); let idx = 0; for (let i = 0; i < out.length; i++) { const bv = buf[idx]; const y = -out[i] + bv; buf[idx] = out[i] + bv * 0.5; idx = (idx + 1) % d; out[i] = y; } }
  for (let i = 0; i < x.length; i++) x[i] = x[i] * (1 - wet * 0.5) + out[i] * wet;
  return x;
}
/** make a seamless loop: render(len + xfade) then cross-fade the tail over the head (equal power) */
export function loopify(x, xfadeSec = 1) {
  const c = len(xfadeSec), L = x.length - c; const o = x.slice(0, L);
  for (let i = 0; i < c; i++) { const t = i / c; o[i] = x[i] * Math.sin(t * Math.PI / 2) + x[L + i] * Math.cos(t * Math.PI / 2); }
  return o;
}
/** smooth random curve in [0,1] with `rate` changes per second (value noise, cosine interpolated) */
export function wander(r, rate, seconds) {
  const pts = Array.from({ length: Math.ceil(seconds * rate) + 3 }, () => r.next());
  return (t) => { const u = t * rate, i = Math.floor(u), f = u - i, w = (1 - Math.cos(f * Math.PI)) / 2; return pts[i] * (1 - w) + pts[i + 1] * w; };
}
/** same, but periodic over `seconds` so loops stay seamless */
export function wanderLoop(r, rate, seconds) {
  const n = Math.max(2, Math.round(seconds * rate)); const pts = Array.from({ length: n }, () => r.next());
  return (t) => { const u = ((t / seconds) % 1 + 1) % 1 * n, i = Math.floor(u), f = u - i, w = (1 - Math.cos(f * Math.PI)) / 2; return pts[i % n] * (1 - w) + pts[(i + 1) % n] * w; };
}
