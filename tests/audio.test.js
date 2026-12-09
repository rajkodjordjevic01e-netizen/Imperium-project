// 1.4.6.2 sound: the library renders cleanly, the mapping logic is sane, and the simulation never touches audio.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SOUNDS, SOUND_IDS, renderSound } from '../src/audio/sounds.js';
import { SR } from '../src/audio/dsp.js';
import { noteSound, ambienceMix, ambientRain } from '../src/audio/game.js';

test('every sound renders: finite, audible, not clipping, deterministic', () => {
  for (const id of SOUND_IDS) {
    const v = renderSound(id);
    assert.ok(v.length >= 1, id);
    for (const x of v) {
      let peak = 0, sum = 0;
      for (let i = 0; i < x.length; i++) { assert.ok(Number.isFinite(x[i]), `${id} has NaN`); peak = Math.max(peak, Math.abs(x[i])); sum += x[i] * x[i]; }
      assert.ok(peak <= 1, `${id} clips (${peak})`);
      assert.ok(Math.sqrt(sum / x.length) > 0.01, `${id} is silent`);
      assert.ok(x.length / SR < 20, `${id} too long`);
    }
  }
  const a = renderSound('b.clash')[3], b = renderSound('b.clash')[3];
  assert.deepEqual(a.slice(0, 500), b.slice(0, 500));
});

test('loops join seamlessly (no click at the wrap point)', () => {
  for (const id of SOUND_IDS.filter((i) => SOUNDS[i].loop)) {
    const x = renderSound(id)[0]; const jump = Math.abs(x[0] - x[x.length - 1]);
    assert.ok(jump < 0.15, `${id} loop seam ${jump}`);
  }
});

test('aliases point at real sounds; no music or voice-line ids', () => {
  for (const [id, d] of Object.entries(SOUNDS)) {
    if (d.alias) assert.ok(SOUNDS[d.alias] && !SOUNDS[d.alias].alias, id);
    assert.ok(!/music|voice|speech/i.test(id), id);
    assert.ok(['ui', 'sfx', 'amb'].includes(d.bus), id);
  }
});

test('notifications map to sounds by importance', () => {
  assert.equal(noteSound({ type: 'war', kind: 'major', text: 'X declared war on Y' })[0], 'ev.war');
  assert.equal(noteSound({ type: 'research', kind: 'research' })[0], 'ev.research');
  assert.equal(noteSound({ type: 'construction', kind: 'build' })[0], 'ev.built');
  assert.equal(noteSound({ type: 'conquest', kind: 'info' })[0], 'ev.bell');
  assert.equal(noteSound({ type: 'peace', kind: 'major' })[0], 'ev.peace');
  assert.ok(noteSound({ type: 'war', kind: 'major', text: '' })[1] > noteSound({ type: null, kind: 'info' })[1]);
  for (const [id] of [noteSound({ type: 'x', kind: 'warning' }), noteSound({ type: 'treaty' }), noteSound({ type: 'fleet', kind: 'build' })]) assert.ok(SOUNDS[id], id);
});

test('ambience follows season, weather, sea and pause', () => {
  const spring = ambienceMix({ season: 'spring', climate: 'temperate', terrain: 'forest', zoom: 6 });
  assert.ok(spring['amb.birds'] > 0.5 && spring['amb.rain'] === 0);
  const snow = ambienceMix({ season: 'winter', climate: 'cold', zoom: 6 });
  assert.ok(snow['amb.winter'] > 0.5 && snow['amb.birds'] === 0);
  const rain = ambienceMix({ season: 'autumn', climate: 'temperate', raining: true, zoom: 6 });
  assert.ok(rain['amb.rain'] > 0.5 && rain['amb.birds'] === 0);
  assert.ok(ambienceMix({ season: 'summer', water: true, zoom: 5 })['amb.sea'] > 0.5);
  const town = ambienceMix({ season: 'summer', zoom: 9, city: 1 }), far = ambienceMix({ season: 'summer', zoom: 2, city: 1 });
  assert.ok(town['amb.market'] > 0.5 && far['amb.market'] === 0);
  assert.ok(Object.values(ambienceMix({ season: 'summer', paused: true })).every((v) => v === 0));
  let wet = 0; for (let d = 0; d < 3650; d += 3) wet += ambientRain(d, 5, 'autumn', 'temperate'); // ~24% of autumn days
  assert.ok(wet > 150 && wet < 450, 'rain share ' + wet);
});

test('the simulation never imports the audio module (headless runs stay silent and deterministic)', () => {
  const root = path.resolve('src'); const offenders = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (!['ui', 'audio'].includes(f.name)) walk(p); } else if (p.endsWith('.js') && /from ['"][^'"]*audio\//.test(fs.readFileSync(p, 'utf8'))) offenders.push(p); } };
  walk(root);
  assert.deepEqual(offenders, []);
});

test('battle sound drivers voice a real tactical and naval battle without changing it', async () => {
  const { createBattle, startBattle, step } = await import('../src/battle/tactical.js');
  const { createNavalBattle, stepNaval } = await import('../src/battle/naval.js');
  const { battleAudio, navalAudio } = await import('../src/audio/battle.js');
  const calls = [];
  const fake = { play: (id) => { assert.ok(SOUNDS[id], 'unknown ' + id); calls.push(id); return {}; }, loop: (id, lvl) => { assert.ok(SOUNDS[id], 'unknown loop ' + id); assert.ok(lvl >= 0 && lvl <= 1, id + ' ' + lvl); } };
  const prov = { id: 1, terrain: 'plains', climate: 'temperate', cells: 44 };
  const side = (units) => ({ units, mods: {}, morale: 100 });
  const mk = () => createBattle(side({ spearman: 900, archer: 600, knight: 160 }), side({ spearman: 900, crossbowman: 300 }), { province: prov, seed: 'snd', weather: 'rain' });
  const b = mk(), ref = mk(); startBattle(b); startBattle(ref);
  const snd = battleAudio(0, fake);
  for (let i = 0; i < 3000 && !b.over; i++) { step(b, 0.05); step(ref, 0.05); snd.frame(b, false, 0.05); }
  snd.end(b);
  assert.equal(b.t, ref.t); assert.equal(b.winner, ref.winner); // the driver only reads
  for (const id of ['b.horn', 'b.arrows', 'b.bolt', 'b.clash']) assert.ok(calls.includes(id), 'missing ' + id);
  assert.ok(calls.includes('b.victory') || calls.includes('b.defeat'));
  const nb = createNavalBattle({ name: 'A', owner: 0, ships: { heavy: 4, medium: 2 }, morale: 100 }, { name: 'B', owner: 1, ships: { light: 3 }, morale: 100 }, { water: 'ocean', seed: 'w1' });
  const ns = navalAudio(0, fake); calls.length = 0;
  for (let i = 0; i < 4000 && !nb.over; i++) { stepNaval(nb, 0.05); ns.frame(nb, false); }
  ns.end(nb.winner === 0);
  assert.ok(calls.includes('b.arrows') && (calls.includes('b.victory') || calls.includes('b.defeat')));
});
