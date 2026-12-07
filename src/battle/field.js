// Tactical battlefield generation (patch 1.1). The field mirrors the campaign province where the battle happens:
// its terrain mix (forest, hills, rocks), climate (ground colour, snow, dunes), river with fords, a coast or lake
// shore, and for sieges a castle whose walls scale with the fortress level (walls only, no towers).
import { seasonalGround } from '../world/seasons.js';
import { Rng, hashString } from '../core/rng.js';

export const FW = 1200, FH = 800, CELL = 20, GW = FW / CELL, GH = FH / CELL;
// cell kinds
export const K = { open: 0, forest: 1, rock: 2, river: 3, ford: 4, water: 5, wall: 6, gate: 7, road: 8 };
export const PASSABLE = (k) => k === K.open || k === K.forest || k === K.ford || k === K.road;
export const MOVE_COST = { 0: 1, 1: 1.7, 2: 99, 3: 99, 4: 2.4, 5: 99, 6: 99, 7: 99, 8: 0.9 };

const GROUND = {
  plains: '#9fae62', fertile: '#86a957', forest: '#6f9251', hills: '#a49a63', mountains: '#9b927f', steppe: '#bdb178',
  tundra: '#c9cdc0', taiga: '#7d957c', desert: '#dcc58f',
};

/**
 * Build a field. opts: { province, seed, siege: { level, wallRatio } | null }
 * Returns { kind[], elev[], hp[], ground, climate, river, coast, castle, snow, dunes, label }
 */
