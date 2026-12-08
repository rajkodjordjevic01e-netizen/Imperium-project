import { priceLevel } from './coin.js';
// Research: two tracks (civil / military) each researching one technology at a time from a shared queue.
import { TECHS, TECH_RES_GROWTH, TECH_PTS_GROWTH, GUNPOWDER_MULT, TECH_SLOW } from '../data/techs.js';
import { BUILDINGS } from '../data/buildings.js';
import { hasRes, payRes, scaleRes, addRes } from '../core/util.js';
import { lvl, effLvl } from './economy.js';

export function techCost(t, level) { const d = TECHS[t]; return scaleRes(d.cost, (d.gp ? 1 : TECH_SLOW.res) * Math.pow(TECH_RES_GROWTH, level - 1) * (d.gp && level > 1 ? GUNPOWDER_MULT : 1)); }
export function techPoints(t, level) { const d = TECHS[t]; return Math.round(d.pts * (d.gp ? 1 : TECH_SLOW.pts) * Math.pow(d.gp ? TECH_SLOW.gunpowderPtsGrowth : TECH_PTS_GROWTH, level - 1) * (d.gp && level > 1 ? GUNPOWDER_MULT : 1)); }
/** 1.4.2 staged gate: the University / War Academy level a tech level needs (0 = none). */
export function techGate(t, level) { const d = TECHS[t]; if (!d || d.gp || level < TECH_SLOW.gateFrom) return null; return { b: TECH_SLOW.gate[d.track], level: level - TECH_SLOW.gateOffset }; }
export function researchRates(state, k) {
  let uni = 0, acad = 0, bar = 0;
  // 1.4.2: the capital's schools count fully, other provinces' at half
  for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.controller !== k.id) continue; const w = pid === k.capital ? 1 : TECH_SLOW.outerShare; uni += effLvl(p, 'university') * w; acad += effLvl(p, 'academy') * w; bar += effLvl(p, 'barracks') * w; }
  return { civil: (2 + uni) * (1 + (k.mods.civilResearch || 0)) * (k.stability < 30 ? 0.8 : 1), military: (1.5 + acad * 1.5 + bar * 0.1) };
}
export function nextLevel(k, t) {
  let L = (k.techs[t] || 0) + 1;
  for (const tr of ['civil', 'military']) if (k.research[tr]?.id === t) L++;
  return L;
}
export function canResearch(state, k, t) {
  const d = TECHS[t]; if (!d) return { ok: false, reason: 'Unknown technology.' };
  const level = nextLevel(k, t);
  const cost = techCost(t, level), pts = techPoints(t, level);
  if (cost.gold) cost.gold *= priceLevel(k); // 1.4.5.3: scholars are paid at the realm's price level
  const r = (reason) => ({ ok: false, reason, cost, pts, level });
  if (level > d.max) return r('Fully researched.');
  if (k.research[d.track]) return r(`Your ${d.track} scholars are busy with ${TECHS[k.research[d.track].id].name}.`);
  if (d.req) for (const q in d.req) {
    if (TECHS[q] && (k.techs[q] || 0) < d.req[q]) return r(`Requires ${TECHS[q].name} ${d.req[q]}.`);
    if (BUILDINGS[q]) {
      let best = 0;
      for (const pid of k.provinces) best = Math.max(best, lvl(state.provinces[pid], q));
      if (best < d.req[q]) return r(`Requires ${BUILDINGS[q].name} level ${d.req[q]}.`);
    }
  }
  { const g = techGate(t, level); if (g) { let best = 0; for (const pid of k.provinces) best = Math.max(best, lvl(state.provinces[pid], g.b)); if (best < g.level) return r(`Level ${level} needs a ${BUILDINGS[g.b].name} of level ${g.level}.`); } }
  if (k.res.gold < 0) return r('The treasury is in debt: research is suspended.');
  if (!hasRes(k.res, cost)) return r('Not enough resources.');
  return { ok: true, cost, pts, level };
}
export function startResearch(state, k, t) {
  const c = canResearch(state, k, t); if (!c.ok) return c;
  payRes(k.res, c.cost);
  k.research[TECHS[t].track] = { id: t, level: c.level, progress: 0, need: c.pts, cost: c.cost };
  return c;
}
export function cancelResearch(state, k, track) {
  const r = k.research[track]; if (!r) return { ok: false };
  addRes(k.res, r.cost, 0.5); k.research[track] = null; return { ok: true };
}
/** Daily tick; returns list of completed techs. Also starts queued research when a track becomes free. */
export function researchTick(state, k) {
  const rates = researchRates(state, k); const done = [];
  for (const tr of ['civil', 'military']) {
    const r = k.research[tr];
    if (!r) continue;
    r.progress += rates[tr];
    if (r.progress >= r.need) { k.techs[r.id] = r.level; k.modsDirty = true; done.push({ id: r.id, level: r.level }); k.research[tr] = null; }
  }
  // auto-start from queue
  if (k.researchQueue.length) {
    for (let i = 0; i < k.researchQueue.length; i++) {
      const t = k.researchQueue[i]; const tr = TECHS[t]?.track;
      if (!tr || k.research[tr]) continue;
      const c = startResearch(state, k, t);
      if (c.ok || c.reason === 'Fully researched.') { k.researchQueue.splice(i, 1); i--; }
    }
  }
  return done;
}
