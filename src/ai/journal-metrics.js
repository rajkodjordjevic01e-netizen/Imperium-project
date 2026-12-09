// 1.4.6 Reckoner: what the realm AI reports every year (see src/dev/journal/registry.js). The goal metrics keep their
// ids (ai.goalOutcomes, ai.goalCompletion) and now count war aims: AI wars that ended with their aim met.
import { registerMetrics } from '../dev/journal/registry.js';

const sum = (s, f) => { let n = 0; for (const k of s.kingdoms) { const st = k.mind?.stats; if (st) n += st[f] || 0; } return n; };
const aims = (s) => ({ done: sum(s, 'aimsMet'), failed: sum(s, 'aimsFailed'), dropped: sum(s, 'plansDropped') });

registerMetrics('ai', [
  { id: 'plan', kind: 'realm', label: 'Plan', value: (s, k) => k.mind?.plan?.type ?? null },
  { id: 'planWorth', kind: 'realm', label: 'Worth of the plan (crowns)', value: (s, k) => k.mind?.plan?.worth ?? null },
  { id: 'goldPrice', kind: 'realm', label: 'Price of gold', value: (s, k) => k.mind?.goldPrice ?? null },
  { id: 'rho', kind: 'realm', label: 'Marginal worth per crown', value: (s, k) => k.mind?.rho ?? null },
  { id: 'homeWorst', kind: 'realm', label: 'Worst province revolt risk (24 months)', value: (s, k) => k.mind?.home?.worst ?? null },
  { id: 'goalOutcomes', kind: 'world', label: 'War aims met / failed / plans given up (cumulative)', value: (s) => aims(s) },
  { id: 'goalCompletion', kind: 'world', label: 'AI wars ended with aim met (%, cumulative)', value: (s) => { const g = aims(s); return 100 * g.done / Math.max(1, g.done + g.failed); } },
  { id: 'goalTypes', kind: 'world', label: 'Plans held by type', value: (s, c) => c.alive.reduce((m, k) => { const t = k.mind?.plan?.type; if (t) m[t] = (m[t] || 0) + 1; return m; }, {}) },
  { id: 'warsDeclared', kind: 'world', label: 'AI wars declared (cumulative)', value: (s) => sum(s, 'warsDeclared') },
  { id: 'guardBreachDeclared', kind: 'world', label: 'Wars declared with the Home Front guard breached (cumulative)', value: (s) => sum(s, 'guardBreachDeclared') },
  { id: 'guardHeld', kind: 'world', label: 'Wars held back by the Home Front guard (cumulative)', value: (s) => sum(s, 'guardHeld') },
  { id: 'oddsCalibration', kind: 'world', label: 'Conquest wars by the odds the AI saw (tenths): wars / aims met', value: (s) => { const m = {}; for (const k of s.kingdoms) for (const [b, [n, y]] of Object.entries(k.mind?.stats?.calib || {})) { const c = m[b] || (m[b] = [0, 0]); c[0] += n; c[1] += y; } return m; } },
  { id: 'warbandsHired', kind: 'world', label: 'Tribe warbands hired by the AI (cumulative)', value: (s) => sum(s, 'warbandsHired') },
  { id: 'warbandGold', kind: 'world', label: 'Gold spent on warbands by the AI (cumulative)', value: (s) => sum(s, 'warbandGold') },
  { id: 'warbandMen', kind: 'world', label: 'Men under warband contract now', value: (s) => Object.values(s.armies || {}).reduce((n, a) => n + (a.warband != null && a.warbandUntil > s.day ? Object.values(a.units || {}).reduce((x, y) => x + y, 0) : 0), 0) },
  { id: 'plansCancelled', kind: 'world', label: 'War plans given up (cumulative)', value: (s) => sum(s, 'plansDropped') },
]);
