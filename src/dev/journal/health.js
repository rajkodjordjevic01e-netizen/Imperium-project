// 1.4.5.2 Run Journal: green / amber / red health checks against src/data/journal-targets.js.
// Each check keeps its latest value, its worst status, how many samples it spent in each status, and the first time it
// went amber and red (year, day and where: realm, good or army), so a breach can be traced in one step.
import { TARGETS as T } from '../../data/journal-targets.js';

const RANK = { green: 0, amber: 1, red: 2, info: -1 };
const up = (v, t) => (v >= t.red ? 'red' : v >= t.amber ? 'amber' : 'green');           // higher is worse
const band = (v, g, a) => (v >= g[0] && v <= g[1] ? 'green' : v >= a[0] && v <= a[1] ? 'amber' : 'red');

/** Record one sample of a check. */
export function judge(J, id, status, value, where = null) {
  const h = J.health[id] || (J.health[id] = { label: T[id]?.label || id, status: 'green', worst: 'green', value: null, samples: { green: 0, amber: 0, red: 0 }, first: {} });
  h.status = status; h.value = value; h.where = where;
  if (h.samples[status] != null) h.samples[status]++;
  if (RANK[status] > RANK[h.worst]) h.worst = status;
  if ((status === 'amber' || status === 'red') && !h.first[status]) {
    h.first[status] = { year: J.cur.year, day: J.cur.day, value: round(value), where };
    J.flags.push({ year: J.cur.year, day: J.cur.day, check: id, status, value: round(value), where });
  }
}
const round = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);

/** Monthly checks. inv = invariant findings this month ({ check, msg }). */
export function monthlyChecks(state, J, c, inv) {
  const real = inv.filter((x) => x.check !== 'army-size-cap' && !['dead-owns-land', 'alive-owns-land', 'char-persistence'].includes(x.check));
  J.tally.invariants += real.length; if (real.length && J.tally.invSamples.length < 50) J.tally.invSamples.push(...real.slice(0, 50 - J.tally.invSamples.length).map((x) => `y${J.cur.year} d${state.day}: ${x.check}: ${x.msg}`));
  judge(J, 'invariants', J.tally.invariants >= T.invariants.red ? 'red' : 'green', J.tally.invariants, real[0] ? `${real[0].check}: ${real[0].msg}` : null);
  const over = inv.filter((x) => x.check === 'army-size-cap'); J.tally.armyOverCap += over.length;
  judge(J, 'armyOverCap', up(J.tally.armyOverCap, T.armyOverCap), J.tally.armyOverCap, over[0]?.msg || null);
  const land = inv.filter((x) => x.check === 'dead-owns-land' || x.check === 'alive-owns-land'); J.tally.landless += land.length;
  judge(J, 'landless', J.tally.landless >= T.landless.red ? 'red' : 'green', J.tally.landless, land[0]?.msg || null);
  const fromNothing = state.stats.counts?.char_from_nothing || 0;
  judge(J, 'charsFromNothing', fromNothing >= T.charsFromNothing.red ? 'red' : 'green', fromNothing);

  const debtors = c.alive.filter((k) => k.res.gold < 0);
  const debt = 100 * debtors.length / Math.max(1, c.alive.length);
  judge(J, 'debtShare', up(debt, T.debtShare), debt, debtors.slice(0, 3).map((k) => k.name).join(', ') || null);
  const fam = c.owned.filter((p) => (p.famine || 0) > 0);
  const famine = 100 * fam.length / Math.max(1, c.owned.length);
  judge(J, 'famineShare', up(famine, T.famineShare), famine, fam.length ? `${fam.length} provinces, e.g. ${fam.slice(0, 3).map((p) => p.name).join(', ')}` : null);

  // AI wars declared since last month without an aim (civil wars, independence and private wars are not AI declarations)
  for (const w of state.wars) {
    if (w.id != null && J.seenWars[w.id]) continue; if (w.id != null) J.seenWars[w.id] = 1;
    const L = state.kingdoms[w.attLeader];
    if (['civil_war', 'independence', 'private'].includes(w.goal) || !L || L.isPlayer) continue;
    if (!(w.aiGoal && Object.keys(w.aiGoal).length)) { J.tally.noAim++; J.tally.noAimWars.push(`${w.name || 'war'} (y${J.cur.year})`); }
  }
  judge(J, 'warWithoutAim', J.tally.noAim >= T.warWithoutAim.red ? 'red' : 'green', J.tally.noAim, J.tally.noAimWars[0] || null);

  // AI realms that have held no goal for 5+ years
  let stale = 0, n = 0; const staleNames = [];
  for (const k of c.alive) {
    if (!k.mind || k.isPlayer) continue; n++;
    if (k.mind.plan || J.lastGoal[k.id] == null) J.lastGoal[k.id] = state.day; // 1.4.6: every Reckoner realm holds a plan
    if (state.day - J.lastGoal[k.id] >= T.noGoalShare.days) { stale++; staleNames.push(k.name); }
  }
  const ng = 100 * stale / Math.max(1, n);
  judge(J, 'noGoalShare', up(ng, T.noGoalShare), ng, staleNames.slice(0, 3).join(', ') || null);

  const big = c.alive.reduce((b, k) => (!b || k.provinces.length > b.provinces.length ? k : b), null);
  const share = big ? 100 * big.provinces.length / Math.max(1, c.owned.length) : 0;
  judge(J, 'largestShare', up(share, T.largestShare), share, big?.name || null);
  const alive = c.alive.length, scale = (J.meta?.ai != null ? J.meta.ai + 1 : T.realmsAlive.ofStart) / T.realmsAlive.ofStart;
  judge(J, 'realmsAlive', alive < T.realmsAlive.redBelow * scale ? 'red' : alive < T.realmsAlive.amberBelow * scale ? 'amber' : 'green', alive);
}

