import { housesOf, directUsed, lawOf } from '../nobles/houses.js';
import { mindSummary } from '../ai/explain.js';
// Developer mode (1.2): machine-readable insight into a running world, built mainly for automated analysis.
// Pure functions over game state (no DOM), shared by tools/dev.js, tools/simulate.js and the in-game inspector.
// Nothing here changes the game: it only reads state (computeMods is re-run with a trace, never stored).
import { computeMods } from '../core/modifiers.js';
import { provinceEconomy, happinessBreakdown, stabilityBreakdown, effLvl, isCapital, overextension } from '../economy/economy.js';
import { researchRates } from '../economy/research.js';
import { armyCaps, holyKnightsOf } from '../military/armies.js';
import { groupOf } from '../data/cultures.js';
import { freeGarrisonOf, paidGarrison } from '../military/freegarrison.js';
import { nobles, peasants, nobleCap } from '../economy/strata.js';
import { unitCount } from '../military/combat.js';
import { militaryPower } from '../diplomacy/actions.js';
import { BUILDINGS, maxLevelOf } from '../data/buildings.js';
import { RESOURCES, DAYS_PER_YEAR } from '../core/util.js';

const r1 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : v);
const roundAll = (o) => (o && typeof o === 'object' ? (Array.isArray(o) ? o.map(roundAll) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, roundAll(v)]))) : r1(o));
const median = (xs) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };

export { enableDevLog, devLog } from './log.js';

// ---------------------------------------------------------------- causal breakdowns
/** Every kingdom modifier with the sources that add up to it. */
export function modTrace(state, k) {
  const trace = []; const m = computeMods(state, k, trace); const out = {};
  for (const t of trace) (out[t.key] = out[t.key] || { total: r1(m[t.key]), from: [] }).from.push([t.source, r1(t.value)]);
  out.adminCapTotal = { total: m.adminCapTotal, from: [['base', 4], ['adminCap', m.adminCap || 0], ['Palace and Town Halls', m.adminCapTotal - 4 - (m.adminCap || 0)]] };
  return out;
}
/** Province: production chain, tax, workforce, happiness causes, strata, garrison, buildings. */
export function explainProvince(state, p) {
  const k = p.owner != null ? state.kingdoms[p.owner] : null;
  const base = { id: p.id, name: p.name, terrain: p.terrain, climate: p.climate, river: !!p.river, coastal: !!p.coastal, owner: k?.name ?? null, controller: p.controller, capital: k ? isCapital(state, p) : false,
    pop: Math.round(p.pop), nobles: Math.round(nobles(p)), peasants: Math.round(peasants(p)), nobleCap: nobleCap(p, k ? isCapital(state, p) : false), happiness: r1(p.happiness), unrest: r1(p.unrest), devastation: r1(p.devastation) };
  if (!k) return roundAll({ ...base, buildings: p.buildings, garrison: p.garrison });
  const e = provinceEconomy(state, p, k);
  return roundAll({
    ...base,
    economy: { labor: e.labor, jobs: e.jobs, employed: e.employed, unemployed: e.unemployed, workers: e.workers, prodPerDay: e.prod, taxPerDay: e.tax, taxLevel: e.taxLevel,
      happinessEfficiency: e.happyEff, riot: e.riot, rebellion: e.rebellion, overextensionPenalty: e.ox, housing: e.housing, foodUsePerDay: e.consumption.food },
    happinessCauses: happinessBreakdown(state, p, k),
    buildings: Object.fromEntries(Object.entries(p.buildings).filter(([, L]) => L).map(([b, L]) => [b, { level: L, max: maxLevelOf(b, isCapital(state, p)), effectLevels: effLvl(p, b) }])),
    queue: p.queue.map((q) => ({ b: q.b, level: q.level, daysLeft: q.left })),
    garrison: { total: unitCount(p.garrison), free: freeGarrisonOf(k, p), paid: paidGarrison(k, p) },
    siege: p.siege ? { by: state.kingdoms[p.siege.by]?.name, since: p.siege.start } : null,
  });
}
/** Kingdom: treasury flows, every modifier with its sources, stability causes, research, military, diplomacy, AI log. */
export function explainKingdom(state, k, { logTail = 30 } = {}) {
  const s = k.stats || {}; const caps = armyCaps(state, k);
  const armies = Object.values(state.armies).filter((a) => a.owner === k.id);
  const monthly = (v) => r1((v || 0) * 30);
  return roundAll({
    id: k.id, name: k.name, alive: k.alive, personality: k.personality, government: k.government, religion: k.religion, culture: k.culture,
    capital: state.provinces[k.capital]?.name, provinces: k.provinces.length, pop: s.pop, res: k.res, storage: k.storage,
    treasuryMonthly: { production: Object.fromEntries(Object.entries(s.prod || {}).map(([r, v]) => [r, monthly(v)])), tax: monthly(s.tax), armyGold: monthly(s.armyUpkeep?.gold), garrisonGold: monthly(s.garrisonGold),
      fieldGold: monthly(s.fieldGold), fleetGold: monthly(s.fleetUpkeep), maintenance: monthly(s.maintenance), foodUse: monthly(s.foodUse), armyFood: monthly(s.armyUpkeep?.food), tradeIncomeLastMonth: k.lastTradeIncome || 0,
      treasuryMonthsOfIncome: k.res.gold / Math.max(1, (s.prod?.gold || 0) * 30) },
    stability: { value: k.stability, causes: stabilityBreakdown(state, k) }, legitimacy: k.legitimacy, prestige: k.prestige, honor: k.honor, warExhaustion: k.warExhaustion,
    overextension: overextension(state, k), modifiers: modTrace(state, k),
    research: { rates: researchRates(state, k), current: k.research, techs: k.techs },
    military: { caps, armies: armies.map((a) => ({ id: a.id, at: state.provinces[a.loc]?.name, men: unitCount(a.units), units: a.units, morale: a.morale, supply: a.supply, overCap: unitCount(a.units) > caps.size })),
      soldiers: s.soldiers, garrison: s.garrison, power: militaryPower(state, k.id) },
    diplomacy: { wars: state.wars.filter((w) => w.active && (w.att.includes(k.id) || w.def.includes(k.id))).map((w) => w.name), allies: (k.allies || []).length, vassals: (k.vassals || []).length },
    recentActivity: (k.activity || []).slice(-10),
    mind: mindSummary(state, k), // 1.4.5 AI 2: personality, goals, plans, council, budget, memory, decision log
    aiLog: state._dev ? state._dev.log.filter((e) => e.k === k.id).slice(-logTail) : 'enable with enableDevLog(state)',
  });
}

