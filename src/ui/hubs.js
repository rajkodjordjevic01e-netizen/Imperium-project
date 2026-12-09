// 1.1 UI overhaul: screens are grouped into hubs. The left bar shows one labelled button per hub,
// and an open screen shows its hub's other screens as tabs along the top.
export const HUBS = [
  { id: 'realm', label: 'Realm', icon: 'realm', key: 'K', tabs: [['realm', 'Overview'], ['cultures', 'Cultures'], ['economy', 'Economy'], ['build', 'Construction'], ['research', 'Research'], ['market', 'Market']], needsRealm: true },
  { id: 'military', label: 'Military', icon: 'military', key: 'M', tabs: [['military', 'Armies & fleets'], ['battles', 'Battles']], needsRealm: true },
  { id: 'diplomacy', label: 'Diplomacy', icon: 'diplomacy', key: 'D', tabs: [['diplomacy', 'Relations'], ['vassals', 'Vassals & leagues'], ['federation', 'Federation'], ['espionage', 'Espionage']] },
  { id: 'court', label: 'Court', icon: 'dynasty', key: 'Y', tabs: [['ledger', 'Realm ledger'], ['nobles', 'Noble houses'], ['dynasty', 'Dynasty & court'], ['government', 'Government & faith']], needsRealm: true },
  { id: 'world', label: 'World', icon: 'rankings', key: 'L', tabs: [['rankings', 'Rankings'], ['history', 'Chronicle'], ['log', 'Event log']] },
];
// screens opened from elsewhere that still belong to a hub (shown with that hub's tabs)
const EXTRA = { kingdom: 'diplomacy', war: 'diplomacy', report: 'military' };
// screens an observer (no realm) may open
const OBSERVER_OK = new Set(['diplomacy', 'rankings', 'history', 'log', 'battles', 'report', 'kingdom', 'war']);

export function hubOf(screenId) {
  for (const hb of HUBS) if (hb.tabs.some(([id]) => id === screenId)) return hb;
  return EXTRA[screenId] ? HUBS.find((hb) => hb.id === EXTRA[screenId]) : null;
}
export function tabsFor(hub, hasRealm) { return hub.tabs.filter(([id]) => hasRealm || OBSERVER_OK.has(id)); }
