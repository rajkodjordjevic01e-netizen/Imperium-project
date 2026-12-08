// Province governors (moved out of the 1.4.4 AI in 1.4.5): appointment rules and the managers' monthly picks.
import { availableForPost, isAdult, canHold } from '../dynasty/characters.js';
import { isAutonomous } from './autonomy.js';
import { activity } from '../events/history.js';
import { aiControlled } from '../core/util.js';

export function appointGovernor(state, k, p, c) {
  if (!c || !c.alive || c.kingdomId !== k.id) return { ok: false, reason: 'Invalid character.' };
  if (!isAdult(state, c)) return { ok: false, reason: 'Governors must be adults.' };
  if (c.post && c.post.type !== 'governor') return { ok: false, reason: `${c.name} already holds a post.` };
  if (p.owner !== k.id) return { ok: false, reason: 'Not your province.' };
  if (!canHold(state, c, 'governor', k, availableForPost(state, k).some((x) => x.gender !== 'f'))) return { ok: false, reason: `By law, women of ${k.name} may not govern provinces.` };
  if (c.post?.type === 'governor') { const old = state.provinces[c.post.pid]; if (old) old.governor = null; }
  if (p.governor != null && state.chars[p.governor]) state.chars[p.governor].post = null;
  p.governor = c.id; c.post = { type: 'governor', pid: p.id };
  return { ok: true };
}
/** Governors of autonomous provinces: a member of the baron's house if one is free, else a courtier. */
export function appointManagedGovernors(state, k) {
  let free = availableForPost(state, k, 'governor').filter((c) => c.id !== k.rulerId && c.loyalty > 30);
  for (const pid of k.provinces) {
    const p = state.provinces[pid]; if (!isAutonomous(k, p) || p.controller !== k.id || (p.governor != null && state.chars[p.governor]?.alive)) continue;
    const c = free.filter((x) => p.baron && x.house === p.baron).sort((a, b) => b.skills.admin - a.skills.admin)[0] || free.filter((x) => !x.house || !p.baron).sort((a, b) => b.skills.admin - a.skills.admin)[0];
    if (!c) break;
    if (appointGovernor(state, k, p, c).ok) free = free.filter((x) => x.id !== c.id);
  }
}
/** 1.4.2 autonomous provinces in the player's realm: managers appoint their own governors each month. */
export function stewardMonthly(state, k) {
  if (!k.alive || aiControlled(k)) return;
  appointManagedGovernors(state, k);
}
/** AI realms: governors for the most valuable provinces without one; disloyal ones dismissed. */
export function governorsAI(state, k) {
  const free = availableForPost(state, k, 'governor').filter((c) => c.id !== k.rulerId && c.loyalty > 30).sort((a, b) => b.skills.admin - a.skills.admin);
  const provs = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.governor == null && p.controller === k.id).sort((a, b) => b.pop - a.pop);
  for (const p of provs) { const c = free.shift(); if (!c) break; appointGovernor(state, k, p, c); }
  for (const pid of k.provinces) {
    const p = state.provinces[pid];
    const g = p.governor != null ? state.chars[p.governor] : null;
    if (g && g.loyalty < 15) { g.post = null; p.governor = null; activity(state, k.id, `Dismissed ${g.name} as governor of ${p.name}.`, 'Disloyal.'); }
  }
}
