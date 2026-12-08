// 1.4.5.2 Run Journal: war and armies, reported every year (see src/dev/journal/registry.js).
import { registerMetrics } from '../dev/journal/registry.js';
import { unitCount } from './combat.js';
import { armyCaps } from './armies.js';

const cnt = (s, t) => s.stats.counts?.[t] || 0;
registerMetrics('war', [
  { id: 'activeWars', kind: 'world', label: 'Wars running', value: (s) => s.wars.filter((w) => w.active).length },
  { id: 'warsTotal', kind: 'world', label: 'Wars ever (cumulative)', value: (s) => s.wars.length },
  { id: 'battles', kind: 'world', label: 'Battles (cumulative)', value: (s) => cnt(s, 'battle') },
  { id: 'landChanges', kind: 'world', label: 'Provinces that changed owner, any cause (cumulative)', value: (s, c) => c.landChanges ?? null },
  { id: 'conquests', kind: 'world', label: 'Free cities conquered (chronicle "conquest", cumulative)', value: (s) => cnt(s, 'conquest') },
  { id: 'peaces', kind: 'world', label: 'Peace treaties (cumulative)', value: (s) => cnt(s, 'peace') },
  { id: 'treatiesBroken', kind: 'world', label: 'Treaties broken (cumulative)', value: (s) => cnt(s, 'treaty_broken') },
  { id: 'soldiers', kind: 'realm', label: 'Soldiers in the field', value: (s, k) => k.stats?.soldiers || 0 },
  { id: 'armyFill', kind: 'realm', label: 'Largest army as % of its size cap', value: (s, k, c) => { const a = c.armiesOf(k.id); if (!a.length) return 0; const cap = armyCaps(s, k).size; return 100 * Math.max(...a.map((x) => unitCount(x.units))) / Math.max(1, cap); } },
  { id: 'armies', kind: 'world', label: 'Armies on the map', value: (s) => Object.keys(s.armies).length },
  { id: 'fleets', kind: 'world', label: 'Fleets', value: (s) => Object.keys(s.fleets || {}).length },
  { id: 'warExhaustion', kind: 'realm', label: 'War exhaustion', value: (s, k) => k.warExhaustion || 0 },
]);
