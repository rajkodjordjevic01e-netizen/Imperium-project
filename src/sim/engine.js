// Fixed-step simulation: one call to tick() advances exactly one in-game day. Rendering never drives the
// simulation; the UI calls tick() from a clock at the chosen speed. Monthly/yearly systems run on day boundaries.
import { diplomacyMonthly } from '../diplomacy/monthly14.js';
import { noblesMonthly } from '../nobles/houses.js';
import { cultureMonthly, aiAcceptCultures } from '../culture/culture.js';
import { ranksMonthly } from '../culture/ranks.js';
import { stewardMonthly } from '../ai/ai.js';
import { autonomyMonthly } from '../territory/autonomy.js';
import { crownMonthly } from '../territory/crown.js';
import { faithMonthly, aiFaithMonthly } from '../faith/faith.js';
import { updateFogMemory } from '../intel/fog.js';
import { fleetTick } from '../naval/fleets.js';
import { rngFromState } from '../core/rng.js';
import { economyTick, populationTick, stabilityTick, recomputeKingdom, provinceEconomy } from '../economy/economy.js';
import { constructionTick } from '../economy/construction.js';
import { researchTick } from '../economy/research.js';
import { marketTick } from '../economy/market.js';
import { recruitmentTick, militaryTick, armiesOf } from '../military/armies.js';
import { warTick } from '../diplomacy/wars.js';
import { treatyTick } from '../diplomacy/treaties.js';
import { driftRelations } from '../diplomacy/relations.js';
import { espionageTick } from '../intel/espionage.js';
import { colonyTick, independentsMonthly } from '../territory/expansion.js';
import { autoWorkMonthly } from '../economy/workforce.js';
import { economyMonthly } from '../economy/monthly.js';
import { prisonersMonthly } from '../military/prisoners.js';
import { rebellionMonthly } from '../territory/rebellion.js';
import { barbariansMonthly, barbarianArmiesTick } from '../territory/barbarians.js';
import { lifecycleMonthly, processDeathQueue } from '../dynasty/lifecycle.js';
import { eventsMonthly } from '../events/events.js';
import { aiTick, diffParams, goldReserve } from '../ai/ai.js';
import { aiFestival } from '../economy/festival.js';
import { checkVictory, rankings } from './victory.js';
import { notify, chronicle, eventCount } from '../events/history.js';
import { BUILDINGS } from '../data/buildings.js';
import { TECHS } from '../data/techs.js';
import { unitCount } from '../military/combat.js';
import { DAYS_PER_YEAR, isMonthStart, aiControlled } from '../core/util.js';
import { refillFreeGarrisons } from '../military/freegarrison.js';

export const PROFILE = { enabled: false, t: {} };
function prof(name, fn) { if (!PROFILE.enabled) return fn(); const t0 = performance.now(); const r = fn(); PROFILE.t[name] = (PROFILE.t[name] || 0) + performance.now() - t0; return r; }

