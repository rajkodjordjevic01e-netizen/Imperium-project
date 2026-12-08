// 1.4.5.2 Run Journal: faith and culture, reported every year (see src/dev/journal/registry.js).
import { registerMetrics } from '../dev/journal/registry.js';
import { groupOf } from '../data/cultures.js';

const shares = (c, f) => { const m = {}; for (const p of c.owned) { const x = f(p); if (x) m[x] = (m[x] || 0) + 1; } return m; };
registerMetrics('faith', [
  { id: 'provincesByFaith', kind: 'world', label: 'Owned provinces per faith', value: (s, c) => shares(c, (p) => p.religion) },
  { id: 'largestFaithShare', kind: 'world', label: 'Largest faith share of provinces (%)', value: (s, c) => 100 * Math.max(0, ...Object.values(shares(c, (p) => p.religion))) / Math.max(1, c.owned.length) },
  { id: 'faithEvents', kind: 'world', label: 'Faith events (cumulative)', value: (s) => s.stats.counts?.faith || 0 },
  { id: 'holyWars', kind: 'world', label: 'Holy wars (cumulative)', value: (s) => s.wars.filter((w) => w.holy).length },
  { id: 'foundedFaiths', kind: 'world', label: 'Founded faiths', value: (s) => Object.keys(s.customFaiths || {}).length },
  { id: 'piety', kind: 'realm', label: 'Piety', value: (s, k) => k.piety || 0 },
  { id: 'provincesByCultureGroup', kind: 'world', label: 'Owned provinces per culture group', value: (s, c) => shares(c, (p) => p.culture && groupOf(p.culture)) },
  { id: 'mixedProvinces', kind: 'world', label: 'Provinces with a second culture over 10%', value: (s, c) => c.owned.filter((p) => p.cultures && Object.values(p.cultures).filter((v) => v > 0.1).length > 1).length },
]);
