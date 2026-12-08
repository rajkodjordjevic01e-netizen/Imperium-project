// 1.4.5.2 Run Journal: politics and diplomacy, reported every year (see src/dev/journal/registry.js).
import { registerMetrics } from '../dev/journal/registry.js';

const cnt = (s, t) => s.stats.counts?.[t] || 0;
registerMetrics('politics', [
  { id: 'realmsAlive', kind: 'world', label: 'Realms alive', value: (s, c) => c.alive.length },
  { id: 'realmsEver', kind: 'world', label: 'Realms ever existed', value: (s) => s.kingdoms.length },
  { id: 'provinces', kind: 'realm', label: 'Provinces per realm', value: (s, k) => k.provinces.length },
  { id: 'largestShare', kind: 'world', label: 'Largest realm share of owned provinces (%)', value: (s, c) => 100 * Math.max(0, ...c.alive.map((k) => k.provinces.length)) / Math.max(1, c.owned.length) },
  { id: 'unowned', kind: 'world', label: 'Unowned provinces', value: (s, c) => s.provinces.length - c.owned.length },
  { id: 'rebellions', kind: 'world', label: 'Rebellions (cumulative)', value: (s) => cnt(s, 'rebellion') },
  { id: 'realmsFallen', kind: 'world', label: 'Realms fallen (cumulative)', value: (s) => cnt(s, 'fall') + cnt(s, 'eliminated') },
  { id: 'successions', kind: 'world', label: 'Successions (cumulative)', value: (s) => cnt(s, 'succession') },
  { id: 'stability', kind: 'realm', label: 'Stability', value: (s, k) => k.stability },
  { id: 'legitimacy', kind: 'realm', label: 'Legitimacy', value: (s, k) => k.legitimacy ?? null },
  { id: 'honour', kind: 'realm', label: 'Honour', value: (s, k) => k.honor ?? null },
  { id: 'threat', kind: 'realm', label: 'Threat', value: (s, k) => k.threat || 0 },
  { id: 'prestige', kind: 'realm', label: 'Prestige', value: (s, k) => k.prestige || 0 },
  { id: 'rank', kind: 'realm', label: 'Realm rank', value: (s, k) => k.rank || 0 },
  { id: 'treaties', kind: 'world', label: 'Treaties by type', value: (s) => s.treaties.reduce((m, t) => { m[t.type] = (m[t.type] || 0) + 1; return m; }, {}) },
  { id: 'coalitions', kind: 'world', label: 'Coalitions', value: (s) => (s.coalitions || []).length },
  { id: 'federations', kind: 'world', label: 'Federations', value: (s) => (s.federations || []).length },
  { id: 'greatPowers', kind: 'world', label: 'Great Powers', value: (s) => (s.greatPowers || []).length },
  { id: 'governments', kind: 'world', label: 'Realms per government', value: (s, c) => c.alive.reduce((m, k) => { m[k.government] = (m[k.government] || 0) + 1; return m; }, {}) },
  { id: 'tribesInCamp', kind: 'world', label: 'Tribes with a camp', value: (s) => (s.tribes || []).filter((t) => t.camp != null).length },
]);