export function makeField(opts) {
  const p = opts.province || { terrain: 'plains', mix: { plains: 1 } };
  const rng = new Rng(hashString('field:' + (opts.seed ?? '') + ':' + (p.id ?? 0)));
  const N = GW * GH;
  const kind = new Uint8Array(N), elev = new Float32Array(N), hp = new Float32Array(N), maxHp = new Float32Array(N);
  const at = (x, y) => y * GW + x;
  const inb = (x, y) => x >= 0 && y >= 0 && x < GW && y < GH;
  const mix = p.mix || { [p.terrain]: 1 };
  const share = (t) => mix[t] || 0;
  const blob = (cx, cy, r, fn) => { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (inb(x, y)) { const d = Math.hypot(x - cx, y - cy) / r; if (d < 1) fn(at(x, y), d); } };
  // keep deployment zones (top and bottom strips) fairly clear so armies can form up
  const deployClear = (y) => y < 4 || y > GH - 5;
  // hills: elevation blobs
  const hilly = share('hills') + share('mountains') * 1.3 + (p.terrain === 'hills' ? 0.3 : 0) + (p.terrain === 'mountains' ? 0.5 : 0);
  const nHills = Math.round(1 + hilly * 6 + rng.next() * 2);
  for (let i = 0; i < nHills; i++) {
    const cx = rng.float(4, GW - 4), cy = rng.float(6, GH - 6), r = rng.float(4, 9);
    blob(cx, cy, r, (j, d) => { elev[j] = Math.min(1, elev[j] + (1 - d * d) * rng.float(0.5, 0.9)); });
  }
  // rocks (mountain land): impassable outcrops
  const rocky = share('mountains') + (p.terrain === 'mountains' ? 0.4 : 0) + (p.pass ? 0.3 : 0);
  for (let i = 0; i < Math.round(rocky * 8); i++) {
    const cx = rng.float(3, GW - 3), cy = rng.float(8, GH - 8), r = rng.float(1.5, 3.5);
    blob(cx, cy, r, (j, d) => { if (d < 0.8) kind[j] = K.rock; });
  }
  // a mountain pass narrows the field: rock walls on both sides
  if (p.pass) for (let y = 6; y < GH - 6; y++) { const w = 8 + Math.round(Math.sin(y * 0.4) * 2); for (let x = 0; x < w; x++) { kind[at(x, y)] = K.rock; kind[at(GW - 1 - x, y)] = K.rock; } }
  // forests
  const woody = share('forest') + share('taiga') + (p.terrain === 'forest' || p.terrain === 'taiga' ? 0.35 : 0);
  for (let i = 0; i < Math.round(woody * 14 + rng.next() * 2); i++) {
    const cx = rng.float(2, GW - 2), cy = rng.float(5, GH - 5), r = rng.float(2, 6);
    blob(cx, cy, r, (j, d) => { if (kind[j] === K.open && d < 0.9 + rng.next() * 0.2) kind[j] = K.forest; });
  }
  // coast or lake shore along one side
  let coast = null;
  if (p.coastal || p.lakeside) {
    coast = rng.chance(0.5) ? 'left' : 'right';
    for (let y = 0; y < GH; y++) { const w = 3 + Math.round(2 + Math.sin(y * 0.3 + rng.next()) * 1.5); for (let x = 0; x < w; x++) kind[at(coast === 'left' ? x : GW - 1 - x, y)] = K.water; }
  }
  // river across the middle (between the armies) with fords
  let river = null;
  if (p.river && !opts.siege) {
    river = []; let y = GH / 2 + rng.float(-3, 3);
    for (let x = 0; x < GW; x++) {
      y += rng.float(-0.6, 0.6);
      y = Math.max(GH / 2 - 6, Math.min(GH / 2 + 6, y));
      river.push(y);
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.round(y) + dy;
        if (inb(x, yy) && kind[at(x, yy)] !== K.water) {
          kind[at(x, yy)] = K.river;
          elev[at(x, yy)] = 0;
        }
      }
    }
    const nf = rng.int(2, 3);
    for (let f = 0; f < nf; f++) {
      const fx = Math.round(GW * (f + 1) / (nf + 1) + rng.float(-4, 4));
      for (let x = fx - 2; x <= fx + 2; x++) for (let dy = -2; dy <= 2; dy++) {
        const yy = Math.round(river[Math.max(0, Math.min(GW - 1, x))]) + dy;
        if (inb(x, yy) && kind[at(x, yy)] === K.river) kind[at(x, yy)] = K.ford;
      }
    }
  }
  // castle (sieges): walls only. Level 1 = small wooden palisade ... level 10 = huge double stone walls.
  let castle = null;
  if (opts.siege) {
    const L = Math.max(1, Math.min(10, opts.siege.level || 1));
    const hw = Math.round(7 + L * 0.9), hh = Math.round(5 + L * 0.55); // half size in cells
    const cx = GW / 2, cy = Math.round(GH * 0.3);
    const thick = L >= 4 ? 2 : 1, double = L >= 7;
    const material = L <= 2 ? 'wood' : L <= 7 ? 'stone' : 'great';
    const cellHp = (60 + 55 * L) * (thick === 2 ? 1.4 : 1) * Math.max(0.1, opts.siege.wallRatio ?? 1);
    const rings = [{ hw, hh }]; if (double) rings.push({ hw: hw + 4, hh: hh + 3 });
    // clear the castle area of forest/rock/water
    for (let y = cy - hh - 6; y <= cy + hh + 6; y++) for (let x = cx - hw - 6; x <= cx + hw + 6; x++) if (inb(x, y) && kind[at(x, y)] !== K.water) { kind[at(x, y)] = K.open; elev[at(x, y)] *= 0.3; }
    const gates = [];
    for (const r of rings) {
      for (let y = cy - r.hh; y <= cy + r.hh; y++) for (let x = cx - r.hw; x <= cx + r.hw; x++) {
        const edge = Math.min(x - (cx - r.hw), (cx + r.hw) - x, y - (cy - r.hh), (cy + r.hh) - y);
        if (edge < 0 || edge >= thick || !inb(x, y)) continue;
        const j = at(x, y);
        const isGate = y > cy && Math.abs(x - cx + 0.5) <= 1 && (cy + r.hh) - y < thick; // south gate, 2 cells wide
        kind[j] = isGate ? K.gate : K.wall; hp[j] = maxHp[j] = isGate ? cellHp * 2 : cellHp;
        if (isGate) gates.push(j);
      }
    }
    // a road from the gate to the attackers' edge
    for (let y = cy + hh + 1; y < GH; y++) for (const x of [cx - 1, cx]) if (inb(x, y) && (kind[at(x, y)] === K.open || kind[at(x, y)] === K.forest)) kind[at(x, y)] = K.road;
    castle = { level: L, cx: cx * CELL, cy: cy * CELL, hw: hw * CELL, hh: hh * CELL, rings: rings.map((r) => ({ hw: r.hw * CELL, hh: r.hh * CELL })), thick, double, material, gates, cellHp };
  }
  // deployment strips: thin out obstacles so blocks can stand there
  for (let y = 0; y < GH; y++) if (deployClear(y)) for (let x = 0; x < GW; x++) { const j = at(x, y); if (kind[j] === K.rock || kind[j] === K.forest) kind[j] = K.open; }
  const climate = p.climate || 'temperate';
  return {
    kind, elev, hp, maxHp, ground: seasonalGround(GROUND[p.terrain] || GROUND.plains, opts.season, climate), season: opts.season || null, terrain: p.terrain, climate, // 1.2: ground follows season and climate
    snow: climate === 'arctic' || p.terrain === 'tundra' || (opts.season === 'winter' && climate === 'cold'), dunes: p.terrain === 'desert', river, coast, castle,
    label: `${p.name || 'Battlefield'} · ${p.terrain}${p.river ? ', river' : ''}${p.coastal ? ', coast' : ''}${castle ? `, castle level ${castle.level}` : ''}`,
  };
}
export const cellAt = (x, y) => { const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL); return cx < 0 || cy < 0 || cx >= GW || cy >= GH ? -1 : cy * GW + cx; };

