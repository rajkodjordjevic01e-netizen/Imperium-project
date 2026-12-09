// Canvas world map. Reads the live simulation state every frame: ownership, armies, sieges, camps and treaties are
// never faked. Layers: baked terrain (once per world) -> mode overlay (rebuilt when ownership/data change) ->
// borders (Path2D in world coordinates) -> markers & labels in screen space.
import { faithColor } from '../faith/faith.js';
import { CULTURE_GROUPS, CULTURES, groupOf } from '../data/cultures.js';
import { seasonOf, SEASON_TINT, RIVER_LOOK } from '../world/seasons.js';
import { TERRAIN_BY_ID } from '../world/generator.js';
import { TERRAIN } from '../data/terrain.js';
import { RELIGIONS, SPECIAL_RESOURCES } from '../data/politics.js';
import { lvl, garrisonSize } from '../economy/economy.js';
import { unitCount } from '../military/combat.js';
import { isAtWar } from '../diplomacy/wars.js';
import { alliesOf, hasTreaty, overlordOf } from '../diplomacy/treaties.js';
import { opinion } from '../diplomacy/relations.js';
import { sphereHolder } from '../diplomacy/greatpowers.js';
import { isGreatPower } from '../diplomacy/standing.js';
import { federationOf, coalitionAgainst } from '../diplomacy/treaties.js';
import { BARBARIAN } from '../military/armies.js';
import { drawFlag } from '../data/flags.js';
import { shipCount } from '../naval/fleets.js';
import { fogOn, fogged, seenOwner, visionSig, isVisible, knowsKingdom } from '../intel/fog.js';

const CS = 6; // base terrain pixels per cell
export const MAP_MODES = {
  political: 'Political', terrain: 'Terrain', economic: 'Economy', resource: 'Resources', diplomatic: 'Diplomacy',
  military: 'Military', religion: 'Religion', culture: 'Culture', population: 'Population', unrest: 'Unrest',
};
export const TCOL = { ocean: [44, 82, 108], lake: [62, 112, 140], plains: [176, 170, 104], fertile: [134, 168, 86], forest: [72, 112, 58], hills: [158, 136, 92], mountains: [132, 124, 114], steppe: [196, 178, 120], tundra: [184, 188, 172], taiga: [66, 98, 80], desert: [222, 196, 138] };
/** Smooth river polylines (generated in world/generator.js) drawn as tapered curves. scale = pixels per map cell. */
export function drawRivers(g, rivers, scale, color = 'rgba(64,118,165,.95)', widthMul = 1) {
  g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const r of rivers || []) {
    if (r.length < 2) continue;
    // quadratic curves through segment midpoints; width grows downstream
    for (let k = 0; k < r.length - 1; k++) {
      const [x0, y0] = k ? [(r[k - 1][0] + r[k][0]) / 2, (r[k - 1][1] + r[k][1]) / 2] : r[0];
      const [cx, cy, wd] = r[k];
      const [x1, y1] = k < r.length - 2 ? [(r[k][0] + r[k + 1][0]) / 2, (r[k][1] + r[k + 1][1]) / 2] : r[k + 1];
      g.lineWidth = Math.max(0.6, wd * widthMul * scale / 6);
      g.beginPath(); g.moveTo(x0 * scale, y0 * scale); g.quadraticCurveTo(cx * scale, cy * scale, x1 * scale, y1 * scale); g.stroke();
    }
  }
}

