// Real-time tactical battle engine (patch 1.1). Pure simulation (no DOM), so it runs in Node tests and in the
// browser view (ui/battleview.js). Armies are split into blocks (150 men infantry/ranged, 80 cavalry, 3 engines);
// blocks move, face, fight in melee, shoot, charge, flank, waver and rout. A general rides with a bodyguard block:
// if it is destroyed the general falls and the whole army breaks. Sieges add walls that must be breached.
import { SEASON_FX } from '../world/seasons.js';
import { UNITS, GUARD_SIZE } from '../data/units.js';
import { Rng, hashString } from '../core/rng.js';
import { makeField, FW, FH, CELL, GW, K, PASSABLE, cellAt, findPath } from './field.js';
import { generalEffects, strength, HEAVY_INF } from '../military/combat.js';

export const BLOCK = { infantry: 150, ranged: 150, cavalry: 80, siege: 3 };
export const T = {
  speed: 14,            // field units per second per point of battle speed
  melee: 0.06,          // melee damage scale
  volley: 0.55,         // ranged damage scale per volley
  timeLimit: 1200,      // seconds of battle time; the attacker must win before it runs out
  rout: 15, rally: 38,  // morale thresholds
  auraR: 170,           // general's aura radius
  maxBlocks: 70,        // per side; bigger armies get bigger blocks
};
// 1.1 gunpowder (approved): handgunners ~60% of archer range, 3x reload, heavy armour-piercing volleys;
// pistoleers fire point-blank then wheel away (caracole); cannon shoot far, plough through lines, grapeshot up close.
export const RANGE = { archer: 170, crossbowman: 150, handgunner: 102, pistoleer: 46, catapult: 420, trebuchet: 520, cannon: 470 };
export const RELOAD = { archer: 4, crossbowman: 5.5, handgunner: 12, pistoleer: 7, catapult: 7, trebuchet: 9, cannon: 6 };
export const AMMO = { archer: 24, crossbowman: 20, handgunner: 14, pistoleer: 10, catapult: 30, trebuchet: 24, cannon: 30 };
export const CAMP = { radius: 75, refill: 3, raidTime: 8 }; // missile units in their own camp regain a volley every 3 s
export const SURROUND = { two: { def: 0.9, morale: 0.6 }, three: { def: 0.75, moraleMult: 2 } };
const GUNS = new Set(['handgunner', 'pistoleer', 'cannon']);
const SHOOTERS = new Set(Object.keys(RANGE));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };

/** Split an army's unit counts into blocks. */
export function makeBlocks(units, sideIdx, withGeneral) {
  const list = [];
  let total = 0; for (const t in units) if (units[t] > 0 && !UNITS[t]?.noRecruit) { const cls = UNITS[t].cls; total += Math.ceil(units[t] / BLOCK[cls]); }
  const scale = Math.max(1, total / T.maxBlocks);
  for (const t in units) {
    const n = Math.floor(units[t] || 0); const d = UNITS[t]; if (!n || !d || d.noRecruit) continue;
    const size = Math.max(1, Math.round(BLOCK[d.cls] * scale));
    for (let left = n; left > 0; left -= size) list.push({ type: t, men: Math.min(size, left) });
  }
  if (withGeneral) list.push({ type: 'bodyguard', men: GUARD_SIZE, general: true });
  return list.map((b, i) => ({ ...b, id: sideIdx * 1000 + i, side: sideIdx }));
}
function radius(b) { const d = UNITS[b.type]; const m = Math.max(1, b.men); return d.cls === 'siege' ? 10 + m * 2 : d.cls === 'cavalry' ? 7 + Math.sqrt(m) * 1.35 : 6 + Math.sqrt(m) * 1.05; }

/**
 * Create a battle. a/d: { units, mods, formation, general (char|null), morale, name, flag, kingdom }
 * opts: { province, seed, siege: { level, wallRatio } | null, playerSide: 0 | 1 | null }
 */
