namespace Imperium.Sim;

/// <summary>territory/governors.js: appointing governors; managers and AI picks.</summary>
public static partial class Governors
{
    public static Res appointGovernor(World state, Kingdom k, Province p, Character c)
    {
        if (c == null || !c.alive || c.kingdomId != k.id) return Res.No("Invalid character.");
        if (!Chars.isAdult(state, c)) return Res.No("Governors must be adults.");
        if (c.post != null && c.post.type != "governor") return Res.No($"{c.name} already holds a post.");
        if (p.owner != k.id) return Res.No("Not your province.");
        if (houseRuled(state, k, p) && c.house != p.baron) return Res.No("The baron house names the governor of this province; the crown appoints governors only in the capital and crown lands.");
        if (!Chars.canHold(state, c, "governor", k.culture, Chars.availableForPost(state, k).Any(x => x.gender != "f"))) return Res.No($"By law, women of {k.name} may not govern provinces.");
        if (c.post?.type == "governor") { var old = c.post.pid != null ? state.provinces[c.post.pid.Value] : null; if (old != null) old.governor = null; }
        if (p.governor != null && state.chars[p.governor.Value] != null) state.chars[p.governor.Value].post = null;
        p.governor = c.id; c.post = new Post { type = "governor", pid = p.id };
        return Res.Ok();
    }
    /// <summary>2.2 baron + governor merge (audit, Rajko 2026-12-09): a province run by a baron house is governed by a member
    /// of that house (its best administrator); the crown appoints governors only in the capital and crown lands.</summary>
    public static bool houseRuled(World state, Kingdom k, Province p) => state.genVersion >= 4 && Autonomy.isAutonomous(k, p) && !string.IsNullOrEmpty(p.baron) && state.houses?[p.baron] != null;
    public static void houseGovernorsMonthly(World state)
    {
        if (state.genVersion < 4) return;
        foreach (var k in state.kingdoms)
        {
            if (!k.alive || k.id < 0) continue;
            List<Character> free = null;
            foreach (var pid in k.provinces)
            {
                var p = state.provinces[pid]; if (!houseRuled(state, k, p)) continue;
                var cur = p.governor != null ? state.chars[p.governor.Value] : null;
                if (cur != null && cur.alive && cur.house == p.baron && cur.kingdomId == k.id) continue;
                if (cur != null && cur.post?.type == "governor") cur.post = null;
                p.governor = null;
                free ??= Chars.availableForPost(state, k, "governor").Where(c => c.id != k.rulerId).ToList();
                var pick = free.Where(c => c.house == p.baron && Chars.canHold(state, c, "governor", k.culture, true)).OrderByDescending(c => c.skills["admin"]).ThenBy(c => c.id).FirstOrDefault();
                if (pick == null) continue;
                if (pick.post?.type == "governor" && pick.post.pid is int op && op != p.id) state.provinces[op].governor = null;
                p.governor = pick.id; pick.post = new Post { type = "governor", pid = p.id }; free.Remove(pick);
            }
            // the AI now names governors in its capital and crown lands too (governorsAI was orphaned since 1.4.6)
            if (!k.isPlayer || k.autoManage) crownGovernorsAI(state, k);
        }
    }
    static void crownGovernorsAI(World state, Kingdom k)
    {
        var provs = k.provinces.Select(pid => state.provinces[pid]).Where(p => !Autonomy.isAutonomous(k, p) && p.controller == k.id && (p.governor == null || state.chars[p.governor.Value]?.alive != true)).OrderByDescending(p => p.pop).ToList();
        if (provs.Count == 0) return;
        var free = Chars.availableForPost(state, k, "governor").Where(c => c.id != k.rulerId && c.loyalty > 30 && c.post == null).OrderByDescending(c => c.skills["admin"]).ThenBy(c => c.id).ToList();
        foreach (var p in provs) { if (free.Count == 0) break; var c = free[0]; free.RemoveAt(0); if (appointGovernor(state, k, p, c).ok) Usage.aiUse(state, k, "governor"); }
    }
    public static void appointManagedGovernors(World state, Kingdom k)
    {
        var free = Chars.availableForPost(state, k, "governor").Where(c => c.id != k.rulerId && c.loyalty > 30).ToList();
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid]; if (!Autonomy.isAutonomous(k, p) || houseRuled(state, k, p) || p.controller != k.id || (p.governor != null && state.chars[p.governor.Value]?.alive == true)) continue;
            var c = free.Where(x => !string.IsNullOrEmpty(p.baron) && x.house == p.baron).OrderByDescending(x => x.skills["admin"]).FirstOrDefault()
                ?? free.Where(x => string.IsNullOrEmpty(x.house) || string.IsNullOrEmpty(p.baron)).OrderByDescending(x => x.skills["admin"]).FirstOrDefault();
            if (c == null) break;
            if (appointGovernor(state, k, p, c).ok) free = free.Where(x => x.id != c.id).ToList();
        }
    }
    public static void stewardMonthly(World state, Kingdom k)
    {
        if (!k.alive || aiControlled(k)) return;
        appointManagedGovernors(state, k);
    }
    public static void governorsAI(World state, Kingdom k)
    {
        var free = Chars.availableForPost(state, k, "governor").Where(c => c.id != k.rulerId && c.loyalty > 30).OrderByDescending(c => c.skills["admin"]).ToList();
        var provs = k.provinces.Select(pid => state.provinces[pid]).Where(p => p.governor == null && p.controller == k.id).OrderByDescending(p => p.pop).ToList();
        foreach (var p in provs) { if (free.Count == 0) break; var c = free[0]; free.RemoveAt(0); appointGovernor(state, k, p, c); }
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid];
            var g = p.governor != null ? state.chars[p.governor.Value] : null;
            if (g != null && g.loyalty < 15) { g.post = null; p.governor = null; History.activity(state, k.id, $"Dismissed {g.name} as governor of {p.name}.", "Disloyal."); }
        }
    }
}
