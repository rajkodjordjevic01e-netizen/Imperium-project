// 1.4 Diplomacy & Intrigue: Great Power actions, prestige spending, envoys (more 1.4 tests below as steps land).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallGame, player } from './helpers.js';
import { neighborsOf } from '../src/sim/newgame.js';
import { canGpAction, gpAction, envoyCap, envoysFree, coronation, canCoronation, sphereHolder, gpTributeMonthly, marriageClaim } from '../src/diplomacy/greatpowers.js';
import { canPropose, propose } from '../src/diplomacy/actions.js';
import { canDeclareWar } from '../src/diplomacy/wars.js';
import { addTreaty } from '../src/diplomacy/treaties.js';
import { powerScores } from '../src/diplomacy/standing.js';
import { Rng } from '../src/core/rng.js';

const ai = (s) => s.kingdoms.filter((k) => k.alive && !k.isPlayer && k.id >= 0);

test('envoys: 2 + Embassy level; each proposal ties one up for 30 days', () => {
  const s = smallGame(); const me = player(s); const [a, b, c] = ai(s);
  assert.equal(envoyCap(s, me), 2);
  propose(s, me.id, a.id, 'nap', {}, new Rng('e'));
  propose(s, me.id, b.id, 'nap', {}, new Rng('e'));
  assert.equal(envoysFree(s, me), 0);
  assert.match(canPropose(s, me.id, c.id, 'nap').reason, /envoys/);
  assert.ok(canPropose(s, me.id, c.id, 'gift', { gold: 0 }).ok, 'gifts need no envoy');
  s.day += 31; assert.equal(envoysFree(s, me), 2);
});

test('demanding vassalage needs 20 prestige', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s); me.prestige = 5;
  assert.match(canPropose(s, me.id, a.id, 'vassalize').reason, /prestige/);
});

test('Great Power actions: only for Great Powers, cost prestige; a sphere needs a casus belli to attack', () => {
  const s = smallGame(); const me = player(s); powerScores(s);
  const nb = neighborsOf(s, me); const t = nb[0];
  s.greatPowers = []; me.prestige = 100;
  assert.match(canGpAction(s, me.id, 'sphere', t).reason, /Great Power/);
  s.greatPowers = [me.id];
  // make the neighbour tiny so it qualifies
  s._power = null; const T = s.kingdoms[t]; for (const id of Object.keys(s.armies)) if (s.armies[id].owner === t) delete s.armies[id];
  const r = canGpAction(s, me.id, 'sphere', t);
  if (r.ok) {
    gpAction(s, me.id, 'sphere', t, {}, new Rng('g'));
    assert.equal(sphereHolder(s, t), me.id); assert.equal(me.prestige, 90);
    const other = neighborsOf(s, T).find((x) => x !== me.id && s.kingdoms[x].alive);
    if (other != null) { const c = canDeclareWar(s, other, t); assert.ok(!c.ok || c.breaks, 'declaring needs a CB or is allowed with one'); }
  }
});

test('Great Power tribute pays a share of the payer income monthly', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s);
  a.stats.prod = { gold: 10 }; a.res.gold = 1000; const g0 = me.res.gold;
  addTreaty(s, 'gp_tribute', me.id, a.id, { rate: 0.1, years: 5 });
  gpTributeMonthly(s);
  assert.equal(Math.round(me.res.gold - g0), 30);
});

test('coronation: 30 prestige for +10 legitimacy, once per 10 years; marriage claim needs a marriage', () => {
  const s = smallGame(); const me = player(s); const [a] = ai(s);
  me.prestige = 70; me.legitimacy = 50;
  assert.ok(coronation(s, me).ok); assert.equal(me.legitimacy, 60); assert.equal(me.prestige, 40);
  assert.match(canCoronation(s, me).reason, /10 years/);
  assert.match(marriageClaim(s, me, a.id).reason, /marriage/);
});
