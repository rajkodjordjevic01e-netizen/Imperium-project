// 1.4.5.2 Run Journal: loads every system's metric declarations. A new system adds its journal-metrics.js here.
import '../../economy/journal-metrics.js';
import './core-metrics.js';
import '../../ai/journal-metrics.js';
import '../../military/journal-metrics.js';
import '../../diplomacy/journal-metrics.js';
import '../../faith/journal-metrics.js';
import '../../nobles/journal-metrics.js';
export { allMetrics, metricSystems } from './registry.js';
