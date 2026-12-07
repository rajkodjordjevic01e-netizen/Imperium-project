// Manual naval battles (1.1): a real-time sea fight on water shaped like the place (river channel, coastal waters
// with a shoreline, or open ocean), with WIND. Pure simulation (no DOM) so it can be tested headless.
//
// Wind (approved): each battle gets a seeded direction and strength (calm / moderate / strong) that drifts slowly.
// Ships running before the wind are faster; a sailing ship cannot point straight into it and must tack; across the
// wind is normal speed. Light (oared) ships care least, Heavy ships most. The side upwind of its target (holding the
// weather gauge) gets a small attack and boarding bonus. Strong wind spoils aim.
import { Rng } from '../core/rng.js';
import { SHIPS, NAVAL } from '../data/ships.js';

export const SW = 1200, SH = 800; // sea field size
export const WIND = {
  levels: { calm: { str: 0.25, name: 'Calm' }, moderate: { str: 0.6, name: 'Moderate wind' }, strong: { str: 1, name: 'Strong wind' } },
  sens: { light: 0.35, medium: 0.8, heavy: 1 }, // how much each type depends on the wind
  downwindBonus: 0.45,  // at full strength, running before the wind
  irons: 0.18,          // speed share left when pointing into the wind
  noGo: 2.35,           // radians off the wind's direction (~135 deg) inside which a sailing ship cannot point
  gauge: 0.1,           // windward side: +10% attack and boarding
  strongAim: 0.25,      // strong wind: -25% missile accuracy
  drift: 0.02,          // radians per second the wind direction wanders
};
const RANGE = { light: 150, medium: 190, heavy: 230 };
const BASE_SPEED = { light: 62, medium: 50, heavy: 40 };     // field units per second at beam reach
const RADIUS = { light: 18, medium: 24, heavy: 31 };
const RELOAD = 3.2;
const MAX_TOKENS = 24; // per side; bigger fleets fight as squadrons (one token = several ships)

