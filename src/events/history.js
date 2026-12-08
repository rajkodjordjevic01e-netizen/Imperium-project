// World chronicle (permanent history), per-kingdom AI activity feed, and player notifications.
// Bounded storage: minor entries are trimmed, major ones kept.
import { devLog } from '../dev/log.js';
import { fmtDate } from '../core/util.js';
const MAX_HISTORY = 6000, MAX_NOTES = 300, MAX_ACTIVITY = 40;

export function chronicle(state, type, text, kingdoms = [], importance = 2, extra = null) {
  const e = { day: state.day, type, text, k: kingdoms, imp: importance };
  if (extra) e.x = extra;
  state.history.push(e);
  // 1.4.2: authoritative cumulative counters; the chronicle below is pruned, these are not
  const st = state.stats || (state.stats = { yearly: [] });
  const counts = st.counts || (st.counts = {});
  counts[type] = (counts[type] || 0) + 1;
  if (state._journal) state._journal.event(state, e); // 1.4.5.2 Run Journal (headless runs only; never saved)
  if (state.history.length > MAX_HISTORY) {
    const keep = state.history.filter((h, i) => h.imp >= 3 || i > state.history.length - MAX_HISTORY / 2);
    state.history = keep;
  }
  // the player hears about what they can see: own kingdom, neighbours, allies, anything major
  if (state.playerId != null && state.kingdoms[state.playerId]?.alive !== false) {
    const pk = state.playerId;
    if (kingdoms.includes(pk)) notify(state, text, importance >= 3 ? 'major' : 'info', type);
    else if (importance >= 3 && knows(state, pk, kingdoms)) notify(state, text, 'world', type);
  }
  return e;
}
function knows(state, pk, kingdoms) {
  // visibility rule: player learns of major foreign events involving neighbours, treaty partners, or kingdoms where
  // they have intelligence; truly world-shaking events (eliminations, coalition wars) are always public.
  const p = state.kingdoms[pk];
  return kingdoms.some((k) => k === pk || (p.knownKingdoms && p.knownKingdoms[k]));
}
export function notify(state, text, kind = 'info', type = null, data = null) {
  state.notes.push({ id: state.nextId++, day: state.day, text, kind, type, data, read: false });
  if (state.notes.length > MAX_NOTES) state.notes.splice(0, state.notes.length - MAX_NOTES);
}
/** AI transparency feed: short "why" statements about an AI kingdom's current priorities and recent decisions */
export function activity(state, kid, text, reason = null) {
  const k = state.kingdoms[kid];
  k.activity.push({ day: state.day, text, reason });
  if (state._dev) devLog(state, { k: kid, kind: 'activity', choice: text, why: reason });
  if (k.activity.length > MAX_ACTIVITY) k.activity.splice(0, k.activity.length - MAX_ACTIVITY);
}

/** 1.4.2: how many events of a type ever happened (survives chronicle pruning). Old saves start from what history held. */
export function eventCount(state, type) { return state.stats?.counts?.[type] || 0; }