function parseColor(c) {
  if (c.startsWith('#')) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const m = c.match(/hsl\((\d+),\s*(\d+)%,\s*(\d+)%\)/);
  if (m) return hslToRgb(+m[1] / 360, +m[2] / 100, +m[3] / 100);
  return [128, 128, 128];
}
function hslToRgb(h, s, l) {
  const f = (n) => { const k = (n + h * 12) % 12; const a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}
const lerpC = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const heat = (t) => t < 0.5 ? lerpC([170, 50, 40], [220, 200, 90], t * 2) : lerpC([220, 200, 90], [70, 160, 70], (t - 0.5) * 2);

export class MapView {
  constructor(canvas, app) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.app = app;
    this.mode = 'political'; this.view = { x: 0, y: 0, s: 4 }; this.dirty = true;
    this.overlayKey = ''; this.hover = null; this.drag = null;
    this.bindEvents();
  }
  setState(state) {
    this.state = state; this.overlayKey = ''; this.bakeTerrain(); this.fit(); this.dirty = true;
    this.kColors = new Map();
  }
  kc(kid) { if (!this.kColors.has(kid)) this.kColors.set(kid, parseColor(this.state.kingdoms[kid].color)); return this.kColors.get(kid); }
  resize() {
    const r = this.cv.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
    this.cv.width = Math.max(1, Math.round(r.width * dpr)); this.cv.height = Math.max(1, Math.round(r.height * dpr)); this.dpr = dpr; this.dirty = true;
  }
  fit() {
    if (!this.state) return; this.resize();
    const { w, h } = this.state.map; const W = this.cv.width / this.dpr, H = this.cv.height / this.dpr;
    const s = Math.min(W / w, H / h) * 0.98; this.view = { s, x: (w - W / s) / 2, y: (h - H / s) / 2 };
  }
  centerOn(pid, zoom) {
    const p = this.state.provinces[pid]; const W = this.cv.width / this.dpr, H = this.cv.height / this.dpr;
    if (zoom) this.view.s = Math.max(this.view.s, zoom);
    this.view.x = p.cx + 0.5 - W / 2 / this.view.s; this.view.y = p.cy + 0.5 - H / 2 / this.view.s; this.dirty = true;
  }
  // ---------------------------------------------------------------- terrain bake
  bakeTerrain() {
    const { w, h, terr, height, river, seaLevel } = this.state.map;
    const c = document.createElement('canvas'); c.width = w * CS; c.height = h * CS;
    const g = c.getContext('2d'); const img = g.createImageData(w * CS, h * CS); const d = img.data;
    const H = (x, y) => height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
    let rs = 12345; const rnd = () => ((rs = (rs * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; const t = TERRAIN_BY_ID[terr[i]];
      let col = TCOL[t];
      if (t === 'ocean') { const depth = Math.max(0, Math.min(1, (seaLevel - height[i]) * 3)); col = lerpC([62, 112, 134], [26, 52, 76], depth); }
      for (let py = 0; py < CS; py++) for (let px = 0; px < CS; px++) {
        // bilinear height for smooth hillshade
        const fx = x + (px + 0.5) / CS - 0.5, fy = y + (py + 0.5) / CS - 0.5;
        const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        const hv = (a, b) => H(a, b);
        const shade = terr[i] >= 2 ? ((hv(x0 - 1, y0 - 1) - hv(x0 + 1, y0 + 1)) * (1 - tx) + (hv(x0, y0 - 1) - hv(x0 + 2, y0 + 1)) * tx) * 260 : 0;
        const n = (rnd() - 0.5) * 10;
        const k = ((y * CS + py) * w * CS + x * CS + px) * 4;
        d[k] = col[0] + shade + n; d[k + 1] = col[1] + shade + n; d[k + 2] = col[2] + shade * 0.8 + n; d[k + 3] = 255;
        void ty;
      }
    }
    g.putImageData(img, 0, 0);
    // coastlines
    g.strokeStyle = 'rgba(20,30,30,0.55)'; g.lineWidth = 1.2; g.beginPath();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; const land = terr[i] >= 2;
      if (x < w - 1 && land !== (terr[i + 1] >= 2)) { g.moveTo((x + 1) * CS, y * CS); g.lineTo((x + 1) * CS, (y + 1) * CS); }
      if (y < h - 1 && land !== (terr[i + w] >= 2)) { g.moveTo(x * CS, (y + 1) * CS); g.lineTo((x + 1) * CS, (y + 1) * CS); }
    }
    g.stroke();
    // terrain glyphs: mountains and trees
    rs = 999;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = TERRAIN_BY_ID[terr[y * w + x]];
      const cx = x * CS + CS / 2, cy = y * CS + CS / 2;
      if (t === 'mountains' && (x * 7 + y * 13) % 3 === 0) {
        g.fillStyle = 'rgba(90,82,74,.9)'; g.beginPath(); g.moveTo(cx - 5, cy + 3); g.lineTo(cx, cy - 5); g.lineTo(cx + 5, cy + 3); g.fill();
        g.fillStyle = 'rgba(240,240,240,.8)'; g.beginPath(); g.moveTo(cx - 1.6, cy - 2.3); g.lineTo(cx, cy - 5); g.lineTo(cx + 1.6, cy - 2.3); g.fill();
      } else if (t === 'hills' && (x * 5 + y * 11) % 4 === 0) {
        g.strokeStyle = 'rgba(90,70,40,.6)'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy + 2, 3.5, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      } else if (t === 'taiga' && (x * 3 + y * 7) % 2 === 0) {
        g.fillStyle = 'rgba(24,48,36,.8)'; g.beginPath(); g.moveTo(cx - 2, cy + 2.5); g.lineTo(cx, cy - 4.5); g.lineTo(cx + 2, cy + 2.5); g.fill();
        if (y < h * 0.25) { g.fillStyle = 'rgba(245,248,250,.7)'; g.fillRect(cx - 0.8, cy - 4, 1.6, 1.6); }
      } else if (t === 'tundra' && (x * 5 + y * 3) % 5 === 0) {
        g.fillStyle = 'rgba(250,252,255,.55)'; g.beginPath(); g.arc(cx + rnd() * 2 - 1, cy, 1.4, 0, 7); g.fill();
      } else if (t === 'desert' && (x * 7 + y * 5) % 5 === 0) {
        g.strokeStyle = 'rgba(160,120,60,.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - 4, cy + 1); g.quadraticCurveTo(cx - 1, cy - 2.5, cx + 3, cy + 1); g.stroke();
      } else if (t === 'forest' && (x * 3 + y * 7) % 2 === 0) {
        g.fillStyle = 'rgba(38,66,32,.75)'; g.beginPath(); g.moveTo(cx - 2.5 + rnd(), cy + 2); g.lineTo(cx + rnd() - 0.5, cy - 3.5); g.lineTo(cx + 2.5, cy + 2); g.fill();
      }
    }
    // rivers: smooth tapered curves (1.1); old v1 saves without polylines fall back to cell links
    if (this.state.map.rivers) drawRivers(g, this.state.map.rivers, CS);
    else {
      g.strokeStyle = 'rgba(70,125,170,.95)'; g.lineCap = 'round';
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (!river[i]) continue;
        for (const [dx, dy] of [[1, 0], [0, 1]]) {
          const j = (y + dy) * w + x + dx; if (x + dx >= w || y + dy >= h) continue;
          if (river[j] || terr[j] <= 1) { g.lineWidth = 1.8; g.beginPath(); g.moveTo(x * CS + CS / 2, y * CS + CS / 2); g.lineTo((x + dx) * CS + CS / 2, (y + dy) * CS + CS / 2); g.stroke(); }
        }
      }
    }
    this.base = c;
  }
  // ---------------------------------------------------------------- overlay
  overlaySignature() {
    const s = this.state; let sig = this.mode + ':' + (this.app.selectedKingdom ?? '') + ':';
    let acc = 0; for (const p of s.provinces) acc = (acc * 31 + (p.owner ?? 99) * 7 + (p.controller ?? 99) + (p.type.length)) % 1e9;
    sig += acc;
    if (['economic', 'population', 'unrest', 'military', 'resource', 'religion', 'culture'].includes(this.mode)) sig += ':' + Math.floor(s.day / 15);
    if (this.mode === 'diplomatic') sig += ':' + (s.greatPowers || []).join(',') + ':' + s.coalitions.length + ':' + s.treaties.length + ':' + s.wars.filter((w) => w.active).length + ':' + Math.floor(s.day / 30);
    sig += ':f' + visionSig(s) + ':' + seasonOf(s.day);
    return sig;
  }
  provinceColor(p) {
    const s = this.state, m = this.mode;
    if (m === 'terrain') return null;
    if (fogged(s, p.id)) { // fog of war: only the last-seen owner, faintly; no live data
      if (m !== 'political' && m !== 'diplomatic') return null;
      const so = seenOwner(s, p.id); return so && so.owner != null && s.kingdoms[so.owner] ? { c: this.kc(so.owner), a: 0.28 } : null;
    }
    if (m === 'political') {
      if (p.owner !== null) return { c: this.kc(p.owner), a: 0.5, stripe: p.controller !== p.owner && p.controller !== null ? this.kc(p.controller) : null };
      if (p.type === 'independent') return { c: [235, 228, 210], a: 0.35 };
      if (p.type === 'barbarian') return { c: [120, 30, 25], a: 0.4 };
      return null;
    }
    if (m === 'religion') return { c: parseColor(faithColor(s, p.religion)), a: 0.55 };
    if (m === 'culture') { const base = parseColor(CULTURE_GROUPS[groupOf(p.culture)]?.color || '#888'); const sib = Object.keys(CULTURES).filter((c) => CULTURES[c].group === groupOf(p.culture)); const f = 0.8 + 0.2 * sib.indexOf(p.culture); return { c: base.map((v) => Math.min(255, Math.round(v * f))), a: 0.55 }; } // 1.2
    if (m === 'population') { const t = Math.min(1, p.pop / 40000); return { c: lerpC([240, 230, 200], [120, 30, 60], t), a: 0.6 }; }
    if (p.owner === null) return { c: [40, 40, 40], a: 0.25 };
    if (m === 'economic') { const g = p.stats ? p.stats.prod.gold : 0; return { c: heat(Math.min(1, g / 60)), a: 0.6 }; }
    if (m === 'unrest') { const t = Math.min(1, p.happiness / 100); return { c: heat(t), a: p.unrest > 50 ? 0.85 : 0.6 }; }
    if (m === 'military') { const f = lvl(p, 'fortress'); const g = garrisonSize(p); return { c: lerpC([220, 210, 180], [150, 30, 30], Math.min(1, f / 8 * 0.6 + g / 3000 * 0.4)), a: 0.6 }; }
    if (m === 'resource') {
      const pr = p.stats?.prod; if (!pr) return null;
      const vals = { food: pr.food * 0.5, wood: pr.wood * 0.8, stone: pr.stone, iron: pr.iron * 1.4 };
      const top = Object.entries(vals).sort((a, b) => b[1] - a[1])[0][0];
      return { c: { food: [226, 196, 80], wood: [70, 130, 60], stone: [160, 156, 150], iron: [90, 120, 160] }[top], a: 0.6 };
    }
    if (m === 'diplomatic') {
      const me = this.app.selectedKingdom ?? s.playerId ?? 0; const K = s.kingdoms[me]; if (!K) return null;
      if (p.owner === me) return { c: [230, 190, 70], a: 0.7 };
      const o = p.owner; if (o == null) return null;
      // 1.4: federation partners carry a green stripe, coalition members against you a red one
      const fed = federationOf(s, me), co = coalitionAgainst(s, me);
      const stripe = co && co.members.includes(o) ? [200, 40, 30] : fed && fed.members.includes(o) ? [70, 170, 70] : null;
      const col = this.diploColor(s, me, o); return col ? { ...col, stripe } : null;
    }
    return null;
  }
  diploColor(s, me, o) {
    {
      if (isAtWar(s, me, o)) return { c: [200, 40, 30], a: 0.7 };
      if (overlordOf(s, o) === me) return { c: [80, 140, 210], a: 0.65 };
      if (overlordOf(s, me) === o) return { c: [120, 80, 180], a: 0.65 };
      if (alliesOf(s, me).includes(o)) return { c: [70, 170, 70], a: 0.65 };
      if (sphereHolder(s, o) === me) return { c: [60, 170, 170], a: 0.65 }; // 1.4 your sphere of influence
      if (sphereHolder(s, o) != null) return { c: [150, 150, 175], a: 0.55 }; // another Great Power's sphere
      if (hasTreaty(s, 'truce', me, o) || hasTreaty(s, 'nap', me, o)) return { c: [200, 150, 90], a: 0.55 };
      const op = opinion(s, o, me); return { c: op >= 0 ? lerpC([200, 200, 190], [120, 190, 110], op / 100) : lerpC([200, 200, 190], [190, 90, 70], -op / 100), a: 0.5 };
    }
    return null;
  }
  buildOverlay() {
    const s = this.state; const { w, h, owner } = s.map; const R = 2;
    const c = this.ov || (this.ov = document.createElement('canvas')); c.width = w * R; c.height = h * R;
    const g = c.getContext('2d'); const img = g.createImageData(w * R, h * R); const d = img.data;
    const cols = s.provinces.map((p) => this.provinceColor(p));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const pid = owner[y * w + x]; if (pid < 0) continue; const pc = cols[pid]; if (!pc) continue;
      for (let py = 0; py < R; py++) for (let px = 0; px < R; px++) {
        const X = x * R + px, Y = y * R + py; const k = (Y * w * R + X) * 4;
        const col = pc.stripe && ((X + Y) % 6 < 3) ? pc.stripe : pc.c;
        d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = pc.a * 255;
      }
    }
    g.putImageData(img, 0, 0);
    // borders
    const thin = new Path2D(), thick = new Path2D();
    const own = s.provinces.map((p) => (fogged(s, p.id) ? seenOwner(s, p.id)?.owner ?? null : p.owner));
    const okey = (pid) => (own[pid] !== null ? 'k' + own[pid] : 'p' + pid);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = owner[y * w + x];
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        if (x + dx >= w || y + dy >= h) continue;
        const b = owner[(y + dy) * w + x + dx]; if (a === b) continue;
        const path = a < 0 || b < 0 ? null : okey(a) !== okey(b) ? thick : thin;
        if (!path) { if (a >= 0 && own[a] !== null || b >= 0 && own[b] !== null) { thick.moveTo(x + dx, y + dy); thick.lineTo(x + 1, y + 1); } continue; }
        path.moveTo(x + dx, y + dy); path.lineTo(x + 1, y + 1);
      }
    }
    this.borders = { thin, thick };
    // kingdom label anchors
    this.labels = s.kingdoms.filter((k) => k.alive && k.provinces.length && knowsKingdom(s, k.id)).map((k) => {
      let sx = 0, sy = 0, n = 0; s.provinces.forEach((p, pid) => { if (own[pid] !== k.id) return; sx += p.cx * p.cells; sy += p.cy * p.cells; n += p.cells; });
      return n ? { k, x: sx / n + 0.5, y: sy / n + 0.5, size: Math.sqrt(n) } : null;
    }).filter(Boolean);
    // seasons: winter snow (1.1); spring green, summer gold with a drought-brown south, autumn colours; frozen or muddy rivers (1.2)
    this.snowOv = null;
    {
      const season = seasonOf(s.day), tint = SEASON_TINT[season] || {};
      const sc2 = document.createElement('canvas'); sc2.width = w; sc2.height = h; const sg = sc2.getContext('2d'); const si = sg.createImageData(w, h); const sd = si.data;
      const look = s.provinces.map((p) => tint[p.climate || 'temperate'] || null);
      for (let i = 0; i < w * h; i++) { const pid = owner[i]; if (pid < 0) continue; const t = look[pid]; if (!t) continue; sd[i * 4] = t[0]; sd[i * 4 + 1] = t[1]; sd[i * 4 + 2] = t[2]; sd[i * 4 + 3] = t[3] * 255; }
      sg.putImageData(si, 0, 0);
      const rl = RIVER_LOOK[season];
      if (rl && s.map.rivers) { // rivers redrawn in their seasonal look, masked to the climates where it applies
        const out = document.createElement('canvas'); out.width = w * CS; out.height = h * CS; const og = out.getContext('2d');
        og.imageSmoothingEnabled = false; og.drawImage(sc2, 0, 0, w * CS, h * CS);
        const rc = document.createElement('canvas'); rc.width = w * CS; rc.height = h * CS; const rg = rc.getContext('2d');
        drawRivers(rg, s.map.rivers, CS, rl.color);
        const mc = document.createElement('canvas'); mc.width = w; mc.height = h; const mg = mc.getContext('2d'); const mi = mg.createImageData(w, h);
        const on = s.provinces.map((p) => rl.climates.includes(p.climate || 'temperate'));
        for (let i = 0; i < w * h; i++) { const pid = owner[i]; if (pid >= 0 && on[pid]) mi.data[i * 4 + 3] = 255; }
        mg.putImageData(mi, 0, 0); rg.globalCompositeOperation = 'destination-in'; rg.imageSmoothingEnabled = false; rg.drawImage(mc, 0, 0, w * CS, h * CS);
        og.drawImage(rc, 0, 0); this.snowOv = out;
      } else this.snowOv = sc2;
    }
    // fog veil: darker where never seen, lighter where only remembered
    this.fogOv = null;
    if (fogOn(s)) {
      const fc = document.createElement('canvas'); fc.width = w; fc.height = h; const fg = fc.getContext('2d'); const fi = fg.createImageData(w, h); const fd = fi.data;
      const veil = s.provinces.map((p) => (!fogged(s, p.id) ? 0 : seenOwner(s, p.id) ? 0.36 : 0.62));
      for (let i = 0; i < w * h; i++) { const pid = owner[i]; if (pid < 0) continue; const a = veil[pid]; if (!a) continue; fd[i * 4] = 38; fd[i * 4 + 1] = 30; fd[i * 4 + 2] = 22; fd[i * 4 + 3] = a * 255; }
      fg.putImageData(fi, 0, 0); this.fogOv = fc;
    }
  }
  // ---------------------------------------------------------------- render
  render() {
    const s = this.state; if (!s || !this.base) return;
    const sig = this.overlaySignature(); if (sig !== this.overlayKey) { this.buildOverlay(); this.overlayKey = sig; }
    const g = this.ctx, dpr = this.dpr, v = this.view;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1b2d38'; g.fillRect(0, 0, this.cv.width, this.cv.height);
    g.setTransform(v.s * dpr, 0, 0, v.s * dpr, -v.x * v.s * dpr, -v.y * v.s * dpr);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.base, 0, 0, s.map.w, s.map.h);
    if (this.snowOv) g.drawImage(this.snowOv, 0, 0, s.map.w, s.map.h);
    if (this.mode !== 'terrain') g.drawImage(this.ov, 0, 0, s.map.w, s.map.h);
    if (this.fogOv) { g.imageSmoothingEnabled = true; g.drawImage(this.fogOv, 0, 0, s.map.w, s.map.h); }
    g.lineJoin = 'round';
    if (v.s > 5) { g.strokeStyle = 'rgba(40,30,20,0.35)'; g.lineWidth = 0.7 / v.s; g.stroke(this.borders.thin); }
    g.strokeStyle = 'rgba(25,18,10,0.85)'; g.lineWidth = Math.max(1.6, 2.2) / v.s; g.stroke(this.borders.thick);
    // selection highlight
    if (this.app.selectedProvince != null) this.outlineProvince(this.app.selectedProvince, '#ffe9a0', 2.4);
    if (this.hover != null && this.hover !== this.app.selectedProvince) this.outlineProvince(this.hover, 'rgba(255,255,255,.6)', 1.4);
    // trade routes (economic/diplomatic modes)
    if (this.mode === 'economic' || this.mode === 'diplomatic') {
      g.setLineDash([0.8, 0.6]); g.strokeStyle = 'rgba(255,220,120,.8)'; g.lineWidth = 1.4 / v.s;
      for (const t of s.treaties) if (t.type === 'trade') { const A = s.provinces[s.kingdoms[t.a].capital], B = s.provinces[s.kingdoms[t.b].capital]; g.beginPath(); g.moveTo(A.cx + .5, A.cy + .5); g.lineTo(B.cx + .5, B.cy + .5); g.stroke(); }
      g.setLineDash([]);
    }
    // screen-space overlay
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawLabels(g); this.drawMarkers(g);
    this.drawMinimap();
    this.dirty = false;
  }
  drawMinimap() {
    const mm = this.app.el?.minimap; const s = this.state; if (!mm || !this.base) return;
    const { w, h } = s.map; const W = 200, H = Math.round(200 * h / w); const dpr = this.dpr || 1;
    if (mm.width !== W * dpr) { mm.width = W * dpr; mm.height = H * dpr; mm.style.width = W + 'px'; mm.style.height = H + 'px'; this.bindMinimap(mm); }
    const g = mm.getContext('2d'); g.setTransform(dpr * W / w, 0, 0, dpr * H / h, 0, 0); g.imageSmoothingEnabled = true;
    g.drawImage(this.base, 0, 0, w, h);
    if (this.snowOv) g.drawImage(this.snowOv, 0, 0, w, h);
    if (this.mode !== 'terrain' && this.ov) g.drawImage(this.ov, 0, 0, w, h);
    if (this.fogOv) g.drawImage(this.fogOv, 0, 0, w, h);
    // the player's own armies as dots
    g.fillStyle = '#ffd860';
    for (const id in s.armies) { const a = s.armies[id]; if (a.owner !== s.playerId || a.embarked != null) continue; const p = s.provinces[a.loc]; g.fillRect(p.cx - 0.8, p.cy - 0.8, 2.6, 2.6); }
    const v = this.view, cw = this.cv.width / (this.dpr || 1), ch = this.cv.height / (this.dpr || 1);
    g.strokeStyle = '#fff2b0'; g.lineWidth = 1.2 * w / W; g.strokeRect(v.x, v.y, cw / v.s, ch / v.s);
  }
  bindMinimap(mm) {
    if (mm._bound) return; mm._bound = true;
    const go = (e) => { const r = mm.getBoundingClientRect(); const { w, h } = this.state.map; const x = (e.clientX - r.left) / r.width * w, y = (e.clientY - r.top) / r.height * h;
      const cw = this.cv.width / this.dpr, ch = this.cv.height / this.dpr; this.view.x = x - cw / 2 / this.view.s; this.view.y = y - ch / 2 / this.view.s; this.dirty = true; };
    let down = false;
    mm.addEventListener('mousedown', (e) => { down = true; go(e); e.stopPropagation(); });
    window.addEventListener('mousemove', (e) => { if (down) go(e); });
    window.addEventListener('mouseup', () => { down = false; });
  }
  outlineProvince(pid, color, width) {
    const s = this.state; const { w, h, owner } = s.map; const g = this.ctx;
    if (!this._outline || this._outline.pid !== pid) {
      const p = new Path2D(); const p0 = s.provinces[pid];
      const x0 = Math.max(0, Math.floor(p0.cx - 30)), x1 = Math.min(w - 1, Math.ceil(p0.cx + 30)), y0 = Math.max(0, Math.floor(p0.cy - 30)), y1 = Math.min(h - 1, Math.ceil(p0.cy + 30));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (owner[y * w + x] !== pid) continue;
        if (x === 0 || owner[y * w + x - 1] !== pid) { p.moveTo(x, y); p.lineTo(x, y + 1); }
        if (x === w - 1 || owner[y * w + x + 1] !== pid) { p.moveTo(x + 1, y); p.lineTo(x + 1, y + 1); }
        if (y === 0 || owner[(y - 1) * w + x] !== pid) { p.moveTo(x, y); p.lineTo(x + 1, y); }
        if (y === h - 1 || owner[(y + 1) * w + x] !== pid) { p.moveTo(x, y + 1); p.lineTo(x + 1, y + 1); }
      }
      this._outline = { pid, p };
    }
    g.strokeStyle = color; g.lineWidth = width / this.view.s; g.stroke(this._outline.p);
  }
  w2s(x, y) { return [(x - this.view.x) * this.view.s, (y - this.view.y) * this.view.s]; }
  drawLabels(g) {
    const s = this.state, v = this.view;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (v.s < 9 && (this.mode === 'political' || this.mode === 'diplomatic')) {
      for (const L of this.labels) {
        const [x, y] = this.w2s(L.x, L.y);
        const fs = Math.max(9, Math.min(26, L.size * v.s * 0.16));
        if (fs < 9.5 && L.k.provinces.length < 3) continue;
        g.font = `${fs}px ${getComputedStyle(document.body).getPropertyValue('--serif') || 'serif'}`;
        g.lineWidth = 3; g.strokeStyle = 'rgba(20,14,8,.75)'; g.fillStyle = L.k.id === s.playerId ? '#ffe7a0' : '#f3ead6';
        const name = (L.k.short || L.k.name).toUpperCase();
        g.strokeText(name, x, y); g.fillText(name, x, y);
      }
    }
    if (v.s >= 9) {
      g.font = '11px Georgia, serif';
      for (const p of s.provinces) {
        const [x, y] = this.w2s(p.cx + 0.5, p.cy + 0.5);
        if (x < -50 || y < -20 || x > this.cv.width / this.dpr + 50 || y > this.cv.height / this.dpr + 20) continue;
        g.lineWidth = 3; g.strokeStyle = 'rgba(20,14,8,.7)'; g.fillStyle = '#f3ead6';
        g.strokeText(p.name, x, y + 14); g.fillText(p.name, x, y + 14);
      }
    }
  }
  visibleFleet(f) {
    const s = this.state, me = s.playerId; if (me == null || f.owner === me) return true;
    if (fogOn(s)) return isVisible(s, me, f.loc);
    if (f.owner >= 0 && alliesOf(s, me).includes(f.owner)) return true;
    const p = s.provinces[f.loc];
    return p.owner === me || p.neighbors.some((n) => s.provinces[n.id].owner === me) || (p.seaNb || []).some((n) => s.provinces[n.id].owner === me);
  }
  visibleArmy(a) {
    if (a.embarked != null) return false; // aboard ship: shown as the fleet
    const s = this.state, me = s.playerId; if (me == null) return true;
    if (a.owner === me) return true;
    if (fogOn(s)) return isVisible(s, me, a.loc);
    if (a.owner >= 0 && (alliesOf(s, me).includes(a.owner) || overlordOf(s, a.owner) === me)) return true;
    const p = s.provinces[a.loc];
    if (p.owner === me || p.neighbors.some((n) => s.provinces[n.id].owner === me)) return true;
    const intel = s.intel[me]?.[a.owner]?.scout_military; if (intel && s.day - intel.day < 30) return true;
    return false;
  }
  drawMarkers(g) {
    const s = this.state, v = this.view; const sc = Math.min(1.3, Math.max(0.65, v.s / 7));
    this.hits = [];
    // capitals, cities, camps, forts, specials
    for (const p of s.provinces) {
      const [x, y] = this.w2s(p.cx + 0.5, p.cy + 0.5);
      if (x < -30 || y < -30 || x > this.cv.width / this.dpr + 30 || y > this.cv.height / this.dpr + 30) continue;
      const fog = fogged(s, p.id); const so = fog ? seenOwner(s, p.id) : null;
      if (fog && !so) continue; // never seen: nothing to mark
      const isCap = p.owner !== null && s.kingdoms[p.owner].capital === p.id && (!fog || so.owner === p.owner);
      if (isCap) {
        this.crown(g, x, y - 2, 7 * sc, p.owner === s.playerId);
        if (this.mode === 'diplomatic' && isGreatPower(s, p.owner)) { g.font = `bold ${13 * sc}px serif`; g.fillStyle = '#f3d36b'; g.strokeStyle = '#1a140c'; g.lineWidth = 2.5; g.strokeText('♛', x - 16 * sc, y - 6 * sc); g.fillText('♛', x - 16 * sc, y - 6 * sc); } // 1.4 Great Power
        const k = s.kingdoms[p.owner];
        if (k.flag && v.s >= 2.2) { // flag on a pole beside the capital crown
          const fw = 15 * sc, fh = 10 * sc, px = x + 6 * sc, py = y - 20 * sc;
          g.strokeStyle = '#2a1d10'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(px, y + 2 * sc); g.lineTo(px, py); g.stroke();
          drawFlag(g, px, py, fw, fh, k.flag);
        }
      }
      else if (p.type === 'independent') { g.fillStyle = '#efe6d0'; g.strokeStyle = '#2a2016'; g.lineWidth = 1.2; g.beginPath(); g.rect(x - 4 * sc, y - 4 * sc, 8 * sc, 8 * sc); g.fill(); g.stroke(); }
      else if (p.type === 'barbarian' && p.camp) this.skull(g, x, y, 6 * sc);
      else if (v.s > 4.5 && lvl(p, 'fortress') >= 3 && p.owner !== null) { g.fillStyle = 'rgba(40,30,20,.85)'; g.fillRect(x - 3, y - 3, 6, 6); }
      if (fog) continue; // live details hidden by the fog
      if (p.siege) this.swords(g, x + 8 * sc, y - 8 * sc, 6 * sc);
      if (p.plague && v.s > 4) { g.fillStyle = '#7fd04f'; g.beginPath(); g.arc(x - 9 * sc, y - 6 * sc, 3 * sc, 0, 7); g.fill(); }
      if (p.holySite && (this.mode === 'religion' || v.s > 6)) { g.font = `bold ${12 * sc}px serif`; g.fillStyle = faithColor(this.state, p.holySite); g.strokeStyle = '#1a140c'; g.lineWidth = 2.5; g.strokeText('✦', x - 10 * sc, y + 4 * sc); g.fillText('✦', x - 10 * sc, y + 4 * sc); } // 1.2 holy sites
      if ((this.mode === 'resource' || v.s > 10) && p.special) { g.font = `${11 * sc}px serif`; g.fillText(SPECIAL_RESOURCES[p.special].icon, x + 10 * sc, y + 4 * sc); }
      if (this.mode === 'military' && v.s > 4 && p.owner !== null) { const f = lvl(p, 'fortress'); if (f) { g.font = `bold ${10 * sc}px sans-serif`; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeText('F' + f, x, y + 12 * sc); g.fillText('F' + f, x, y + 12 * sc); } }
    }
    this.drawFleets(g, sc);
    // armies
    const byLoc = new Map();
    for (const id in s.armies) { const a = s.armies[id]; if (!this.visibleArmy(a)) continue; if (!byLoc.has(a.loc)) byLoc.set(a.loc, []); byLoc.get(a.loc).push(a); }
    for (const [pid, list] of byLoc) {
      const p = s.provinces[pid];
      list.forEach((a, i) => {
        let wx = p.cx + 0.5, wy = p.cy + 0.5;
        if (a.path.length) { const q = s.provinces[a.path[0]]; const n = p.neighbors.find((e) => e.id === q.id); const t = n ? Math.min(0.95, a.progress / n.cost) : 0; wx += (q.cx - p.cx) * t; wy += (q.cy - p.cy) * t; }
        let [x, y] = this.w2s(wx, wy); x += (i - (list.length - 1) / 2) * 16 * sc; y -= 14 * sc;
        if (a.owner === s.playerId && a.path.length) { // planned route
          g.setLineDash([4, 4]); g.strokeStyle = 'rgba(255,240,180,.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y + 8);
          for (const pp of a.path) { const q = s.provinces[pp]; const [qx, qy] = this.w2s(q.cx + .5, q.cy + .5); g.lineTo(qx, qy); } g.stroke(); g.setLineDash([]);
        }
        this.banner(g, x, y, a, sc);
        this.hits.push({ x, y, r: 10 * sc, army: a.id });
      });
    }
  }
  drawFleets(g, sc) {
    const s = this.state; if (!s.fleets) return;
    const byLoc = new Map();
    for (const id in s.fleets) { const f = s.fleets[id]; if (!this.visibleFleet(f)) continue; if (!byLoc.has(f.loc)) byLoc.set(f.loc, []); byLoc.get(f.loc).push(f); }
    const at = (pid) => { const p = s.provinces[pid]; return p.anchor ? [p.anchor[0] + 0.5, p.anchor[1] + 0.5] : [p.cx + 0.5, p.cy + 0.5]; };
    for (const [pid, list] of byLoc) list.forEach((f, i) => {
      let [wx, wy] = at(pid);
      if (f.path.length) { const [qx, qy] = at(f.path[0]); const e = (s.provinces[pid].seaNb || []).find((x) => x.id === f.path[0]); const t = e ? Math.min(0.95, f.progress / e.dist) : 0; wx += (qx - wx) * t; wy += (qy - wy) * t; }
      let [x, y] = this.w2s(wx, wy); x += (i - (list.length - 1) / 2) * 18 * sc;
      if (f.owner === s.playerId && f.path.length) {
        g.setLineDash([2, 5]); g.strokeStyle = 'rgba(190,230,255,.85)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y);
        for (const pp of f.path) { const [qx, qy] = this.w2s(...at(pp)); g.lineTo(qx, qy); } g.stroke(); g.setLineDash([]);
      }
      this.ship(g, x, y, f, sc);
      this.hits.push({ x, y, r: 11 * sc, fleet: f.id });
    });
  }
  ship(g, x, y, f, sc) {
    const s = this.state; const col = f.owner < 0 ? [60, 30, 25] : this.kc(f.owner); const r = 10 * sc;
    const sel = f.id === this.app.selectedFleet;
    g.lineWidth = sel ? 2.4 : 1.3; g.strokeStyle = sel ? '#fff2b0' : f.owner === s.playerId ? '#ffd860' : '#1a120a';
    // hull
    g.fillStyle = '#6b4a2a'; g.beginPath(); g.moveTo(x - r, y + r * 0.2); g.lineTo(x + r, y + r * 0.2); g.lineTo(x + r * 0.65, y + r * 0.75); g.lineTo(x - r * 0.65, y + r * 0.75); g.closePath(); g.fill(); g.stroke();
    // mast + sail in the owner's colour
    g.beginPath(); g.moveTo(x, y + r * 0.2); g.lineTo(x, y - r * 1.1); g.stroke();
    g.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`; g.beginPath(); g.moveTo(x + 1, y - r); g.quadraticCurveTo(x + r * 0.9, y - r * 0.45, x + 1, y + r * 0.05); g.closePath(); g.fill(); g.stroke();
    const n = shipCount(f); g.font = `bold ${9 * sc}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(0,0,0,.65)'; g.strokeText(String(n), x - r * 0.45, y - r * 0.35); g.fillStyle = '#fff'; g.fillText(String(n), x - r * 0.45, y - r * 0.35);
    if (f.cargo.length) { g.fillStyle = '#ffd860'; g.beginPath(); g.arc(x + r * 0.9, y + r * 0.5, 2.5 * sc, 0, 7); g.fill(); }
  }
  crown(g, x, y, r, mine) {
    g.fillStyle = mine ? '#ffd860' : '#e9c96a'; g.strokeStyle = '#3a2a10'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(x - r, y + r * 0.6); g.lineTo(x - r, y - r * 0.4); g.lineTo(x - r * 0.5, y + r * 0.05); g.lineTo(x, y - r * 0.8); g.lineTo(x + r * 0.5, y + r * 0.05); g.lineTo(x + r, y - r * 0.4); g.lineTo(x + r, y + r * 0.6); g.closePath(); g.fill(); g.stroke();
  }
  skull(g, x, y, r) { g.fillStyle = '#5a1a14'; g.strokeStyle = '#e8d8c0'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y + r * 0.8); g.lineTo(x - r, y + r * 0.8); g.closePath(); g.fill(); g.stroke(); }
  swords(g, x, y, r) { g.strokeStyle = '#ffdddd'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); g.strokeStyle = '#a01010'; g.lineWidth = 1; g.stroke(); }
  banner(g, x, y, a, sc) {
    const s = this.state; const col = a.owner === BARBARIAN ? [90, 20, 15] : this.kc(a.owner);
    const n = unitCount(a.units); const label = n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n);
    const flag = a.owner >= 0 ? s.kingdoms[a.owner]?.flag : null;
    const h = 13 * sc, fw = flag ? Math.round(h * 1.4) : 0;
    const w = Math.max(18, label.length * 6 + 8) * sc + fw;
    g.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`; g.strokeStyle = a.id === this.app.selectedArmy ? '#fff2b0' : a.owner === s.playerId ? '#ffd860' : '#1a120a'; g.lineWidth = a.id === this.app.selectedArmy ? 2.5 : 1.4;
    g.beginPath(); g.rect(x - w / 2, y - h / 2, w, h); g.fill();
    if (flag) drawFlag(g, x - w / 2, y - h / 2, fw, h, flag);
    g.beginPath(); g.rect(x - w / 2, y - h / 2, w, h); g.stroke();
    g.beginPath(); g.moveTo(x - w / 2, y - h / 2); g.lineTo(x - w / 2, y + h / 2 + 7 * sc); g.stroke();
    if (a.siegeOf != null) this.swords(g, x + w / 2 + 5, y, 4);
    x += fw / 2;
    g.font = `bold ${10 * sc}px sans-serif`; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(label, x, y + 0.5); g.fillText(label, x, y + 0.5);
  }
  // ---------------------------------------------------------------- interaction
  pick(sx, sy) {
    for (const hh of (this.hits || []).slice().reverse()) if (Math.hypot(hh.x - sx, hh.y - sy) < hh.r) return hh.fleet != null ? { fleet: hh.fleet } : { army: hh.army };
    const v = this.view; const x = Math.floor(sx / v.s + v.x), y = Math.floor(sy / v.s + v.y);
    const { w, h, owner } = this.state.map; if (x < 0 || y < 0 || x >= w || y >= h) return null;
    const pid = owner[y * w + x]; return pid >= 0 ? { province: pid } : null;
  }
  bindEvents() {
    const cv = this.cv;
    cv.addEventListener('wheel', (e) => {
      e.preventDefault(); if (!this.state) return;
      const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
      const v = this.view; const wx = mx / v.s + v.x, wy = my / v.s + v.y;
      v.s = Math.min(40, Math.max(2, v.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      v.x = wx - mx / v.s; v.y = wy - my / v.s; this.dirty = true;
    }, { passive: false });
    cv.addEventListener('mousedown', (e) => { this.drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y, moved: false, button: e.button }; });
    window.addEventListener('mousemove', (e) => {
      if (!this.state) return;
      if (this.drag && this.drag.button === 0) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) { this.drag.moved = true; cv.classList.add('drag'); }
        if (this.drag.moved) { this.view.x = this.drag.vx - dx / this.view.s; this.view.y = this.drag.vy - dy / this.view.s; this.dirty = true; }
        return;
      }
      if (e.target !== cv) return;
      const r = cv.getBoundingClientRect(); const hit = this.pick(e.clientX - r.left, e.clientY - r.top);
      const hv = hit?.province ?? null; if (hv !== this.hover) { this.hover = hv; this.dirty = true; }
      this.app.onMapHover && this.app.onMapHover(hit, e.clientX - r.left, e.clientY - r.top);
    });
    window.addEventListener('mouseup', (e) => {
      const d = this.drag; this.drag = null; cv.classList.remove('drag');
      if (!d || d.moved || e.target !== cv || !this.state) return;
      const r = cv.getBoundingClientRect(); const hit = this.pick(e.clientX - r.left, e.clientY - r.top);
      if (d.button === 2) this.app.onMapRightClick && this.app.onMapRightClick(hit, e.clientX, e.clientY);
      else this.app.onMapClick && this.app.onMapClick(hit);
    });
    cv.addEventListener('dblclick', (e) => {
      if (!this.state) return;
      const r = cv.getBoundingClientRect(); const hit = this.pick(e.clientX - r.left, e.clientY - r.top);
      if (hit && hit.province != null && !hit.army && !hit.fleet && this.app.openSettlement) this.app.openSettlement(hit.province);
    });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('mouseleave', () => { this.hover = null; this.dirty = true; this.app.onMapHover && this.app.onMapHover(null); });
    window.addEventListener('resize', () => { this.resize(); });
  }
  legend() {
    const m = this.mode; const sw = (c) => `<span class="sw" style="background:${c}"></span>`;
    switch (m) {
      case 'political': return `${sw('#e9c96a')}Capital ${sw('#efe6d0')}Free city ${sw('#5a1a14')}Barbarian camp &nbsp;Striped = occupied`; // i18n-ignore: shown split at each swatch, the pieces are in the dictionary
      case 'terrain': return Object.entries(TCOL).map(([k, c]) => sw(`rgb(${c})`) + (TERRAIN[k]?.name || k)).join(' ');
      case 'economic': return `Gold income per month: ${sw('rgb(170,50,40)')}low ${sw('rgb(220,200,90)')} ${sw('rgb(70,160,70)')}high &nbsp; dashed lines = trade agreements`; // i18n-ignore: shown split at each swatch, the pieces are in the dictionary
      case 'resource': return `Main output: ${sw('rgb(226,196,80)')}Food ${sw('rgb(70,130,60)')}Wood ${sw('rgb(160,156,150)')}Stone ${sw('rgb(90,120,160)')}Iron &nbsp; icons = special resources`; // i18n-ignore: shown split at each swatch, the pieces are in the dictionary
      case 'military': return `Fortification & garrison: ${sw('rgb(220,210,180)')}weak ${sw('rgb(150,30,30)')}strong &nbsp; F# = fortress level`; // i18n-ignore: shown split at each swatch, the pieces are in the dictionary
      case 'diplomatic': return `${sw('rgb(230,190,70)')}Selected realm ${sw('rgb(70,170,70)')}Ally ${sw('rgb(80,140,210)')}Vassal ${sw('rgb(200,40,30)')}At war ${sw('rgb(200,150,90)')}Truce/NAP; others by opinion`;
      case 'religion': return Object.values(RELIGIONS).map((r) => sw(r.color) + r.name).join(' ') + Object.values(this.state?.customFaiths || {}).map((r) => ' ' + sw(r.color) + r.name).join('') + ' · ✦ holy site';
      case 'culture': return Object.values(CULTURE_GROUPS).map((g) => sw(g.color) + g.name).join(' ') + ' (shades: named cultures)';
      case 'population': return `${sw('rgb(240,230,200)')}sparse ${sw('rgb(120,30,60)')}dense (40k+)`;
      case 'unrest': return `Happiness: ${sw('rgb(170,50,40)')}miserable ${sw('rgb(220,200,90)')} ${sw('rgb(70,160,70)')}content`;
    }
    return '';
  }
}
