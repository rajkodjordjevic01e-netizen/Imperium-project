// @ts-check
// 1.4.2 autonomous provinces (Rajko 2026-12-07): only the capital is managed directly. Every other province is run by
// its baron (a noble house) or, where no house holds it, by a crown governor. The realm sets only a POLICY per
// province: focus (what to build and staff), an investment slider and the local tax band. The manager builds, staffs
// the jobs and appoints the governor itself. AI realms follow the same rule.
// Investment is money only (Rajko): each month the crown pays the slider's share of the province's own gold income
// into the province fund (p.purse, which a baron also fills with the 10% he withholds). The manager buys whatever
// the building needs out of that fund; crown wood, stone and iron are never drawn.
import { FOCUS } from '../data/nobles.js';
import { canBuild } from '../economy/construction.js';
import { goodJobs } from '../economy/economy.js';
import { slotsOf } from '../economy/workforce.js';
import { goldSurplus, upkeepRoom } from '../ai/ai.js';
import { aiControlled } from '../core/util.js';

export const INVEST_DEFAULT = 0.5;
export const INVEST_MAX = 2; // up to twice the province's own gold income
export const VALUE = { gold: 1, wood: 0.7, stone: 0.9, iron: 1.4, food: 0.5 }; // gold price the manager pays per unit
const GENERAL = ['houses', 'landworks', 'farm', 'market', 'roads', 'town_hall', 'warehouse', 'temple', 'fortress'];
const MAX_QUEUE = 2;

export const isAutonomous = (k, p) => !!k && p.owner === k.id && p.id !== k.capital && !p.direct; // capital and crown lands are ruled by hand
/** Investment share 0..1 (old saves stored 'low' / 'normal' / 'high'). */
export const investOf = (p) => typeof p.invest === 'number' ? p.invest : ({ low: 0.25, normal: 0.5, high: 0.75 })[p.invest] ?? INVEST_DEFAULT;
/** The province's own gold income per month (the crown's share of it). */
export const provinceGoldMonth = (p) => Math.max(0, (p.stats?.prod?.gold || 0) * 30);
/** Gold the crown pays into this province's fund each month at the current slider. */
export const investGold = (p) => Math.round(provinceGoldMonth(p) * investOf(p));
export function setInvest(state, k, p, share) {
  if (!isAutonomous(k, p) || !(share >= 0 && share <= INVEST_MAX)) return { ok: false, reason: 'Invalid investment.' };
  p.invest = Math.round(share * 20) / 20; return { ok: true };
}
export const managedReason = (state, p) => (p.baron && state.houses?.[p.baron] ? `${state.houses[p.baron].name} runs this province` : 'A crown governor runs this province') + '; set its policy (focus, investment, tax) instead.';

/** Gold price of a build order (materials bought by the manager). */
const goldValue = (cost) => { let v = 0; for (const r in cost) v += (cost[r] || 0) * (VALUE[r] || 1); return Math.round(v); };
/** The manager starts the best affordable building for the focus (urgent housing first). */
export function managerBuild(state, k, p) {
  if (p.queue.length >= MAX_QUEUE || p.controller !== k.id) return;
  const focus = (FOCUS[p.focus] || FOCUS.economy).builds;
  const h = p.baron ? state.houses?.[p.baron] : null;
  const list = [...focus, ...GENERAL.filter((b) => !focus.includes(b))];
  if (h?.specialty === 'mercantile' && !list.includes('market')) list.unshift('market');
  const crowded = p.stats?.housing && p.pop > p.stats.housing * 0.75; // 1.4.3: build ahead (growth slows from half full)
  const landBound = (p.stats?.land ?? Infinity) <= (p.stats?.shelter ?? Infinity); // 1.4.3: houses only help when shelter is short
  let best = null;
  const sl = slotsOf(p); const glut = (b) => (b in sl && b !== 'construction' && sl[b] >= goodJobs(p, b, p.stats?.land ?? Infinity) * 2 ? 5 : 0); // 1.4.3 job tiers
  list.forEach((b, i) => {
    const c = canBuild(state, k, p, b);
    if (!c.ok && !/Not enough resources|debt/.test(c.reason || '')) return;
    if (!c.cost) return;
    const inFocus = focus.includes(b);
    const score = (p.buildings[b] || 0) + p.queue.filter((q) => q.b === b).length * 2 + i * 0.4 - (inFocus ? 2 : 0) - (b === 'houses' && crowded && !landBound ? 6 : 0) - (b === 'landworks' && crowded && landBound ? 6 : 0) + (b === 'houses' && landBound ? 8 : 0) + glut(b);
    if (!best || score < best.score) best = { b, c, v: goldValue(c.cost), score };
  });
  if (!best || (p.purse || 0) < best.v) return;
  if (!upkeepRoom(k, best.c.cost.gold || 0)) return; // 1.4.3: managers do not build what the crown cannot maintain
  p.purse -= best.v;
  p.queue.push({ b: best.b, level: best.c.level, days: best.c.days, left: best.c.days, cost: {}, baron: best.v });
}
/** AI realms set the slider from their treasury: rich realms invest most of the income, poor ones little. */
function aiInvest(state, k) {
  const v = goldSurplus(k) > 0 ? 1.5 : k.res.gold < 0 ? 0.1 : 0.5;
  const bonus = k.personality === 'merchant' || k.personality === 'expansionist' ? 0.1 : 0;
  for (const pid of k.provinces) { const p = state.provinces[pid]; if (pid !== k.capital && !p.investSetByPlayer) p.invest = Math.min(INVEST_MAX, Math.round((v + bonus) * 20) / 20); }
}
/** Monthly, every realm: pay the investment into each province fund, then let the managers build. */
export function autonomyMonthly(state) {
  for (const k of state.kingdoms) {
    if (!k.alive || k.tribal) continue;
    if (aiControlled(k) && (state.day + k.id) % 90 < 31) aiInvest(state, k);
    for (const pid of k.provinces) {
      const p = state.provinces[pid]; if (!isAutonomous(k, p) || p.controller !== k.id) continue;
      const pay = Math.min(investGold(p), Math.max(0, Math.floor(k.res.gold)));
      if (pay > 0) { k.res.gold -= pay; p.purse = (p.purse || 0) + pay; const led = k.ledger || (k.ledger = { income: 0, troops: 0, buildings: 0, corruption: 0, ironBuy: 0 }); led.invest = (led.invest || 0) + pay; }
      for (let i = 0; i < MAX_QUEUE; i++) { const n = p.queue.length; managerBuild(state, k, p); if (p.queue.length === n) break; }
    }
  }
}
