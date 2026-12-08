// 1.4.5 Memory (design section 7). Builds on the 26 relation memories (diplomacy/relations.js) and adds what a
// realm keeps in its own mind: debts of honour, promises, lessons from failed plans and land it has lost.
import { dims, memories, adjust } from '../diplomacy/relations.js';
import { MIND } from '../data/ai.js';
import { DAYS_PER_YEAR } from '../core/util.js';

export function emptyMemory() { return { repaid: {}, promises: [], lessons: [], lost: {} }; }

const DEBT_TYPES = { helped_in_war: 1, defended_us: 1.2, supported_succession: 0.8 };
/** Debt of honour: they helped us and we have not repaid it since. 0 = none. */
export function debtTo(state, k, t) {
  const since = k.mind?.memory?.repaid?.[t] ?? -Infinity;
  let d = 0;
  for (const m of memories(state, k.id, t)) if (DEBT_TYPES[m.type] && m.day > since) d += DEBT_TYPES[m.type] * m.strength;
  return d;
}
export function repay(state, k, t) { const mem = k.mind?.memory; if (mem) mem.repaid[t] = state.day; }

/** A promise made (alliance, guarantee, defensive pact). Breaking one is a betrayal; kept on the mind. */
export function promise(state, k, t, type) {
  const mem = k.mind?.memory; if (!mem) return;
  mem.promises = mem.promises.filter((p) => !(p.to === t && p.type === type));
  mem.promises.push({ to: t, type, day: state.day });
  if (mem.promises.length > 12) mem.promises.shift();
}
export const promised = (k, t) => !!k.mind?.memory?.promises?.some((p) => p.to === t);

/** Lesson: a plan against `target` failed. Fear of them +20; the same plan is avoided for 10 years. */
export function learn(state, k, target, plan, why) {
  const mem = k.mind?.memory; if (!mem) return;
  mem.lessons = mem.lessons.filter((l) => l.until > state.day);
  mem.lessons.push({ target, plan, until: state.day + MIND.lessonYears * DAYS_PER_YEAR, why });
  if (target != null && state.kingdoms[target]) adjust(state, k.id, target, { fear: MIND.lessonFear });
  if (mem.lessons.length > 10) mem.lessons.shift();
}
export const hasLesson = (state, k, target, plan) => !!k.mind?.memory?.lessons?.some((l) => l.until > state.day && l.target === target && l.plan === plan);

/** Hook from transferProvince: remember provinces we lost to others (50 years). */
export function rememberLoss(state, kid, pid) {
  const K = state.kingdoms[kid]; const mem = K?.mind?.memory; if (!mem) return;
  mem.lost[pid] = state.day;
}
/** Provinces we lost that someone else now holds (still remembered). */
export function lostLand(state, k) {
  const mem = k.mind?.memory; if (!mem) return [];
  const out = [];
  for (const pid in mem.lost) {
    if (state.day - mem.lost[pid] > MIND.lostLandYears * DAYS_PER_YEAR) { delete mem.lost[pid]; continue; }
    const p = state.provinces[pid]; if (!p) continue;
    if (p.owner === k.id) { delete mem.lost[pid]; continue; }
    if (p.owner != null) out.push(p);
  }
  return out;
}
/** Grudge 0..100: hostility (incl. memories of war, land taken, kin murdered) less trust, plus remembered lost land. */
export function grudge(state, k, t) {
  const d = dims(state, k.id, t);
  let g = d.hostility - Math.max(0, d.trust) * 0.3;
  g += lostLand(state, k).filter((p) => p.owner === t).length * 10;
  return Math.max(0, Math.min(100, g));
}
/** Trust -100..100: memories of kept/broken word plus our own promises to them. */
export function trustOf(state, k, t) {
  return dims(state, k.id, t).trust + (promised(k, t) ? 10 : 0);
}
export function memoryMonthly(state, k) {
  const mem = k.mind?.memory; if (!mem) return;
  mem.lessons = mem.lessons.filter((l) => l.until > state.day);
  mem.promises = mem.promises.filter((p) => state.kingdoms[p.to]?.alive);
}
