// 1.4.5.2 Run Journal: what the realm AI reports every year (see src/dev/journal/registry.js).
import { registerMetrics } from '../dev/journal/registry.js';

const goalStats = (s) => { let done = 0, failed = 0, dropped = 0; for (const k of s.kingdoms) { const st = k.mind?.stats; if (!st) continue; done += st.goalsDone || 0; failed += st.goalsFailed || 0; dropped += st.goalsDropped || 0; } return { done, failed, dropped }; };

registerMetrics('ai', [
  { id: 'goalsHeld', kind: 'realm', label: 'Goals held', value: (s, k) => (k.mind ? k.mind.goals.length : null) },
  { id: 'plansActive', kind: 'realm', label: 'Plans in progress', value: (s, k) => (k.mind ? k.mind.plans.length : null) },
  { id: 'goalOutcomes', kind: 'world', label: 'Goals done / failed / set aside (cumulative)', value: (s) => goalStats(s) },
  { id: 'goalCompletion', kind: 'world', label: 'Goals completed (% of resolved, cumulative)', value: (s) => { const g = goalStats(s); return 100 * g.done / Math.max(1, g.done + g.failed + g.dropped); } },
  { id: 'goalTypes', kind: 'world', label: 'Goals held by type', value: (s, c) => c.alive.reduce((m, k) => { for (const g of k.mind?.goals || []) m[g.type] = (m[g.type] || 0) + 1; return m; }, {}) },
  { id: 'warsDeclared', kind: 'world', label: 'AI wars declared (cumulative)', value: (s) => s.stats.aiUse?.war_declared?.n || 0 },
  { id: 'plansCancelled', kind: 'world', label: 'War plans cancelled (cumulative)', value: (s) => s.stats.aiUse?.war_plan_cancelled?.n || 0 },
]);
