// 1.4.5 AI action specs for faith (Priest). Piety is the Priest's own purse; gold rarely enters here.
import { FAITH as F, FOUNDING, TENETS } from '../data/faiths.js';
import { UNITS } from '../data/units.js';
import { canSendMissionaries, sendMissionaries, setTolerance, canFoundLeague, foundLeague, canJoinLeague, joinLeague, canExcommunicate, excommunicate, headOfFaith, pietyBreakdown, canFoundFaith, foundFaith, faithName } from './faith.js';
import { holyKnightCap, holyKnightsOf } from '../military/armies.js';
import { canRecruit, recruit } from '../military/armies.js';
import { opinion } from '../diplomacy/relations.js';
import { militaryPower } from '../diplomacy/actions.js';
import { hashString } from '../core/rng.js';

const sit = (mind) => mind.sit || {};
const goalOn = (mind, type) => (mind.goals || []).some((g) => g.type === type);
const foreignShare = (state, k) => (k.provinces.length ? k.provinces.filter((pid) => state.provinces[pid].religion !== k.religion).length / k.provinces.length : 0);
const piety = (k) => k.piety || 0;

export const FAITH_AI_ACTIONS = [
  {
    id: 'missionaries', system: 'faith', minister: 'priest', label: 'Send missionaries', maxPerReview: 2,
    targets: (state, k) => {
      const home = k.tolerant ? [] : k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.religion !== k.religion).sort((a, b) => b.pop - a.pop || a.id - b.id).slice(0, 3);
      const out = new Set(home.map((p) => p.id));
      if (home.length < 2) for (const pid of k.provinces) for (const n of state.provinces[pid].neighbors) { const q = state.provinces[n.id]; if (q.owner != null && q.owner !== k.id && q.religion !== k.religion && out.size < 4) out.add(q.id); }
      return [...out];
    },
    can: (state, k, pid) => { const c = canSendMissionaries(state, k, state.provinces[pid]); return c.ok ? { ok: true, cost: { piety: F.cost.missionary } } : c; },
    cost: () => ({ piety: F.cost.missionary }),
    effect: (state, k, pid, mind) => { const p = state.provinces[pid]; const home = p.owner === k.id; return { faith: (home ? 4 : 1.5) * Math.min(2, p.pop / 15000 + 0.5), stability: home ? 2 : 0, bonds: home ? 0 : -3, _faithOnce: false }; },
    do: (state, k, pid) => sendMissionaries(state, k, state.provinces[pid]),
    explain: (state, k, pid) => `Sent missionaries to ${state.provinces[pid].name}.`,
  },
  {
    id: 'tolerance_on', system: 'faith', minister: 'priest', label: 'Proclaim tolerance', targets: () => [null],
    can: (state, k) => ({ ok: !k.tolerant && foreignShare(state, k) > 0.4 }),
    cost: () => ({}),
    effect: (state, k, t, mind) => ({ stability: foreignShare(state, k) * 20, faith: -4 * mind.pers.piety }),
    do: (state, k) => setTolerance(state, k, true),
    explain: () => 'Proclaimed tolerance of other faiths.',
  },
  {
    id: 'tolerance_off', system: 'faith', minister: 'priest', label: 'End tolerance', targets: () => [null],
    can: (state, k) => ({ ok: !!k.tolerant && foreignShare(state, k) < 0.3 }),
    cost: () => ({}),
    effect: (state, k, t, mind) => ({ faith: 4 * mind.pers.piety, stability: -foreignShare(state, k) * 15 }),
    do: (state, k) => setTolerance(state, k, false),
    explain: () => 'Ended the tolerance of other faiths.',
  },
  {
    id: 'found_league', system: 'faith', minister: 'priest', label: 'Found a religious league', targets: () => [null],
    can: (state, k) => { const c = canFoundLeague(state, k); return c.ok && piety(k) > F.cost.league * 2 ? { ok: true } : { ok: false }; },
    cost: () => ({ piety: F.cost.league }),
    effect: (state, k, t, mind) => ({ bonds: 15, safety: 2, faith: 2 * mind.pers.piety, standing: 3 }),
    do: (state, k) => foundLeague(state, k),
    explain: (state, k) => `Founded the League of the ${faithName(state, k.religion)}.`,
  },
  {
    id: 'join_league', system: 'faith', minister: 'priest', label: 'Join the religious league', targets: () => [null],
    can: (state, k) => canJoinLeague(state, k),
    cost: () => ({}),
    effect: (state, k, t, mind) => { const L = state.leagues?.[k.religion]; return { bonds: 10 + opinion(state, k.id, L.leader) * 0.2, safety: 2, faith: mind.pers.piety }; },
    do: (state, k) => joinLeague(state, k),
    explain: (state, k) => `Joined the League of the ${faithName(state, k.religion)}.`,
  },
  {
    id: 'holy_knights', system: 'faith', minister: 'priest', label: 'Raise Holy Order Knights', targets: () => [null],
    can: (state, k) => {
      const tp = k.provinces.map((pid) => state.provinces[pid]).filter((p) => p.controller === k.id && (p.buildings.temple || 0) >= 5).sort((a, b) => b.buildings.temple - a.buildings.temple || a.id - b.id)[0];
      if (!tp) return { ok: false };
      const gross = pietyBreakdown(state, k).reduce((s2, [, v]) => s2 + Math.max(0, v), 0);
      const pw = k.mind?.pers?.piety ?? 1;
      const room = Math.min(holyKnightCap(state, k) - holyKnightsOf(state, k), Math.floor((gross * 0.5 * pw - (k.holyKnightUpkeep || 0)) / (UNITS.holy_knight.pietyUpkeep * 1.3)), Math.floor((piety(k) - F.cost.holyWar) / UNITS.holy_knight.pietyCost), 160);
      let n = room; while (n >= 40 && !canRecruit(state, k, tp, 'holy_knight', n).ok) n = Math.floor(n / 2);
      return n >= 40 ? { ok: true, n, pid: tp.id } : { ok: false };
    },
    cost: (state, k, t, c) => ({ ...Object.fromEntries(Object.entries(UNITS.holy_knight.cost).map(([r, v]) => [r, v * c.n])), piety: UNITS.holy_knight.pietyCost * c.n }),
    effect: (state, k, t, mind, c) => ({ strength: c.n * 3 / Math.max(500, k.stats?.soldiers || 0) * 100, faith: 1 }),
    do: (state, k, t, c) => recruit(state, k, state.provinces[c.pid], 'holy_knight', c.n),
    explain: (state, k, t, c) => `Raised ${c.n} Holy Order Knights.`,
  },
  {
    id: 'excommunicate', system: 'faith', minister: 'priest', label: 'Excommunicate',
    targets: (state, k) => (headOfFaith(state, k.religion)?.id === k.id && piety(k) > F.cost.excommunicate * 2 ? state.kingdoms.filter((x) => x.alive && x.id !== k.id && x.religion === k.religion && opinion(state, k.id, x.id) < -40).map((x) => x.id) : []),
    can: (state, k, t) => canExcommunicate(state, k, t),
    cost: () => ({ piety: F.cost.excommunicate }),
    effect: (state, k, t, mind) => ({ standing: 6, faith: 2 * mind.pers.piety, bonds: -10 }),
    risk: () => ({ p: 0.3, loss: { safety: 3 } }),
    do: (state, k, t) => excommunicate(state, k, t),
    explain: (state, k, t) => `Excommunicated ${state.kingdoms[t].name}.`,
  },
  {
    id: 'found_faith', system: 'faith', minister: 'priest', label: 'Found a new faith', targets: () => [null],
    can: (state, k) => {
      if (k.stability < 60 || sit(k.mind).atWar || piety(k) < FOUNDING.cost * 1.5 || (k.mind?.pers?.piety ?? 1) < 1.2) return { ok: false };
      const c = canFoundFaith(state, k); if (!c.ok) return c;
      const ranks = state.kingdoms.filter((x) => x.alive).map((x) => [x.id, militaryPower(state, x.id)]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      return ranks.findIndex(([id]) => id === k.id) <= 2 ? { ok: true } : { ok: false };
    },
    cost: () => ({ piety: FOUNDING.cost }),
    effect: (state, k, t, mind) => ({ faith: 20 * mind.pers.piety, standing: 15, stability: -5 }),
    risk: () => ({ p: 0.4, loss: { stability: 20, land: 5 } }),
    do: (state, k) => {
      const h = hashString(`${state.seed}:faith:${k.id}:${state.day}`);
      const pool = Object.keys(TENETS); const t1 = pool[h % pool.length]; const t2 = pool[(h >> 4) % pool.length] === t1 ? pool[(pool.indexOf(t1) + 1) % pool.length] : pool[(h >> 4) % pool.length];
      const col = '#' + [60 + (h % 160), 60 + ((h >> 8) % 160), 60 + ((h >> 16) % 160)].map((v) => v.toString(16).padStart(2, '0')).join('');
      return foundFaith(state, k, { name: `Creed of ${state.provinces[k.capital].name}`, color: col, tenets: [t1, t2] });
    },
    explain: (state, k) => `Founded the Creed of ${state.provinces[k.capital].name}.`,
    minScore: 2,
  },
];
void goalOn;
