// Procedural, seeded world generation: terrain grid -> rivers/lakes -> provinces -> kingdoms/independents/barbarians.
// GEN_VERSION must be bumped whenever output for a given seed changes.
import { Rng } from '../core/rng.js';
import { makeNoise } from './noise.js';
import { TERRAIN, LAND_TERRAINS } from '../data/terrain.js';
import { PRESETS, PERSONALITY_IDS, SPECIAL_IDS, RELIGION_IDS } from '../data/politics.js';
import { kingdomName, placeName, CULTURE_IDS, barbarianName } from './names.js';

export const GEN_VERSION = 1;
export const WORLD_SIZES = {
  small:  { w: 180, h: 120, provCells: 40 },
  medium: { w: 240, h: 160, provCells: 44 },
  large:  { w: 300, h: 200, provCells: 50 },
};
const TID = { ocean: 0, lake: 1, plains: 2, fertile: 3, forest: 4, hills: 5, mountains: 6, steppe: 7 };
export const TERRAIN_BY_ID = ['ocean', 'lake', 'plains', 'fertile', 'forest', 'hills', 'mountains', 'steppe'];

export function resolvePreset(name, rng) {
  if (name !== 'random') return { ...PRESETS[name] || PRESETS.balanced, id: name };
  return { id: 'random', name: 'Random', landRatio: rng.float(0.42, 0.6), continents: rng.int(1, 4), resourceMult: rng.float(0.9, 1.3), specialChance: rng.float(0.08, 0.2), startArmyMult: rng.float(0.8, 2), barbarianDensity: rng.float(0.6, 1.6), independentShare: rng.float(0.2, 0.45), mountainBias: rng.float(0, 0.06) };
}

