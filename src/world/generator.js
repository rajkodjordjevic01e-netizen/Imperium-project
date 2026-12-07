// Procedural, seeded world generation: terrain grid -> rivers/lakes -> provinces -> kingdoms/independents/barbarians.
// GEN_VERSION must be bumped whenever output for a given seed changes.
import { Rng } from '../core/rng.js';
import { makeNoise } from './noise.js';
import { TERRAIN, LAND_TERRAINS, climateOf, RIVER_MODS } from '../data/terrain.js';
import { PRESETS, PERSONALITY_IDS, SPECIAL_IDS, RELIGION_IDS } from '../data/politics.js';
import { kingdomName, placeName, CULTURE_IDS, barbarianName } from './names.js';

export const GEN_VERSION = 3; // 1.1: latitude climate, drainage-based rivers, extreme size; v3: continents option, ocean channels, small islands
export const WORLD_SIZES = {
  small:  { w: 180, h: 120, provCells: 40 },
  medium: { w: 240, h: 160, provCells: 44 },
  large:  { w: 300, h: 200, provCells: 50 },
  extreme: { w: 424, h: 283, provCells: 52 }, // 2x the area of large
};
const TID = { ocean: 0, lake: 1, plains: 2, fertile: 3, forest: 4, hills: 5, mountains: 6, steppe: 7, tundra: 8, taiga: 9, desert: 10 };
export const TERRAIN_BY_ID = ['ocean', 'lake', 'plains', 'fertile', 'forest', 'hills', 'mountains', 'steppe', 'tundra', 'taiga', 'desert'];
const NT = TERRAIN_BY_ID.length;

export function resolvePreset(name, rng) {
  if (name !== 'random') return { ...PRESETS[name] || PRESETS.balanced, id: name };
  return { id: 'random', name: 'Random', landRatio: rng.float(0.42, 0.6), continents: rng.int(1, 4), resourceMult: rng.float(0.9, 1.3), specialChance: rng.float(0.08, 0.2), startArmyMult: rng.float(0.8, 2), barbarianDensity: rng.float(0.6, 1.6), independentShare: rng.float(0.2, 0.45), mountainBias: rng.float(0, 0.06) };
}

