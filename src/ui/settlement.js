// Settlement scene (1.1, approved art direction): double-click a province to see its town as an isometric,
// hand-drawn parchment illustration. Each building stands on its own plot and is drawn more elaborately with level:
// levels 1-3 timber and thatch, 4-6 stone footings with timber upper floors, 7-10 dressed stone with tiled roofs
// and banners in the realm's colours. Ground and sky follow terrain, climate and season. Unclaimed land is empty.
import { h, modal } from './dom.js';
import { BUILDINGS } from '../data/buildings.js';
import { colorHex } from '../data/flags.js';
import { houseColor } from '../nobles/houses.js';
import { seasonOf, SEASONS, seasonalGround } from '../world/seasons.js';
import { fmtNum } from '../core/util.js';
import { kchip, nice } from './common.js';
import { fogged } from '../intel/fog.js';

const W = 1000, H = 640, TW = 58, TH = 29; // canvas and tile size
const OX = W / 2, OY = 178;
const iso = (x, y, z = 0) => [OX + (x - y) * TW / 2, OY + (x + y) * TH / 2 - z];
const INK = '#3a2a18';
// building plots on a 14x14 grid (x, y, footprint w, d); the town centre is around (7,7)
const PLOTS = {
  palace: [6.2, 6.2, 2.2, 2.2], town_hall: [8.6, 6.4, 1.4, 1.4], temple: [6.4, 8.8, 1.5, 1.5], market: [8.7, 8.7, 1.6, 1.6],
  guildhall: [10.2, 7.4, 1.2, 1.2], university: [4.6, 6.6, 1.4, 1.4], embassy: [4.7, 8.6, 1.1, 1.1], spy_guild: [10.3, 9.6, 1, 1],
  warehouse: [10.6, 5.2, 1.4, 1], academy: [6.6, 4.4, 1.5, 1.2], barracks: [2.3, 4.2, 1.6, 1.1], archery_range: [2.1, 6.2, 1.5, 1.2],
  stables: [2.2, 8.3, 1.6, 1.1], siege_workshop: [4.4, 2.6, 1.5, 1.2], training_grounds: [8.6, 2.6, 1.8, 1.3], arsenal: [11.6, 3.0, 1.3, 1.2],
  houses: [0, 0, 0, 0], farm: [0, 0, 0, 0], lumber_mill: [12.3, 11.6, 1.1, 1], quarry: [1.2, 11.8, 1.2, 1.2], iron_mine: [0.6, 0.8, 1.4, 1.4],
  harbor: [0, 0, 0, 0], roads: [0, 0, 0, 0], fortress: [0, 0, 0, 0],
};
const SKY = { arctic: ['#cfd6dc', '#eef0ee'], cold: ['#b9c9d4', '#e9ece6'], temperate: ['#a9c6da', '#efe9d6'], warm: ['#c9d6d8', '#f3e6c6'], hot: ['#e6d3a6', '#f6ead0'] };
const GROUND = { plains: '#c8bf86', fertile: '#a9bf78', forest: '#8ea46c', hills: '#c0a97e', mountains: '#b0a696', steppe: '#d2c290', tundra: '#cfd0c2', taiga: '#8a9c84', desert: '#e3cd98' };