/** Generate terrain + province map. Returns { map, provinces } (pure data). */
export function generateGeography(seed, sizeKey = 'medium', presetName = 'balanced') {
  const rng = new Rng('geo:' + seed);
  const preset = resolvePreset(presetName, rng);
  const { w, h, provCells } = WORLD_SIZES[sizeKey] || WORLD_SIZES.medium;
  const N = w * h;
  const elev = makeNoise('e' + seed), moist = makeNoise('m' + seed), warp = makeNoise('w' + seed);
  // continent centres
  const centres = [];
  if (preset.continents <= 1) centres.push([0.5, 0.5, 0.62]);
  else for (let i = 0; i < preset.continents; i++) centres.push([rng.float(0.2, 0.8), rng.float(0.22, 0.78), rng.float(0.28, 0.42)]);
  const height = new Float32Array(N), wet = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = x / w, ny = y / h;
    const wx = nx + (warp(nx * 3, ny * 3, 3) - 0.5) * 0.25, wy = ny + (warp(nx * 3 + 9, ny * 3 + 9, 3) - 0.5) * 0.25;
    let mask = 0;
    for (const [cx, cy, r] of centres) {
      const dx = (wx - cx) / (r * (w > h ? 1 : h / w) * 1.25), dy = (wy - cy) / r;
      mask = Math.max(mask, 1 - Math.sqrt(dx * dx + dy * dy));
    }
    const e = elev(nx * 4.2, ny * 4.2 * (h / w) * 1.5, 6);
    const ridge = 1 - Math.abs(elev(nx * 7 + 31, ny * 7 + 17, 4) - 0.5) * 2; // ridged component for ranges
    height[y * w + x] = mask * 0.75 + e * 0.55 + ridge * 0.12 - Math.max(0, 0.04 - Math.min(nx, ny, 1 - nx, 1 - ny)) * 8;
    wet[y * w + x] = moist(nx * 5 + 50, ny * 5 + 50, 4);
  }
  // sea level by quantile
  const sorted = Array.from(height).sort((a, b) => a - b);
  const sea = sorted[Math.floor(N * (1 - preset.landRatio))];
  const landHeights = sorted.filter((v) => v > sea);
  const q = (p) => landHeights[Math.min(landHeights.length - 1, Math.floor(landHeights.length * p))];
  const mountainT = q(0.9 - (preset.mountainBias || 0)), hillT = q(0.76 - (preset.mountainBias || 0));
  const terr = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const v = height[i];
    if (v <= sea) { terr[i] = TID.ocean; continue; }
    const m = wet[i];
    if (v >= mountainT) terr[i] = TID.mountains;
    else if (v >= hillT) terr[i] = m > 0.58 ? TID.forest : TID.hills;
    else if (m > 0.6) terr[i] = TID.forest;
    else if (m > 0.5) terr[i] = TID.fertile;
    else if (m < 0.4) terr[i] = TID.steppe;
    else terr[i] = TID.plains;
  }
  const idx = (x, y) => y * w + x;
  const nb4 = (i) => { const x = i % w, y = (i / w) | 0, r = []; if (x > 0) r.push(i - 1); if (x < w - 1) r.push(i + 1); if (y > 0) r.push(i - w); if (y < h - 1) r.push(i + w); return r; };
  // remove tiny islands (<10 cells) and mark interior water bodies as lakes
  const comp = new Int32Array(N).fill(-1);
  const comps = [];
  for (let i = 0; i < N; i++) {
    if (comp[i] !== -1) continue;
    const isWater = terr[i] <= 1; const stack = [i]; comp[i] = comps.length; const cells = [];
    while (stack.length) { const c = stack.pop(); cells.push(c); for (const n of nb4(c)) if (comp[n] === -1 && (terr[n] <= 1) === isWater) { comp[n] = comps.length; stack.push(n); } }
    comps.push({ water: isWater, cells });
  }
  for (const c of comps) {
    if (!c.water && c.cells.length < 14) for (const i of c.cells) terr[i] = TID.ocean;
    else if (c.water) {
      const touchesEdge = c.cells.some((i) => { const x = i % w, y = (i / w) | 0; return x === 0 || y === 0 || x === w - 1 || y === h - 1; });
      if (!touchesEdge && c.cells.length < 400) for (const i of c.cells) terr[i] = TID.lake;
    }
  }
  // a few extra inland lakes in wet lowlands
  for (let k = 0; k < Math.round(N / 6000); k++) {
    const x = rng.int(10, w - 11), y = rng.int(10, h - 11), i = idx(x, y);
    if (terr[i] < 2 || terr[i] === TID.mountains || wet[i] < 0.5) continue;
    const r = rng.int(1, 2);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 1) { const j = idx(x + dx, y + dy); if (terr[j] >= 2) terr[j] = TID.lake; }
  }
  // rivers: follow steepest descent from wet highlands to water
  const river = new Uint8Array(N);
  const sources = [];
  for (let i = 0; i < N; i++) if ((terr[i] === TID.mountains || terr[i] === TID.hills) && wet[i] > 0.45) sources.push(i);
  rng.shuffle(sources);
  const nRivers = Math.round(N / 1500);
  let made = 0;
  for (const s of sources) {
    if (made >= nRivers) break;
    if (river[s]) continue;
    const path = []; let c = s; const seen = new Set();
    while (true) {
      path.push(c); seen.add(c);
      if (terr[c] <= 1) break;
      let best = -1, bh = height[c] + 0.004;
      for (const n of nb4(c)) if (!seen.has(n) && (height[n] < bh || terr[n] <= 1)) { if (terr[n] <= 1) { best = n; break; } if (best === -1 || height[n] < height[best]) best = n; }
      if (best === -1) { // carve: pick lowest unseen neighbour, small tolerance
        let lo = -1; for (const n of nb4(c)) if (!seen.has(n) && (lo === -1 || height[n] < height[lo])) lo = n;
        if (lo === -1 || height[lo] > height[c] + 0.03 || path.length > 400) { path.length = 0; break; }
        best = lo;
      }
      if (river[best]) { path.push(best); break; }
      c = best;
    }
    if (path.length >= 12) { made++; for (const p of path) if (terr[p] >= 2) river[p] = 1; }
  }
  // ---- provinces: seeded flood fill with terrain cost
  const land = []; for (let i = 0; i < N; i++) if (terr[i] >= 2) land.push(i);
  const minD = Math.sqrt(provCells) * 0.95;
  const seeds = [];
  const grid = new Map(); const gs = Math.ceil(minD);
  const okSeed = (i) => { const x = i % w, y = (i / w) | 0; const gx = Math.floor(x / gs), gy = Math.floor(y / gs);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of grid.get((gx + a) + ',' + (gy + b)) || []) { const sx = s % w, sy = (s / w) | 0; if ((sx - x) ** 2 + (sy - y) ** 2 < minD * minD) return false; } return true; };
  const addSeed = (i) => { const x = i % w, y = (i / w) | 0; const k = Math.floor(x / gs) + ',' + Math.floor(y / gs); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); seeds.push(i); };
  const order = rng.shuffle(land.slice());
  for (const i of order) if (okSeed(i)) addSeed(i);
  const cellCost = (i) => [99, 99, 1, 1, 1.4, 1.7, 3.2, 1][terr[i]] + (river[i] ? 1.2 : 0);
  const owner = new Int32Array(N).fill(-1); const dist = new Float32Array(N).fill(Infinity);
  // binary heap
  const heap = []; const push = (d, i, p) => { heap.push([d, i, p]); let k = heap.length - 1; while (k > 0) { const pp = (k - 1) >> 1; if (heap[pp][0] <= heap[k][0]) break; [heap[pp], heap[k]] = [heap[k], heap[pp]]; k = pp; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  seeds.forEach((s, p) => { dist[s] = 0; push(0, s, p); });
  while (heap.length) {
    const [d, i, p] = pop(); if (owner[i] !== -1) continue; owner[i] = p;
    for (const n of nb4(i)) if (owner[n] === -1 && terr[n] >= 2) { const nd = d + cellCost(n); if (nd < dist[n]) { dist[n] = nd; push(nd, n, p); } }
  }
  // merge small provinces into their largest neighbour
  const countCells = () => { const c = new Int32Array(seeds.length); for (let i = 0; i < N; i++) if (owner[i] >= 0) c[owner[i]]++; return c; };
  let counts = countCells();
  for (let pass = 0; pass < 3; pass++) {
    for (let p = 0; p < seeds.length; p++) {
      if (counts[p] === 0 || counts[p] >= provCells * 0.3) continue;
      const nbCount = new Map();
      for (let i = 0; i < N; i++) if (owner[i] === p) for (const n of nb4(i)) if (owner[n] >= 0 && owner[n] !== p) nbCount.set(owner[n], (nbCount.get(owner[n]) || 0) + 1);
      if (!nbCount.size) continue; // island province - keep
      let best = -1, bc = -1; for (const [k, v] of nbCount) if (v > bc) { bc = v; best = k; }
      for (let i = 0; i < N; i++) if (owner[i] === p) owner[i] = best;
      counts[best] += counts[p]; counts[p] = 0;
    }
  }
  // renumber
  const remap = new Int32Array(seeds.length).fill(-1); let np = 0;
  for (let p = 0; p < seeds.length; p++) if (counts[p] > 0) remap[p] = np++;
  for (let i = 0; i < N; i++) if (owner[i] >= 0) owner[i] = remap[owner[i]];
  // province stats
  const P = []; for (let p = 0; p < np; p++) P.push({ id: p, cells: 0, sx: 0, sy: 0, tcount: new Array(8).fill(0), river: 0, coastal: false, lakeside: false, nb: new Map(), hsum: 0, wsum: 0 });
  for (let i = 0; i < N; i++) {
    const p = owner[i]; if (p < 0) continue; const pr = P[p]; const x = i % w, y = (i / w) | 0;
    pr.cells++; pr.sx += x; pr.sy += y; pr.tcount[terr[i]]++; if (river[i]) pr.river++; pr.hsum += height[i]; pr.wsum += wet[i];
    for (const n of nb4(i)) {
      if (terr[n] === TID.ocean) pr.coastal = true; else if (terr[n] === TID.lake) pr.lakeside = true;
      const q2 = owner[n];
      if (q2 >= 0 && q2 !== p) { const e = pr.nb.get(q2) || { len: 0, river: 0 }; e.len++; if (river[i] || river[n]) e.river++; pr.nb.set(q2, e); }
    }
  }
  const provinces = P.map((pr) => {
    let cx = pr.sx / pr.cells, cy = pr.sy / pr.cells;
    // snap centre into the province
    if (owner[idx(Math.round(cx), Math.round(cy))] !== pr.id) {
      let best = null, bd = Infinity; for (let i = 0; i < N; i++) if (owner[i] === pr.id) { const d = (i % w - cx) ** 2 + (((i / w) | 0) - cy) ** 2; if (d < bd) { bd = d; best = i; } }
      cx = best % w; cy = (best / w) | 0;
    }
    // dominant terrain (land only)
    let tid = 2, tc = -1; for (let t = 2; t < 8; t++) if (pr.tcount[t] > tc) { tc = pr.tcount[t]; tid = t; }
    return { id: pr.id, cells: pr.cells, cx: Math.round(cx * 10) / 10, cy: Math.round(cy * 10) / 10, terrain: TERRAIN_BY_ID[tid], river: pr.river >= 3, coastal: pr.coastal, lakeside: pr.lakeside,
      mix: Object.fromEntries(pr.tcount.map((c, t) => [TERRAIN_BY_ID[t], Math.round((c / pr.cells) * 100) / 100]).filter(([, v]) => v > 0)),
      neighbors: [...pr.nb.entries()].map(([id, e]) => ({ id, len: e.len, river: e.river >= 2 })) };
  });
  // movement costs between neighbours
  for (const p of provinces) for (const n of p.neighbors) {
    const q2 = provinces[n.id]; const d = Math.hypot(p.cx - q2.cx, p.cy - q2.cy);
    const tm = (TERRAIN[q2.terrain].move + TERRAIN[p.terrain].move) / 2;
    n.dist = Math.round(d * 10) / 10; n.cost = Math.round(d * tm * (n.river ? 1.6 : 1) * 10) / 10;
  }
  // sea lanes connect coastal provinces of disconnected landmasses (and long coasts) so every land is reachable
  linkLandmasses(provinces, rng);
  // strategic passes: rough-terrain provinces that are chokepoints (few land neighbours, sit between larger regions)
  const rough = (p) => p.terrain === 'mountains' || p.terrain === 'hills';
  for (const p of provinces) {
    p.pass = false;
    if (!rough(p)) continue;
    const lows = p.neighbors.filter((n) => !n.sea && !rough(provinces[n.id])).map((n) => n.id);
    if (lows.length < 2) continue;
    // BFS from first lowland neighbour avoiding p and rough provinces, limited depth: if some other lowland neighbour is
    // unreachable, p is the short way between two lowland regions -> a pass.
    const seen = new Set([lows[0], p.id]); let frontier = [lows[0]];
    for (let d = 0; d < 5 && frontier.length; d++) {
      const nf = []; for (const c of frontier) for (const n of provinces[c].neighbors) if (!n.sea && !seen.has(n.id) && !rough(provinces[n.id])) { seen.add(n.id); nf.push(n.id); }
      frontier = nf;
    }
    p.pass = lows.some((l) => !seen.has(l));
  }
  const map = { w, h, terr: Array.from(terr), river: Array.from(river), owner: Array.from(owner), height: Array.from(height, (v) => Math.round(v * 1000) / 1000), seaLevel: sea };
  return { map, provinces, preset };
}

function linkLandmasses(provinces, rng) {
  const compOf = new Array(provinces.length).fill(-1); let nc = 0;
  for (const p of provinces) {
    if (compOf[p.id] !== -1) continue; const st = [p.id]; compOf[p.id] = nc;
    while (st.length) { const c = st.pop(); for (const n of provinces[c].neighbors) if (compOf[n.id] === -1) { compOf[n.id] = nc; st.push(n.id); } }
    nc++;
  }
  const coast = provinces.filter((p) => p.coastal);
  const link = (a, b) => {
    const d = Math.hypot(a.cx - b.cx, a.cy - b.cy);
    const e = { id: b.id, len: 0, river: false, sea: true, dist: Math.round(d * 10) / 10, cost: Math.round(d * 1.8 * 10) / 10 };
    a.neighbors.push(e); b.neighbors.push({ ...e, id: a.id });
  };
  // connect components with a minimum-spanning approach over closest coastal pairs
  const joined = new Set([0]);
  while (joined.size < nc) {
    let best = null, bd = Infinity;
    for (const a of coast) if (joined.has(compOf[a.id])) for (const b of coast) if (!joined.has(compOf[b.id])) {
      const d = Math.hypot(a.cx - b.cx, a.cy - b.cy); if (d < bd) { bd = d; best = [a, b]; }
    }
    if (!best) break;
    link(best[0], best[1]); joined.add(compOf[best[1].id]);
    // a second lane for redundancy when it is short
    let alt = null, ad = Infinity;
    for (const a of coast) if (compOf[a.id] === compOf[best[0].id] && a !== best[0]) for (const b of coast) if (compOf[b.id] === compOf[best[1].id] && b !== best[1]) {
      const d = Math.hypot(a.cx - b.cx, a.cy - b.cy); if (d < ad) { ad = d; alt = [a, b]; }
    }
    if (alt && ad < bd * 1.6 && Math.hypot(alt[0].cx - best[0].cx, alt[0].cy - best[0].cy) > 12) link(alt[0], alt[1]);
  }
}
export { TID };