/** Generate terrain + province map. Returns { map, provinces } (pure data). */
export function generateGeography(seed, sizeKey = 'medium', presetName = 'balanced', opts = {}) {
  const rng = new Rng('geo:' + seed);
  const preset = resolvePreset(presetName, rng);
  const nCont = opts.continents >= 1 && opts.continents <= 5 ? opts.continents | 0 : Math.max(1, Math.min(5, preset.continents | 0 || 1));
  preset.continents = nCont;
  const { w, h, provCells } = WORLD_SIZES[sizeKey] || WORLD_SIZES.medium;
  const N = w * h;
  const elev = makeNoise('e' + seed), moist = makeNoise('m' + seed), warp = makeNoise('w' + seed);
  // continent centres
  const centres = [];
  if (nCont <= 1) centres.push([0.5, 0.5, 0.62]);
  else {
    // spread continent centres with farthest-point sampling so each gets room; radius shrinks with the count
    const r0 = 0.62 / Math.sqrt(nCont) * 1.08;
    centres.push([rng.float(0.25, 0.75), rng.float(0.28, 0.72), r0 * rng.float(0.9, 1.1)]);
    while (centres.length < nCont) {
      let best = null, bd = -1;
      for (let t = 0; t < 40; t++) {
        const c = [rng.float(0.16, 0.84), rng.float(0.2, 0.8)];
        let d = Infinity; for (const o of centres) d = Math.min(d, Math.hypot((c[0] - o[0]) * (w / h), c[1] - o[1]));
        if (d > bd) { bd = d; best = c; }
      }
      centres.push([best[0], best[1], r0 * rng.float(0.88, 1.12)]);
    }
  }
  const height = new Float32Array(N), wet = new Float32Array(N), temp = new Float32Array(N);
  const tnoise = makeNoise('t' + seed);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = x / w, ny = y / h;
    const wx = nx + (warp(nx * 3, ny * 3, 3) - 0.5) * 0.25, wy = ny + (warp(nx * 3 + 9, ny * 3 + 9, 3) - 0.5) * 0.25;
    let mask = 0, d1 = Infinity, d2 = Infinity;
    for (const [cx, cy, r] of centres) {
      const dx = (wx - cx) / (r * (w > h ? 1 : h / w) * 1.25), dy = (wy - cy) / r;
      const dn = Math.sqrt(dx * dx + dy * dy);
      mask = Math.max(mask, 1 - dn);
      if (dn < d1) { d2 = d1; d1 = dn; } else if (dn < d2) d2 = dn;
    }
    // ocean channel along the line where two continents meet, so continents stay separate landmasses
    if (centres.length > 1) mask -= Math.max(0, 0.16 - (d2 - d1)) * 7;
    const e = elev(nx * 4.2, ny * 4.2 * (h / w) * 1.5, 6);
    const ridge = 1 - Math.abs(elev(nx * 7 + 31, ny * 7 + 17, 4) - 0.5) * 2; // ridged component for ranges
    height[y * w + x] = mask * 0.75 + e * 0.55 + ridge * 0.12 - Math.max(0, 0.04 - Math.min(nx, ny, 1 - nx, 1 - ny)) * 8;
    wet[y * w + x] = moist(nx * 5 + 50, ny * 5 + 50, 4);
    // latitude temperature: 0 in the far north, 1 in the far south, with wobble so bands are not ruler-straight
    temp[y * w + x] = Math.max(0, Math.min(1, 0.02 + 0.96 * ny + (tnoise(nx * 3.5, ny * 3.5, 3) - 0.5) * 0.22));
  }
  // sea level by quantile
  const sorted = Array.from(height).sort((a, b) => a - b);
  const sea = sorted[Math.floor(N * (1 - preset.landRatio))];
  const landHeights = sorted.filter((v) => v > sea);
  const q = (p) => landHeights[Math.min(landHeights.length - 1, Math.floor(landHeights.length * p))];
  const mountainT = q(0.9 - (preset.mountainBias || 0)), hillT = q(0.76 - (preset.mountainBias || 0));
  const terr = new Uint8Array(N);
  const classify = (i) => {
    const v = height[i];
    temp[i] = Math.max(0, temp[i] - Math.max(0, v - sea) * 0.18); // altitude is colder
    const t = temp[i];
    if (t > 0.72) wet[i] = Math.max(0, wet[i] - (t - 0.72) * 1.1); // the hot south is drier
    const m = wet[i];
    if (v >= mountainT) return TID.mountains;
    if (v >= hillT) return m > 0.58 ? (t < 0.3 ? TID.taiga : TID.forest) : TID.hills;
    if (t < 0.16) return TID.tundra;
    if (t < 0.3) return m > 0.47 ? TID.taiga : m < 0.36 ? TID.tundra : TID.plains;
    if (t > 0.8 && m < 0.5) return TID.desert;
    if (m > 0.6) return t < 0.36 ? TID.taiga : TID.forest;
    if (m > 0.5) return TID.fertile;
    if (m < 0.4) return t > 0.72 ? TID.desert : TID.steppe;
    return TID.plains;
  };
  for (let i = 0; i < N; i++) terr[i] = height[i] <= sea ? TID.ocean : classify(i);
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
  // random small islands: a seeded number of seeded sizes, kept two cells clear of other land
  const nIslands = rng.int(Math.max(1, Math.round(N / 12000)), Math.max(3, Math.round(N / 3800)));
  const landNear = (i, r, own) => { const x = i % w, y = (i / w) | 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) return true;
      const j = yy * w + xx;
      if (terr[j] >= 2 && !(own && own.has(j))) return true;
    }
    return false;
    };
  for (let k = 0, tries = 0; k < nIslands && tries < nIslands * 30; tries++) {
    const x = rng.int(6, w - 7), y = rng.int(6, h - 7), start = idx(x, y);
    if (terr[start] !== TID.ocean || landNear(start, 5)) continue;
    const target = rng.int(14, 14 + Math.round(rng.next() ** 2 * 100));
    const cells = new Set([start]); const front = [start];
    while (cells.size < target && front.length) {
      const c = front[rng.int(0, front.length - 1)];
      const nbs = nb4(c).filter((n) => !cells.has(n) && terr[n] === TID.ocean && !landNear(n, 2, cells));
      if (!nbs.length) { front.splice(front.indexOf(c), 1); continue; }
      const n = rng.pick(nbs); cells.add(n); front.push(n);
    }
    if (cells.size < 14) continue;
    const hilly = rng.chance(0.3);
    for (const i of cells) { height[i] = sea + 0.01 + rng.next() * (hilly ? (hillT - sea) * 1.2 : (hillT - sea) * 0.6); terr[i] = classify(i); }
    k++;
  }
  // a few extra inland lakes in wet lowlands
  for (let k = 0; k < Math.round(N / 6000); k++) {
    const x = rng.int(10, w - 11), y = rng.int(10, h - 11), i = idx(x, y);
    if (terr[i] < 2 || terr[i] === TID.mountains || wet[i] < 0.5) continue;
    const r = rng.int(1, 2);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 1) { const j = idx(x + dx, y + dy); if (terr[j] >= 2) terr[j] = TID.lake; }
  }
  const { river, rivers } = makeRivers(w, h, terr, height, wet, temp, rng);
  // ---- provinces: seeded flood fill with terrain cost
  const land = []; for (let i = 0; i < N; i++) if (terr[i] >= 2) land.push(i);
  const minD = Math.sqrt(provCells) * 0.95;
  const seeds = [];
  const grid = new Map(); const gs = Math.ceil(minD);
  const okSeed = (i) => { const x = i % w, y = (i / w) | 0; const gx = Math.floor(x / gs), gy = Math.floor(y / gs);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of grid.get((gx + a) + ',' + (gy + b)) || []) {
      const sx = s % w, sy = (s / w) | 0;
      if ((sx - x) ** 2 + (sy - y) ** 2 < minD * minD) return false;
    }
    return true;
    };
  const addSeed = (i) => { const x = i % w, y = (i / w) | 0; const k = Math.floor(x / gs) + ',' + Math.floor(y / gs); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); seeds.push(i); };
  const order = rng.shuffle(land.slice());
  for (const i of order) if (okSeed(i)) addSeed(i);
  const cellCost = (i) => [99, 99, 1, 1, 1.4, 1.7, 3.2, 1, 1.2, 1.5, 1.3][terr[i]] + (river[i] ? 1.2 : 0);
  const owner = new Int32Array(N).fill(-1); const dist = new Float32Array(N).fill(Infinity);
  // binary heap
  const heap = [];
  const push = (d, i, p) => {
    heap.push([d, i, p]);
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
  const P = [];
  for (let p = 0; p < np; p++) P.push({ id: p, cells: 0, sx: 0, sy: 0, tcount: new Array(NT).fill(0), river: 0, coastal: false, lakeside: false, nb: new Map(), hsum: 0, wsum: 0, tsum: 0 });
  for (let i = 0; i < N; i++) {
    const p = owner[i]; if (p < 0) continue; const pr = P[p]; const x = i % w, y = (i / w) | 0;
    pr.cells++; pr.sx += x; pr.sy += y; pr.tcount[terr[i]]++; if (river[i]) pr.river++; pr.hsum += height[i]; pr.wsum += wet[i]; pr.tsum += temp[i];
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
    let tid = 2, tc = -1; for (let t = 2; t < NT; t++) if (pr.tcount[t] > tc) { tc = pr.tcount[t]; tid = t; }
    return { id: pr.id, cells: pr.cells, cx: Math.round(cx * 10) / 10, cy: Math.round(cy * 10) / 10, terrain: TERRAIN_BY_ID[tid], temp: Math.round(pr.tsum / pr.cells * 100) / 100, climate: climateOf(pr.tsum / pr.cells), river: pr.river >= 3, coastal: pr.coastal, lakeside: pr.lakeside,
      mix: Object.fromEntries(pr.tcount.map((c, t) => [TERRAIN_BY_ID[t], Math.round((c / pr.cells) * 100) / 100]).filter(([, v]) => v > 0)),
      neighbors: [...pr.nb.entries()].map(([id, e]) => ({ id, len: e.len, river: e.river >= 2 })) };
  });
  // movement costs between neighbours
  for (const p of provinces) for (const n of p.neighbors) {
    const q2 = provinces[n.id]; const d = Math.hypot(p.cx - q2.cx, p.cy - q2.cy);
    const tm = (TERRAIN[q2.terrain].move + TERRAIN[p.terrain].move) / 2;
    n.dist = Math.round(d * 10) / 10; n.cost = Math.round(d * tm * (n.river ? RIVER_MODS.crossingCost : 1) * 10) / 10;
  }
  // sea lanes connect coastal provinces of disconnected landmasses (and long coasts) so every land is reachable
  const compOf = linkLandmasses(provinces, rng);
  // landmass ids (0 = largest) and island flags; islands are landmasses of at most 3 provinces
  const lmCells = new Map(), lmCount = new Map();
  provinces.forEach((p, i) => { lmCells.set(compOf[i], (lmCells.get(compOf[i]) || 0) + p.cells); lmCount.set(compOf[i], (lmCount.get(compOf[i]) || 0) + 1); });
  const lmOrder = [...lmCells.keys()].sort((a, b) => lmCells.get(b) - lmCells.get(a) || a - b);
  const lmId = new Map(lmOrder.map((c, i) => [c, i]));
  provinces.forEach((p, i) => { p.landmass = lmId.get(compOf[i]); p.island = lmCount.get(compOf[i]) <= 3; });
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
  const map = { w, h, terr: Array.from(terr), river: Array.from(river), rivers, owner: Array.from(owner), height: Array.from(height, (v) => Math.round(v * 1000) / 1000), seaLevel: sea };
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
  return compOf;
}

