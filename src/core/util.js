export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + f(x), 0);
export const round = (v, d = 0) => { const m = 10 ** d; return Math.round(v * m) / m; };
export const RESOURCES = ['food', 'wood', 'stone', 'iron', 'gold'];
export const TRADE_GOODS = ['food', 'wood', 'stone', 'iron'];
export const emptyRes = () => ({ food: 0, wood: 0, stone: 0, iron: 0, gold: 0 });
export function addRes(a, b, mult = 1) { for (const k in b) a[k] = (a[k] || 0) + b[k] * mult; return a; }
export function hasRes(stock, cost, mult = 1) { for (const k in cost) if ((stock[k] || 0) < cost[k] * mult - 1e-9) return false; return true; }
export function payRes(stock, cost, mult = 1) { for (const k in cost) stock[k] -= cost[k] * mult; }
export function scaleRes(cost, m) { const o = {}; for (const k in cost) o[k] = Math.round(cost[k] * m); return o; }
export function resValue(r, prices) { // gold-equivalent value
  let v = 0; for (const k in r) v += (r[k] || 0) * (k === 'gold' ? 1 : (prices?.[k] ?? 1)); return v;
}
export const DAYS_PER_MONTH = 30, MONTHS_PER_YEAR = 12, DAYS_PER_YEAR = 360;
export const MONTH_NAMES = ['Frostmoon', 'Thawmoon', 'Seedmoon', 'Bloommoon', 'Greenmoon', 'Sunmoon', 'Highsun', 'Harvestmoon', 'Reapmoon', 'Leafmoon', 'Mistmoon', 'Darkmoon'];
export const START_YEAR = 1000;
export function dateOf(day) {
  const y = Math.floor(day / DAYS_PER_YEAR), m = Math.floor((day % DAYS_PER_YEAR) / DAYS_PER_MONTH), d = (day % DAYS_PER_MONTH) + 1;
  return { year: START_YEAR + y, month: m, day: d };
}
export function fmtDate(day) { const t = dateOf(day); return `${t.day} ${MONTH_NAMES[t.month]} ${t.year}`; }
export function fmtNum(n) {
  if (n === undefined || n === null || Number.isNaN(n)) return '–';
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'k';
  if (a >= 100) return Math.round(n).toString();
  return (Math.round(n * 10) / 10).toString();
}
export function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
