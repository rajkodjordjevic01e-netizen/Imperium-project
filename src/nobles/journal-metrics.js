// 1.4.5.2 Run Journal: noble houses and characters, reported every year (see src/dev/journal/registry.js).
import { registerMetrics } from '../dev/journal/registry.js';
import { housesOf } from './houses.js';

registerMetrics('nobles', [
  { id: 'houseLoyalty', kind: 'realm', label: 'Average house loyalty', value: (s, k) => { const h = housesOf(s, k); return h.length ? h.reduce((a, x) => a + x.loyalty, 0) / h.length : null; } },
  { id: 'disloyalHouses', kind: 'world', label: 'Disloyal houses (loyalty under 35)', value: (s, c) => c.alive.reduce((t, k) => t + housesOf(s, k).filter((h) => h.loyalty < 35).length, 0) },
  { id: 'privateWars', kind: 'world', label: 'Private wars running', value: (s) => (s.privateWars || []).length },
  { id: 'livingChars', kind: 'world', label: 'Living characters', value: (s) => { let n = 0; for (const id in s.chars) if (s.chars[id].alive) n++; return n; } },
  { id: 'charsFromNothing', kind: 'world', label: 'Characters created from nothing (cumulative)', value: (s) => s.stats.counts?.char_from_nothing || 0 },
  { id: 'nobleRevolts', kind: 'world', label: 'Noble revolts (cumulative)', value: (s) => s.nobleRevolts || 0 },
]);