// ---------------------------------------------------------------- snapshots, diffs, outliers
/** Compact per-kingdom row plus world aggregates; small enough to keep one per year for a 50-year run. */
// 1.3 nobles: houses, loyalty, direct rule, court spending, succession law
function nobleRow(state, k) {
  const hs = housesOf(state, k);
  return { houses: hs.length, loyalH: hs.filter((h) => h.loyalty >= 60).length, disloyalH: hs.filter((h) => h.loyalty < 35).length,
    avgLoy: hs.length ? Math.round(hs.reduce((a, h) => a + h.loyalty, 0) / hs.length) : 0, direct: directUsed(state, k), court: k.courtSpend || 0, law: lawOf(k) };
}
export function snapshot(state) {
  const alive = state.kingdoms.filter((k) => k.alive);
  const realms = alive.map((k) => {
    const s = k.stats || {};
    return { id: k.id, name: k.name, pers: k.personality, gov: k.government, prov: k.provinces.length, pop: Math.round(s.pop || 0), gold: Math.round(k.res.gold),
      income: r1((s.prod?.gold || 0) * 30), food: Math.round(k.res.food), iron: Math.round(k.res.iron), soldiers: s.soldiers || 0, garrison: s.garrison || 0, stab: Math.round(k.stability),
      happy: Math.round(s.happiness || 0), legit: Math.round(k.legitimacy || 0), techs: Object.values(k.techs || {}).reduce((a, b) => a + b, 0), milRate: r1(researchRates(state, k).military),
      gp: k.techs?.gunpowder || 0, gpProgress: k.research?.military?.id === 'gunpowder' ? r1(k.research.military.progress / k.research.military.need) : 0,
      wars: state.wars.filter((w) => w.active && (w.att.includes(k.id) || w.def.includes(k.id))).length,
      faith: k.religion, piety: Math.round(k.piety || 0), holyKnights: holyKnightsOf(state, k), tolerant: !!k.tolerant, excomm: (k.excommunicated || 0) > state.day, holyWars: state.wars.filter((w) => w.active && w.holy && (w.att.includes(k.id) || w.def.includes(k.id))).length,
      ...nobleRow(state, k) };
  });
  const sum = (f) => realms.reduce((a, x) => a + (x[f] || 0), 0);
  return { day: state.day, year: Math.floor(state.day / DAYS_PER_YEAR), realms,
    world: { alive: alive.length, pop: sum('pop'), gold: sum('gold'), soldiers: sum('soldiers'), medianGold: median(realms.map((x) => x.gold)), medianIncome: median(realms.map((x) => x.income)),
      medianTreasuryMonths: r1(median(realms.map((x) => x.gold / Math.max(1, x.income)))), medianHappy: median(realms.map((x) => x.happy)), medianStab: median(realms.map((x) => x.stab)),
      activeWars: state.wars.filter((w) => w.active).length, holyWarsTotal: state.wars.filter((w) => w.holy).length, nobleRevolts: state.nobleRevolts || 0, foundedFaiths: Object.keys(state.customFaiths || {}).length,
      leagues: Object.values(state.leagues || {}).reduce((a, L) => a + L.members.length, 0), provincesByFaith: state.provinces.reduce((o, p) => { if (p.religion) o[p.religion] = (o[p.religion] || 0) + 1; return o; }, {}),
      cultureGroupsByProvince: state.provinces.reduce((o, p) => { if (p.culture) { const g = groupOf(p.culture); o[g] = (o[g] || 0) + 1; } return o; }, {}), prices: Object.fromEntries(Object.entries(state.market?.goods || {}).map(([g, x]) => [g, r1(x.price)])),
      armies: Object.keys(state.armies).length, fleets: Object.keys(state.fleets || {}).length, gunpowderRealms: realms.filter((x) => x.gp > 0).length } };
}
/** What moved between two snapshots: world deltas and the biggest per-realm changes. */
export function diffSnapshots(a, b, top = 8) {
  const world = {}; for (const key in b.world) if (typeof b.world[key] === 'number') world[key] = { from: a.world[key], to: b.world[key], change: r1(b.world[key] - (a.world[key] || 0)) };
  const byId = new Map(a.realms.map((x) => [x.id, x])); const moves = [];
  for (const x of b.realms) { const y = byId.get(x.id); if (!y) { moves.push({ realm: x.name, event: 'appeared' }); continue; }
    for (const f of ['prov', 'pop', 'gold', 'income', 'soldiers', 'stab']) { const d = x[f] - y[f]; const rel = Math.abs(d) / Math.max(1, Math.abs(y[f])); if (rel > 0.25 && Math.abs(d) > 1) moves.push({ realm: x.name, field: f, from: y[f], to: x[f], rel: r1(rel) }); } }
  for (const y of a.realms) if (!b.realms.some((x) => x.id === y.id)) moves.push({ realm: y.name, event: 'fell' });
  moves.sort((m1, m2) => (m2.rel || 99) - (m1.rel || 99));
  return { days: b.day - a.day, world, realmMoves: moves.slice(0, top), moreMoves: Math.max(0, moves.length - top) };
}
/** Outliers across a snapshot series: realms whose value grew or fell by a large factor within `window` snapshots, or sit far from the median. */
export function outliers(series, { window = 5, factor = 10 } = {}) {
  const out = []; if (series.length < 2) return out;
  const last = series[series.length - 1], prev = series[Math.max(0, series.length - 1 - window)];
  const prevBy = new Map(prev.realms.map((x) => [x.id, x]));
  for (const x of last.realms) { const y = prevBy.get(x.id); if (!y) continue;
    for (const f of ['gold', 'pop', 'soldiers', 'prov']) { const g = (x[f] + 1) / (y[f] + 1); if (g >= factor || g <= 1 / factor) out.push(`${x.name}: ${f} x${r1(g)} in ${last.year - prev.year} years (${y[f]} -> ${x[f]})`); } }
  for (const f of ['gold', 'soldiers', 'prov']) { const vals = last.realms.map((x) => x[f]); const m = median(vals); const sd = Math.sqrt(vals.reduce((a, v) => a + (v - m) ** 2, 0) / Math.max(1, vals.length));
    for (const x of last.realms) if (sd > 0 && (x[f] - m) / sd > 3) out.push(`${x.name}: ${f} ${x[f]} is ${r1((x[f] - m) / sd)} SD above the median ${m}`); }
  return out;
}