export function createBattle(a, d, opts = {}) {
  const field = makeField({ province: opts.province, seed: opts.seed, siege: opts.siege, season: opts.season });
  const b = {
    t: 0, field, sides: [], blocks: [], shots: [], marks: [], log: [], mlog: [], over: false, winner: null, reason: '',
    phase: 'deploy', playerSide: opts.playerSide ?? null, siege: !!opts.siege, rng: new Rng(hashString('tac:' + (opts.seed ?? '') + ':' + (opts.province?.id ?? 0))),
    aiTimer: [0, 0], wallDamage: 0, smoke: [], fx: [], surrendered: [0, 0], shake: 0,
    weather: opts.weather || null,
  };
  if (!b.weather) { // 1.1 seasons: rain by climate and season; snow in northern winters
    const cl = opts.province?.climate; const wet = ({ arctic: 0.1, cold: 0.2, temperate: 0.18, warm: 0.1, hot: 0.04 }[cl] ?? 0.15) * (SEASON_FX.rain[opts.season] ?? 1);
    b.weather = opts.season === 'winter' && (cl === 'arctic' || cl === 'cold') && b.rng.chance(0.55) ? 'snow' : b.rng.chance(Math.min(0.8, wet)) ? 'rain' : 'clear';
  }
  [a, d].forEach((s, i) => {
    const gen = generalEffects(s.general);
    const side = { idx: i, name: s.name || (i ? 'Defender' : 'Attacker'), flag: s.flag, mods: s.mods || {}, gen, general: s.general || null, generalSlain: false,
      startUnits: { ...s.units }, morale0: s.morale ?? 100, withdrew: false };
    b.sides.push(side);
    for (const blk of makeBlocks(s.units, i, !!s.general)) {
      const u = UNITS[blk.type];
      const m0 = clamp(u.morale + (side.morale0 - 100) * 0.3 + gen.morale * 0.5 + (s.mods?.morale || 0) * 0.5 + (u.holy ? s.mods?.holyOrderMorale || 0 : 0), 20, 130);
      b.blocks.push({ ...blk, max: blk.men, x: 0, y: 0, face: i === 0 ? -Math.PI / 2 : Math.PI / 2, morale: m0, morale0: m0,
        state: 'idle', order: null, path: null, target: null, cool: Math.random() * 0, ammo: AMMO[blk.type] ?? 0, reload: 0, moveT: 0, charge: 0, rallied: false, hold: false, lost: 0, engagedT: 0 });
    }
  });
  deploy(b);
  // camps at the starting positions (siege defenders keep theirs inside the castle)
  b.camps = [0, 1].map((i) => {
    const c = b.field.castle;
    if (i === 1 && c) return { x: c.cx, y: c.cy - c.rings[0].hh * 0.45, side: 1, raided: false, raidT: 0 };
    return { x: FW / 2, y: i === 0 ? FH - 38 : 38, side: i, raided: false, raidT: 0 };
  });
  return b;
}
/** Initial deployment: attacker (side 0) at the bottom, defender (side 1) at the top (or inside the castle). */
function deploy(b) {
  const castle = b.field.castle;
  for (const side of [0, 1]) {
    const mine = b.blocks.filter((x) => x.side === side);
    const rows = { front: [], back: [], flanks: [], rear: [] };
    for (const x of mine) {
      const c = UNITS[x.type].cls;
      if (x.general) rows.rear.push(x);
      else if (c === 'ranged') rows.back.push(x);
      else if (c === 'cavalry') rows.flanks.push(x);
      else if (c === 'siege') rows.rear.push(x);
      else rows.front.push(x);
    }
    const top = side === 1;
    const baseY = top ? 120 : FH - 120, dir = top ? -1 : 1;
    const place = (list, y, spread = 1, x0 = FW / 2) => { const gap = 46 * spread; list.forEach((x, i) => { x.x = clamp(x0 + (i - (list.length - 1) / 2) * gap, 40, FW - 40); x.y = y; }); };
    if (castle && top) {
      // defenders inside the walls: archers along the south wall, others in the bailey
      const inner = castle.rings[0];
      const wallY = castle.cy + inner.hh - CELL * castle.thick / 2;
      place(rows.back, wallY, Math.min(1, (inner.hw * 2 - 40) / Math.max(1, rows.back.length * 46)), castle.cx);
      for (const x of rows.back) x.onWall = true;
      const yard = [...rows.front, ...rows.flanks];
      const perRow = Math.max(1, Math.floor((inner.hw * 2 - 60) / 46));
      yard.forEach((x, i) => { x.x = castle.cx + ((i % perRow) - (Math.min(perRow, yard.length) - 1) / 2) * 46; x.y = castle.cy + 20 - Math.floor(i / perRow) * 44; });
      place(rows.rear, castle.cy - inner.hh + 40, 1, castle.cx);
      for (const x of mine) { const c = cellAt(x.x, x.y); if (c >= 0 && !x.onWall && !PASSABLE(b.field.kind[c])) x.y -= CELL * 2; }
      continue;
    }
    place(rows.front, baseY - dir * 70);
    place(rows.back, baseY - dir * 5, rows.back.length > 12 ? 0.8 : 1);
    const half = Math.ceil(rows.flanks.length / 2);
    rows.flanks.slice(0, half).forEach((x, i) => { x.x = 90 + i * 40; x.y = baseY - dir * 50; });
    rows.flanks.slice(half).forEach((x, i) => { x.x = FW - 90 - i * 40; x.y = baseY - dir * 50; });
    place(rows.rear, baseY + dir * 55);
    // nudge blocks off impassable cells
    for (const x of mine) for (let tries = 0; tries < 20; tries++) {
      const c = cellAt(x.x, x.y);
      if (c >= 0 && PASSABLE(b.field.kind[c])) break;
      x.x += (tries % 2 ? 1 : -1) * CELL * (tries + 1);
      x.x = clamp(x.x, 30, FW - 30);
    }
  }
  for (const x of b.blocks) x.r = radius(x);
}
export const deployZone = (b, side) => (side === 1 ? { y0: 20, y1: b.field.castle ? b.field.castle.cy + b.field.castle.rings[0].hh : 260 } : { y0: FH - 260, y1: FH - 20 });
export function startBattle(b) { b.phase = 'battle'; }

// ------------------------------------------------------------------ orders (player and AI)
export function order(b, ids, o) {
  const sel = b.blocks.filter((x) => ids.includes(x.id) && x.men > 0 && x.state !== 'routing' && x.state !== 'fled');
  if (!sel.length) return;
  if (o.type === 'move' && b.phase === 'deploy') { // repositioning inside the deployment zone
    const z = deployZone(b, sel[0].side); const cx = sel.reduce((s, x) => s + x.x, 0) / sel.length, cy = sel.reduce((s, x) => s + x.y, 0) / sel.length;
    for (const x of sel) { x.x = clamp(o.x + x.x - cx, 30, FW - 30); x.y = clamp(o.y + x.y - cy, z.y0, z.y1); }
    return;
  }
  if (o.type === 'move') {
    // keep the group's shape around the clicked point; face the direction of travel
    const cx = sel.reduce((s, x) => s + x.x, 0) / sel.length, cy = sel.reduce((s, x) => s + x.y, 0) / sel.length;
    for (const x of sel) setMove(b, x, clamp(o.x + (sel.length > 1 ? x.x - cx : 0), 20, FW - 20), clamp(o.y + (sel.length > 1 ? x.y - cy : 0), 20, FH - 20), o.run);
  } else if (o.type === 'attack') {
    const tgt = b.blocks.find((x) => x.id === o.target); if (!tgt) return;
    for (const x of sel) { x.target = tgt.id; x.order = 'attack'; x.path = null; x.hold = false; }
  } else if (o.type === 'halt') {
    for (const x of sel) { x.order = null; x.path = null; x.target = null; x.state = x.state === 'fighting' ? 'fighting' : 'idle'; }
  } else if (o.type === 'hold') {
    for (const x of sel) x.hold = !!o.on;
  } else if (o.type === 'face') {
    for (const x of sel) x.face = Math.atan2(o.y - x.y, o.x - x.x);
  } else if (o.type === 'wall') { // siege: attack a wall/gate cell
    for (const x of sel) { x.order = 'wall'; x.wallCell = o.cell; x.target = null; x.path = null; }
  }
}
function passFor(b, x) {
  const castle = b.field.castle;
  return (k, i) => PASSABLE(k) || (k === K.gate && b.field.hp[i] <= 0) || (k === K.wall && b.field.hp[i] <= 0) || (x.onWall && (k === K.wall) && x.side === 1 && castle);
}
function setMove(b, x, tx, ty, run) {
  x.order = 'move'; x.target = null; x.run = !!run; x.hold = false;
  const path = findPath(b.field, x.x, x.y, tx, ty, passFor(b, x));
  x.path = path && path.length ? path : null;
  if (!x.path) x.order = null;
  if (x.onWall) x.onWall = false;
}

