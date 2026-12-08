// 1.4.5.2 Run Journal: population, research and engine metrics (systems without a folder of their own).
import { registerMetrics } from './registry.js';
import { TECHS } from '../../data/techs.js';

const TREE = Object.values(TECHS).filter((d) => !d.gp).reduce((a, d) => a + d.max, 0);
const treeShare = (k) => Object.entries(k.techs || {}).filter(([t]) => TECHS[t] && !TECHS[t].gp).reduce((a, [, v]) => a + v, 0) / TREE;
registerMetrics('population', [
  { id: 'worldPop', kind: 'world', label: 'World population', value: (s, c) => c.owned.reduce((t, p) => t + p.pop, 0) },
  { id: 'provincePop', kind: 'world', label: 'Median province population', value: (s, c) => c.median(c.owned.map((p) => p.pop)) },
  { id: 'happiness', kind: 'world', label: 'Median province happiness', value: (s, c) => c.median(c.owned.map((p) => p.happiness)) },
  { id: 'unhappyProvShare', kind: 'world', label: 'Provinces under 30 happiness (%)', value: (s, c) => 100 * c.owned.filter((p) => p.happiness < 30).length / Math.max(1, c.owned.length) },
  { id: 'nobleShare', kind: 'world', label: 'Nobles as % of population', value: (s, c) => 100 * c.owned.reduce((t, p) => t + (p.nobles || 0), 0) / Math.max(1, c.owned.reduce((t, p) => t + p.pop, 0)) },
  { id: 'plagueProvinces', kind: 'world', label: 'Provinces with plague', value: (s, c) => c.owned.filter((p) => p.plague && p.plague > s.day).length },
  { id: 'realmPop', kind: 'realm', label: 'Realm population', value: (s, k) => k.stats?.pop || 0 },
]);
registerMetrics('research', [
  { id: 'treeShare', kind: 'realm', label: 'Share of the tech tree researched (%)', value: (s, k) => 100 * treeShare(k) },
  { id: 'gunpowderRealms', kind: 'world', label: 'Realms with gunpowder', value: (s, c) => c.alive.filter((k) => (k.techs?.gunpowder || 0) > 0).length },
  { id: 'gunpowderReady', kind: 'world', label: 'Realms meeting the gunpowder prerequisites', value: (s, c) => c.alive.filter((k) => ['smithing', 'siege_engineering', 'architecture', 'mining'].every((t) => (k.techs?.[t] || 0) >= 6)).length },
]);
registerMetrics('engine', [
  { id: 'msPerDay', kind: 'world', label: 'Average ms per game day this year', value: (s, c) => c.yearMsPerDay },
  { id: 'slowestDay', kind: 'world', label: 'Slowest day this year (ms)', value: (s, c) => c.yearMaxMs },
  { id: 'heapMB', kind: 'world', label: 'Memory in use (MB)', value: () => (typeof process !== 'undefined' && process.memoryUsage ? process.memoryUsage().heapUsed / 1048576 : null) },
  { id: 'historyLen', kind: 'world', label: 'Chronicle entries kept', value: (s) => s.history.length },
]);
