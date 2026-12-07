// Field battle and assault resolution. Deterministic given the rng; outcomes derive from unit stats, counts,
// technology, formation, generals, terrain, fortifications and morale. Structure inspired by line-based combat:
// three front zones (left/centre/right), a reserve, an archer line and a siege line per side.
import { GUARD_SIZE, UNITS, FORMATIONS } from '../data/units.js';
import { TERRAIN, RIVER_MODS } from '../data/terrain.js';
import { TRAITS } from '../data/characters.js';
import { clamp } from '../core/util.js';

export const HEAVY_INF = new Set(['swordsman', 'pikeman', 'man_at_arms']);
export const COMBAT = { maxRounds: 9, rangedRounds: 2, fatigue: 4, fleeThreshold: 45, flankBonus: 0.2, pursuit: 0.12, defenseScale: 22, damageScale: 1.0, towerDamage: 1 };

function classMult(side, cls) {
  const m = side.mods;
  if (cls === 'infantry') return 1 + (m.infAtt || 0);
  if (cls === 'ranged') return (1 + (m.rangedAtt || 0)) * (FORMATIONS[side.formation]?.rangedBonus || 1);
  if (cls === 'cavalry') return 1 + (m.cavAtt || 0);
  return 1 + (m.siegeDmg || 0) * 0.5;
}
export function generalEffects(c) {
  const g = { att: 0, morale: 0, flank: 0, siegeDmg: 0 };
  if (!c) return g;
  g.att += c.skills.martial * 0.012; g.morale += Math.floor(c.skills.martial / 3);
  for (const t of c.traits) { const e = TRAITS[t]?.general; if (e) for (const k in e) g[k] = (g[k] || 0) + e[k]; }
  if (c.spec === 'martial') g.att += 0.05; // 1.3: Martial houses
  return g;
}
/** Estimate an army's fighting strength (used by AI and UI). */
export function strength(units, mods = {}, opts = {}) {
  let s = 0;
  for (const t in units) {
    const d = UNITS[t]; const n = units[t]; if (!d || !n) continue;
    if (d.cls === 'siege' && !opts.siege) { s += n * 2; continue; }
    const am = d.cls === 'infantry' ? 1 + (mods.infAtt || 0) : d.cls === 'ranged' ? 1 + (mods.rangedAtt || 0) : d.cls === 'cavalry' ? 1 + (mods.cavAtt || 0) : 1;
    s += n * Math.sqrt(d.att * am * (d.hp * (1 + (mods.unitHp || 0))) * (1 + d.def / COMBAT.defenseScale)) * (opts.siege && d.wallDmg ? 1 + d.wallDmg / 5 : 1);
  }
  return Math.round(s);
}
export const unitCount = (units) => { let n = 0; for (const t in units) n += units[t] || 0; return n; };

function deploy(side) {
  const f = FORMATIONS[side.formation] || FORMATIONS.balanced;
  const z = { left: {}, centre: {}, right: {}, reserve: {}, ranged: {}, siege: {}, guard: {} };
  for (const t in side.units) {
    const n = side.units[t]; if (!n) continue; const cls = UNITS[t].cls;
    if (t === 'bodyguard') { z.guard[t] = n; continue; } // kept safe behind the lines
    if (cls === 'ranged') { z.ranged[t] = n; continue; }
    if (cls === 'siege') { z.siege[t] = n; continue; }
    // cavalry prefers the flanks
    const fl = cls === 'cavalry' ? Math.min(0.8, (f.left + f.right) * 2) : f.left + f.right;
    const res = f.reserve, cen = Math.max(0, 1 - fl - res);
    const l = Math.floor(n * fl / 2), r = Math.floor(n * fl / 2), rs = Math.floor(n * res);
    z.left[t] = l; z.right[t] = r; z.reserve[t] = rs; z.centre[t] = n - l - r - rs;
  }
  return z;
}
const zoneCount = (zone) => { let n = 0; for (const t in zone) n += zone[t]; return n; };
function zoneDef(zone) { let n = 0, d = 0; for (const t in zone) { n += zone[t]; d += zone[t] * UNITS[t].def; } return n ? d / n : 0; }