// ------------------------------------------------------------------ simulation step
export function step(b, dt) {
  if (b.over || b.phase !== 'battle') return;
  b.t += dt;
  const alive = b.blocks.filter((x) => x.men > 0 && x.state !== 'fled');
  // AI for sides not controlled by the player
  for (const s of [0, 1]) { b.aiTimer[s] -= dt; if (b.aiTimer[s] <= 0) { b.aiTimer[s] = 1; battleAI(b, s, s !== b.playerSide); } }
  for (const x of alive) moveBlock(b, x, dt, alive);
  separate(alive);
  // melee contacts
  for (const x of alive) { x.contact = null; x.engaged = null; }
  for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
    const p = alive[i], q = alive[j]; if (p.side === q.side) continue;
    if (dist(p, q) < p.r + q.r + 6 && wallsAllow(b, p, q)) {
      if (!p.contact || dist(p, q) < dist(p, p.contact)) p.contact = q;
      if (!q.contact || dist(p, q) < dist(q, q.contact)) q.contact = p;
      (p.engaged || (p.engaged = [])).push(q); (q.engaged || (q.engaged = [])).push(p);
    }
  }
  // 1.1 surrounded: engaged from 2 sides -10% defence; from 3+ sides -25% defence, double morale loss, no escape
  for (const x of alive) {
    x.surround = 0; if (!x.engaged || x.engaged.length < 2) continue;
    const dirs = new Set();
    for (const e of x.engaged) {
      let d = Math.atan2(e.y - x.y, e.x - x.x) - x.face;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      dirs.add(Math.abs(d) < Math.PI / 4 ? 'f' : Math.abs(d) > Math.PI * 0.75 ? 'r' : d > 0 ? 'R' : 'L');
    }
    x.surround = dirs.size >= 3 ? 3 : dirs.size >= 2 ? 2 : 0;
  }
  for (const x of alive) if (x.contact && x.state !== 'routing') meleeHit(b, x, x.contact, dt);
  for (const x of alive) x.engagedT = x.contact ? x.engagedT + dt : 0;
  // ranged fire
  for (const x of alive) if (SHOOTERS.has(x.type) && x.state !== 'routing' && x.ammo > 0 && !x.contact && x.order !== 'wall') shoot(b, x, dt, alive);
  // siege engines and rams on walls
  if (b.field.castle) for (const x of alive) if (x.side === 0 && x.state !== 'routing') wallWork(b, x, dt);
  campsTick(b, dt, alive);
  // gun smoke drifts and thins
  for (const m of b.smoke) { m.a -= dt * 0.05; m.r += dt * 4; m.x += dt * 3; } b.smoke = b.smoke.filter((m) => m.a > 0.04);
  for (const f of b.fx) f.life -= dt; b.fx = b.fx.filter((f) => f.life > 0); if (b.shake > 0) b.shake = Math.max(0, b.shake - dt * 3);
  // morale
  for (const x of alive) moraleTick(b, x, dt, alive);
  b.shots = b.shots.filter((s) => (s.life -= dt) > 0);
  if (Math.floor(b.t / 15) !== Math.floor((b.t - dt) / 15)) { // morale curve for the battle report
    const avg = (i) => {
      const L = b.blocks.filter((x) => x.side === i && x.men > 0 && x.state !== 'fled' && !x.general);
      return L.length ? L.reduce((a, x) => a + Math.max(0, x.morale), 0) / L.length : 0;
    };
    b.mlog.push({ r: b.mlog.length + 1, a: Math.round(avg(0)), d: Math.round(avg(1)) });
  }
  checkEnd(b);
}
/** Camps (Rajko, 1.1): missile troops standing in their own camp regain ammunition; enemy horsemen can raid it. */
function campsTick(b, dt, alive) {
  for (const c of b.camps || []) {
    const raiders = alive.some((y) => y.side !== c.side && UNITS[y.type].cls === 'cavalry' && y.state !== 'routing' && Math.hypot(y.x - c.x, y.y - c.y) < CAMP.radius);
    if (!c.raided) {
      c.raidT = raiders ? c.raidT + dt : Math.max(0, c.raidT - dt);
      if (c.raidT >= CAMP.raidTime) {
        c.raided = true;
        b.log.push({ t: b.t, text: `${b.sides[c.side].name}: the camp is raided and the baggage burned!` });
        for (const x of alive) if (x.side === c.side) x.morale -= 8;
      }
    }
    if (c.raided) continue;
    for (const x of alive) {
      if (x.side !== c.side || !SHOOTERS.has(x.type) || x.contact || x.state === 'routing') continue;
      if (Math.hypot(x.x - c.x, x.y - c.y) > CAMP.radius) { x.campT = 0; continue; }
      if (x.ammo >= AMMO[x.type]) continue;
      x.campT = (x.campT || 0) + dt; if (x.campT >= CAMP.refill) { x.campT = 0; x.ammo += 1; }
    }
  }
}
function smokeAt(b, x, y) { let a = 0; for (const m of b.smoke) { const d = Math.hypot(m.x - x, m.y - y); if (d < m.r + 30) a += m.a; } return a; }
function wallsAllow(b, p, q) { // melee can't reach across an intact wall
  const c = b.field.castle; if (!c) return true;
  const steps = 6;
  for (let i = 1; i < steps; i++) {
    const k = cellAt(p.x + (q.x - p.x) * i / steps, p.y + (q.y - p.y) * i / steps);
    if (k >= 0 && (b.field.kind[k] === K.wall || b.field.kind[k] === K.gate) && b.field.hp[k] > 0 && !(p.onWall || q.onWall)) return false;
  }
  return true;
}
function terrainAt(b, x) { const c = cellAt(x.x, x.y); return c < 0 ? K.open : b.field.kind[c]; }
function elevAt(b, x) { const c = cellAt(x.x, x.y); return c < 0 ? 0 : b.field.elev[c]; }
function moveBlock(b, x, dt, alive) {
  const u = UNITS[x.type];
  let tx = null, ty = null;
  // cannon: unlimbered guns can't move; limbering up takes 4 s (1.1)
  if (x.type === 'cannon' && x.state !== 'routing') {
    const wantsMove = (x.path && x.path.length) || (x.order === 'attack' && x.target != null && (() => { const t = b.blocks.find((y) => y.id === x.target); return t && dist(x, t) > RANGE.cannon * 0.92; })());
    if (!wantsMove) { x.limber = 0; x.setup = Math.min(3, (x.setup || 0) + dt); }
    else if ((x.setup || 0) >= 3 || x.limber) { x.limber = (x.limber || 0) + dt; if (x.limber < 4) { x.moveT = 0; return; } x.setup = 0; }
  }
  // pistoleers wheel away after a volley to reload (caracole)
  if (x.caracole > 0 && x.state !== 'routing') {
    x.caracole -= dt;
    const t = b.blocks.find((y) => y.id === x.caraFrom);
    if (t) { const a = Math.atan2(x.y - t.y, x.x - t.x); tx = clamp(x.x + Math.cos(a) * 60, 20, FW - 20); ty = clamp(x.y + Math.sin(a) * 60, 20, FH - 20); }
  }
  if (x.state === 'routing') { tx = x.x; ty = x.side === 0 ? FH + 60 : -60; if (b.field.castle && x.side === 1) { tx = b.field.castle.cx; ty = b.field.castle.cy - 40; } }
  else if (tx !== null) { /* caracole */ }
  else if (x.contact && UNITS[x.type].cls !== 'siege') { x.face = Math.atan2(x.contact.y - x.y, x.contact.x - x.x); x.moveT = 0; return; } // locked in melee
  else if (x.order === 'attack') {
    const tgt = b.blocks.find((y) => y.id === x.target);
    if (!tgt || tgt.men <= 0 || tgt.state === 'fled') { x.order = null; x.target = null; }
    else if (SHOOTERS.has(x.type) && x.ammo > 0 && dist(x, tgt) < RANGE[x.type] * 0.92) { x.face = Math.atan2(tgt.y - x.y, tgt.x - x.x); x.moveT = 0; return; }
    else {
      // re-path occasionally; straight line when clear
      if (!x.path || (x.repath = (x.repath || 0) - dt) <= 0) { x.repath = 2 + (x.id % 7) * 0.15; x.path = findPath(b.field, x.x, x.y, tgt.x, tgt.y, passFor(b, x)) || [[tgt.x, tgt.y]]; }
    }
  }
  if (tx === null && x.path && x.path.length) {
    [tx, ty] = x.path[0];
    if (Math.hypot(tx - x.x, ty - x.y) < 6) {
      x.path.shift();
      if (!x.path.length) {
        x.path = null;
        if (x.order === 'move') x.order = null;
      }
      return;
    }
  }
  if (tx === null) { x.moveT = 0; if (x.state !== 'routing') x.state = x.contact ? 'fighting' : 'idle'; return; }
  const kind = terrainAt(b, x);
  let sp = u.bspeed * T.speed * (x.state === 'routing' ? 1.25 : 1) * (x.run ? 1.15 : 1) * (b.weather === 'snow' ? 0.85 : 1);
  if (kind === K.forest) sp *= u.cls === 'cavalry' ? 0.45 : 0.65;
  else if (kind === K.ford) sp *= 0.45;
  else if (kind === K.road) sp *= 1.1;
  sp *= 1 - Math.max(0, elevAt(b, x)) * 0.25;
  const ang = Math.atan2(ty - x.y, tx - x.x);
  // turning costs time: a block can't sprint sideways
  const turn = angDiff(ang, x.face); x.face = ang;
  if (turn > 1) x.moveT = 0;
  const d = Math.min(sp * dt, Math.hypot(tx - x.x, ty - x.y));
  const nx = x.x + Math.cos(ang) * d, ny = x.y + Math.sin(ang) * d;
  const c = cellAt(nx, ny);
  if (x.state === 'routing' || c < 0 || passFor(b, x)(b.field.kind[c], c)) { x.x = nx; x.y = ny; }
  else { x.path = null; }
  x.moveT += dt; x.state = x.state === 'routing' ? 'routing' : 'moving';
  if (x.state === 'routing' && (x.y > FH + 40 || x.y < -40)) { x.state = 'fled'; }
}
function separate(alive) { // light push so blocks don't stack
  for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
    const p = alive[i], q = alive[j]; if (p.side !== q.side) continue;
    const d = dist(p, q), min = (p.r + q.r) * 0.85;
    if (d > 0.01 && d < min) {
      const push = (min - d) / 2, ux = (q.x - p.x) / d, uy = (q.y - p.y) / d;
      if (!p.contact) {
        p.x -= ux * push;
        p.y -= uy * push;
      }
      if (!q.contact) {
        q.x += ux * push;
        q.y += uy * push;
      }
    }
  }
}
function flankMult(att, def) {
  const a = Math.atan2(att.y - def.y, att.x - def.x); const d = angDiff(a, def.face);
  return d < Math.PI / 4 ? { m: 1, shock: 0, kind: 'front' } : d < Math.PI * 0.75 ? { m: 1.35, shock: 0.6, kind: 'flank' } : { m: 1.75, shock: 1.3, kind: 'rear' };
}
function classMult(side, cls) { const m = side.mods; return cls === 'infantry' ? 1 + (m.infAtt || 0) : cls === 'ranged' ? 1 + (m.rangedAtt || 0) : cls === 'cavalry' ? 1 + (m.cavAtt || 0) : 1; }
function hit(b, def, dmg, from) {
  const u = UNITS[def.type]; const S = b.sides[def.side];
  const hp = u.hp * (1 + (S.mods.unitHp || 0));
  const killed = Math.min(def.men, dmg / hp);
  def.men -= killed; def.lost += killed;
  if (def.men < 0.5) { def.men = 0; if (def.general) generalFalls(b, def.side); }
  if (killed > 0.3 && b.marks.length < 1500 && b.rng.chance(0.25)) b.marks.push([def.x + b.rng.float(-def.r, def.r), def.y + b.rng.float(-def.r * 0.6, def.r * 0.6), def.side]);
  void from;
}
function generalFalls(b, side) {
  const S = b.sides[side]; if (S.generalSlain) return; S.generalSlain = true;
  b.log.push({ t: b.t, text: `${S.name}: the general has fallen! The army breaks.` });
  for (const x of b.blocks) if (x.side === side && x.men > 0 && x.state !== 'fled') { x.morale = 0; x.state = 'routing'; x.order = null; x.path = null; }
}
function meleeHit(b, x, tgt, dt) {
  const u = UNITS[x.type], v = UNITS[tgt.type]; if (u.cls === 'siege') return;
  if (u.noRecruit && x.side !== b.playerSide && tgt.state !== 'routing') { /* AI bodyguard fights only to defend itself */ }
  const S = b.sides[x.side];
  const bonus = (u.bonus?.[v.cls] || 1);
  const fl = flankMult(x, tgt);
  let m = u.att * bonus * classMult(S, u.cls) * (1 + S.gen.att) * fl.m * (HEAVY_INF.has(x.type) ? 1 + (S.mods.heavyInf || 0) : 1) * (u.holy ? 1 + (S.mods.holyOrder || 0) : 1);
  const kx = terrainAt(b, x), kt = terrainAt(b, tgt);
  if (u.cls === 'cavalry' && kx === K.forest) m *= 0.7;
  if (kt === K.ford || kt === K.river) m *= 1.2; // the target is floundering in the water
  if (kx === K.ford) m *= 0.8;
  const de = elevAt(b, x) - elevAt(b, tgt); m *= 1 + clamp(de, -0.4, 0.4) * 0.4;
  if (tgt.state === 'routing') m *= 1.5;
  // charge impact
  if (u.cls === 'cavalry' && x.charge > 0) {
    m *= x.type === 'pistoleer' ? 1.6 : 2.6;
    if (!x.impact) {
      x.impact = true;
      b.fx.push({ kind: 'impact', x: tgt.x, y: tgt.y, life: 0.6, side: x.side });
      if (x.men > 60) b.shake = Math.min(1, b.shake + 0.5);
    }
  }
  if (u.cls === 'cavalry' && tgt.type === 'cannon') m *= 4; // horsemen among the guns cut down the crews
  const pierce = u.pierce || 0; const def = v.def * (1 - pierce * 0.5) * (tgt.onWall ? 1.4 : 1) * (tgt.surround === 3 ? SURROUND.three.def : tgt.surround === 2 ? SURROUND.two.def : 1) * (v.holy ? 1 + (b.sides[tgt.side]?.mods.holyOrder || 0) : 1);
  if (tgt.onWall && !x.onWall) m *= 0.3; // fighting up ladders onto the wall walk
  const front = Math.min(x.men, 40 + x.men * 0.6); // only the front ranks fight
  hit(b, tgt, front * m * T.melee * dt / (1 + def / 22) * 22 / 1, x);
  tgt.morale -= fl.shock * dt;
  if (x.charge > 0) x.charge -= dt; else x.impact = false;
}
function shoot(b, x, dt, alive) {
  x.reload -= dt; if (x.reload > 0) return;
  if (x.type === 'handgunner' && (b.weather === 'rain' || b.weather === 'snow' || terrainAt(b, x) === K.ford)) return; // wet powder
  if (x.type === 'cannon' && (x.setup || 0) < 3) return; // not yet unlimbered
  if (x.caracole > 0) return;
  const R = RANGE[x.type] * (1 + Math.max(0, elevAt(b, x)) * 0.25) * (x.onWall ? 1.25 : 1);
  let tgt = null;
  if (x.order === 'attack') { const t = b.blocks.find((y) => y.id === x.target); if (t && t.men > 0 && dist(x, t) <= R) tgt = t; }
  if (!tgt && !x.hold) {
    let bd = Infinity;
    for (const y of alive) if (y.side !== x.side && y.state !== 'fled') {
      const d = dist(x, y);
      if (d <= R && d < bd && (x.type === 'cannon' || x.type === 'catapult' || x.type === 'trebuchet' ? d > 60 : true)) {
        bd = d;
        tgt = y;
      }
    }
  }
  if (!tgt) return;
  const u = UNITS[x.type], v = UNITS[tgt.type], S = b.sides[x.side];
  x.reload = RELOAD[x.type]; x.ammo -= 1; x.face = Math.atan2(tgt.y - x.y, tgt.x - x.x);
  const d = dist(x, tgt);
  const acc = clamp(1.05 - d / R * 0.55, 0.4, 1) * (1 - Math.min(0.5, smokeAt(b, x.x, x.y) * 0.08)); // thick smoke blinds
  let m = x.men * u.att * (u.bonus?.[v.cls] || 1) * classMult(S, u.cls) * acc * T.volley;
  if (u.cls === 'siege') m *= 0.35; // engines are clumsy against moving troops
  const tk = terrainAt(b, tgt); if (tk === K.forest) m *= 0.6; if (tgt.onWall) m *= 0.5; if (tgt.general) m *= 0.4; // armoured riders, shields raised around the general
  if (x.onWall) m *= 1.3;
  const def = v.def * (1 - (u.pierce || 0) * 0.5); // armour-piercing shot ignores part of the armour
  const gun = GUNS.has(x.type);
  if (x.type === 'cannon' && d < 130) {
    // grapeshot: a short cone that shreds everything in front
    for (const y of alive) if (y.side !== x.side && y.state !== 'fled' && dist(x, y) < 140 && angDiff(Math.atan2(y.y - x.y, y.x - x.x), x.face) < 0.45) {
      hit(b, y, m * 1.4 / (1 + UNITS[y.type].def / 22), x);
      y.morale -= 6;
    }
  } else {
    hit(b, tgt, m / (1 + def / 22), x);
    if (x.type === 'cannon') { // round shot ploughs on through the ranks behind
      let f = 0.5; const ux = (tgt.x - x.x) / Math.max(1, d), uy = (tgt.y - x.y) / Math.max(1, d);
      for (const y of alive) {
        if (y === tgt || y.side === x.side || f < 0.2) continue;
        const along = (y.x - x.x) * ux + (y.y - x.y) * uy;
        if (along <= d || along > d + 220) continue;
        const lat = Math.abs((y.x - x.x) * uy - (y.y - x.y) * ux);
        if (lat < y.r + 8) {
          hit(b, y, m * f / (1 + UNITS[y.type].def / 22), x);
          f /= 2;
        }
      }
    }
  }
  // gunfire and stones frighten: guns most of all, horses worst, and troops who never faced guns before
  const shock = gun ? 3 * (v.cls === 'cavalry' ? 2 : 1) * (tgt.facedGuns ? 1 : 1.5) : (u.pierce ? 1.6 : 0.8) * (u.cls === 'siege' ? 2 : 1);
  tgt.morale -= shock; if (gun) tgt.facedGuns = true;
  if (gun) {
    b.smoke.length < 160 && b.smoke.push({ x: x.x + Math.cos(x.face) * x.r, y: x.y + Math.sin(x.face) * x.r, r: 14 + (x.type === 'cannon' ? 10 : 0), a: x.type === 'cannon' ? 1.2 : 0.8 });
    b.fx.push({ kind: 'flash', x: x.x + Math.cos(x.face) * x.r, y: x.y + Math.sin(x.face) * x.r, life: 0.25 });
    if (x.type === 'cannon') b.shake = Math.min(1, b.shake + 0.15);
  }
  if (x.type === 'pistoleer') { x.caracole = 3; x.caraFrom = tgt.id; }
  b.shots.push({ x0: x.x, y0: x.y, x1: tgt.x + b.rng.float(-tgt.r, tgt.r), y1: tgt.y + b.rng.float(-tgt.r / 2, tgt.r / 2), life: x.type === 'cannon' ? 0.7 : 0.5, kind: u.cls === 'siege' ? (x.type === 'cannon' ? 'ball' : 'stone') : gun ? 'shot' : x.type === 'crossbowman' ? 'bolt' : 'arrow' });
}
function wallWork(b, x, dt) {
  const f = b.field; const u = UNITS[x.type];
  if (x.order !== 'wall' && !(u.cls === 'siege')) return;
  let cell = x.wallCell;
  if (cell == null || f.hp[cell] <= 0) { // engines pick the nearest standing wall or gate
    if (u.cls !== 'siege') { if (x.order === 'wall') x.order = null; return; }
    let bd = Infinity; cell = null;
    for (let i = 0; i < f.kind.length; i++) if ((f.kind[i] === K.wall || f.kind[i] === K.gate) && f.hp[i] > 0) {
      if (x.type === 'ram' && f.kind[i] !== K.gate) continue;
      const cx = (i % GW + 0.5) * CELL, cy = (((i / GW) | 0) + 0.5) * CELL; const d = Math.hypot(cx - x.x, cy - x.y); if (d < bd) { bd = d; cell = i; }
    }
    x.wallCell = cell; if (cell == null) return;
  }
  const cx = (cell % GW + 0.5) * CELL, cy = (((cell / GW) | 0) + 0.5) * CELL; const d = Math.hypot(cx - x.x, cy - x.y);
  const reach = x.type === 'ram' || u.cls !== 'siege' ? x.r + 16 : RANGE[x.type];
  if (d > reach) { if (!x.path && x.state !== 'routing') { const p = findPath(f, x.x, x.y, cx, cy + (cy < x.y ? CELL * 1.5 : -CELL * 1.5), passFor(b, x)); x.path = p; } return; }
  x.path = null; x.face = Math.atan2(cy - x.y, cx - x.x);
  x.wallT = (x.wallT || 0) - dt; if (x.wallT > 0) return;
  let dmg;
  if (u.cls === 'siege') {
    x.wallT = x.type === 'ram' ? 2 : RELOAD[x.type];
    dmg = (u.wallDmg || 1) * x.men * 0.6 * (1 + (b.sides[0].mods.siegeDmg || 0) + (b.sides[0].gen.siegeDmg || 0));
    if (x.type !== 'ram') b.shots.push({ x0: x.x, y0: x.y, x1: cx, y1: cy, life: 0.6, kind: 'stone' });
  }
  else { x.wallT = 1; dmg = x.men * 0.02 * (f.kind[cell] === K.gate ? 1 : 0.4); } // men with axes and ladders
  f.hp[cell] = Math.max(0, f.hp[cell] - dmg); b.wallDamage += dmg;
  if (f.hp[cell] <= 0) { b.log.push({ t: b.t, text: f.kind[cell] === K.gate ? 'The gate is broken!' : 'A breach in the wall!' }); // neighbours crumble too
    for (const o of [-1, 1, -GW, GW]) { const n = cell + o; if (n >= 0 && n < f.kind.length && f.kind[n] === K.wall) f.hp[n] = Math.min(f.hp[n], f.maxHp[n] * 0.3); } }
}
function moraleTick(b, x, dt, alive) {
  if (x.men <= 0 || x.state === 'fled') return;
  const u = UNITS[x.type]; const S = b.sides[x.side];
  const lossFrac = x.lost / Math.max(1, x.max); x.lost = 0;
  x.morale -= lossFrac * 95 * (65 / u.morale) * (x.surround === 3 ? SURROUND.three.moraleMult : 1);
  if (x.surround === 2) x.morale -= SURROUND.two.morale * dt;
  // the general steadies nearby troops
  const g = alive.find((y) => y.side === x.side && y.general && y.men > 0);
  const near = g && dist(g, x) < T.auraR;
  const pressed = x.contact || alive.some((y) => y.side !== x.side && y.state !== 'routing' && dist(x, y) < 90);
  if (!pressed) x.morale = Math.min(x.morale0, x.morale + (0.35 + (near ? 0.6 : 0)) * dt);
  else if (near) x.morale += 0.12 * dt;
  if (x.state === 'routing') {
    if (!S.generalSlain && !x.rallied && x.morale > T.rally && !pressed) {
      x.state = 'idle';
      x.rallied = true;
      x.order = null;
      x.path = null;
      b.log.push({ t: b.t, text: `${S.name}: ${u.name} rally.` });
    }
    return;
  }
  if (x.morale < T.rout && !x.general && x.surround === 3) { // no way out: lay down arms
    b.surrendered[x.side] += x.men; b.sides[x.side].surrenderedUnits = b.sides[x.side].surrenderedUnits || {};
    b.sides[x.side].surrenderedUnits[x.type] = (b.sides[x.side].surrenderedUnits[x.type] || 0) + x.men;
    x.lost += 0; x.men = 0; x.state = 'fled'; x.surrendered = true;
    b.log.push({ t: b.t, text: `${S.name}: surrounded ${u.name} throw down their arms and surrender.` });
    return;
  }
  if (x.morale < T.rout && !x.general) {
    x.state = 'routing'; x.order = null; x.path = null; x.morale = Math.max(0, x.morale);
    b.log.push({ t: b.t, text: `${S.name}: ${u.name} break and run!` });
    for (const y of alive) if (y.side === x.side && y !== x && dist(x, y) < 150) y.morale -= 6; // panic spreads
  }
  // charge build-up: cavalry moving fast for 2 s hits hard on contact
  if (u.cls === 'cavalry' && x.state === 'moving' && x.moveT > 2 && alive.some((y) => y.side !== x.side && y.state !== 'fled' && dist(x, y) < x.r + y.r + 110)) x.charge = 1.6;
}
function checkEnd(b) {
  for (const side of [0, 1]) {
    const fighting = b.blocks.filter((x) => x.side === side && x.men > 0 && x.state !== 'routing' && x.state !== 'fled' && !x.general);
    if (!fighting.length || b.sides[side].withdrew) {
      b.over = true; b.winner = 1 - side;
      b.reason = b.sides[side].withdrew ? `${b.sides[side].name} withdrew from the field` : b.sides[side].generalSlain ? `${b.sides[side].name}'s general fell and the army broke` : `${b.sides[side].name} was routed`;
      return;
    }
  }
  if (b.t >= T.timeLimit) { b.over = true; b.winner = 1; b.reason = 'Time ran out: the attack stalled and the defenders held'; }
}
export function withdraw(b, side) {
  b.sides[side].withdrew = true;
  for (const x of b.blocks) if (x.side === side && x.men > 0 && x.state !== 'fled') {
    x.state = 'routing';
    x.order = null;
  }
  checkEnd(b);
}