/** Yearly checks, after the year's metric row is written (row = J.yearly's last entry). */
export function yearlyChecks(state, J, c, row) {
  // goods at their world price cap or floor, counted in years in a row
  const pb = row.world['economy.priceBand'] || {};
  let worstStreak = 0, worstGood = null; const atLimit = [];
  for (const [g, x] of Object.entries(pb)) {
    if (x == null) continue;
    const at = x >= T.priceAtLimit.nearCap ? 'cap' : x <= T.priceAtLimit.nearFloor ? 'floor' : null;
    const s = J.streaks[g] || (J.streaks[g] = { n: 0, at: null });
    s.n = at && at === s.at ? s.n + 1 : at ? 1 : 0; s.at = at;
    if (s.n > worstStreak) { worstStreak = s.n; worstGood = `${g} at its ${at}`; }
    if (s.n) atLimit.push(`${g} ${at} ${s.n}y`);
  }
  if (atLimit.length > 1) worstGood = atLimit.join(', '); // name every good at a limit, not only the worst
  judge(J, 'priceAtLimit', worstStreak >= T.priceAtLimit.red ? 'red' : worstStreak >= T.priceAtLimit.amber ? 'amber' : 'green', worstStreak, worstGood);

  const tm = row.realm['economy.treasuryMonths']?.med;
  if (tm != null) judge(J, 'treasuryMonths', band(tm, T.treasuryMonths.green, T.treasuryMonths.amber), tm);
  const cs = row.realm['economy.corruptionShare']?.med;
  if (cs != null) judge(J, 'corruptionShare', cs >= T.corruptionShare.red ? 'red' : cs >= T.corruptionShare.amber ? 'amber' : 'green', cs);
  const cb = row.world['economy.coinBooksError'];
  if (cb != null) judge(J, 'coinBooks', Math.abs(cb) >= T.coinBooks.red ? 'red' : Math.abs(cb) >= T.coinBooks.amber ? 'amber' : 'green', cb);
  const fm = row.realm['economy.foodMonths']?.med;
  if (fm != null) judge(J, 'foodMonths', fm < T.foodMonths.redBelow ? 'red' : fm >= T.foodMonths.green[0] && fm <= T.foodMonths.green[1] ? 'green' : 'amber', fm);

  // population growth, 5-year average
  const pops = J.yearly.map((r) => r.world['population.worldPop']);
  if (pops.length >= 6) {
    const a = pops[pops.length - 6], b = pops[pops.length - 1];
    const g = a > 0 ? 100 * (Math.pow(b / a, 1 / 5) - 1) : 0;
    judge(J, 'popGrowth', band(g, T.popGrowth.green, T.popGrowth.amber), g);
  }
  const go = row.world['ai.goalOutcomes'];
  if (go && go.done + go.failed >= T.goalCompletion.minResolved) { // 1.4.6: war aims met (plans given up are not wars)
    const pc = row.world['ai.goalCompletion'];
    judge(J, 'goalCompletion', pc >= T.goalCompletion.green[0] && pc <= T.goalCompletion.green[1] ? 'green' : pc >= T.goalCompletion.amberFrom ? 'amber' : 'red', pc);
  }
  // 1.4.6: no AI war may be declared while its Home Front guard is breached
  if (row.world['ai.guardBreachDeclared'] != null) judge(J, 'warGuard', row.world['ai.guardBreachDeclared'] >= T.warGuard.red ? 'red' : 'green', row.world['ai.guardBreachDeclared']);
  // quiet world: flag only, never red
  J.quiet = row.world['war.activeWars'] > 0 ? 0 : (J.quiet || 0) + 1;
  judge(J, 'quietYears', J.quiet >= T.quietYears.amber ? 'amber' : 'green', J.quiet);
  if (row.world['research.gunpowderRealms'] > 0 && J.firstGunpowder == null) {
    J.firstGunpowder = row.year;
    const who = c.alive.find((k) => (k.techs?.gunpowder || 0) > 0);
    judge(J, 'firstGunpowder', row.year >= T.firstGunpowder.greenFrom ? 'green' : row.year >= T.firstGunpowder.amberFrom ? 'amber' : 'red', row.year, who?.name || null);
  }
  const slow = row.world['engine.slowestDay'];
  judge(J, 'slowestDay', up(slow, T.slowestDay), slow, `day ${J.cur.slowDay}`);
}

/** End-of-run checks: whole-run speed and save/load determinism. */
export function endChecks(J, { avgMsPerDay, deterministic, detDiffs }) {
  judge(J, 'msPerDay', up(avgMsPerDay, T.msPerDay), avgMsPerDay);
  judge(J, 'determinism', deterministic ? 'green' : 'red', deterministic ? 'yes' : 'no', deterministic ? null : (detDiffs || []).slice(0, 3).join('; '));
  if (J.firstGunpowder == null) judge(J, 'firstGunpowder', 'green', 'none', null);
}
export const STATUS_RANK = RANK;
