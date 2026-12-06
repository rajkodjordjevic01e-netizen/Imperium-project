// Kingdom flags (patch 1.1). A flag is plain data: { colors: [field, second], div, sym, symColor }.
// Players design theirs in campaign setup; AI and rebel kingdoms get one generated from a hash of the seed
// and kingdom id, so generation never touches the simulation RNG (old seeds replay identically).
import { Rng, hashString } from '../core/rng.js';

export const FLAG_COLORS = [
  { id: 'red', name: 'Crimson', hex: '#a3222a' },
  { id: 'blue', name: 'Azure', hex: '#1f4f9a' },
  { id: 'green', name: 'Forest', hex: '#2b6b34' },
  { id: 'black', name: 'Sable', hex: '#1d1a18' },
  { id: 'purple', name: 'Purple', hex: '#5e2c7a' },
  { id: 'orange', name: 'Ochre', hex: '#c06a1c' },
  { id: 'teal', name: 'Teal', hex: '#1e6f6c' },
  { id: 'maroon', name: 'Maroon', hex: '#5a1b20' },
  { id: 'white', name: 'Argent', hex: '#eeeae0' },
  { id: 'gold', name: 'Or', hex: '#e0b32e' },
  { id: 'sky', name: 'Sky', hex: '#7fb2dc' },
  { id: 'grey', name: 'Ash', hex: '#8a8780' },
];
const LIGHT = new Set(['white', 'gold', 'sky', 'grey']);
export const colorHex = (id) => (FLAG_COLORS.find((c) => c.id === id) || FLAG_COLORS[0]).hex;

export const DIVISIONS = [
  { id: 'plain', name: 'Plain' },
  { id: 'pale', name: 'Halved vertically' },
  { id: 'fess', name: 'Halved horizontally' },
  { id: 'quarterly', name: 'Quartered' },
  { id: 'cross', name: 'Cross' },
  { id: 'saltire', name: 'Saltire' },
  { id: 'chief', name: 'Top band' },
  { id: 'bend', name: 'Diagonal' },
  { id: 'border', name: 'Border' },
  { id: 'stripes', name: 'Stripes' },
];

// Symbols: SVG path data in a 24x24 box, drawn filled.
export const SYMBOLS = {
  none: { name: 'None', d: '' },
  crown: { name: 'Crown', d: 'M3 18 L3 8 L8 12 L12 5 L16 12 L21 8 L21 18 Z M3 19.5 H21 V21 H3 Z' },
  star: { name: 'Star', d: 'M12 2.5 L14.6 9 L21.5 9.3 L16.1 13.6 L18 20.5 L12 16.6 L6 20.5 L7.9 13.6 L2.5 9.3 L9.4 9 Z' },
  moon: { name: 'Crescent', d: 'M15 3 A9 9 0 1 0 15 21 A7 7 0 1 1 15 3 Z' },
  tower: { name: 'Tower', d: 'M6 21 V9 H5 V4 H8 V6 H10.5 V4 H13.5 V6 H16 V4 H19 V9 H18 V21 H14 V16 A2 2 0 0 0 10 16 V21 Z' },
  sword: { name: 'Sword', d: 'M11 2 H13 V15 H11 Z M7 15 H17 V17 H7 Z M11 17 H13 V21 H11 Z M10.5 21 H13.5 V22.5 H10.5 Z' },
  sun: { name: 'Sun', d: 'M12 7 A5 5 0 1 1 12 17 A5 5 0 1 1 12 7 Z M11 1 H13 L12 5 Z M11 23 H13 L12 19 Z M1 11 V13 L5 12 Z M23 11 V13 L19 12 Z M3.5 5 L5 3.5 L7.5 7.5 Z M20.5 19 L19 20.5 L16.5 16.5 Z M19 3.5 L20.5 5 L16.5 7.5 Z M5 20.5 L3.5 19 L7.5 16.5 Z' },
  key: { name: 'Key', d: 'M8 3 A5 5 0 1 1 8 13 A5 5 0 1 1 8 3 Z M8 6 A2 2 0 1 0 8 10 A2 2 0 1 0 8 6 Z M12 7 H22 V9.5 H20 V12 H18 V9.5 H16 V11 H14 V9.5 H12 Z' },
  tree: { name: 'Tree', d: 'M12 2 L19 11 H15.5 L20 17 H13.2 V22 H10.8 V17 H4 L8.5 11 H5 Z' },
  cross: { name: 'Cross', d: 'M10 2 H14 V8 H20 V12 H14 V22 H10 V12 H4 V8 H10 Z' },
  lily: { name: 'Lily', d: 'M12 2 C15 6 15 10 12 14 C9 10 9 6 12 2 Z M11 13 C7 7 3 9 4 13 C5 12 7 12 9 15 Z M13 13 C17 7 21 9 20 13 C19 12 17 12 15 15 Z M7 15 H17 V17 H7 Z M11 17 H13 V22 H11 Z' },
  horse: { name: 'Horse head', d: 'M7 22 C6 16 7 12 9 9 L6 9 L5 7 L9 4 L11 2 L12 4 C16 4 19 8 19 13 L19 22 Z' },
  boar: { name: 'Tusk', d: 'M4 20 C4 10 10 4 20 4 C14 8 11 13 11 20 Z' },
  anchor: { name: 'Anchor', d: 'M11 6 H13 V19 C15.5 18.6 17.5 17 18.5 14.5 L16.5 14 L20 10.5 L21 15.5 L20 15 C18.5 19 15.5 21.5 12 21.5 C8.5 21.5 5.5 19 4 15 L3 15.5 L4 10.5 L7.5 14 L5.5 14.5 C6.5 17 8.5 18.6 11 19 Z M12 1.5 A2.5 2.5 0 1 1 12 6.5 A2.5 2.5 0 1 1 12 1.5 Z M8 8 H16 V10 H8 Z' },
  eagle: { name: 'Wings', d: 'M12 6 L14 9 L22 5 L19 11 L22 11 L16 15 L14 14 L13 21 H11 L10 14 L8 15 L2 11 L5 11 L2 5 L10 9 Z' },
  wheel: { name: 'Wheel', d: 'M12 2 A10 10 0 1 1 12 22 A10 10 0 1 1 12 2 Z M12 5 A7 7 0 1 0 12 19 A7 7 0 1 0 12 5 Z M11 4 H13 V20 H11 Z M4 11 H20 V13 H4 Z' },
};
export const SYMBOL_IDS = Object.keys(SYMBOLS);