// ---------------------------------------------------------------- invariants (never silent)
/** Structural and cross-system checks. Returns [{ check, msg, ctx }]; an empty list means healthy. */
export function invariants(s) {
  const bad = []; const v = (check, msg, ctx = {}) => bad.push({ day: s.day, check, msg, ctx });
  { const n = s.stats?.counts?.char_from_nothing || 0; if (n > (s._fromNothingSeen || 0)) { v('char-persistence', `${n - (s._fromNothingSeen || 0)} character(s) created without parents after world creation`); s._fromNothingSeen = n; } }
  for (const k of s.kingdoms) {
    for (const r of RESOURCES) if (!Number.isFinite(k.res[r])) v('finite-resources', `${k.name} ${r} is ${k.res[r]}`, { k: k.id });
    if (!k.alive) { if (k.provinces.length) v('dead-owns-land', `fallen ${k.name} still owns provinces`, { k: k.id }); continue; }
    if (!k.provinces.length) v('alive-owns-land', `living ${k.name} owns nothing`, { k: k.id });
    if (!k.provinces.includes(k.capital)) v('capital-owned', `${k.name} capital not owned`, { k: k.id, capital: k.capital });
    for (const pid of k.provinces) if (s.provinces[pid].owner !== k.id) v('ownership-sync', `${k.name} lists province ${pid} owned by ${s.provinces[pid].owner}`, { k: k.id, pid });
    for (const r of ['food', 'wood', 'stone', 'iron']) if (k.res[r] < -1) v('non-negative-goods', `${k.name} negative ${r} ${k.res[r]}`, { k: k.id });
    if (!(k.stability >= 0 && k.stability <= 100)) v('stability-range', `${k.name} stability ${k.stability}`, { k: k.id });
    const caps = armyCaps(s, k); const n = Object.values(s.armies).filter((a) => a.owner === k.id && !a.fed && a.warband == null).length; // 1.4.6: hired warbands and the Federation Army are outside the caps
    if (n > caps.count + 1) v('army-count-cap', `${k.name} has ${n} armies, cap ${caps.count}`, { k: k.id });
  }
  for (const p of s.provinces) {
    if (!(p.pop >= 0) || !Number.isFinite(p.pop)) v('pop-finite', `province ${p.name} pop ${p.pop}`, { pid: p.id });
    if (p.owner !== null && !s.kingdoms[p.owner]?.provinces.includes(p.id)) v('ownership-sync', `province ${p.name} owner ${p.owner} does not list it`, { pid: p.id });
    for (const t in p.garrison) if (!(p.garrison[t] >= 0)) v('garrison-count', `province ${p.name} garrison ${t}=${p.garrison[t]}`, { pid: p.id });
    if (p.nobles != null && (!(p.nobles >= 0) || p.nobles > p.pop + 1)) v('strata', `province ${p.name} nobles ${p.nobles} pop ${p.pop}`, { pid: p.id });
    const cap = p.owner != null && s.kingdoms[p.owner]?.capital === p.id; // (level cap checked as for a capital: a former capital keeps its level-11 building)
    for (const b in p.buildings) if (BUILDINGS[b] && p.buildings[b] > maxLevelOf(b, true)) v('level-cap', `province ${p.name} ${b} level ${p.buildings[b]}`, { pid: p.id, b });
    for (const q of p.queue || []) if (!BUILDINGS[q.b] || q.level > maxLevelOf(q.b, cap)) v('queue-valid', `province ${p.name} queued ${q.b} ${q.level}`, { pid: p.id });
  }
  for (const id in s.armies) {
    const a = s.armies[id];
    if (!s.provinces[a.loc]) v('army-location', `army ${id} at invalid location`, { army: id });
    for (const t in a.units) if (!(a.units[t] >= 0)) v('army-units', `army ${id} ${t}=${a.units[t]}`, { army: id });
    const K = s.kingdoms[a.owner];
    if (a.owner >= 0 && !K?.alive) v('army-owner-alive', `army ${id} owned by fallen realm`, { army: id });
    else if (a.owner >= 0) { const cap = armyCaps(s, K).size; if (unitCount(a.units) > cap + 1) v('army-size-cap', `${K.name} army ${id} ${unitCount(a.units)} men, cap ${cap}`, { army: id, k: K.id }); }
  }
  for (const w of s.wars) if (w.active) for (const kid of [...w.att, ...w.def]) if (!s.kingdoms[kid]?.alive) v('war-participants', `war ${w.name} has fallen participant ${kid}`, { war: w.name });
  return bad;
}

