// Battle sounds: reads the tactical / naval battle each frame and turns what happened into sound.
// Read-only: it remembers which shots, effects and log lines it has already voiced, and never changes the battle.
import { audio } from './game.js';
import { FW } from '../battle/field.js';
import { UNITS } from '../data/units.js';

const SHOT_SOUND = { arrow: 'b.arrows', bolt: 'b.bolt', shot: 'b.gun', ball: 'b.cannon', stone: 'b.catapult' };

/** Tactical battle driver. Call frame(b, paused) every animation frame, end(b) when the result shows, stop() on close. */
export function battleAudio(me, eng = null) {
  const seen = new WeakSet(); let logN = 0, lastVolley = 0, clashAcc = 0, started = false, ended = false;
  const pan = (x) => Math.max(-0.8, Math.min(0.8, (x / FW) * 2 - 1));
  return {
    frame(b, paused, dt = 1 / 60) {
      const a = eng || audio; if (!a) return;
      if (paused || b.phase !== 'battle' || b.over) { a.loop('loop.melee', 0, 0.8); a.loop('loop.roar', b.phase === 'deploy' ? 0.15 : 0, 1); a.loop('loop.hooves', 0, 0.5); a.loop('b.rain', 0, 1); return; }
      if (!started) { started = true; a.play('b.horn'); }
      const t = performance.now();
      // missiles: group arrows of the same moment into one volley; guns and engines each get their own report
      let arrows = 0, arrowX = 0;
      for (const sh of b.shots) {
        if (seen.has(sh)) continue; seen.add(sh);
        const id = SHOT_SOUND[sh.kind] || 'b.arrows';
        if (id === 'b.arrows') { arrows++; arrowX += sh.x0; } else a.play(id, { pan: pan(sh.x0), vol: id === 'b.gun' ? 0.7 : 1 });
      }
      if (arrows && t - lastVolley > 260) { lastVolley = t; a.play('b.arrows', { pan: pan(arrowX / arrows), vol: Math.min(1, 0.45 + arrows * 0.12) }); }
      for (const f of b.fx) { if (seen.has(f)) continue; seen.add(f); if (f.kind === 'impact') a.play('b.impact', { pan: pan(f.x) }); }
      // events from the battle log
      for (; logN < b.log.length; logN++) {
        const txt = b.log[logN].text || '';
        if (/general has fallen/i.test(txt)) a.play('b.fallen');
        else if (/break and run|surrender/i.test(txt)) a.play('b.rout', { vol: 0.8 });
        else if (/gate is broken|breach/i.test(txt)) a.play('b.breach');
        else if (/camp is raided/i.test(txt)) a.play('map.battle', { vol: 0.5 });
      }
      // melee bed, crowd roar and hooves follow how many men are fighting and charging
      let fighting = 0, men = 0, charging = 0, fx = 0;
      for (const x of b.blocks) {
        if (x.men <= 0 || x.state === 'fled') continue; men += x.men;
        if (x.contact || x.state === 'fighting') { fighting += x.men; fx += x.x * x.men; }
        if (x.charge > 0 || (x.state === 'moving' && x.moveT > 1.2 && UNITS[x.type]?.cls === 'cavalry')) charging++;
      }
      const melee = Math.min(1, fighting / 1500);
      a.loop('loop.melee', melee > 0 ? 0.25 + 0.75 * melee : 0, 0.8);
      a.loop('loop.roar', Math.min(1, 0.2 + men / 6000 + melee * 0.5), 1.5);
      a.loop('loop.hooves', charging ? Math.min(1, 0.4 + charging * 0.2) : 0, 0.6);
      a.loop('b.rain', b.weather === 'rain' ? 0.6 : 0, 2);
      // discrete sword clashes on top of the bed, panned to the fighting
      clashAcc += dt * Math.min(9, fighting / 250);
      while (clashAcc >= 1) { clashAcc -= 1; if (Math.random() < 0.7) a.play(Math.random() < 0.75 ? 'b.clash' : 'b.shield', { pan: pan(fighting ? fx / fighting : FW / 2) + (Math.random() - 0.5) * 0.3, vol: 0.4 + Math.random() * 0.5 }); }
    },
    end(b) { const a = eng || audio; if (ended || !a) return; ended = true; this.quiet(); a.play(b.winner === me ? 'b.victory' : 'b.defeat'); },
    quiet() { const a = eng || audio; if (!a) return; for (const id of ['loop.melee', 'loop.roar', 'loop.hooves', 'b.rain']) a.loop(id, 0, 0.8); },
    stop() { this.quiet(); },
  };
}

/** Naval battle driver: waves under everything, volleys, boarding fights and sinking ships. */
export function navalAudio(me, eng = null) {
  const seen = new WeakSet(); let logN = 0, lastVolley = 0, started = false, ended = false;
  const pan = (x) => Math.max(-0.8, Math.min(0.8, (x / 1200) * 2 - 1));
  return {
    frame(b, paused) {
      const a = eng || audio; if (!a) return;
      a.loop('loop.waves', 0.9, 2);
      if (paused || b.over) { a.loop('loop.roar', 0, 1); return; }
      if (!started) { started = true; a.play('b.horn'); }
      const t = performance.now(); let shots = 0, sx = 0, board = false;
      for (const f of b.fx) {
        if (seen.has(f)) continue; seen.add(f);
        if (f.kind === 'shot') { shots++; sx += f.x; } else if (f.kind === 'board') board = true; else if (f.kind === 'sink') a.play('b.sink', { pan: pan(f.x) });
      }
      if (shots && t - lastVolley > 300) { lastVolley = t; a.play('b.arrows', { pan: pan(sx / shots), vol: Math.min(1, 0.4 + shots * 0.1) }); }
      if (board) for (let i = 0; i < 3; i++) a.play('b.clash', { vol: 0.5, delay: i * 0.12 });
      for (; logN < b.log.length; logN++) { if (/flagship goes down/i.test(b.log[logN].text || '')) a.play('b.fallen'); else if (/breaks off|withdraws/i.test(b.log[logN].text || '')) a.play('b.rout', { vol: 0.7 }); }
      a.loop('loop.roar', board ? 0.5 : 0.15, 1.5);
    },
    end(won) { const a = eng || audio; if (ended || !a) return; ended = true; this.stop(); a.play(won ? 'b.victory' : 'b.defeat'); },
    stop() { const a = eng || audio; if (!a) return; a.loop('loop.waves', 0, 1.5); a.loop('loop.roar', 0, 1); },
  };
}