/** Deterministic flag for kingdom `id` on map `seed`. Avoids reusing an identical flag already in `taken`. */
export function generateFlag(seed, id, taken) {
  const rng = new Rng(hashString(`flag:${seed}:${id}`));
  const ids = FLAG_COLORS.map((c) => c.id);
  for (let tries = 0; tries < 12; tries++) {
    const c1 = rng.pick(ids);
    // one light and one dark colour reads best (classic contrast rule)
    const pool = ids.filter((c) => c !== c1 && LIGHT.has(c) !== LIGHT.has(c1));
    const c2 = rng.pick(pool);
    const div = rng.chance(0.25) ? 'plain' : rng.pick(DIVISIONS).id;
    const sym = rng.chance(0.12) ? 'none' : rng.pick(SYMBOL_IDS.filter((x) => x !== 'none'));
    const symColor = div === 'plain' ? c2 : rng.pick(ids.filter((c) => LIGHT.has(c) !== LIGHT.has(c1)));
    const f = { colors: [c1, c2], div, sym, symColor };
    if (!taken || !taken.has(flagKey(f))) { taken?.add(flagKey(f)); return f; }
  }
  return { colors: ['red', 'white'], div: 'pale', sym: 'star', symColor: 'gold' };
}
export const flagKey = (f) => `${f.colors[0]}|${f.colors[1]}|${f.div}|${f.sym}|${f.symColor}`;

/** Validate/repair a flag from user input or an old save. */
export function sanitizeFlag(f) {
  if (!f || typeof f !== 'object') return null;
  const ok = (c) => FLAG_COLORS.some((x) => x.id === c);
  const colors = Array.isArray(f.colors) ? f.colors.slice(0, 2) : [];
  if (colors.length !== 2 || !colors.every(ok)) return null;
  return {
    colors, div: DIVISIONS.some((d) => d.id === f.div) ? f.div : 'plain',
    sym: SYMBOLS[f.sym] ? f.sym : 'none', symColor: ok(f.symColor) ? f.symColor : colors[1],
  };
}

