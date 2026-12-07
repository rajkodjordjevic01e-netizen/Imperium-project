import { aiUse } from '../dev/usage.js';
// Espionage: spy pools, missions with success/detection risk, counter-espionage, and intelligence reports that
// distinguish confirmed / estimated / outdated / incomplete information.
import { clamp, DAYS_PER_YEAR } from '../core/util.js';
import { lvl } from '../economy/economy.js';
import { remember } from '../diplomacy/relations.js';
import { chronicle, notify, activity } from '../events/history.js';
import { strength, unitCount } from '../military/combat.js';
import { TECHS } from '../data/techs.js';
import { killChar } from '../dynasty/lifecycle.js';
import { isAdult } from '../dynasty/characters.js';
import { NET_MISSIONS, isNetMission, canNetMission, payNetMission, netChanceBonus, missionDays, applyNetMission, exposeNetMission, spymasterBonus, agentsAssigned } from './networks.js';

export const SPY_COST = { gold: 120 };
export const MISSIONS = {
  scout_military: { name: 'Scout armies', days: 8, base: 0.8, spies: 1, desc: 'Estimate the target\'s armies, garrisons and fortresses.' },
  scout_economy:  { name: 'Scout economy', days: 8, base: 0.85, spies: 1, desc: 'Estimate treasury, production and population.' },
  scout_tech:     { name: 'Scout technology', days: 12, base: 0.7, spies: 1, desc: 'Learn the target\'s technology levels.' },
  scout_court:    { name: 'Scout court', days: 10, base: 0.75, spies: 1, desc: 'Learn about the ruler, heirs, loyalty and stability.' },
  sabotage:       { name: 'Sabotage', days: 15, base: 0.45, spies: 2, desc: 'Destroy a construction in progress or damage a building.' },
  incite:         { name: 'Incite unrest', days: 20, base: 0.45, spies: 2, desc: 'Stir up unrest in the target\'s least happy province.' },
  steal_tech:     { name: 'Steal technology', days: 25, base: 0.35, spies: 3, desc: 'Copy research progress the target is ahead in.' },
  assassinate:    { name: 'Assassinate heir', days: 30, base: 0.2, spies: 4, desc: 'Murder the target\'s heir. Discovery is a cause for war.' },
  ...NET_MISSIONS, // 1.4 network missions (need a spy network in the target)
};
export function spyCapacity(state, k) { return 3 + lvl(state.provinces[k.capital], 'spy_guild') * 4; }
export function spyLevels(state, k) { return { att: (k.mods.spyAtt || 0), def: (k.mods.spyDef || 0) + lvl(state.provinces[k.capital], 'spy_guild') + Math.min(3, k.spies * 0.25) }; }
export function recruitSpy(state, k) {
  if (k.spies + agentsAssigned(k) + k.spyMissions.reduce((s, m) => s + m.spies, 0) >= spyCapacity(state, k)) return { ok: false, reason: `Spy capacity reached (${spyCapacity(state, k)}). Build a Spy Guild.` };
  if (k.res.gold < SPY_COST.gold) return { ok: false, reason: `Requires ${SPY_COST.gold} gold.` };
  k.res.gold -= SPY_COST.gold; k.spies++; return { ok: true };
}
export function successChance(state, k, target, type, spies) {
  const T = state.kingdoms[target]; const m = MISSIONS[type];
  const a = spyLevels(state, k).att, d = spyLevels(state, T).def;
  const bonus = isNetMission(type) ? netChanceBonus(state, k, target, type) : spymasterBonus(state, k); // 1.4 spymaster
  return clamp(m.base * (1 + 0.08 * (a - d)) * (1 + 0.1 * (spies - m.spies)) + bonus, 0.03, 0.95);
}
export function sendMission(state, k, target, type, spies, opts = {}) {
  const m = MISSIONS[type]; if (!m) return { ok: false, reason: 'Unknown mission.' };
  spies = Math.max(m.spies, spies | 0);
  if (target === k.id || !state.kingdoms[target]?.alive) return { ok: false, reason: 'Invalid target.' };
  if (k.spies < spies) return { ok: false, reason: `Needs ${spies} available spies (you have ${k.spies}).` };
  if (isNetMission(type)) { const c = canNetMission(state, k, target, type); if (!c.ok) return c; }
  const chance = successChance(state, k, target, type, spies);
  if (isNetMission(type)) payNetMission(state, k, target, type);
  k.spies -= spies;
  const mission = { id: state.nextId++, owner: k.id, target, type, spies, done: state.day + missionDays(m, state.nextId * 7919), chance, dir: opts.dir };
  k.spyMissions.push(mission);
  aiUse(state, k, type === 'scout_military' ? 'scout' : type);
  return { ok: true, mission };
}
export function intelOf(state, obs, target) {
  state.intel[obs] = state.intel[obs] || {};
  return state.intel[obs][target] || null;
}
function record(state, obs, target, kind, data, accuracy) {
  state.intel[obs] = state.intel[obs] || {};
  const rec = state.intel[obs][target] = state.intel[obs][target] || {};
  rec[kind] = { day: state.day, data, accuracy };
}
const fuzz = (v, acc, rng) => Math.round(v * (1 + (rng.next() - 0.5) * 2 * (1 - acc)));
/** Snapshot of the target as a spy would see it with given accuracy */
function observe(state, T, kind, acc, rng) {
  if (kind === 'scout_military') {
    let soldiers = 0; const units = {};
    for (const id in state.armies) { const a = state.armies[id]; if (a.owner === T.id) for (const t in a.units) { soldiers += a.units[t]; units[t] = (units[t] || 0) + a.units[t]; } }
    for (const t in units) units[t] = fuzz(units[t], acc, rng);
    const forts = T.provinces.map((pid) => ({ pid, level: lvl(state.provinces[pid], 'fortress'), garrison: fuzz(Object.values(state.provinces[pid].garrison).reduce((a, b) => a + b, 0), acc, rng) }));
    return { soldiers: fuzz(soldiers, acc, rng), units, forts, armies: Object.values(state.armies).filter((a) => a.owner === T.id).length };
  }
  if (kind === 'scout_economy') return { gold: fuzz(T.res.gold, acc, rng), food: fuzz(T.res.food, acc, rng), income: fuzz(T.lastNet?.gold || 0, acc, rng), pop: fuzz(T.stats.pop, acc, rng), foodNet: fuzz(T.lastNet?.food || 0, acc, rng) };
  if (kind === 'scout_tech') { const techs = {}; for (const t in T.techs) if (rng.chance(0.5 + acc / 2)) techs[t] = T.techs[t]; return { techs, researching: T.research.civil?.id || null }; }
  if (kind === 'scout_court') {
    const r = state.chars[T.rulerId];
    return { ruler: r?.name, traits: r?.traits, stability: fuzz(T.stability, acc, rng), legitimacy: fuzz(T.legitimacy, acc, rng), warExhaustion: fuzz(T.warExhaustion, acc, rng), personality: acc > 0.7 ? T.personality : null };
  }
  return {};
}
export function espionageTick(state, rng) {
  for (const k of state.kingdoms) {
    if (!k.alive || !k.spyMissions.length) continue;
    for (const m of k.spyMissions.slice()) {
      if (state.day < m.done) continue;
      k.spyMissions = k.spyMissions.filter((x) => x !== m);
      const T = state.kingdoms[m.target];
      if (!T.alive) { k.spies += m.spies; continue; }
      const success = rng.chance(m.chance);
      const detected = rng.chance(success ? 0.08 : 0.5);
      const acc = clamp(0.6 + 0.05 * (spyLevels(state, k).att - spyLevels(state, T).def) + (k.mods.intelAccuracy || 0), 0.3, 0.98);
      let text = '';
      if (success) {
        k.spies += m.spies;
        if (m.type.startsWith('scout')) {
          record(state, k.id, T.id, m.type, observe(state, T, m.type, acc, rng), acc);
          k.knownKingdoms[T.id] = true;
          text = `Our spies returned from ${T.name} with a report (${MISSIONS[m.type].name}).`;
        }
        else if (m.type === 'sabotage') {
          const p = state.provinces[T.provinces.find((pid) => state.provinces[pid].queue.length) ?? T.capital];
          if (p.queue.length) { p.queue.shift(); text = `Saboteurs destroyed a construction site in ${p.name} (${T.name}).`; }
          else {
            const bs = Object.keys(p.buildings).filter((b) => p.buildings[b] > 1);
            if (bs.length) {
              const b = rng.pick(bs);
              p.buildings[b]--;
              text = `Saboteurs damaged the ${b.replace('_', ' ')} in ${p.name} (${T.name}).`;
            }
          }
        } else if (m.type === 'incite') {
          const p = T.provinces.map((pid) => state.provinces[pid]).sort((a, b) => a.happiness - b.happiness)[0];
          p.unrest = Math.min(150, p.unrest + 35); p.happiness = Math.max(0, p.happiness - 12); text = `Agitators stirred unrest in ${p.name} (${T.name}).`;
        } else if (m.type === 'steal_tech') {
          const ahead = Object.keys(T.techs).filter((t) => (T.techs[t] || 0) > (k.techs[t] || 0));
          if (ahead.length) {
            const t = rng.pick(ahead);
            k.techs[t] = (k.techs[t] || 0) + 1;
            text = `Our spies stole the secrets of ${TECHS[t].name} from ${T.name}.`;
          } else text = `${T.name} has no secrets worth stealing.`;
        } else if (m.type === 'assassinate') {
          const ruler = state.chars[T.rulerId];
          const heir = ruler && ruler.children.map((id) => state.chars[id]).find((c) => c?.alive && c.kingdomId === T.id);
          if (heir) {
            killChar(state, heir, 'assassination', rng);
            text = `Our agents assassinated ${heir.name}, heir of ${T.name}.`;
            chronicle(state, 'assassination', `${heir.name}, heir of ${T.name}, was found murdered.`, [T.id], 3);
          }
          else text = `${T.name} has no heir to strike at.`;
        } else if (isNetMission(m.type)) text = applyNetMission(state, k, T, m, rng);
      } else {
        const lost = Math.ceil(m.spies * (detected ? 0.6 : 0.2));
        k.spies += m.spies - lost;
        text = `Our ${MISSIONS[m.type].name.toLowerCase()} mission in ${T.name} failed; ${lost} spies lost.`;
      }
      if (detected) {
        if (isNetMission(m.type)) exposeNetMission(state, k, T, m, rng);
        remember(state, T.id, k.id, m.type === 'assassinate' ? 'assassination' : 'spy_caught');
        if (T.isPlayer) notify(state, `Counter-espionage caught spies from ${k.name} attempting: ${MISSIONS[m.type].name}.`, 'warning', 'spy');
        if (k.isPlayer) text += ' They were identified as ours!';
        // detected hostile operations also leak false intelligence back sometimes
        if (!success && m.type.startsWith('scout') && rng.chance(0.4)) {
          record(state, k.id, T.id, m.type, observe(state, T, m.type, 0.25, rng), 0.25);
          text += ' The report they sent before capture may be planted.';
        }
      }
      if (k.isPlayer) notify(state, text, success ? 'info' : 'warning', 'spy');
      else if (text) activity(state, k.id, text.replace(/^Our /, 'Its '), 'Espionage');
    }
  }
}
/** Classify an intelligence record for display */
export function classifyIntel(state, obs, target, kind) {
  const rec = intelOf(state, obs, target)?.[kind];
  if (!rec) return { status: 'unknown', label: 'No information' };
  const ageDays = state.day - rec.day;
  const decay = 180 * (1 - (state.kingdoms[obs].mods.intelDecay || 0));
  if (ageDays > decay) return { status: 'outdated', label: `Outdated (${Math.round(ageDays / 30)} months old)`, rec };
  if (rec.accuracy >= 0.85) return { status: 'confirmed', label: 'Confirmed', rec };
  if (rec.accuracy >= 0.5) return { status: 'estimated', label: `Estimated (±${Math.round((1 - rec.accuracy) * 100)}%)`, rec };
  return { status: 'incomplete', label: 'Unreliable / incomplete', rec };
}
/** What can obs see of target without spies? neighbours/allies: rough public info */
export function publicInfo(state, obs, target) {
  const O = state.kingdoms[obs], T = state.kingdoms[target];
  const known = O.knownKingdoms?.[target] || obs === target;
  return { provinces: T.provinces.length, ruler: state.chars[T.rulerId]?.name, government: T.government, religion: T.religion, known, roughArmy: known ? Math.round(armySize(state, target) / 500) * 500 : null };
}
function armySize(state, kid) { let n = 0; for (const id in state.armies) if (state.armies[id].owner === kid) n += unitCount(state.armies[id].units); return n; }
export { strength, isAdult };