export function openSettlement(app, pid) {
  const s = app.state, p = s.provinces[pid];
  const cv = h('canvas', { class: 'settle-cv', width: W, height: H });
  const info = h('div', { class: 'small muted settle-info' }, 'Hover a building to see what it is.');
  const k = p.owner != null ? s.kingdoms[p.owner] : null;
  const hidden = fogged(s, pid);
  const head = h('div', { class: 'row' }, h('h2', { class: 'grow' }, p.name), k ? kchip(app, k.id) : h('span', { class: 'muted' }, p.type === 'independent' ? 'Free city' : p.type === 'barbarian' ? 'Barbarian camp' : 'Unclaimed'));
  const sub = h('div', { class: 'small muted' }, `${nice(p.terrain)} · ${p.climate || 'temperate'} climate · ${SEASONS[seasonOf(s.day)].name.toLowerCase()}${p.owner != null && !hidden ? ` · population ${fmtNum(p.pop)}` : ''}`);
  const m = modal(h('div', { class: 'settle' }, head, sub, cv, info));
  m.box.style.width = 'min(1050px, 94vw)'; m.box.style.maxHeight = '94vh';
  const g = cv.getContext('2d');
  const hits = drawSettlement(g, s, p, hidden);
  cv.addEventListener('mousemove', (e) => {
    const r = cv.getBoundingClientRect(); const x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
    const hit = hits.slice().reverse().find((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
    info.textContent = hit ? `${BUILDINGS[hit.id].name}, level ${hit.level}: ${BUILDINGS[hit.id].desc}` : 'Hover a building to see what it is.';
  });
  return m;
}

/** Draws the scene; returns hover boxes [{id, level, x0, y0, x1, y1}]. Pure canvas, no DOM (testable). */
export function drawSettlement(g, s, p, hidden = false) {
  const hits = []; const rnd = mulberry(hashStr(p.name + p.id));
  const climate = p.climate || 'temperate'; const season = seasonOf(s.day);
  const snowy = season === 'winter' && (climate === 'arctic' || climate === 'cold');
  const k = p.owner != null ? s.kingdoms[p.owner] : null;
  const c1 = k?.flag ? colorHex(k.flag.colors[0]) : '#8a2a20', c2 = k?.flag ? colorHex(k.flag.colors[1]) : '#e8d8a8';
  const L = (id) => (hidden || p.owner == null ? 0 : p.buildings?.[id] || 0);
  // sky and paper
  const sky = SKY[climate] || SKY.temperate; const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, sky[0]); gr.addColorStop(0.55, sky[1]); gr.addColorStop(1, '#e9dfc4');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // distant hills / mountains by terrain
  g.fillStyle = 'rgba(90,80,60,.18)'; g.strokeStyle = 'rgba(58,42,24,.35)'; g.lineWidth = 1.2;
  const peaks = p.terrain === 'mountains' ? 1.8 : p.terrain === 'hills' ? 1 : 0.5;
  const HZ = OY - 12; g.beginPath(); g.moveTo(0, HZ); for (let x = 0; x <= W; x += 40) g.lineTo(x, HZ - (Math.sin(x * 0.013 + p.id) + 1) * 22 * peaks - rnd() * 10 * peaks); g.lineTo(W, HZ + 14); g.lineTo(0, HZ + 14); g.closePath(); g.fill(); g.stroke();
  // ground diamond
  const ground = snowy ? '#eef0ec' : seasonalGround(GROUND[p.terrain] || '#c8bf86', season, climate); // 1.2: ground follows the season
  // surrounding countryside fading into the paper
  const fg = g.createLinearGradient(0, HZ + 14, 0, H); fg.addColorStop(0, ground + '88'); fg.addColorStop(1, ground + '22'); g.fillStyle = fg; g.fillRect(0, HZ + 14, W, H - HZ - 14);
  tile(g, 0, 0, 14, 14, ground, 'rgba(58,42,24,.5)');
  for (let i = 0; i < 260; i++) { const [x, y] = iso(rnd() * 14, rnd() * 14); g.fillStyle = `rgba(60,50,30,${0.05 + rnd() * 0.07})`; g.fillRect(x, y, 2, 1); } // grass flecks
  // water: harbor or coast along the south-west edge, river through the land
  if (p.coastal || p.lakeside) tile(g, -3, 11.5, 17, 4, snowy ? '#9fb6c4' : '#7fa6bd', 'rgba(58,42,24,.5)');
  if (p.river) { g.strokeStyle = '#7fa6bd'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); let [x, y] = iso(14, 3); g.moveTo(x, y); for (let t = 0; t <= 1; t += 0.1) { const [a, b] = iso(14 - t * 14, 3 + Math.sin(t * 3) * 1.5 + t * 2); g.lineTo(a, b); } g.stroke(); g.strokeStyle = 'rgba(58,42,24,.4)'; g.lineWidth = 1; g.stroke(); }
  const items = []; // depth-sorted drawables
  // trees and rocks around the edges (fewer where the town grows)
  const forest = p.terrain === 'forest' || p.terrain === 'taiga' ? 26 : 9;
  for (let i = 0; i < forest; i++) { const x = rnd() * 14, y = rnd() * 14; if (Math.hypot(x - 7, y - 7) < 4.5 + (L('houses') > 0 ? 1.5 : 0)) continue; if ((p.coastal || p.lakeside) && y > 11.2) continue; items.push({ d: x + y, f: () => tree(g, x, y, p.terrain === 'taiga' || climate === 'cold' || climate === 'arctic', snowy, season) }); }
  if (p.owner == null || hidden) {
    // unclaimed or unseen: empty land (a barbarian camp shows tents)
    if (p.type === 'barbarian' && !hidden) for (let i = 0; i < 5; i++) { const x = 6 + rnd() * 2.5, y = 6 + rnd() * 2.5; items.push({ d: x + y, f: () => tent(g, x, y) }); }
    if (p.type === 'independent' && !hidden) for (let i = 0; i < 9; i++) { const x = 5.5 + rnd() * 3, y = 5.5 + rnd() * 3; items.push({ d: x + y, f: () => box(g, x, y, 0.7, 0.6, 14, 'wood', c1, c2, 1) }); }
    items.sort((a, b) => a.d - b.d).forEach((it) => it.f());
    paper(g, rnd); if (hidden) { g.fillStyle = 'rgba(40,30,20,.35)'; g.fillRect(0, 0, W, H); g.fillStyle = '#3a2a18'; g.font = 'italic 22px Georgia, serif'; g.textAlign = 'center'; g.fillText('Hidden by the fog of war', W / 2, H / 2); }
    return hits;
  }
  // roads: dirt tracks to paved streets
  const R = L('roads');
  if (R > 0 || L('palace') > 0) {
    g.strokeStyle = R >= 7 ? '#b9b2a2' : R >= 4 ? '#c4b391' : '#b59c70'; g.lineWidth = 6 + R * 0.8; g.lineCap = 'round';
    for (const [a, b] of [[[0.5, 7.6], [13.5, 7.6]], [[7.6, 0.5], [7.6, 13.5]]]) { g.beginPath(); g.moveTo(...iso(...a)); g.lineTo(...iso(...b)); g.stroke(); }
    if (R >= 4) { g.strokeStyle = 'rgba(58,42,24,.35)'; g.lineWidth = 1; g.setLineDash([3, 4]); for (const [a, b] of [[[0.5, 7.6], [13.5, 7.6]], [[7.6, 0.5], [7.6, 13.5]]]) { g.beginPath(); g.moveTo(...iso(...a)); g.lineTo(...iso(...b)); g.stroke(); } g.setLineDash([]); }
  }
  // farms: fields that multiply with level
  const F = L('farm');
  for (let i = 0; i < Math.min(10, F); i++) { const x = 0.4 + (i % 5) * 1.4, y = 10.6 + Math.floor(i / 5) * 1.5; if ((p.coastal || p.lakeside) && y > 11) { field(g, 11 + (i % 3) * 1.0, 0.4 + Math.floor(i / 3) * 1.3, season, snowy); } else field(g, x, y, season, snowy); }
  if (F > 0) pushHit(hits, 'farm', F, 1.2, 10.8, 2, 2);
  // harbor: piers and boats
  const Hb = L('harbor');
  if (Hb > 0) { for (let i = 0; i < Math.min(5, 1 + Math.floor(Hb / 2)); i++) { const x = 3 + i * 2.2; pier(g, x, 11.6, Hb, c1); } pushHit(hits, 'harbor', Hb, 3, 11.6, 5, 2); }
  // houses: a cluster that grows with level
  const Ho = L('houses');
  const hcount = Math.min(34, Ho * 3 + (p.pop > 5000 ? 3 : 1));
  for (let i = 0; i < hcount; i++) { const a = rnd() * Math.PI * 2, r = 2.2 + rnd() * (1.5 + Ho * 0.32); const x = 7 + Math.cos(a) * r, y = 7 + Math.sin(a) * r; if (x < 0.3 || y < 0.3 || x > 13.3 || y > 13.3) continue; if ((p.coastal || p.lakeside) && y > 11.2) continue;
    items.push({ d: x + y, f: () => box(g, x, y, 0.55, 0.5, 12 + rnd() * 6, stage(Ho), c1, c2, Ho, true) }); }
  if (Ho > 0) pushHit(hits, 'houses', Ho, 9.5, 4.2, 1.5, 1.5);
  // the fortress: palisade, then stone curtain walls with a gatehouse (walls only)
  const Fo = L('fortress'); if (Fo > 0) items.push({ d: 0, f: () => walls(g, Fo, c1, c2), wall: true }), pushHit(hits, 'fortress', Fo, 3.2, 3.2, 1, 1);
  // regular buildings
  for (const id of Object.keys(PLOTS)) {
    const lv = L(id); if (!lv) continue; const [x, y, w, d] = PLOTS[id]; if (!w) continue;
    const scale = 0.8 + Math.min(10, lv) * 0.035;
    items.push({ d: x + y + w + d, f: () => building(g, id, x, y, w * scale, d * scale, lv, c1, c2, snowy) });
    pushHit(hits, id, lv, x, y, w, d);
  }
  // 1.3: the baron's banner in the house colours beside the realm's (crown land shows none)
  const baronH = p.baron && !p.direct && s.houses ? s.houses[p.baron] : null;
  if (baronH && k && p.id !== k.capital) items.push({ d: 12.2, f: () => banner(g, iso(10.6, 1.6, 0), houseColor(baronH), c2) });
  items.filter((i) => i.wall).forEach((i) => i.f());
  items.filter((i) => !i.wall).sort((a, b) => a.d - b.d).forEach((it) => it.f());
  if (snowy) { g.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 160; i++) g.fillRect(rnd() * W, rnd() * H, 2, 2); }
  paper(g, rnd);
  return hits;
}
function pushHit(hits, id, level, x, y, w, d) { const [ax, ay] = iso(x, y), [bx, by] = iso(x + w, y + d); hits.push({ id, level, x0: Math.min(ax, bx) - 30, x1: Math.max(ax, bx) + 30, y0: Math.min(ay, by) - 60, y1: Math.max(ay, by) + 10 }); }
const stage = (lv) => (lv >= 7 ? 'stone' : lv >= 4 ? 'mixed' : 'wood');