// ---------------------------------------------------------------- digest
/** Markdown digest of a snapshot series and the invariant record: the first thing to read after a long run. */
export function digest(series, violations = [], { title = 'Run digest', notes = [] } = {}) {
  const L = []; const last = series[series.length - 1]; if (!last) return `# ${title}\n\nNo snapshots.\n`;
  L.push(`# ${title}`, '', ...notes.map((n) => `- ${n}`), notes.length ? '' : null);
  L.push('## World by year', '', '| Year | Realms | Pop | Median gold | Treasury months | Median income/mo | Happy | Stab | Wars | Soldiers | Gunpowder | Food price |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const sn of series) { const w = sn.world; L.push(`| ${sn.year} | ${w.alive} | ${w.pop} | ${w.medianGold} | ${w.medianTreasuryMonths} | ${w.medianIncome} | ${w.medianHappy} | ${w.medianStab} | ${w.activeWars} | ${w.soldiers} | ${w.gunpowderRealms} | ${w.prices.food ?? '-'} |`); }
  const top = last.realms.slice().sort((a, b) => b.prov - a.prov).slice(0, 8);
  L.push('', `## Top realms at year ${last.year}`, '', '| Realm | Personality | Gov | Prov | Pop | Gold | Income/mo | Soldiers | Stab | Gunpowder progress |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const x of top) L.push(`| ${x.name} | ${x.pers} | ${x.gov} | ${x.prov} | ${x.pop} | ${x.gold} | ${x.income} | ${x.soldiers} | ${x.stab} | ${x.gp ? 'done ' + x.gp : x.gpProgress} |`);
  const byP = {}; for (const x of last.realms) (byP[x.pers] = byP[x.pers] || []).push(x.prov);
  { const R = last.realms.filter((r) => r.houses); if (R.length) L.push('', '## Nobles at the end', '', `Realms with houses: ${R.length}. Median houses ${median(R.map((r) => r.houses))}, median house loyalty ${median(R.map((r) => r.avgLoy))}, median legitimacy ${median(last.realms.map((r) => r.legit))}. Loyal houses ${R.reduce((a, r) => a + r.loyalH, 0)}, disloyal ${R.reduce((a, r) => a + r.disloyalH, 0)}. Provinces under direct rule: ${R.reduce((a, r) => a + r.direct, 0)}. Realms paying a Royal Court: ${R.filter((r) => r.court).length}. Succession laws: ${Object.entries(R.reduce((m, r) => ((m[r.law] = (m[r.law] || 0) + 1), m), {})).map(([l, n]) => `${l} ${n}`).join(', ')}. Noble revolts so far: ${(last.world || {}).nobleRevolts || 0}.`); }
  { const w = last.world || {}; if (w.provincesByFaith) L.push('', '## Faith and culture at the end', '', `Provinces by faith: ${Object.entries(w.provincesByFaith).map(([f, n]) => `${f} ${n}`).join(', ')}. Holy wars so far: ${w.holyWarsTotal}. Founded faiths: ${w.foundedFaiths}. League members: ${w.leagues}. Holy Order Knights: ${last.realms.reduce((a, r) => a + (r.holyKnights || 0), 0)}. Median piety: ${median(last.realms.map((r) => r.piety || 0))}. Tolerant realms: ${last.realms.filter((r) => r.tolerant).length}.`, `Culture groups by province: ${Object.entries(w.cultureGroupsByProvince || {}).map(([g, n]) => `${g} ${n}`).join(', ')}.`); }
  L.push('', '## Personalities (alive, average provinces)', '', Object.entries(byP).map(([p, v]) => `${p} ${v.length}, ${r1(v.reduce((a, b) => a + b, 0) / v.length)}`).join('; '));
  const o = outliers(series); L.push('', '## Outliers', '', o.length ? o.map((x) => `- ${x}`).join('\n') : 'None.');
  const byCheck = {}; for (const x of violations) byCheck[x.check] = (byCheck[x.check] || 0) + 1;
  L.push('', '## Invariants', '', violations.length ? Object.entries(byCheck).map(([c, n]) => `- ${c}: ${n} (first: ${violations.find((x) => x.check === c).msg}, day ${violations.find((x) => x.check === c).day})`).join('\n') : 'No violations.');
  if (series.length > 1) { const d = diffSnapshots(series[0], last); L.push('', '## Biggest realm moves since start', '', d.realmMoves.map((m) => `- ${m.realm}: ${m.event || `${m.field} ${m.from} -> ${m.to}`}`).join('\n') || 'None.'); }
  return L.filter((x) => x !== null).join('\n') + '\n';
}
