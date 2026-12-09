// 1.4.7 peace table: the Reckoner's crown price of each clause, for the realm k (positive = good for k).
// Used by the winner to fill its basket (best crowns per war-score point) and by the judge to weigh the whole treaty.
import { VASSAL_TYPES, PEACE_CLAUSES } from '../data/diplo.js';
import { landWorth, income } from './model.js';
import { militaryPower } from '../diplomacy/actions.js';
import { federationOf, vassalsOf } from '../diplomacy/treaties.js';

const powerRatio = (state, a, b) => Math.min(3, Math.max(1, militaryPower(state, a)) / Math.max(1, militaryPower(state, b)));

/** Worth to k of a clause, where `kWins` says whether k is on the winning side. */
export function clauseWorth(state, k, L, w, clause, kWins) {
  const sign = kWins ? 1 : -1;
  switch (clause.type) {
    case 'cede': return sign * landWorth(state, k, L, [clause.province]);
    case 'gold': return sign * (clause.gold || 0);
    case 'reparations': { // an annuity at the realm's own discount, with a risk that payments stop (default, the payer's fall)
      const n = clause.years === 10 ? 120 : 60, r = Math.max(0.001, L.r || 0.015);
      return sign * (clause.gold || 0) * (1 - Math.pow(1 + r, -n)) / r * (kWins ? 0.7 : 1);
    }
    case 'vassalize': return kWins ? L.inc * 6 : -(L.inc * VASSAL_TYPES.feudal.rate * L.A + L.inc * 6);
    case 'independence': return sign * L.inc * 8;
    case 'break_alliance': {
      // the loser loses the defence that ally gave; the winner is rid of a foe's friend
      const loser = kWins ? (w.att.includes(k.id) ? w.defLeader : w.attLeader) : k.id;
      return sign * L.inc * 2 * powerRatio(state, clause.with, loser);
    }
    case 'leave_federation': {
      const loser = kWins ? (w.att.includes(k.id) ? w.defLeader : w.attLeader) : k.id;
      const f = federationOf(state, loser); if (!f) return 0;
      const dep = f.vault?.deposits || {}; const tot = Object.values(dep).reduce((a, b) => a + b, 0) || 1;
      const share = (f.vault?.gold || 0) * (dep[loser] || 0) / tot;
      return sign * (L.inc * 3 + (kWins ? 0 : share * 0.5));
    }
    case 'leave_coalition': return sign * L.inc * (kWins && clause.target === k.id ? 4 : 1.5);
    case 'release_vassal': {
      const V = state.kingdoms[clause.vassal]; const vinc = V ? income(V) : 0;
      return sign * vinc * VASSAL_TYPES.feudal.rate * L.A * 0.5 + (kWins ? L.inc : 0);
    }
    case 'release_province': return kWins ? landWorth(state, k, L, [clause.province]) * 0.3 : -landWorth(state, k, L, [clause.province]);
    case 'humiliate': return sign * (PEACE_CLAUSES.humiliate.prestige * (L.prestige || 0) + (kWins ? 0 : Math.abs(PEACE_CLAUSES.humiliate.legitimacy) * L.legit));
    case 'prisoners': {
      const mine = kWins ? (state.hostages || []).filter((h) => h.from === k.id).length : (state.hostages || []).filter((h) => h.by === k.id).length;
      return sign * mine * L.inc * 0.5;
    }
    case 'claims': {
      const n = kWins ? (state.claims || []).filter((c) => c.target === k.id).length : (state.claims || []).filter((c) => c.holder === k.id).length;
      return sign * n * L.inc;
    }
    default: return 0;
  }
}
export const vassalCount = (state, kid) => vassalsOf(state, kid).length;