function attackDamage(side, zone, targetZone, mult, rng, ranged = false) {
  // total damage from zone against targetZone, accounting for class bonuses vs target composition
  const tn = zoneCount(targetZone); if (!tn) return 0;
  const comp = {}; for (const t in targetZone) { const c = UNITS[t].cls; comp[c] = (comp[c] || 0) + targetZone[t] / tn; }
  let dmg = 0; const zd = zoneDef(targetZone) / COMBAT.defenseScale;
  for (const t in zone) {
    const n = zone[t]; if (!n) continue; const d = UNITS[t];
    let bonus = 0; for (const c in comp) bonus += comp[c] * (d.bonus?.[c] || 1) * (c === 'cavalry' && side.mods.antiCav && d.bonus?.cavalry ? 1 + side.mods.antiCav : 1);
    let a = d.att * n * bonus * classMult(side, d.cls) * (HEAVY_INF.has(t) ? 1 + (side.mods.heavyInf || 0) : 1) * (t === 'light_cavalry' ? 1 + (side.mods.lightCavAtt || 0) : t === 'spearman' ? 1 + (side.mods.spearAtt || 0) : 1) * (d.holy ? 1 + (side.mods.holyOrder || 0) : 1); // 1.2: Maritime/Southern heavy infantry -10%
    if (ranged && d.volleys) a *= 1; else if (ranged) a = 0;
    dmg += d.pierce ? a * (1 + zd) / (1 + zd * (1 - d.pierce)) : a; // gunpowder ignores part of the armour
  }
  return dmg * mult * (1 + side.gen.att) * COMBAT.damageScale * (0.9 + 0.2 * rng.next()) / (1 + zd);
}
function applyDamage(side, zone, dmg, losses) {
  const hpm = 1 + (side.mods.unitHp || 0);
  let pool = 0; for (const t in zone) pool += zone[t] * UNITS[t].hp * hpm;
  if (pool <= 0 || dmg <= 0) return;
  for (const t in zone) {
    const share = zone[t] * UNITS[t].hp * hpm / pool / (UNITS[t].holy ? 1 + (side.mods.holyOrder || 0) : 1); // 1.2: the faith bonus also hardens Holy Order Knights
    const killed = Math.min(zone[t], Math.round(dmg * share / (UNITS[t].hp * hpm)));
    zone[t] -= killed; losses[t] = (losses[t] || 0) + killed;
  }
}
function moraleOf(side) { return side.morale; }
/** Count-weighted base morale of an army's unit types (1.1). */
export function avgUnitMorale(units) { let n = 0, m = 0; for (const t in units) { const c = units[t] || 0; n += c; m += c * (UNITS[t]?.morale || 65); } return n ? m / n : 65; }

/**
 * Resolve a battle. sides: { attacker, defender } each { units, mods, formation, general, morale, kingdom, label }.
 * ctx: { terrain, river, fort: {level, wallHp, wallMax, towers, defBonus}, assault: bool }
 */
