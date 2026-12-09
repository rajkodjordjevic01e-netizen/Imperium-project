// 1.4.7 peace table: what each clause does when the treaty is signed (makePeace in wars.js).
import { PEACE_CLAUSES } from '../data/diplo.js';
import { DAYS_PER_YEAR } from '../core/util.js';
import { Rng } from '../core/rng.js';
import { chronicle } from '../events/history.js';
import { crownTransfer } from '../economy/coin.js';
import { legitimacyEvent } from '../nobles/houses.js';
import { remember, rel } from './relations.js';
import { addTreaty, removeTreaty, findTreaty, leaveFederation } from './treaties.js';
import { transferProvince } from './wars.js';
import { releaseRuler } from './peacetable.js';
import { newKingdom } from '../territory/rebellion.js';

/** Alliances a peace forbade: { a, b, until }. */
export const allianceBanned = (state, a, b) => (state.allianceBans || []).some((x) => x.until > state.day && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));

export function applyClauses(state, w, clauses, ctx) {
  const { winners, losers, wl, ll, WL, LL } = ctx;
  for (const c of clauses) {
    switch (c.type) {
      case 'cede': {
        const p = state.provinces[c.province]; if (!p || !losers.includes(p.owner)) break;
        const from = p.owner;
        transferProvince(state, p, winners.includes(p.controller) ? p.controller : wl, 'treaty');
        remember(state, from, p.owner, 'took_land');
        break;
      }
      case 'gold': { const g = Math.max(0, Math.min(LL.res.gold, c.gold || 0)); if (g > 0) crownTransfer(state, LL, WL, g); break; }
      case 'reparations': addTreaty(state, 'tribute', ll, wl, { gold: c.gold || 100, years: c.years === 10 ? 10 : 5 }); break;
      case 'vassalize':
        addTreaty(state, 'vassal', wl, ll, { rate: 0.15, since: state.day });
        for (const t of state.treaties.filter((x) => x.type === 'alliance' && (x.a === ll || x.b === ll))) removeTreaty(state, t);
        LL.overlord = wl;
        break;
      case 'independence': {
        const t = state.treaties.find((x) => x.type === 'vassal' && ((x.a === ll && x.b === wl) || (x.a === wl && x.b === ll)));
        if (t) { removeTreaty(state, t); state.kingdoms[t.b].overlord = null; remember(state, t.a, t.b, 'independence'); }
        break;
      }
      case 'break_alliance': {
        const t = findTreaty(state, 'alliance', ll, c.with); if (!t) break;
        removeTreaty(state, t);
        (state.allianceBans || (state.allianceBans = [])).push({ a: ll, b: c.with, until: state.day + PEACE_CLAUSES.break_alliance.banYears * DAYS_PER_YEAR });
        chronicle(state, 'treaty', `By the peace, ${LL.name} broke its alliance with ${state.kingdoms[c.with]?.name} (no alliance for ${PEACE_CLAUSES.break_alliance.banYears} years).`, [ll, c.with, wl], 2);
        break;
      }
      case 'leave_federation': leaveFederation(state, ll, 'by the terms of a peace'); break;
      case 'leave_coalition': {
        for (const co of state.coalitions) if (co.target === c.target) co.members = co.members.filter((m) => m !== ll);
        chronicle(state, 'coalition', `By the peace, ${LL.name} left the coalition against ${state.kingdoms[c.target]?.name}.`, [ll, c.target], 1);
        break;
      }
      case 'release_vassal': {
        const t = state.treaties.find((x) => x.type === 'vassal' && x.a === ll && x.b === c.vassal); if (!t) break;
        removeTreaty(state, t); const V = state.kingdoms[c.vassal]; if (V) V.overlord = null;
        chronicle(state, 'treaty', `By the peace, ${LL.name} freed its vassal ${V?.name}.`, [ll, c.vassal, wl], 2);
        break;
      }
      case 'release_province': {
        const p = state.provinces[c.province]; if (!p || !losers.includes(p.owner) || state.kingdoms[p.owner]?.capital === p.id) break;
        const ruler = releaseRuler(state, p); if (!ruler) break;
        const from = p.owner, h = state.houses?.[p.baron];
        const K = newKingdom(state, new Rng(`${state.seed}:release:${state.day}:${p.id}`) /* i18n-ignore */, { culture: p.culture || state.kingdoms[from].culture, religion: p.religion || state.kingdoms[from].religion, provinces: [p.id], ruler, leaderFrom: from });
        if (h) { h.gone = true; for (const q of state.provinces) if (q.baron === h.id) q.baron = null; } // the house is now the royal line of the new realm
        rel(state, K.id, wl).trust = (rel(state, K.id, wl).trust || 0) + 30;
        chronicle(state, 'peace', `By the peace, ${p.name} was released from ${state.kingdoms[from].name} as ${K.name}, under ${ruler.name}.`, [K.id, from, wl], 3);
        break;
      }
      case 'humiliate': {
        const H = PEACE_CLAUSES.humiliate;
        WL.prestige = (WL.prestige || 0) + H.prestige; LL.prestige = (LL.prestige || 0) - H.prestige;
        legitimacyEvent(state, LL, H.legitimacy, 'humiliated in a peace treaty');
        chronicle(state, 'peace', `${LL.name} was publicly humiliated by ${WL.name}.`, [ll, wl], 2);
        break;
      }
      case 'prisoners': {
        for (const h of state.hostages || []) if (winners.includes(h.from) && losers.includes(h.by)) { const ch = state.chars[h.char]; if (ch) ch.captive = null; h.done = true; }
        if (state.hostages) state.hostages = state.hostages.filter((h) => !h.done);
        for (const r of state.prisonerReturns || []) if (winners.includes(r.k)) r.day = state.day;
        break;
      }
      case 'claims':
        if (state.claims) state.claims = state.claims.filter((x) => !(losers.includes(x.holder) && winners.includes(x.target)));
        break;
      default: break;
    }
  }
}