export function tick(state) {
  if (state.pendingBattle || state.pendingNaval) return; // 1.1: the player must choose Auto-resolve or Manual first
  const rng = rngFromState(state.rngState);
  state.diffParams = diffParams(state);
  state.day++;
  const monthly = isMonthStart(state.day), yearly = state.day % DAYS_PER_YEAR === 0;
  prof('economy', () => {
    for (const k of state.kingdoms) {
      if (!k.alive) continue;
      economyTick(state, k, rng);
      for (const d of constructionTick(state, k)) if (k.isPlayer) notify(state, `${BUILDINGS[d.b].name} level ${d.level} completed in ${state.provinces[d.pid].name}.`, 'build', 'construction', { pid: d.pid });
      for (const d of researchTick(state, k)) if (k.isPlayer) notify(state, `Research complete: ${TECHS[d.id].name} ${d.level}.`, 'research', 'research');
      recruitmentTick(state, k);
      stabilityTick(state, k);
      for (const pid of k.provinces) populationTick(state, state.provinces[pid], k, rng);
    }
  });
  prof('military', () => { militaryTick(state, rng); fleetTick(state, rng); barbarianArmiesTick(state); });
  prof('diplomacy', () => { warTick(state); treatyTick(state, monthly); });
  prof('other', () => {
    updateFogMemory(state); // 1.1 fog of war: what the player has seen
    espionageTick(state, rng);
    colonyTick(state);
    processDeathQueue(state, rng);
  });
  prof('market', () => marketTick(state));
  prof('ai', () => { for (const k of state.kingdoms) if (k.alive) aiTick(state, k, rng); });
  if (monthly) prof('monthly', () => {
    refillFreeGarrisons(state);
    for (const k of state.kingdoms) if (k.alive) autoWorkMonthly(state, k);
    economyMonthly(state, rng);
    prisonersMonthly(state);
    lifecycleMonthly(state, rng);
    prof('nobles', () => noblesMonthly(state, rng)); // 1.3 houses, barons, legitimacy
    processDeathQueue(state, rng);
    rebellionMonthly(state, rng);
    eventsMonthly(state, rng);
    barbariansMonthly(state, rng);
    independentsMonthly(state, rng);
    driftRelations(state);
    prof('diplomacyMonthly', () => diplomacyMonthly(state, rng, yearly)); // 1.4 honour, threat, claims, Great Powers
    cultureMonthly(state); // 1.2 assimilation
    ranksMonthly(state); // 1.4.2 realm ranks
    autonomyMonthly(state); // 1.4.2 province funds and managers
    crownMonthly(state, rng); // 1.4.2 crown lands
    for (const k of state.kingdoms) if (k.isPlayer && !k.autoManage) stewardMonthly(state, k); // 1.4.2 managers appoint governors
    prof('faith', () => faithMonthly(state)); // 1.2 piety, clergy, conversion, holy sites
    for (const k of state.kingdoms) if (k.alive && aiControlled(k)) aiFestival(state, k, goldReserve(k)); // 1.2.1 gold sink
    for (const k of state.kingdoms) if (k.alive) aiFaithMonthly(state, k, rng);
    if (yearly) for (const k of state.kingdoms) if (k.alive && aiControlled(k)) aiAcceptCultures(state, k);
    updateVisibility(state);
    checkVictory(state);
    for (const k of state.kingdoms) { k.lastTradeIncome = k.tradeIncome || 0; k.tradeIncome = 0; }
  });
  if (yearly) yearlyStats(state);
  state.rngState = rng.s;
}
/** The player knows neighbours, treaty partners, enemies and kingdoms reached by spies */
function updateVisibility(state) {
  for (const k of state.kingdoms) {
    if (!k.alive) continue;
    const known = k.knownKingdoms || (k.knownKingdoms = {});
    for (const pid of k.provinces) for (const n of state.provinces[pid].neighbors) { const o = state.provinces[n.id].owner; if (o !== null) known[o] = true; }
    for (const t of state.treaties) { if (t.a === k.id) known[t.b] = true; if (t.b === k.id) known[t.a] = true; }
  }
}
export function yearlyStats(state) {
  const alive = state.kingdoms.filter((k) => k.alive);
  let soldiers = 0; for (const id in state.armies) soldiers += unitCount(state.armies[id].units);
  const r = rankings(state);
  state.stats.yearly.push({
    year: Math.round(state.day / DAYS_PER_YEAR), alive: alive.length, pop: Math.round(alive.reduce((s, k) => s + (k.stats.pop || 0), 0)),
    gold: Math.round(alive.reduce((s, k) => s + (k.stats.prod?.gold || 0), 0)), soldiers, activeWars: state.wars.filter((w) => w.active).length,
    totalWars: state.wars.length, treaties: state.treaties.length, alliances: state.treaties.filter((t) => t.type === 'alliance').length,
    federations: state.federations.length, coalitions: state.coalitions.length, vassals: state.treaties.filter((t) => t.type === 'vassal').length,
    top: r.slice(0, 3).map((x) => ({ name: x.name, prov: x.provinces, score: x.score })), maxProv: Math.max(...alive.map((k) => k.provinces.length)),
    rebellions: eventCount(state, 'rebellion'), battles: eventCount(state, 'battle'),
    player: state.playerId != null ? { prov: state.kingdoms[state.playerId].provinces.length, alive: state.kingdoms[state.playerId].alive } : null,
  });
}
export function runDays(state, n) { for (let i = 0; i < n; i++) tick(state); }