/** Field shapes in a 0..W x 0..H box, as a list of polygons painted in colour index 1 over a colour-0 field. */
function divisionShapes(div, W, H) {
  const b = Math.min(W, H);
  switch (div) {
    case 'pale': return [[[W / 2, 0], [W, 0], [W, H], [W / 2, H]]];
    case 'fess': return [[[0, H / 2], [W, H / 2], [W, H], [0, H]]];
    case 'quarterly': return [[[W / 2, 0], [W, 0], [W, H / 2], [W / 2, H / 2]], [[0, H / 2], [W / 2, H / 2], [W / 2, H], [0, H]]];
    case 'cross': { const t = b * 0.11; return [[[W * 0.36 - t, 0], [W * 0.36 + t, 0], [W * 0.36 + t, H], [W * 0.36 - t, H]], [[0, H / 2 - t], [W, H / 2 - t], [W, H / 2 + t], [0, H / 2 + t]]]; }
    case 'saltire': { const t = b * 0.12; return [[[0, 0], [t, 0], [W, H - t], [W, H], [W - t, H], [0, t]], [[W, 0], [W, t], [t, H], [0, H], [0, H - t], [W - t, 0]]]; }
    case 'chief': return [[[0, 0], [W, 0], [W, H * 0.3], [0, H * 0.3]]];
    case 'bend': return [[[0, 0], [W, H], [0, H]]];
    case 'border': { const t = b * 0.1; return [[[0, 0], [W, 0], [W, t], [0, t]], [[0, H - t], [W, H - t], [W, H], [0, H]], [[0, 0], [t, 0], [t, H], [0, H]], [[W - t, 0], [W, 0], [W, H], [W - t, H]]]; }
    case 'stripes': { const s = H / 5; return [[[0, s], [W, s], [W, 2 * s], [0, 2 * s]], [[0, 3 * s], [W, 3 * s], [W, 4 * s], [0, 4 * s]]]; }
    default: return [];
  }
}
function symbolBox(div, W, H) {
  const sz = Math.min(W, H) * (div === 'chief' ? 0.55 : 0.62);
  const cy = div === 'chief' ? H * 0.62 : H / 2;
  return { x: W / 2 - sz / 2, y: cy - sz / 2, sz };
}

/** SVG markup string for a flag (DOM use). */
export function flagSVG(flag, w = 30, h = 20) {
  const f = sanitizeFlag(flag) || { colors: ['grey', 'white'], div: 'plain', sym: 'none', symColor: 'white' };
  const W = 30, H = 20;
  const polys = divisionShapes(f.div, W, H).map((p) => `<polygon points="${p.map((q) => q.map((n) => +n.toFixed(2)).join(',')).join(' ')}" fill="${colorHex(f.colors[1])}"/>`).join('');
  let sym = '';
  if (f.sym !== 'none') {
    const { x, y, sz } = symbolBox(f.div, W, H);
    sym = `<path transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(sz / 24).toFixed(4)})" d="${SYMBOLS[f.sym].d}" fill="${colorHex(f.symColor)}" fill-rule="evenodd" stroke="rgba(0,0,0,.35)" stroke-width="0.8"/>`;
  }
  return `<svg class="flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${w}" height="${h}" preserveAspectRatio="none"><rect width="${W}" height="${H}" fill="${colorHex(f.colors[0])}"/>${polys}${sym}<rect width="${W}" height="${H}" fill="none" stroke="rgba(0,0,0,.55)" stroke-width="1"/></svg>`;
}

const pathCache = new Map();
/** Draw a flag on a 2D canvas context with its top-left at (x,y). */
export function drawFlag(g, x, y, w, h, flag) {
  const f = sanitizeFlag(flag); if (!f) return;
  g.save(); g.translate(x, y);
  g.fillStyle = colorHex(f.colors[0]); g.fillRect(0, 0, w, h);
  g.fillStyle = colorHex(f.colors[1]);
  for (const poly of divisionShapes(f.div, w, h)) { g.beginPath(); poly.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fill(); }
  if (f.sym !== 'none' && w >= 8 && typeof Path2D !== 'undefined') {
    let p = pathCache.get(f.sym); if (!p) { p = new Path2D(SYMBOLS[f.sym].d); pathCache.set(f.sym, p); }
    const { x: sx, y: sy, sz } = symbolBox(f.div, w, h);
    g.save(); g.translate(sx, sy); g.scale(sz / 24, sz / 24); g.fillStyle = colorHex(f.symColor); g.fill(p, 'evenodd'); g.restore();
  }
  g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, w - 1, h - 1);
  g.restore();
}
