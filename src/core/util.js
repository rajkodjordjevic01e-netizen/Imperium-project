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
// 1.3 calendar (Rajko): real month lengths, 365-day year, no leap years; the game starts in 879.
// DAYS_PER_MONTH stays 30 as the average month used to show daily rates per month.
export const DAYS_PER_MONTH = 30, MONTHS_PER_YEAR = 12, DAYS_PER_YEAR = 365;
export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTH_START = MONTH_DAYS.reduce((a, d, i) => (a.push(i ? a[i - 1] + MONTH_DAYS[i - 1] : 0), a), []);
const MONTH_OF_DOY = (() => { const t = []; MONTH_DAYS.forEach((d, m) => { for (let i = 0; i < d; i++) t.push(m); }); return t; })();
export const MONTH_NAMES = ['Frostmoon', 'Thawmoon', 'Seedmoon', 'Bloommoon', 'Greenmoon', 'Sunmoon', 'Highsun', 'Harvestmoon', 'Reapmoon', 'Leafmoon', 'Mistmoon', 'Darkmoon'];
export const START_YEAR = 879;
const doy = (day) => ((day % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;
export const monthOf = (day) => MONTH_OF_DOY[doy(day)];
/** First day of a calendar month: monthly charges, income and AI turns run on these days. */
export const isMonthStart = (day) => { const d = doy(day); return MONTH_START[MONTH_OF_DOY[d]] === d; };
export function dateOf(day) {
  const y = Math.floor(day / DAYS_PER_YEAR), d0 = doy(day), m = MONTH_OF_DOY[d0];
  return { year: START_YEAR + y, month: m, day: d0 - MONTH_START[m] + 1 };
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