/** sides: [{ name, flag, owner, ships: {light, medium, heavy}, morale, admiral }, ...]; opts: { water, seed, playerSide } */
export function createNavalBattle(att, def, opts = {}) {
  const rng = new Rng('naval:' + (opts.seed || 'x'));
  const water = opts.water || 'coast';
  const lvlRoll = rng.next(); const level = lvlRoll < 0.25 ? 'calm' : lvlRoll < 0.75 ? 'moderate' : 'strong';
  const b = { t: 0, rng, water, playerSide: opts.playerSide ?? 0, ships: [], fx: [], log: [], over: false, winner: null, reason: null,
    wind: { dir: rng.float(0, Math.PI * 2), level, str: WIND.levels[level].str }, sides: [], shake: 0 };
  // terrain: river banks top and bottom, or a shore along the bottom for coastal waters
  b.land = water === 'river' ? [{ y0: 0, y1: 240 }, { y0: SH - 240, y1: SH }] : water === 'coast' ? [{ y0: SH - 130, y1: SH }] : [];
  b.minY = water === 'river' ? 250 : 20; b.maxY = water === 'river' ? SH - 250 : water === 'coast' ? SH - 140 : SH - 20;
  [att, def].forEach((S, side) => {
    const total = (S.ships.light || 0) + (S.ships.medium || 0) + (S.ships.heavy || 0);
    const per = Math.max(1, Math.ceil(total / MAX_TOKENS));
    const flagType = ['heavy', 'medium', 'light'].find((t) => (S.ships[t] || 0) > 0);
    b.sides.push({ name: S.name, flag: S.flag, owner: S.owner, start: { ...S.ships }, lost: { light: 0, medium: 0, heavy: 0 }, morale: (S.morale ?? 100) + NAVAL.flagshipMorale,
      admiral: S.admiral || 0, flagshipSunk: false, fled: false, auto: side !== b.playerSide });
    const tokens = [];
    for (const t of ['heavy', 'medium', 'light']) { let n = S.ships[t] || 0; while (n > 0) { const k = Math.min(per, n); tokens.push({ type: t, n: k }); n -= k; } }
    const x0 = side === 0 ? 140 : SW - 140, cols = Math.ceil(tokens.length / 6);
    tokens.forEach((tk, i) => {
      const col = Math.floor(i / 6), row = i % 6;
      const y = b.minY + (b.maxY - b.minY) * ((row + 0.5) / Math.min(6, tokens.length) );
      const hp = SHIPS[tk.type].hull * tk.n * (tk.type === flagType && i === tokens.findIndex((q) => q.type === flagType) ? 1 + NAVAL.flagshipHull / tk.n : 1);
      b.ships.push({ id: b.ships.length + 1, side, type: tk.type, n: tk.n, n0: tk.n, hp, hpMax: hp, x: x0 + (side === 0 ? -col : col) * 55, y, heading: side === 0 ? 0 : Math.PI,
        target: null, dest: null, reload: rng.float(0, RELOAD), state: 'ok', flagship: tk.type === flagType && i === tokens.findIndex((q) => q.type === flagType), tackSign: 1, tackT: 0, ammoShots: 0 });
      void cols;
    });
  });
  b.log.push({ t: 0, text: `${WIND.levels[level].name} from the ${compass(b.wind.dir + Math.PI)}.` });
  return b;
}
export function compass(a) {
  const d = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return d[Math.round(((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (Math.PI / 4)) % 8];
}
const angDiff = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

/** Speed factor for a heading under this wind (wind.dir = the direction the wind blows TOWARDS). */
export function windFactor(b, type, heading) {
  const off = Math.abs(angDiff(heading, b.wind.dir)); // 0 = running before the wind, PI = straight into it
  let f;
  if (off >= WIND.noGo) f = WIND.irons;
  else if (off <= Math.PI / 2) f = 1 + WIND.downwindBonus * b.wind.str * Math.cos(off);
  else f = 1 - (1 - WIND.irons) * ((off - Math.PI / 2) / (WIND.noGo - Math.PI / 2)) * (0.4 + 0.6 * b.wind.str);
  return 1 + (f - 1) * WIND.sens[type];
}
/** Best heading towards a point: straight if sailable, otherwise tack on the closest sailable angle. */
function steer(b, s, tx, ty, dt) {
  const want = Math.atan2(ty - s.y, tx - s.x);
  const off = angDiff(want, b.wind.dir + Math.PI); // 0 = straight into the wind
  if (s.type !== 'light' && Math.abs(off) < Math.PI - WIND.noGo + 0.05) {
    s.tackT -= dt; if (s.tackT <= 0) { s.tackSign = -s.tackSign; s.tackT = 4 + (s.id % 3); }
    return b.wind.dir + Math.PI + s.tackSign * (Math.PI - WIND.noGo + 0.08);
  }
  return want;
}
const alive = (s) => s.state !== 'sunk' && s.state !== 'fled';
export function upwindOf(b, a, t) { return ((t.x - a.x) * Math.cos(b.wind.dir) + (t.y - a.y) * Math.sin(b.wind.dir)) > 0; }

export function stepNaval(b, dt) {
  if (b.over) return;
  b.t += dt; const rng = b.rng;
  b.wind.dir += (rng.next() - 0.5) * WIND.drift * 2 * dt;
  if (b.shake > 0) b.shake = Math.max(0, b.shake - dt * 8);
  for (const S of b.sides) if (S.auto) navalAI(b, b.sides.indexOf(S));
  for (const s of b.ships) {
    if (!alive(s)) continue;
    const S = b.sides[s.side];
    // fleeing: run for own edge
    if (S.fled || s.state === 'fleeing') { s.dest = { x: s.side === 0 ? -80 : SW + 80, y: s.y }; s.target = null; }
    const tgt = s.target != null ? b.ships.find((x) => x.id === s.target && alive(x)) : null;
    if (s.target != null && !tgt) s.target = null;
    let goal = s.dest;
    if (tgt) { const d = Math.hypot(tgt.x - s.x, tgt.y - s.y); goal = d > RANGE[s.type] * 0.75 || s.board ? { x: tgt.x, y: tgt.y } : null; }
    if (goal) {
      const hd = steer(b, s, goal.x, goal.y, dt);
      const turn = angDiff(hd, s.heading); s.heading += Math.sign(turn) * Math.min(Math.abs(turn), dt * (s.type === 'light' ? 1.6 : s.type === 'medium' ? 1.1 : 0.8));
      const v = BASE_SPEED[s.type] * windFactor(b, s.type, s.heading) * (0.5 + 0.5 * s.hp / s.hpMax);
      s.x += Math.cos(s.heading) * v * dt; s.y += Math.sin(s.heading) * v * dt;
      if (s.dest && !tgt && Math.hypot(s.dest.x - s.x, s.dest.y - s.y) < 12) s.dest = null;
    }
    s.y = Math.max(b.minY + RADIUS[s.type], Math.min(b.maxY - RADIUS[s.type], s.y));
    if (s.x < -60 || s.x > SW + 60) { s.state = 'fled'; continue; }
    // shooting
    s.reload -= dt;
    const shootAt = tgt && Math.hypot(tgt.x - s.x, tgt.y - s.y) <= RANGE[s.type] ? tgt : nearestEnemy(b, s, RANGE[s.type]);
    if (shootAt && s.reload <= 0 && s.state !== 'fleeing') {
      s.reload = RELOAD * (0.85 + rng.next() * 0.3);
      const gauge = upwindOf(b, s, shootAt) ? 1 + WIND.gauge : 1;
      const aim = (b.wind.level === 'strong' ? 1 - WIND.strongAim : 1) * (0.75 + 0.5 * rng.next());
      const home = SHIPS[s.type].home === b.water ? NAVAL.homeWaterMult : 1;
      const dmg = SHIPS[s.type].att * s.n * RELOAD * 0.5 * aim * gauge * home * (1 + (S.admiral || 0)) * (0.6 + 0.4 * Math.min(1.2, S.morale / 100));
      hit(b, shootAt, dmg);
      b.fx.push({ kind: 'shot', x: s.x, y: s.y, tx: shootAt.x, ty: shootAt.y, t: 0, side: s.side });
    }
    // boarding at contact
    for (const o of b.ships) {
      if (o.side === s.side || !alive(o)) continue;
      const d = Math.hypot(o.x - s.x, o.y - s.y); if (d > RADIUS[s.type] + RADIUS[o.type]) continue;
      const gauge = upwindOf(b, s, o) ? 1 + WIND.gauge : 1;
      hit(b, o, SHIPS[s.type].att * s.n * dt * 1.4 * gauge);
      if (rng.chance(dt * 0.5)) { b.fx.push({ kind: 'board', x: (o.x + s.x) / 2, y: (o.y + s.y) / 2, t: 0 }); b.shake = 1; }
      // push apart
      const ux = (s.x - o.x) / (d || 1), uy = (s.y - o.y) / (d || 1); s.x += ux * 10 * dt; s.y += uy * 10 * dt;
    }
  }
  for (const f of b.fx) f.t += dt; b.fx = b.fx.filter((f) => f.t < (f.kind === 'shot' ? 0.5 : f.kind === 'sink' ? 3 : 0.8));
  // morale & end
  for (let i = 0; i < 2; i++) {
    const S = b.sides[i], mine = b.ships.filter((x) => x.side === i);
    const hpNow = mine.reduce((a, x) => a + (alive(x) ? x.hp : 0), 0), hpMax = mine.reduce((a, x) => a + x.hpMax, 0);
    const target = 100 - (1 - hpNow / Math.max(1, hpMax)) * 90 - (S.flagshipSunk ? 35 : 0);
    S.morale = Math.min(S.morale, target + NAVAL.flagshipMorale);
    if (!S.fled && (S.morale < NAVAL.retreatMorale || S.flagshipSunk)) { S.fled = true; b.log.push({ t: b.t, text: `${S.name} ${S.flagshipSunk ? 'lost its flagship and ' : ''}breaks off.` }); }
  }
  const left = [0, 1].map((i) => b.ships.filter((x) => x.side === i && alive(x) && !b.sides[i].fled).length);
  if (!left[0] || !left[1] || b.t > 240) {
    const fled = [0, 1].map((i) => b.sides[i].fled || !left[i]);
    let w = fled[0] && !fled[1] ? 1 : fled[1] && !fled[0] ? 0 : null;
    if (w == null) { const hp = [0, 1].map((i) => b.ships.filter((x) => x.side === i && alive(x)).reduce((a, x) => a + x.hp, 0)); w = hp[0] >= hp[1] ? 0 : 1; }
    // let fleeing ships get away for a moment before ending, unless everything is sunk
    if (!b.endT) b.endT = b.t; if (b.t - b.endT > 3 || !left[0] && !left[1]) { b.over = true; b.winner = w; b.reason = !left[1 - w] ? 'The enemy fleet was destroyed or fled' : 'Time ran out'; }
  }
}
function nearestEnemy(b, s, range) {
  let best = null, bd = range;
  for (const o of b.ships) if (o.side !== s.side && alive(o)) {
    const d = Math.hypot(o.x - s.x, o.y - s.y);
    if (d <= bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}
function hit(b, o, dmg) {
  o.hp -= dmg;
  const per = o.hpMax / o.n0;
  while (o.n > 0 && o.hp < per * (o.n - 1) - 0.01) { o.n--; b.sides[o.side].lost[o.type]++; b.fx.push({ kind: "sink", x: o.x + (b.rng.next() - 0.5) * 10, y: o.y, t: 0 }); }
  if (o.hp <= 0) {
    if (o.n > 0) { b.sides[o.side].lost[o.type] += o.n; o.n = 0; }
    o.state = 'sunk'; b.fx.push({ kind: 'sink', x: o.x, y: o.y, t: 0 });
    if (o.flagship) { b.sides[o.side].flagshipSunk = true; b.log.push({ t: b.t, text: `${b.sides[o.side].name}'s flagship goes down!` }); b.shake = 1.5; }
  }
}
/** Battle AI: keep the flagship back, close on the nearest enemy, try to get upwind. */
export function navalAI(b, side) {
  const S = b.sides[side]; if (S.fled) return;
  for (const s of b.ships) {
    if (s.side !== side || !alive(s)) continue;
    if (s.flagship) {
      const foe = nearestEnemy(b, s, 9999);
      s.target = foe && Math.hypot(foe.x - s.x, foe.y - s.y) < RANGE[s.type] ? foe.id : null;
      if (!s.target) s.dest = { x: side === 0 ? 220 : SW - 220, y: (b.minY + b.maxY) / 2 };
      continue;
    }
    if (s.target != null && b.ships.some((x) => x.id === s.target && alive(x))) continue;
    const foe = nearestEnemy(b, s, 9999); if (!foe) continue;
    s.target = foe.id; s.board = s.type !== 'light' && s.hp / s.hpMax > 0.6 && foe.hp / foe.hpMax < 0.5;
  }
}
/** Player orders. */
export function orderShips(b, ids, x, y) {
  const enemy = b.ships.find((o) => o.side !== b.playerSide && alive(o) && Math.hypot(o.x - x, o.y - y) < RADIUS[o.type] + 8);
  for (const s of b.ships) if (ids.has(s.id) && alive(s) && s.side === b.playerSide) {
    if (enemy) { s.target = enemy.id; s.dest = null; s.board = false; } else { s.target = null; s.dest = { x, y }; }
  }
  return enemy;
}
export function boardOrder(b, ids) { for (const s of b.ships) if (ids.has(s.id) && s.side === b.playerSide) s.board = true; }
export function retreatSide(b, side) { b.sides[side].fled = true; b.log.push({ t: b.t, text: `${b.sides[side].name} withdraws.` }); }
export function autoSide(b, side, on) { b.sides[side].auto = on; }
export const shipRadius = (t) => RADIUS[t];
/** Result for fleets.navalBattle({ result }). */
export function navalResult(b) {
  return { winner: b.winner === 0 ? 'attacker' : 'defender', reason: b.reason, wind: { level: b.wind.level, dir: b.wind.dir },
    lost: [b.sides[0].lost, b.sides[1].lost], flagshipSunk: [b.sides[0].flagshipSunk, b.sides[1].flagshipSunk], morale: [b.sides[0].morale, b.sides[1].morale] };
}
/** Headless: run the whole fight with both sides on AI (tests). */
export function runNavalToEnd(b, maxT = 300) {
  b.sides.forEach((S) => { S.auto = true; });
  while (!b.over && b.t < maxT) stepNaval(b, 0.1);
  if (!b.over) {
    b.over = true;
    b.winner = 0;
    b.reason = 'Time ran out';
  }
  return navalResult(b);
}