/** True when a straight walk from (sx,sy) to (tx,ty) crosses only passable cells. */
export function clearLine(field, sx, sy, tx, ty, passFn) {
  const n = Math.ceil(Math.hypot(tx - sx, ty - sy) / (CELL / 2));
  for (let i = 1; i <= n; i++) { const c = cellAt(sx + (tx - sx) * i / n, sy + (ty - sy) * i / n); if (c >= 0 && !passFn(field.kind[c], c)) return false; }
  return true;
}
/** A* on the cell grid. passFn(kind, cellIndex) -> bool. Returns waypoints in field coordinates (excluding start). */
export function findPath(field, sx, sy, tx, ty, passFn) {
  const s = cellAt(sx, sy), t = cellAt(tx, ty); if (s < 0 || t < 0) return [[tx, ty]];
  if (clearLine(field, sx, sy, tx, ty, passFn)) return [[tx, ty]];
  const N = GW * GH, g = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = [[0, s]]; g[s] = 0;
  const push = (d, i) => {
    heap.push([d, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const pp = (k - 1) >> 1;
      if (heap[pp][0] <= heap[k][0]) break;
      [heap[pp], heap[k]] = [heap[k], heap[pp]];
      k = pp;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  const hx = (i) => Math.hypot(i % GW - t % GW, ((i / GW) | 0) - ((t / GW) | 0));
  let iter = 0, best = s, bh = hx(s);
  while (heap.length && iter++ < 6000) {
    const [, c] = pop(); if (closed[c]) continue; closed[c] = 1;
    if (c === t) break;
    const hc = hx(c); if (hc < bh) { bh = hc; best = c; }
    const x = c % GW, y = (c / GW) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= GW || Y >= GH) continue;
      const n = Y * GW + X; if (closed[n] || !passFn(field.kind[n], n)) continue;
      if (dx && dy && (!passFn(field.kind[y * GW + X], y * GW + X) || !passFn(field.kind[Y * GW + x], Y * GW + x))) continue; // no corner cutting
      const ng = g[c] + (dx && dy ? 1.414 : 1) * (MOVE_COST[field.kind[n]] || 1);
      if (ng < g[n]) { g[n] = ng; came[n] = c; push(ng + hx(n), n); }
    }
  }
  const goal = came[t] !== -1 || s === t ? t : best; // unreachable: get as close as possible
  if (goal === s) return null;
  const cells = []; for (let c = goal; c !== s && c !== -1; c = came[c]) cells.push(c); cells.reverse();
  // thin the path: keep turning points only
  const pts = []; let prevDir = null;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i], nx = cells[i + 1];
    const dir = nx === undefined ? null : nx - c;
    if (dir !== prevDir || nx === undefined) pts.push([(c % GW + 0.5) * CELL, (((c / GW) | 0) + 0.5) * CELL]);
    prevDir = dir;
  }
  if (pts.length && goal === t) pts[pts.length - 1] = [tx, ty];
  return pts;
}
