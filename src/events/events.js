import { book, coinWorld } from '../economy/coin.js';
import { kinAvenge } from '../dynasty/kin.js';
// Dynamic event engine. Events fire from real simulation conditions; each has options with real effects.
// The player chooses through a decision dialog (the game auto-pauses); AI kingdoms choose by personality.
import { clamp } from '../core/util.js';
import { chronicle, notify, activity } from './history.js';
import { lvl } from '../economy/economy.js';
import { courtOf, isAdult } from '../dynasty/characters.js';
import { killChar } from '../dynasty/lifecycle.js';
import { spawnRebellion } from '../territory/rebellion.js';
import { PERSONALITIES } from '../data/politics.js';
import { warsOf } from '../diplomacy/wars.js';

const tempMod = (state, k, id, name, mods, days) => { k.modifiers = k.modifiers.filter((m) => m.id !== id); k.modifiers.push({ id, name, mods, until: state.day + days }); };
const provs = (state, k) => k.provinces.map((pid) => state.provinces[pid]);
const capital = (state, k) => state.provinces[k.capital];

export const EVENTS = {
  famine: {
    title: 'Famine', cond: (s, k) => k.foodShortageDays > 15, weight: 6, cooldown: 360,
    text: (s, k) => `Granaries in ${k.name} stand empty. People are starving in the streets.`,
    options: [
      { label: 'Buy grain from abroad at any price', ai: { economy: 1 }, cost: (s, k) => ({ gold: Math.round(300 + k.stats.pop * 0.02) }), effect: (s, k) => { k.res.food += Math.round(k.stats.foodUse * 20); } },
      { label: 'Ration food strictly (−stability)', ai: { military: 1 }, effect: (s, k) => { k.stability = Math.max(0, k.stability - 8); for (const p of provs(s, k)) p.famine = Math.max(0, (p.famine || 0) - 0.3); } },
      { label: 'Let the weak fend for themselves', ai: { aggression: 1 }, effect: (s, k) => { for (const p of provs(s, k)) { p.pop *= 0.96; p.happiness = Math.max(0, p.happiness - 10); } } },
    ] },
  plague: {
    title: 'Plague', cond: (s, k) => k.stats.pop > 30000, weight: 0.6, cooldown: 1800,
    text: (s, k) => `A deadly pestilence has broken out in ${capital(s, k).name}.`,
    options: [
      { label: 'Quarantine the city (−trade, slows spread)', ai: { defense: 1 }, effect: (s, k) => { const p = capital(s, k); p.plague = s.day + 60; tempMod(s, k, 'quarantine', 'Quarantine', { trade: -0.3 }, 90); } },
      { label: 'Pay physicians', ai: { economy: 1 }, cost: () => ({ gold: 600 }), effect: (s, k) => { capital(s, k).plague = s.day + 40; } },
      { label: 'Pray and carry on', ai: { aggression: 1 }, effect: (s, k) => { const p = capital(s, k); p.plague = s.day + 120; for (const n of p.neighbors) { const q = s.provinces[n.id]; if (q.owner === k.id) q.plague = s.day + 90; } } },
    ] },
  bountiful_harvest: {
    title: 'Bountiful Harvest', cond: (s, k) => k.stats.prod.food > k.stats.foodUse, weight: 2, cooldown: 720,
    text: (s, k) => 'Fair weather blessed the fields with an exceptional harvest.',
    options: [
      { label: 'Fill the granaries', ai: { economy: 1 }, effect: (s, k) => { k.res.food = Math.min(k.storage, k.res.food + k.stats.prod.food * 40); } },
      { label: 'Hold harvest festivals (+happiness)', ai: { diplomacy: 1 }, cost: () => ({ gold: 200 }), effect: (s, k) => { for (const p of provs(s, k)) p.happiness = Math.min(120, p.happiness + 8); } },
    ] },
  gold_vein: {
    title: 'Gold Discovered', cond: (s, k) => provs(s, k).some((p) => p.terrain === 'mountains' || p.terrain === 'hills'), weight: 0.6, cooldown: 3600,
    text: (s, k) => 'Miners struck a vein of gold in the highlands.',
    options: [
      { label: 'Crown monopoly (+gold for 5 years)', ai: { economy: 1 }, effect: (s, k) => tempMod(s, k, 'gold_rush', 'Gold rush', { tax: 0.12 }, 1800) },
      { label: 'Share with the miners (+happiness, smaller gain)', ai: { diplomacy: 1 }, effect: (s, k) => { tempMod(s, k, 'gold_rush', 'Gold rush', { tax: 0.05, happiness: 3 }, 1800); } },
    ] },
  conspiracy: {
    title: 'Noble Conspiracy', cond: () => false, weight: 0, cooldown: 0, // queued by lifecycle when a disloyal noble plots
    text: (s, k, d) => `${s.chars[d.char]?.name || 'A noble'} is plotting against the crown.`,
    options: [
      { label: 'Arrest the conspirator (−loyalty of nobles)', ai: { military: 1 }, effect: (s, k, d, rng) => { const c = s.chars[d.char]; if (c?.alive) { kinAvenge(s, c, s.chars[k.rulerId]); killChar(s, c, 'executed', rng); } for (const x of courtOf(s, k)) if (x.noble) x.loyalty = Math.max(0, x.loyalty - 8); k.stability = Math.max(0, k.stability - 3); } },
      { label: 'Buy his loyalty', ai: { economy: 1, diplomacy: 1 }, cost: () => ({ gold: 500 }), effect: (s, k, d) => { const c = s.chars[d.char]; if (c) c.loyalty = 60; } },
      { label: 'Ignore it', ai: { espionage: -1 }, effect: (s, k, d, rng) => { const c = s.chars[d.char]; if (c?.alive && rng.chance(0.5) && k.provinces.length >= 3) spawnRebellion(s, k, 'succession', rng, { leader: c }); } },
    ] },
  merchant_guild: {
    title: 'Merchant Guild Petition', cond: (s, k) => lvl(capital(s, k), 'market') >= 2, weight: 1.2, cooldown: 1440,
    text: () => 'The merchant guilds ask for a royal charter and lower tolls.',
    options: [
      { label: 'Grant the charter (+trade, −tax)', ai: { trade: 1 }, effect: (s, k) => tempMod(s, k, 'charter', 'Guild charter', { trade: 0.15, tax: -0.04 }, 3600) },
      { label: 'Refuse', ai: { military: 1 }, effect: (s, k) => { capital(s, k).happiness -= 4; } },
    ] },
  heresy: {
    title: 'Heresy Spreads', cond: (s, k) => provs(s, k).some((p) => p.religion !== k.religion), weight: 1, cooldown: 1080,
    text: (s, k) => 'Preachers of a foreign faith are winning converts.',
    options: [
      { label: 'Tolerate them (+stability, faith spreads)', ai: { diplomacy: 1 }, effect: (s, k) => { const p = provs(s, k).find((x) => x.religion === k.religion && x.neighbors.some((n) => s.provinces[n.id].religion !== k.religion)); if (p) { const n = p.neighbors.map((x) => s.provinces[x.id]).find((x) => x.religion !== k.religion); if (n) p.religion = n.religion; } k.stability = Math.min(100, k.stability + 3); } },
      { label: 'Suppress them (−happiness in foreign-faith provinces)', ai: { aggression: 1 }, effect: (s, k) => { for (const p of provs(s, k)) if (p.religion !== k.religion) { p.happiness -= 10; p.unrest += 15; } } },
      { label: 'Fund missionaries', ai: { economy: 1 }, cost: () => ({ gold: 400 }), effect: (s, k) => { const p = provs(s, k).find((x) => x.religion !== k.religion); if (p) p.religion = k.religion; } },
    ] },
  debt_crisis: {
    title: 'Debt Crisis', cond: (s, k) => k.res.gold < -200, weight: 5, cooldown: 360,
    text: () => 'Creditors are at the gates of the treasury.',
    options: [
      { label: 'Debase the coinage (+gold, −stability)', ai: { aggression: 1 }, effect: (s, k) => { book(s, k, 800); coinWorld(s).minted += 800; k.stability = Math.max(0, k.stability - 12); tempMod(s, k, 'debased', 'Debased coinage', { trade: -0.15 }, 720); } },
      { label: 'Sell crown lands to nobles (+gold, −admin capacity)', ai: { economy: 1 }, effect: (s, k) => { k.res.gold += 1000; tempMod(s, k, 'sold_lands', 'Crown lands sold', { adminCap: -2 }, 1800); } },
      { label: 'Raise emergency taxes', ai: { military: 1 }, effect: (s, k) => { k.res.gold += 500; for (const p of provs(s, k)) p.happiness -= 10; } },
    ] },
  great_fire: {
    title: 'Great Fire', cond: (s, k) => capital(s, k).pop > 12000, weight: 0.5, cooldown: 2160,
    text: (s, k) => `Fire swept through ${capital(s, k).name}.`,
    options: [
      { label: 'Rebuild at once (gold)', ai: { economy: 1 }, cost: () => ({ gold: 500, wood: 400 }), effect: (s, k) => { capital(s, k).pop *= 0.98; } },
      { label: 'Let the people rebuild', ai: { military: 1 }, effect: (s, k) => { const p = capital(s, k); p.pop *= 0.95; if (p.buildings.houses > 1) p.buildings.houses--; p.happiness -= 8; } },
    ] },
  scholar: {
    title: 'A Scholar Arrives', cond: (s, k) => lvl(capital(s, k), 'university') >= 1, weight: 1, cooldown: 1440,
    text: () => 'A renowned scholar seeks the patronage of your court.',
    options: [
      { label: 'Become a patron (+research)', ai: { research: 1 }, cost: () => ({ gold: 300 }), effect: (s, k) => tempMod(s, k, 'scholar', 'Royal scholar', { civilResearch: 0.25 }, 1440) },
      { label: 'Send him away', ai: { military: 1 }, effect: () => {} },
    ] },
  bandits: {
    title: 'Bandits', cond: (s, k) => provs(s, k).some((p) => Object.values(p.garrison).reduce((a, b) => a + b, 0) < 50 && p.happiness < 50), weight: 2, cooldown: 360,
    text: () => 'Bandits prey on travellers in a poorly guarded province.',
    options: [
      { label: 'Hunt them down (gold)', ai: { military: 1 }, cost: () => ({ gold: 250 }), effect: () => {} },
      { label: 'Ignore them (devastation)', ai: { economy: 1 }, effect: (s, k) => { const p = provs(s, k).find((x) => Object.values(x.garrison).reduce((a, b) => a + b, 0) < 50); if (p) { p.devastation = Math.min(1, p.devastation + 0.2); p.happiness -= 6; } } },
    ] },
  war_weariness: {
    title: 'Anti-War Protests', cond: (s, k) => k.warExhaustion > 45 && warsOf(s, k.id).length > 0, weight: 4, cooldown: 360,
    text: () => 'Crowds demand an end to the war.',
    options: [
      { label: 'Promise peace soon (+happiness)', ai: { diplomacy: 1 }, effect: (s, k) => { for (const p of provs(s, k)) p.happiness += 5; k.aiMemory.wantsPeace = s.day; } },
      { label: 'Disperse them (−stability)', ai: { military: 1 }, effect: (s, k) => { k.stability = Math.max(0, k.stability - 10); } },
    ] },
  comet: {
    title: 'A Comet in the Sky', cond: () => true, weight: 0.15, cooldown: 7200,
    text: () => 'A comet blazes across the heavens. The people whisper of omens.',
    options: [
      { label: 'Proclaim it a sign of divine favour', ai: { diplomacy: 1 }, effect: (s, k) => { k.legitimacy = Math.min(100, k.legitimacy + 8); } },
      { label: 'Ignore the superstition', ai: { research: 1 }, effect: (s, k) => { k.stability = Math.max(0, k.stability - 3); } },
    ] },
  migration: {
    title: 'Refugees at the Border', cond: (s, k) => s.wars.some((w) => w.active && !w.att.includes(k.id) && !w.def.includes(k.id)), weight: 0.8, cooldown: 1080,
    text: () => 'Families fleeing war elsewhere ask to settle in our lands.',
    options: [
      { label: 'Welcome them (+population)', ai: { economy: 1 }, effect: (s, k) => { const p = capital(s, k); p.pop += 1500; p.happiness -= 2; } },
      { label: 'Turn them away', ai: { defense: 1 }, effect: () => {} },
    ] },
};