// ------------------------------------------------------------------ battle AI
function battleAI(b, s, full) {
  const mine = b.blocks.filter((x) => x.side === s && x.men > 0 && x.state !== 'routing' && x.state !== 'fled');
  const foes = b.blocks.filter((x) => x.side !== s && x.men > 0 && x.state !== 'routing' && x.state !== 'fled');
  if (!mine.length || !foes.length) return;
  const cen = (L) => ({ x: L.reduce((a, x) => a + x.x, 0) / L.length, y: L.reduce((a, x) => a + x.y, 0) / L.length });
  const fc = cen(foes), mc = cen(mine);
  const nearest = (x, L = foes) => { let bd = Infinity, best = null; for (const y of L) { const d = dist(x, y); if (d < bd) { bd = d; best = y; } } return best; };
  // the general never risks himself: keep behind the line and away from danger (also for the player's guard, unless ordered)
  for (const x of mine) if (x.general && (full || !x.order)) {
    const threat = nearest(x);
    if (threat && dist(x, threat) < 220) {
      const a = Math.atan2(x.y - threat.y, x.x - threat.x);
      setMove(b, x, clamp(x.x + Math.cos(a) * 140, 30, FW - 30), clamp(x.y + Math.sin(a) * 140, 30, FH - 30));
    }
    else if (full) {
      const a = Math.atan2(mc.y - fc.y, mc.x - fc.x);
      const tx = clamp(mc.x + Math.cos(a) * 130, 40, FW - 40), ty = clamp(mc.y + Math.sin(a) * 130, 40, FH - 40);
      if (Math.hypot(tx - x.x, ty - x.y) > 60 && !x.contact) setMove(b, x, tx, ty);
    }
  }
  if (!full) { // player side: idle blocks defend themselves only (ranged fire automatically); nothing else
    return;
  }
  const castle = b.field.castle;
  const attacker = s === 0;
  // siege attacker: engines work the walls, the rest wait for a breach, then storm
  if (castle && attacker) {
    const breach = findBreach(b);
    for (const x of mine) {
      if (x.general) continue; const cls = UNITS[x.type].cls;
      if (cls === 'siege') { if (x.order !== 'wall') { x.order = 'wall'; x.wallCell = null; } continue; }
      if (breach) {
        const inside = foes.filter((y) => !y.onWall);
        const tgt = nearest(x, inside.length ? inside : foes);
        if (tgt && x.target !== tgt.id) {
          x.order = 'attack';
          x.target = tgt.id;
          x.path = null;
        }
        continue;
      }
      const hasEngines = mine.some((y) => UNITS[y.type].cls === 'siege');
      if (cls === 'ranged') { const tgt = nearest(x); if (tgt && dist(x, tgt) > RANGE[x.type] * 0.85 && !x.path) setMove(b, x, x.x, clamp(tgt.y + RANGE[x.type] * 0.8, 0, FH - 30)); continue; }
      if (!hasEngines && cls === 'infantry') {
        if (x.order !== 'wall' || b.field.hp[x.wallCell] <= 0) {
          const g = castle.gates.filter((i) => b.field.hp[i] > 0).sort((p, q) => q - p)[0];
          if (g == null) continue;
          x.order = 'wall';
          x.wallCell = g;
        }
        continue;
      }
      const stand = castle.cy + castle.rings[castle.rings.length - 1].hh + 170; if (!x.path && Math.abs(x.y - stand) > 40) setMove(b, x, x.x, stand);
    }
    return;
  }
  if (castle && !attacker) { // defenders: archers stay on the walls, melee plug breaches and fight anyone inside
    const breach = findBreach(b);
    for (const x of mine) {
      if (x.general || x.onWall) continue;
      const intruder = foes.filter((y) => insideCastle(castle, y)).sort((p, q) => dist(x, p) - dist(x, q))[0];
      if (intruder) { if (x.target !== intruder.id) { x.order = 'attack'; x.target = intruder.id; x.path = null; } }
      else if (breach && !x.path && !x.contact) { const [bx, by] = breach; setMove(b, x, bx, by - 40); }
    }
    return;
  }
  // open field
  const mineStr = mine.reduce((a, x) => a + x.men * UNITS[x.type].att, 0), foeStr = foes.reduce((a, x) => a + x.men * UNITS[x.type].att, 0);
  const myRanged = mine.filter((x) => UNITS[x.type].cls === 'ranged').reduce((a, x) => a + x.men, 0), foeRanged = foes.filter((x) => UNITS[x.type].cls === 'ranged').reduce((a, x) => a + x.men, 0);
  // defenders hold good ground unless out-shot or after a while; attackers advance
  const advance = attacker || b.t > 150 || foeRanged > myRanged * 1.4 || mineStr > foeStr * 1.8;
  const engaged = mine.some((x) => x.contact);
  for (const x of mine) {
    if (x.general || x.contact) continue;
    const cls = UNITS[x.type].cls;
    if (cls === 'siege') continue; // engines shoot from where they stand
    if (cls === 'ranged') {
      const tgt = nearest(x); if (!tgt) continue;
      if (dist(x, tgt) > RANGE[x.type] * 0.9 && advance && !x.path) {
        const a = Math.atan2(tgt.y - x.y, tgt.x - x.x);
        setMove(b, x, x.x + Math.cos(a) * (dist(x, tgt) - RANGE[x.type] * 0.8), x.y + Math.sin(a) * (dist(x, tgt) - RANGE[x.type] * 0.8));
      }
      if (dist(x, tgt) < 70 && !x.path) { const a = Math.atan2(x.y - tgt.y, x.x - tgt.x); setMove(b, x, x.x + Math.cos(a) * 80, x.y + Math.sin(a) * 80); } // skirmish back
      continue;
    }
    if (x.type === 'pistoleer') { // pistols against armour: knights and heavy foot, never into the pikes
      const prey = foes.filter((y) => !y.general && y.type !== 'pikeman' && (UNITS[y.type].def >= 10 || UNITS[y.type].cls === 'cavalry')).sort((p, q) => dist(x, p) - dist(x, q))[0] || nearest(x, foes.filter((y) => !y.general && y.type !== 'pikeman'));
      if (prey && (advance || dist(x, prey) < 300) && x.target !== prey.id) { x.order = 'attack'; x.target = prey.id; x.path = null; }
      continue;
    }
    if (cls === 'cavalry') {
      // go for shooters and engines around the flank, or hit engaged enemies from the side once the lines meet
      const soft = foes.filter((y) => ['ranged', 'siege'].includes(UNITS[y.type].cls) && !y.general);
      const busy = foes.filter((y) => y.contact && !y.general);
      const pick = (engaged && busy.length ? busy : soft.length ? soft : []).sort((p, q) => dist(x, p) - dist(x, q))[0];
      if (pick && (advance || dist(x, pick) < 300)) { if (x.target !== pick.id) { x.order = 'attack'; x.target = pick.id; x.path = null; } }
      continue;
    }
    // infantry: advance as a line, then attack the nearest enemy
    const tgt = nearest(x, foes.filter((y) => !y.general)) || nearest(x);
    if (!tgt) continue;
    if (advance || dist(x, tgt) < 160) { if (x.target !== tgt.id) { x.order = 'attack'; x.target = tgt.id; x.path = null; } }
  }
}
function insideCastle(c, x) { const r = c.rings[0]; return Math.abs(x.x - c.cx) < r.hw && Math.abs(x.y - c.cy) < r.hh; }
function findBreach(b) {
  const f = b.field; let best = null;
  for (let i = 0; i < f.kind.length; i++) if ((f.kind[i] === K.wall || f.kind[i] === K.gate) && f.maxHp[i] > 0 && f.hp[i] <= 0) {
    // a breach must open the innermost ring
    const x = (i % GW + 0.5) * CELL, y = (((i / GW) | 0) + 0.5) * CELL; const c = f.castle, r = c.rings[0];
    if (Math.abs(x - c.cx) <= r.hw + CELL && Math.abs(y - c.cy) <= r.hh + CELL) { if (!best || y > best[1]) best = [x, y]; }
  }
  return best;
}

