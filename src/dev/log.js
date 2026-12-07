// Developer-mode AI decision log (1.2). Kept on state._dev, which is never saved. No imports, so any module may log.
/** Turn on the decision log. Entries: { day, k, kind, choice, why, alternatives? }. */
export function enableDevLog(state, max = 20000) { state._dev = { log: [], max }; return state._dev; }
export function devLog(state, entry) {
  const d = state._dev; if (!d) return;
  d.log.push({ day: state.day, ...entry });
  if (d.log.length > d.max) d.log.splice(0, d.log.length - d.max);
}