export function resolveBattle(a, d, ctx, rng) {
  const T = TERRAIN[ctx.terrain] || TERRAIN.plains;
  const sides = [a, d].map((s, i) => ({ ...s, units: { ...s.units }, z: null, losses: {}, gen: generalEffects(s.general), role: i === 0 ? 'attacker' : 'defender' }));
  const [A, D] = sides;
  for (const s of sides) { if (s.general) s.units.bodyguard = GUARD_SIZE; s.unitMorale = avgUnitMorale(s.units); }
  for (const s of sides) { s.z = deploy(s); s.morale = clamp((s.morale ?? 100) + s.gen.morale + (s.mods.morale || 0) + (s.mods.holyOrderMorale || 0) * (s.units.holy_knight || 0) / Math.max(1, unitCount(s.units)), 10, 160); s.start = unitCount(s.units); s.startStr = strength(s.units, s.mods); }
  // terrain & fortification multipliers
  const defMult = T.defense * (ctx.river ? RIVER_MODS.defenseAcross : 1) * (ctx.pass ? 1.1 : 1); // 1.4: attackers fresh across a river
  const wallRatio = ctx.fort && ctx.fort.wallMax ? clamp(ctx.fort.wallHp / ctx.fort.wallMax, 0, 1) : 0;
  const fortMult = ctx.fort ? 1 + (ctx.fort.defBonus - 1) * (0.35 + 0.65 * wallRatio) : 1;
  const hill = ctx.terrain === 'hills' || ctx.terrain === 'mountains' ? 1 + (D.mods.hillDef || 0) : 1; // 1.2: Highland defenders
  const mult = { attacker: 1 / (defMult * fortMult * hill), defender: 1 };
  const cavMult = T.cavalry, archMultAtt = T.archer < 1 ? T.archer : 1, archMultDef = T.archer > 1 ? T.archer : 1;
  const log = [];
  let rounds = 0, winner = null, reason = '';
  for (let r = 1; r <= COMBAT.maxRounds; r++) {
    rounds = r;
    const dealt = [0, 0];
    for (let si = 0; si < 2; si++) {
      const S = sides[si], O = sides[1 - si]; const m = si === 0 ? mult.attacker : mult.defender;
      const fronts = ['left', 'centre', 'right'];
      const oppFrontTotal = fronts.reduce((s2, f) => s2 + zoneCount(O.z[f]), 0);
      // ranged fire: full in pre-melee rounds, half during melee; on walls defenders' archers shoot x2.5
      const rangedMult = (r <= COMBAT.rangedRounds ? 1 : 0.5) * (si === 0 ? archMultAtt : archMultDef) * (si === 1 && ctx.fort && wallRatio > 0 ? 2.5 : 1);
      const targetFront = oppFrontTotal > 0 ? fronts : ['ranged'];
      for (const f of targetFront) {
        const tz = O.z[f]; const share = oppFrontTotal > 0 ? zoneCount(tz) / oppFrontTotal : 1;
        const dmg = attackDamage(S, S.z.ranged, tz, m * rangedMult * share, rng, true); applyDamage(O, tz, dmg, O.losses); dealt[si] += dmg;
      }
      // siege line hits every enemy zone evenly (in sieges, defenders' engines don't exist)
      if (zoneCount(S.z.siege)) {
        const zs = ['left', 'centre', 'right', 'ranged', 'siege'].filter((f) => zoneCount(O.z[f]));
        for (const f of zs) { const dmg = attackDamage(S, S.z.siege, O.z[f], m * 0.6 / zs.length, rng, true); applyDamage(O, O.z[f], dmg, O.losses); dealt[si] += dmg; }
      }
      // melee after ranged rounds
      if (r > COMBAT.rangedRounds - 1) {
        for (const f of fronts) {
          if (!zoneCount(S.z[f])) continue;
          let target = O.z[f], flank = 1;
          if (!zoneCount(target)) { // broke through: hit the centre or the enemy archers from the flank
            const alt = zoneCount(O.z.centre) ? O.z.centre : zoneCount(O.z.ranged) ? O.z.ranged : zoneCount(O.z.siege) ? O.z.siege : null;
            if (!alt) continue; target = alt; flank = 1 + COMBAT.flankBonus + (S.mods.flank || 0) + (S.gen.flank || 0);
          }
          let zm = m * flank;
          // cavalry terrain effect
          let cav = 0, tot = 0; for (const t in S.z[f]) { tot += S.z[f][t]; if (UNITS[t].cls === 'cavalry') cav += S.z[f][t]; }
          if (tot) zm *= 1 + (cavMult - 1) * (cav / tot);
          if (ctx.assault && si === 0) zm *= 0.85; // climbing walls
          const dmg = attackDamage(S, S.z[f], target, zm, rng); applyDamage(O, target, dmg, O.losses); dealt[si] += dmg;
        }
      }
    }
    // towers shoot attackers during assaults
    if (ctx.fort && ctx.assault && ctx.fort.towers) {
      const zs = ['centre', 'left', 'right', 'siege', 'ranged'].filter((f) => zoneCount(A.z[f]));
      if (zs.length) applyDamage(A, A.z[zs[0]], ctx.fort.towers * 12 * COMBAT.towerDamage * (0.5 + 0.5 * wallRatio), A.losses);
    }
    // reserves refill broken front zones
    for (const S of sides) for (const f of ['centre', 'left', 'right']) if (!zoneCount(S.z[f]) && zoneCount(S.z.reserve)) {
      const n = zoneCount(S.z.reserve);
      for (const t in S.z.reserve) {
        const mv = Math.ceil(S.z.reserve[t] * 0.6);
        S.z[f][t] = (S.z[f][t] || 0) + mv;
        S.z.reserve[t] -= mv;
      }
      if (n) break;
    }
    // morale
    for (const S of sides) {
      const alive = unitCount(Object.assign({}, ...Object.values(S.z).map((z) => z)));
      let cur = 0; for (const zz of Object.values(S.z)) cur += zoneCount(zz);
      const lossFrac = 1 - cur / Math.max(1, S.start);
      S.morale -= (COMBAT.fatigue + rng.int(-2, 2) + lossFrac * 9) * 65 / S.unitMorale; // steadier troops lose morale slower
      // 1.1 surrounded (mirrors the tactical rule): every flank the enemy has turned costs extra morale
      const O = S === A ? D : A; let turned = 0; for (const f of ['left', 'centre', 'right']) if (!zoneCount(S.z[f]) && zoneCount(O.z[f])) turned++;
      if (turned >= 2) S.morale -= turned >= 3 ? 6 : 2.5;
      if (S.general && zoneCount(S.z.guard)) S.morale += 1; // the general's presence steadies the line
      S.cur = cur; S.lossFrac = lossFrac; void alive;
    }
    // relative loss correction: the side losing more value loses more morale
    log.push({ r, a: Math.round(A.morale), d: Math.round(D.morale), aLeft: A.cur, dLeft: D.cur });
    // end conditions
    const melee = (S) => ['left', 'centre', 'right', 'reserve'].reduce((s2, f) => s2 + zoneCount(S.z[f]), 0);
    if (A.cur === 0 || (melee(A) === 0 && melee(D) > 0 && r > COMBAT.rangedRounds)) { winner = 'defender'; reason = 'Attacking army destroyed'; break; }
    if (D.cur === 0 || (melee(D) === 0 && melee(A) > 0 && r > COMBAT.rangedRounds)) { winner = 'attacker'; reason = 'Defending army destroyed'; break; }
    // the general can fall when the army is badly mauled; then the whole army breaks (1.1)
    let slain = null;
    for (const S of sides) if (S.general && !slain && S.lossFrac > 0.35 && rng.chance(0.006 + (S.lossFrac - 0.35) * 0.02)) slain = S;
    if (slain) {
      slain.generalSlain = true;
      slain.morale = 0;
      winner = slain === A ? 'defender' : 'attacker';
      reason = `The ${slain === A ? 'attacking' : 'defending'} general fell; the army broke`;
      break;
    }
    const thrA = COMBAT.fleeThreshold + (A.mods.fleeThreshold || 0), thrD = COMBAT.fleeThreshold + (D.mods.fleeThreshold || 0) - (ctx.fort ? 15 : 0);
    const fleeA = A.morale < thrA && rng.chance((thrA - A.morale) * 0.06);
    const fleeD = D.morale < thrD && rng.chance((thrD - D.morale) * 0.06);
    if (fleeA && !fleeD) { winner = 'defender'; reason = 'Attackers broke and fled'; break; }
    if (fleeD && !fleeA) { winner = 'attacker'; reason = 'Defenders broke and fled'; break; }
    if (fleeA && fleeD) { winner = A.morale >= D.morale ? 'attacker' : 'defender'; reason = 'Both sides wavered; the steadier held the field'; break; }
  }
  if (!winner) { winner = 'defender'; reason = 'The attack stalled; the defenders held their ground'; }
  // collect surviving units
  const survivors = sides.map((S) => { const u = {}; for (const zz of Object.values(S.z)) for (const t in zz) if (t !== 'bodyguard') u[t] = (u[t] || 0) + zz[t]; return u; });
  for (const S of sides) delete S.losses.bodyguard;
  // pursuit of the loser (cavalry of the winner makes it worse) — not for a defending garrison behind walls
  const li = winner === 'attacker' ? 1 : 0, wi = 1 - li;
  const W = sides[wi], L = sides[li];
  let winCav = 0; for (const t in survivors[wi]) if (UNITS[t].cls === 'cavalry') winCav += survivors[wi][t];
  const pursuit = ctx.fort && li === 1 ? 0 : COMBAT.pursuit + Math.min(0.15, winCav / Math.max(1, unitCount(survivors[li])) * 0.1);
  for (const t in survivors[li]) { const k = Math.floor(survivors[li][t] * pursuit); survivors[li][t] -= k; L.losses[t] = (L.losses[t] || 0) + k; }
  // field medicine for the winner
  const rec = W.mods.recover || 0;
  const recovered = {};
  if (rec > 0) for (const t in W.losses) { const n = Math.floor(W.losses[t] * Math.min(0.6, rec)); if (n) { survivors[wi][t] += n; W.losses[t] -= n; recovered[t] = n; } }
  return {
    winner, reason, rounds, log, terrain: ctx.terrain, assault: !!ctx.assault, fort: ctx.fort ? { level: ctx.fort.level, wallRatio: Math.round(wallRatio * 100) / 100 } : null,
    attacker: { start: a.units, losses: A.losses, survivors: survivors[0], morale: Math.round(A.morale), strength: A.startStr },
    defender: { start: d.units, losses: D.losses, survivors: survivors[1], morale: Math.round(D.morale), strength: D.startStr },
    recovered, generalSlain: A.generalSlain ? 'attacker' : D.generalSlain ? 'defender' : null,
  };
}