/** Run a battle to the end with both sides on AI (used for tests and to finish a battle on request). */
export function runToEnd(b, dt = 0.25) { if (b.phase === 'deploy') startBattle(b); const pl = b.playerSide; b.playerSide = null; while (!b.over) step(b, dt); b.playerSide = pl; return b; }

/** Convert a finished battle to the campaign result shape used by military/armies.js battle(). */
export function toResult(b) {
  const out = b.sides.map((S, i) => {
    const survivors = {}, losses = {};
    const foeCav = b.blocks.some((x) => x.side !== i && x.men > 0 && UNITS[x.type].cls === 'cavalry' && x.state !== 'fled' && x.state !== 'routing');
    const lost = b.winner !== i;
    for (const x of b.blocks) {
      if (x.side !== i || x.general) continue;
      let men = x.men;
      if (lost && (x.state === 'routing' || x.state === 'fled')) men *= 1 - (b.sides[i].withdrew ? 0.05 : foeCav ? 0.16 : 0.08); // pursuit
      survivors[x.type] = (survivors[x.type] || 0) + men;
    }
    for (const t in S.startUnits) {
      const s0 = S.startUnits[t] || 0;
      if (UNITS[t]?.noRecruit) continue;
      const sv = Math.min(s0, Math.round(survivors[t] || 0));
      survivors[t] = sv;
      losses[t] = s0 - sv;
    }
    const alive = b.blocks.filter((x) => x.side === i && x.men > 0 && !x.general);
    const morale = alive.length ? alive.reduce((a, x) => a + x.morale, 0) / alive.length : 10;
    return { start: S.startUnits, losses, survivors, morale: Math.round(clamp(morale + 30, 10, 100)), strength: Math.round(strength(S.startUnits, S.mods)) };
  });
  return {
    winner: b.winner === 0 ? 'attacker' : 'defender', reason: b.reason, rounds: b.mlog.length, log: b.mlog.slice(-80), events: b.log.slice(-30).map((l) => `${Math.floor(l.t / 60)}:${String(Math.floor(l.t % 60)).padStart(2, '0')} ${l.text}`), duration: Math.round(b.t), terrain: b.field.terrain,
    assault: b.siege, fort: b.field.castle ? { level: b.field.castle.level, wallRatio: Math.round(100 * b.field.hp.reduce((a, v) => a + v, 0) / Math.max(1, b.field.maxHp.reduce((a, v) => a + v, 0))) / 100 } : null, attacker: out[0], defender: out[1], recovered: {},
    generalSlain: b.sides[0].generalSlain ? 'attacker' : b.sides[1].generalSlain ? 'defender' : null, manual: true, wallDamage: Math.round(b.wallDamage),
    surrendered: [b.sides[0].surrenderedUnits || {}, b.sides[1].surrenderedUnits || {}], weather: b.weather, campRaided: b.camps ? b.camps.map((c) => c.raided) : [false, false],
    wallTotal: Math.round(b.field.maxHp.reduce((a, v) => a + v, 0)),
  };
}
