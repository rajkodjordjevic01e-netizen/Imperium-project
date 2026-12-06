// Rankings and victory conditions. Victories are recorded but the campaign continues afterwards.
import { militaryPower } from '../diplomacy/actions.js';
import { vassalsOf, federationOf, alliesOf } from '../diplomacy/treaties.js';
import { chronicle, notify } from '../events/history.js';
import { DAYS_PER_YEAR } from '../core/util.js';

export function rankings(state) {
  const alive = state.kingdoms.filter((k) => k.alive);
  const rows = alive.map((k) => ({
    id: k.id, name: k.name, power: Math.round(militaryPower(state, k.id)), income: Math.round(k.stats.prod?.gold || 0), pop: Math.round(k.stats.pop || 0),
    provinces: k.provinces.length, tech: Object.values(k.techs).reduce((a, b) => a + b, 0), prestige: Math.round(k.prestige), vassals: vassalsOf(state, k.id).length,
  }));
  const score = (r) => r.power / 400 + r.income * 2 + r.pop / 2000 + r.provinces * 10 + r.tech * 3 + r.prestige + r.vassals * 15;
  for (const r of rows) r.score = Math.round(score(r));
  return rows.sort((a, b) => b.score - a.score);
}
export const VICTORIES = {
  military: { name: 'Military Supremacy', desc: 'Hold at least 30% of the world\'s military power and be the strongest realm.' },
  economic: { name: 'Economic Dominance', desc: 'Earn at least 22% of the world\'s gold income and hold 20,000 gold.' },
  diplomatic: { name: 'Diplomatic Hegemony', desc: 'Lead a bloc (federation members, allies, vassals) of at least 8 realms.' },
  territorial: { name: 'Territorial Empire', desc: 'Own at least 33% of all provinces held by any realm.' },
  dynastic: { name: 'Enduring Dynasty', desc: 'Keep your dynasty on the throne for 60 years and seat its members on 3 other thrones.' },
};
export function victoryProgress(state, kid) {
  const k = state.kingdoms[kid]; if (!k?.alive) return {};
  const alive = state.kingdoms.filter((x) => x.alive);
  const totalPow = alive.reduce((s, x) => s + militaryPower(state, x.id), 0);
  const myPow = militaryPower(state, kid);
  const strongest = Math.max(...alive.map((x) => militaryPower(state, x.id)));
  const totalInc = alive.reduce((s, x) => s + Math.max(0, x.stats.prod?.gold || 0), 0);
  const owned = state.provinces.filter((p) => p.owner !== null).length;
  const f = federationOf(state, kid);
  const bloc = new Set([...alliesOf(state, kid), ...vassalsOf(state, kid), ...(f && f.leader === kid ? f.members : [])]); bloc.delete(kid);
  const dynYears = (state.day - (k.dynastySince ?? 0)) / DAYS_PER_YEAR;
  const otherThrones = alive.filter((x) => x.id !== kid && x.dynasty === k.dynasty).length;
  return {
    military: { value: myPow / Math.max(1, totalPow), target: 0.3, ok: myPow / totalPow >= 0.3 && myPow >= strongest },
    economic: { value: (k.stats.prod?.gold || 0) / Math.max(1, totalInc), target: 0.22, ok: (k.stats.prod?.gold || 0) / Math.max(1, totalInc) >= 0.22 && k.res.gold >= 20000 },
    diplomatic: { value: bloc.size, target: 8, ok: bloc.size >= 8 },
    territorial: { value: k.provinces.length / Math.max(1, owned), target: 0.33, ok: k.provinces.length / owned >= 0.33 },
    dynastic: { value: Math.min(dynYears / 60, 1) * 0.5 + Math.min(otherThrones / 3, 1) * 0.5, target: 1, ok: dynYears >= 60 && otherThrones >= 3, years: dynYears, thrones: otherThrones },
  };
}
export function checkVictory(state) {
  const pid = state.playerId; if (pid == null) return;
  const k = state.kingdoms[pid];
  if (k.dynastyName !== k.dynasty) { k.dynastyName = k.dynasty; k.dynastySince = state.day; }
  if (!k.alive) { if (!state.victory.defeated) { state.victory.defeated = state.day; notify(state, 'Your realm has fallen. You may continue observing the world.', 'major'); } return; }
  const prog = victoryProgress(state, pid);
  for (const v in VICTORIES) {
    if (!state.settings.victory[v] || state.victory.achieved.some((a) => a.type === v)) continue;
    if (prog[v]?.ok) {
      state.victory.achieved.push({ type: v, day: state.day });
      chronicle(state, 'victory', `${k.name} achieved ${VICTORIES[v].name}!`, [pid], 3);
      notify(state, `Victory: ${VICTORIES[v].name}! The campaign continues.`, 'major', 'victory');
      state.pending.push({ id: state.nextId++, type: 'victory', victory: v, day: state.day });
    }
  }
}