// ------------------------------------------------------------------ primitives
function tile(g, x, y, w, d, fill, stroke) { g.beginPath(); g.moveTo(...iso(x, y)); g.lineTo(...iso(x + w, y)); g.lineTo(...iso(x + w, y + d)); g.lineTo(...iso(x, y + d)); g.closePath(); g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.2; g.stroke(); } }
function face(g, pts, fill) { g.beginPath(); g.moveTo(...pts[0]); for (const q of pts.slice(1)) g.lineTo(...q); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.1; g.stroke(); }
const MAT = { wood: ['#b48d5c', '#9a7448', '#c9a65e'], mixed: ['#bdb4a2', '#a39a88', '#a8603e'], stone: ['#d2c9b6', '#b3a993', '#8a4a36'] };
/** An isometric box with a roof. kind 'gable' | 'flat' | 'spire' | 'dome'. */
function box(g, x, y, w, d, ht, st, c1, c2, lv, small = false, kind = 'gable') {
  const [wallL, wallR, roof] = MAT[st];
  const A = iso(x, y + d), B = iso(x + w, y + d), C = iso(x + w, y), Dp = iso(x, y);
  const up = (q, z) => [q[0], q[1] - z];
  // stone footing for mixed: lower band grey
  face(g, [A, B, up(B, ht), up(A, ht)], wallL);
  face(g, [B, C, up(C, ht), up(B, ht)], wallR);
  if (st === 'mixed') { g.fillStyle = 'rgba(150,145,135,.9)'; for (const [p0, p1] of [[A, B], [B, C]]) { g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.lineTo(...up(p1, ht * 0.4)); g.lineTo(...up(p0, ht * 0.4)); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke(); } }
  if (st === 'wood' && !small) { g.strokeStyle = 'rgba(58,42,24,.45)'; g.lineWidth = 0.7; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(...up(A, ht * i / 4)); g.lineTo(...up(B, ht * i / 4)); g.stroke(); } }
  if (st === 'stone' && !small) { g.strokeStyle = 'rgba(58,42,24,.3)'; g.lineWidth = 0.6; for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(...up(B, ht * i / 5)); g.lineTo(...up(C, ht * i / 5)); g.stroke(); } }
  // windows / door
  g.fillStyle = '#3a2a18'; const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; g.fillRect(mid[0] - 2, mid[1] - Math.min(9, ht * 0.45), 4, Math.min(9, ht * 0.45));
  const top = [up(A, ht), up(B, ht), up(C, ht), up(Dp, ht)];
  if (kind === 'flat') { face(g, top, wallR); battlements(g, top); }
  else if (kind === 'spire' || kind === 'dome') {
    face(g, top, roof);
    const cx = (top[0][0] + top[2][0]) / 2, cy = (top[0][1] + top[2][1]) / 2, r = Math.max(6, (B[0] - A[0]) * 0.35);
    if (kind === 'dome') { g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.closePath(); g.fillStyle = st === 'stone' ? '#7d8f9a' : roof; g.fill(); g.strokeStyle = INK; g.stroke(); }
    else { g.beginPath(); g.moveTo(cx - r * 0.6, cy); g.lineTo(cx, cy - r * 3.2 - lv * 2); g.lineTo(cx + r * 0.6, cy); g.closePath(); g.fillStyle = roof; g.fill(); g.strokeStyle = INK; g.stroke(); }
  } else {
    // gable roof along x
    const rh = Math.max(6, (B[0] - A[0]) * 0.32);
    const m1 = [(top[0][0] + top[3][0]) / 2, (top[0][1] + top[3][1]) / 2 - rh], m2 = [(top[1][0] + top[2][0]) / 2, (top[1][1] + top[2][1]) / 2 - rh];
    face(g, [top[0], top[1], m2, m1], roof);
    face(g, [top[1], top[2], m2], shade(roof));
    if (st === 'wood' && !small) { g.strokeStyle = 'rgba(90,70,30,.5)'; g.lineWidth = 0.6; for (let i = 1; i < 5; i++) { const t = i / 5; g.beginPath(); g.moveTo(top[0][0] + (top[1][0] - top[0][0]) * t, top[0][1] + (top[1][1] - top[0][1]) * t); g.lineTo(m1[0] + (m2[0] - m1[0]) * t, m1[1] + (m2[1] - m1[1]) * t); g.stroke(); } }
  }
  if (lv >= 7 && !small) banner(g, up(C, ht + 4), c1, c2);
}
function shade(hex) { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.max(0, Math.round(v * 0.82)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
function battlements(g, top) { g.fillStyle = '#b3a993'; for (let t = 0.05; t < 1; t += 0.22) { const x = top[0][0] + (top[1][0] - top[0][0]) * t, y = top[0][1] + (top[1][1] - top[0][1]) * t; g.fillRect(x - 2, y - 5, 4, 5); g.strokeStyle = INK; g.lineWidth = 0.6; g.strokeRect(x - 2, y - 5, 4, 5); } }
function banner(g, [x, y], c1, c2) { g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 22); g.stroke(); g.fillStyle = c1; g.beginPath(); g.moveTo(x, y - 22); g.lineTo(x + 14, y - 18); g.lineTo(x, y - 13); g.closePath(); g.fill(); g.stroke(); g.fillStyle = c2; g.fillRect(x + 1, y - 19, 5, 3); }
function building(g, id, x, y, w, d, lv, c1, c2, snowy) {
  const st = stage(lv); const ht = 16 + lv * 2.4;
  switch (id) {
    case 'palace': box(g, x, y, w, d, ht + 14, st, c1, c2, lv, false, lv >= 4 ? 'flat' : 'gable'); if (lv >= 4) { box(g, x - 0.2, y - 0.2, 0.6, 0.6, ht + 30, st, c1, c2, lv, true, 'spire'); box(g, x + w - 0.4, y - 0.2, 0.6, 0.6, ht + 30, st, c1, c2, lv, true, 'spire'); } banner(g, iso(x + w / 2, y + d / 2, ht + 26), c1, c2); break;
    case 'temple': box(g, x, y, w, d, ht + 6, st, c1, c2, lv, false, 'spire'); break;
    case 'university': box(g, x, y, w, d, ht + 4, st, c1, c2, lv, false, 'dome'); break;
    case 'academy': case 'barracks': box(g, x, y, w, d, ht, st, c1, c2, lv, false, lv >= 4 ? 'flat' : 'gable'); break;
    case 'market': for (let i = 0; i < 2 + Math.min(4, Math.floor(lv / 2)); i++) stall(g, x + (i % 3) * 0.55, y + Math.floor(i / 3) * 0.7, i % 2 ? c1 : '#d8c48a'); break;
    case 'training_grounds': tile(g, x, y, w, d, snowy ? '#e6e6e0' : '#cdb68a', INK); for (let i = 0; i < Math.min(8, lv); i++) { const [px, py] = iso(x + 0.3 + (i % 4) * 0.4, y + 0.3 + Math.floor(i / 4) * 0.5); g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - 9); g.moveTo(px - 3, py - 6); g.lineTo(px + 3, py - 6); g.stroke(); } break;
    case 'archery_range': tile(g, x, y, w, d, snowy ? '#e6e6e0' : '#bfae80', INK); for (let i = 0; i < Math.min(4, 1 + Math.floor(lv / 3)); i++) { const [px, py] = iso(x + w - 0.2, y + 0.3 + i * 0.3); g.fillStyle = '#e8dcc0'; g.beginPath(); g.arc(px, py - 7, 5, 0, 7); g.fill(); g.strokeStyle = '#a03020'; g.lineWidth = 1.5; g.beginPath(); g.arc(px, py - 7, 2.5, 0, 7); g.stroke(); } box(g, x, y, 0.5, 0.5, 12, st, c1, c2, lv, true); break;
    case 'stables': box(g, x, y, w, d, ht - 4, st, c1, c2, lv); fence(g, x - 0.1, y + d + 0.1, w + 0.4); break;
    case 'siege_workshop': box(g, x, y, w, d, ht - 2, st, c1, c2, lv); { const [px, py] = iso(x + w + 0.3, y + d / 2); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(px - 8, py); g.lineTo(px + 8, py); g.moveTo(px, py); g.lineTo(px + 10, py - 18); g.stroke(); } break;
    case 'arsenal': box(g, x, y, w, d, ht, 'stone', c1, c2, lv, false, 'flat'); { const [px, py] = iso(x + w + 0.2, y + d); g.fillStyle = '#2a2420'; g.fillRect(px - 8, py - 4, 14, 4); g.beginPath(); g.arc(px - 6, py, 3, 0, 7); g.arc(px + 4, py, 3, 0, 7); g.fill(); } break;
    case 'lumber_mill': box(g, x, y, w, d, ht - 4, 'wood', c1, c2, lv); for (let i = 0; i < Math.min(5, lv); i++) { const [px, py] = iso(x - 0.3, y + 0.2 + i * 0.2); g.fillStyle = '#9a7448'; g.beginPath(); g.ellipse(px, py - i, 9, 3, 0, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke(); } break;
    case 'quarry': tile(g, x, y, w + lv * 0.08, d + lv * 0.08, '#a8a090', INK); for (let i = 0; i < 3 + lv; i++) { const [px, py] = iso(x + (i * 0.37) % w, y + (i * 0.61) % d); g.fillStyle = '#8c8578'; g.fillRect(px - 3, py - 3, 6, 4); g.strokeStyle = INK; g.lineWidth = 0.6; g.strokeRect(px - 3, py - 3, 6, 4); } break;
    case 'iron_mine': { const [px, py] = iso(x + w / 2, y + d / 2); g.fillStyle = '#9a8a74'; g.beginPath(); g.moveTo(px - 40, py + 10); g.quadraticCurveTo(px, py - 34 - lv * 2, px + 40, py + 10); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.1; g.stroke(); g.fillStyle = '#2a2018'; g.beginPath(); g.arc(px, py + 6, 8, Math.PI, 0); g.fill(); if (lv >= 4) { g.strokeStyle = '#6a5034'; g.lineWidth = 2; g.beginPath(); g.moveTo(px + 9, py + 8); g.lineTo(px + 30, py + 14); g.stroke(); } } break;
    case 'warehouse': box(g, x, y, w, d, ht - 6, st, c1, c2, lv); break;
    default: box(g, x, y, w, d, ht, st, c1, c2, lv);
  }
}
function stall(g, x, y, awning) { box(g, x, y, 0.45, 0.4, 8, 'wood', awning, awning, 1, true); const [px, py] = iso(x + 0.22, y + 0.2, 13); g.fillStyle = awning; g.beginPath(); g.moveTo(px - 10, py); g.lineTo(px + 10, py); g.lineTo(px + 7, py - 6); g.lineTo(px - 7, py - 6); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke(); }
function fence(g, x, y, len) { g.strokeStyle = INK; g.lineWidth = 0.9; const [ax, ay] = iso(x, y), [bx, by] = iso(x + len, y); g.beginPath(); g.moveTo(ax, ay - 5); g.lineTo(bx, by - 5); g.stroke(); for (let t = 0; t <= 1; t += 0.2) { g.beginPath(); g.moveTo(ax + (bx - ax) * t, ay + (by - ay) * t); g.lineTo(ax + (bx - ax) * t, ay + (by - ay) * t - 7); g.stroke(); } }
function field(g, x, y, season, snowy) {
  const col = snowy ? '#e8e8e2' : season === 'autumn' ? '#d9b45a' : season === 'summer' ? '#b9b462' : season === 'spring' ? '#93b066' : '#b0a07a';
  tile(g, x, y, 1.2, 1.2, col, 'rgba(58,42,24,.55)');
  g.strokeStyle = 'rgba(58,42,24,.3)'; g.lineWidth = 0.7; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(...iso(x + i * 0.2, y)); g.lineTo(...iso(x + i * 0.2, y + 1.2)); g.stroke(); }
}
function pier(g, x, y, lv, c1) {
  tile(g, x, y, 0.4, 1.8, '#a88a5c', INK);
  if (lv >= 2) { const [px, py] = iso(x + 0.9, y + 1.2); g.fillStyle = '#6b4a2a'; g.beginPath(); g.moveTo(px - 14, py); g.lineTo(px + 14, py); g.lineTo(px + 9, py + 6); g.lineTo(px - 9, py + 6); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.9; g.stroke(); g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - 22); g.stroke(); g.fillStyle = lv >= 7 ? c1 : '#e8dcc0'; g.beginPath(); g.moveTo(px + 1, py - 21); g.quadraticCurveTo(px + 12, py - 12, px + 1, py - 3); g.closePath(); g.fill(); g.stroke(); }
}
function tree(g, x, y, conifer, snowy, season) {
  const [px, py] = iso(x, y); g.strokeStyle = INK; g.lineWidth = 1;
  g.fillStyle = '#6b4a2a'; g.fillRect(px - 1.5, py - 8, 3, 8);
  if (conifer) { g.fillStyle = snowy ? '#e8eee8' : '#4f6e4a'; g.beginPath(); g.moveTo(px - 8, py - 6); g.lineTo(px, py - 30); g.lineTo(px + 8, py - 6); g.closePath(); g.fill(); g.stroke(); }
  else { g.fillStyle = snowy ? '#d8dcd4' : season === 'autumn' ? '#c48a3a' : season === 'winter' ? '#9a8a6a' : '#6f8f4f'; g.beginPath(); g.arc(px, py - 16, 9, 0, 7); g.fill(); g.stroke(); }
}
function tent(g, x, y) { const [px, py] = iso(x, y); g.fillStyle = '#9a6a4a'; g.beginPath(); g.moveTo(px - 12, py); g.lineTo(px, py - 18); g.lineTo(px + 12, py); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); }
function walls(g, lv, c1, c2) {
  // ring at radius growing slightly with level; palisade (1-3), stone with timber hoardings (4-6), dressed stone (7-10)
  const r = 4.6 + lv * 0.12, x0 = 7 - r, y0 = 7 - r, x1 = 7 + r, y1 = 7 + r; const st = stage(lv); const ht = 10 + lv * 2;
  const fill = st === 'wood' ? '#9a7448' : st === 'mixed' ? '#b3a993' : '#cfc6b2';
  const seg = (a, b) => { const A = iso(...a), B = iso(...b); face(g, [A, B, [B[0], B[1] - ht], [A[0], A[1] - ht]], fill);
    if (st === 'wood') { g.strokeStyle = INK; g.lineWidth = 0.7; for (let t = 0; t <= 1; t += 0.05) { const x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t; g.beginPath(); g.moveTo(x, y - ht); g.lineTo(x, y - ht - 4); g.stroke(); } }
    else { g.fillStyle = fill; for (let t = 0.02; t < 1; t += 0.06) { const x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t; g.fillRect(x - 2, y - ht - 4, 4, 4); g.strokeStyle = INK; g.lineWidth = 0.5; g.strokeRect(x - 2, y - ht - 4, 4, 4); } } };
  seg([x0, y0], [x1, y0]); seg([x0, y0], [x0, y1]); seg([x1, y0], [x1, y1]); seg([x0, y1], [x1, y1]);
  // gatehouse on the south side
  const [gx, gy] = iso(7.6, y1); g.fillStyle = '#3a2a18'; g.beginPath(); g.arc(gx, gy - 6, 6, Math.PI, 0); g.lineTo(gx + 6, gy); g.lineTo(gx - 6, gy); g.fill();
  if (lv >= 7) banner(g, [gx, gy - ht - 2], c1, c2);
}
function paper(g, rnd) {
  // parchment grain and a soft vignette
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(110,85,50,${rnd() * 0.05})`; g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1); }
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.65); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(90,60,30,.35)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
}
function hashStr(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
