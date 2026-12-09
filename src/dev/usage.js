// 1.4.2 telemetry: how often AI realms use each mechanic, overall and by personality. The sim report prints this as the
// "AI usage" table so mechanics the AI never touches show up as 0. Only AI-controlled realms are counted.
import { aiControlled } from '../core/util.js';

export function aiUse(state, k, key, n = 1) {
  if (!k || !aiControlled(k)) return;
  const st = state.stats || (state.stats = { yearly: [] });
  const u = st.aiUse || (st.aiUse = {});
  const r = u[key] || (u[key] = { n: 0, by: {} });
  r.n += n; r.by[k.personality] = (r.by[k.personality] || 0) + n;
}
/** Every mechanic the report should list, even at 0 (grouped). */
export const AI_USAGE_KEYS = {
  war: ['war_plan', 'war_plan_claim_stage', 'war_plan_cancelled', 'war_declared', 'war_declared_with_cb', 'war_declared_no_cb', 'holy_war', 'federation_war', 'peace_made'],
  intrigue: ['scout', 'fabricate_claim', 'false_intel', 'bribe_baron', 'stir_feud', 'steal_vault', 'sabotage_roads', 'expose_fabrication', 'poison_wells', 'incite', 'sabotage', 'steal_tech', 'assassinate', 'agents_assigned'],
  diplomacy: ['proposal', 'gp_action', 'coronation', 'rank_coronation', 'crown_take', 'guarantee', 'coalition_join', 'vassal_tribute_set', 'vassal_ward', 'vassal_annex_start', 'vassal_release', 'tribe_action', 'rival_named', 'rival_changed'],
  realm: ['house_demand_answered', 'title_granted', 'title_revoked', 'succession_law', 'kings_peace', 'feud_marriage', 'private_war_forbid', 'private_war_arbitrate', 'private_war_back', 'private_war_allow', 'festival', 'culture_accepted', 'government_change', 'hurry_build'],
  army: ['army_split', 'army_merge', 'army_disband', 'recruit'],
};