// ---- rivers (1.1) -----------------------------------------------------------------------------------------
// Priority-flood from the sea gives every land cell a downhill path to water (depressions are filled), then rain
// is accumulated down that drainage tree. Cells with enough flow are river; tracing them from their sources gives
// polylines where tributaries end where they join a larger river. Rendering smooths the polylines into curves.
function makeRivers(w, h, terr, height, wet, temp, rng) {
  const N = w * h;
  const parent = new Int32Array(N).fill(-1), done = new Uint8Array(N), order = [];
  const heap = []; // [priority, cell]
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
  const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (let i = 0; i < N; i++) if (terr[i] <= 1) {
    done[i] = 1; const x = i % w, y = (i / w) | 0;
    if (D8.some(([dx, dy]) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < w && Y < h && terr[Y * w + X] >= 2; })) push(height[i], i);
  }
  const jitter = new Float32Array(N); for (let i = 0; i < N; i++) jitter[i] = rng.next() * 0.002; // breaks ties so flats meander
  while (heap.length) {
    const [d, i] = pop(); const x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of D8) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const n = Y * w + X; if (done[n]) continue;
      done[n] = 1; parent[n] = i; order.push(n);
      push(Math.max(height[n], d + 0.0005) + jitter[n], n);
    }
  }
  // rain: wet and temperate regions feed big rivers; deserts and tundra little
  const acc = new Float32Array(N);
  for (const i of order) { const t = temp[i]; acc[i] = Math.max(0.05, wet[i] * 1.6 - 0.25) * (t > 0.78 ? 0.35 : t < 0.15 ? 0.6 : 1) * (terr[i] === 5 || terr[i] === 6 ? 1.4 : 1); }
  for (let k = order.length - 1; k >= 0; k--) { const i = order[k], p = parent[i]; if (p >= 0 && terr[p] >= 2) acc[p] += acc[i]; }
  // threshold: about 3% of land cells carry a river
  const landAcc = order.map((i) => acc[i]).sort((a, b) => b - a);
  const T = Math.max(6, landAcc[Math.floor(landAcc.length * 0.03)] || 6);
  const isR = (i) => i >= 0 && terr[i] >= 2 && acc[i] >= T;
  const hasChild = new Uint8Array(N);
  for (const i of order) if (isR(i) && parent[i] >= 0) hasChild[parent[i]] = 1;
  const sources = order.filter((i) => isR(i) && !hasChild[i]);
  const traced = new Uint8Array(N), river = new Uint8Array(N), rivers = [];
  const off = (i, k) => (((i * 2654435761 + k * 40503) >>> 0) % 1000) / 1000 - 0.5; // deterministic sub-cell offset
  const pt = (i) => {
    const x = i % w, y = (i / w) | 0;
    return [Math.round((x + 0.5 + off(i, 1) * 0.55) * 10) / 10, Math.round((y + 0.5 + off(i, 2) * 0.55) * 10) / 10, Math.round(Math.min(4, 0.8 + Math.log2(acc[i] / T + 1) * 1.1) * 10) / 10];
  };
  // longest systems first so main stems are traced whole and tributaries stop at their confluence
  sources.sort((a, b) => acc[b] - acc[a]);
  for (const s of sources) {
    const path = []; let c = s;
    while (c >= 0) {
      path.push(c);
      if (terr[c] <= 1 || traced[c]) break;
      traced[c] = 1; c = parent[c];
    }
    if (path.length < 4) { for (const i of path.slice(0, -1)) traced[i] = 0; continue; } // drop tiny stubs
    for (let k = 0; k < path.length; k++) {
      const i = path[k]; if (terr[i] >= 2) river[i] = 1;
      const j = path[k + 1]; if (j === undefined) continue;
      const dx = j % w - i % w, dy = ((j / w) | 0) - ((i / w) | 0);
      if (dx && dy) { const a = i + dx, b = i + dy * w; const m = height[a] < height[b] ? a : b; if (terr[m] >= 2) river[m] = 1; } // keep 4-connected for crossings
    }
    rivers.push(path.map(pt));
  }
  return { river, rivers };
}
export { TID };