export function canAfford(k, cost) { if (!cost) return true; for (const r in cost) if ((k.res[r] || 0) < cost[r]) return false; return true; }
function aiChoose(state, k, ev, data, rng) {
  const P = PERSONALITIES[k.personality];
  let best = 0, bs = -Infinity;
  ev.options.forEach((o, i) => {
    const cost = o.cost ? o.cost(state, k, data) : null;
    if (!canAfford(k, cost)) return;
    let s = 0; for (const key in o.ai) s += (P[key] ?? 1) * o.ai[key];
    s += rng.next() * 0.5;
    if (s > bs) { bs = s; best = i; }
  });
  return best;
}
export function applyChoice(state, k, evId, data, idx, rng) {
  const ev = EVENTS[evId]; const o = ev.options[idx]; if (!o) return { ok: false };
  const cost = o.cost ? o.cost(state, k, data) : null;
  if (!canAfford(k, cost)) return { ok: false, reason: 'Cannot afford this option.' };
  if (cost) for (const r in cost) k.res[r] -= cost[r];
  o.effect(state, k, data, rng);
  return { ok: true, label: o.label };
}
/** Monthly: each kingdom may get one event. Player events are queued as pending decisions. */
export function eventsMonthly(state, rng) {
  const cd = state.events.cooldown;
  const queued = state.events.queued || []; state.events.queued = [];
  for (const q of queued) fire(state, state.kingdoms[q.kid], q.type, q, rng);
  for (const k of state.kingdoms) {
    if (!k.alive || !rng.chance(0.18)) continue;
    const cands = Object.entries(EVENTS).filter(([id, e]) => e.weight > 0 && (cd[k.id + ':' + id] || -1e9) <= state.day && safeCond(e, state, k));
    if (!cands.length) continue;
    const [id] = rng.weighted(cands, ([, e]) => e.weight);
    fire(state, k, id, {}, rng);
  }
  // expire temporary kingdom modifiers & plague
  for (const k of state.kingdoms) k.modifiers = k.modifiers.filter((m) => m.until == null || m.until > state.day);
  for (const p of state.provinces) if (p.plague && p.plague <= state.day) p.plague = null;
  // plague spreads to neighbouring provinces
  for (const p of state.provinces) if (p.plague && rng.chance(0.08)) {
    const n = rng.pick(p.neighbors);
    const q = state.provinces[n.id];
    if (!q.plague && q.owner !== null) {
      q.plague = state.day + 60;
      if (q.owner === state.playerId) notify(state, `Plague has reached ${q.name}.`, 'warning', 'event');
    }
  }
}
function safeCond(e, state, k) { try { return !!e.cond(state, k); } catch { return false; } }
function fire(state, k, id, data, rng) {
  if (!k?.alive) return;
  const ev = EVENTS[id];
  state.events.cooldown[k.id + ':' + id] = state.day + (ev.cooldown || 360);
  const text = ev.text(state, k, data);
  if (k.isPlayer && !k.autoManage) {
    state.pending.push({ id: state.nextId++, type: 'event', event: id, data, day: state.day, text, title: ev.title });
    notify(state, `${ev.title}: ${text}`, 'event', 'event');
  } else {
    const i = aiChoose(state, k, ev, data, rng);
    const r = applyChoice(state, k, id, data, i, rng);
    if (r.ok) { activity(state, k.id, `${ev.title}: chose "${r.label}".`, text); chronicle(state, 'event', `${k.name}: ${ev.title.toLowerCase()} — ${r.label.toLowerCase()}.`, [k.id], 1); }
  }
}
