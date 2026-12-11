namespace Imperium.Sim;

/// <summary>diplomacy/casusbelli.js (1.4): reasons for war, their costs, claims and border incidents.</summary>
public static class CasusBelli
{
    static List<int> holySiteOwnerFaith(World state, string faith) => (state.holySites ?? new List<HolySites>()).Where(h => h.faith == faith).Select(h => h.pid).ToList();
    public static Claim addClaim(World state, int holder, int target, string type, List<int> provinces = null, string why = null, bool permanent = false, bool fabricated = false)
    {
        state.claims ??= new List<Claim>();
        var c = new Claim { id = state.nextId++, holder = holder, target = target, type = type, provinces = provinces ?? new List<int>(), why = why ?? "", day = state.day, until = permanent ? double.PositiveInfinity : state.day + CB_RULES.expiryDays, fabricated = fabricated };
        state.claims.Add(c);
        return c;
    }
    public static List<Claim> claimsOf(World state, int holder, int target) => (state.claims ?? new List<Claim>()).Where(c => c.holder == holder && c.target == target && c.until > state.day).ToList();
    public static void addIncident(World state, int? victim, int? culprit)
    {
        if (victim == null || culprit == null || victim < 0 || culprit < 0 || victim == culprit) return;
        var key = victim + ":" + culprit; state.incidents ??= new OMap<List<double>>();
        var list = state.incidents[key] = (state.incidents[key] ?? new List<double>()).Where(d => state.day - d < CB_RULES.borderWindow).ToList();
        list.Add(state.day);
    }
    static int incidents(World state, int a, int b) => (state.incidents?[a + ":" + b] ?? new List<double>()).Count(d => state.day - d < CB_RULES.borderWindow);
    static string names(World state, IEnumerable<int> ps) => string.Join(", ", ps.Select(p => state.provinces[p].name).Take(3));

    public static List<WarsCb> casusBelli(World state, int a, int b)
    {
        var A = state.K(a); var B = state.K(b); var o = new List<WarsCb>();
        if (A == null || !A.alive || B == null || !B.alive || a == b) return o;
        var claimed = new List<int>();
        foreach (var c in claimsOf(state, a, b)) if (c.type == "claim") foreach (var pid in c.provinces) if (state.provinces[pid].owner == b && !claimed.Contains(pid)) claimed.Add(pid);
        foreach (var pid in B.provinces) if (state.provinces[pid].coreOf?.Contains(a) == true && !claimed.Contains(pid)) claimed.Add(pid);
        if (claimed.Count > 0) o.Add(new WarsCb { type = "claim", provinces = claimed, why = "Claims on " + names(state, claimed) });
        var lost = B.provinces.Where(pid => { var l = state.provinces[pid].lostBy; return l != null && l.Has("kid") && l["kid"] == a && state.day - l["day"] < CB_RULES.reconquestDays; }).ToList();
        if (lost.Count > 0) o.Add(new WarsCb { type = "reconquest", provinces = lost, why = "They took " + names(state, lost) });
        if (A.religion != B.religion) { var sites = holySiteOwnerFaith(state, A.religion).Where(pid => state.provinces[pid].owner == b).ToList(); if (sites.Count > 0) o.Add(new WarsCb { type = "holy", provinces = sites, why = "They hold our holy site" }); }
        if (incidents(state, a, b) >= CB_RULES.borderIncidents) { var border = B.provinces.Where(pid => state.provinces[pid].neighbors.Any(n => state.provinces[n.id].owner == a)).ToList(); if (border.Count > 0) o.Add(new WarsCb { type = "border", provinces = border.Take(1).ToList(), why = $"{incidents(state, a, b)} incidents in 2 years" }); }
        var ret = claimsOf(state, a, b).Where(c => c.type == "retribution").ToList(); if (ret.Count > 0) o.Add(new WarsCb { type = "retribution", provinces = new List<int>(), why = ret[^1].why });
        var kin = B.provinces.Where(pid => { var p = state.provinces[pid]; return (p.religion == A.religion && B.religion != A.religion) || (p.culture == A.culture && B.culture != A.culture); }).ToList();
        if (kin.Count > 0) o.Add(new WarsCb { type = "liberation", provinces = kin, why = "They rule our people" });
        var co = Treaties.coalitionAgainst(state, b); if (co != null && co.members.Contains(a)) o.Add(new WarsCb { type = "coalition", provinces = new List<int>(), why = "Coalition member" });
        if (HomeWaters.disputedBetween(state, a, b) is { Count: > 0 } dz) o.Add(new WarsCb { type = HomeWaters.CB_TYPE, provinces = new List<int>(), why = $"{dz.Count} disputed sea tile{(dz.Count > 1 ? "s" : "")}" }); // 2.0.5
        if (FedRules.inRivalFeds(state, a, b)) o.Add(new WarsCb { type = "fed_rivalry", provinces = new List<int>(), why = "Our federations are rivals" });
        if (Standing.powerScore(state, b) < Standing.powerScore(state, a) * CB_RULES.subjugationRatio) o.Add(new WarsCb { type = "subjugation", provinces = new List<int>(), why = "Far weaker than us" });
        o.Add(new WarsCb { type = "none", provinces = new List<int>(), why = "No just cause" });
        return o;
    }
    static readonly string[] PREF_SUB = { "subjugation", "coalition", "claim", "reconquest", "retribution", "border", "liberation", "holy" };
    static readonly string[] PREF_COA = { "coalition" };
    static readonly string[] PREF_HUM = { "retribution", "coalition", "border", HomeWaters.CB_TYPE, "claim", "reconquest", "holy", "liberation", "subjugation" };
    static readonly string[] PREF_DEF = { "claim", "reconquest", "coalition", "holy", "border", "liberation", "retribution", "fed_rivalry", HomeWaters.CB_TYPE, "subjugation" };
    public static WarsCb bestCasusBelli(World state, int a, int b, string goal = "conquest")
    {
        var list = casusBelli(state, a, b);
        var pref = goal == "subjugation" ? PREF_SUB : goal == "coalition" ? PREF_COA : goal == "humiliation" ? PREF_HUM : PREF_DEF;
        foreach (var t in pref) { var c = list.FirstOrDefault(x => x.type == t); if (c != null) return c; }
        return list.Count > 0 ? list[^1] : null;
    }
    public static void applyDeclarationCosts(World state, War w, int a, int b, WarsCb cb)
    {
        var A = state.kingdoms[a]; var d = CB[cb.type] ?? CB["none"];
        Standing.addThreat(state, A, d.threat, $"declared war ({d.name})");
        if (d.honor != 0) Standing.addHonor(state, A, d.honor, $"declared war ({d.name})");
        if (d.rel != 0) foreach (var k in state.kingdoms) if (k.alive && k.id != a && k.id != b) { if (d.rel > 0) Relations.adjust(state, k.id, a, trust: d.rel * 0.5); else Relations.adjust(state, k.id, a, hostility: -d.rel * 0.5); }
        if (cb.type == "none")
        {
            A.legitimacy = Math.Max(0, A.legitimacy + CB_RULES.noneLegitimacy);
            History.chronicle(state, "war", $"{A.name} went to war without a just cause.", new[] { a, b }, 2);
        }
        w.cb = new WarsCb { type = cb.type, provinces = cb.provinces ?? new List<int>(), why = cb.why ?? "" };
    }
    public static void applyPeaceStanding(World state, War w, PeaceTerms terms, string winnerSide)
    {
        var cb = w.cb; if (cb == null) return;
        var wl = state.kingdoms[winnerSide == "att" ? w.attLeader : w.defLeader];
        if (winnerSide != "att") return;
        var cl = PeaceTable.clausesOf(terms); var ceded = cl.Where(c => c.type == "cede").Select(c => c.province).ToList();
        if (ceded.Count > 0)
        {
            int extra = cb.type == "none" || cb.type == "coalition" ? (cb.type == "none" ? ceded.Count : 0) : ceded.Count(pid => !(pid is int x && (cb.provinces ?? new List<int>()).Contains(x)));
            if (extra != 0) Standing.addThreat(state, wl, extra * 2, "took land beyond the casus belli");
        }
        if (cb.type == "retribution" || cb.type == "liberation") Standing.addHonor(state, wl, 5);
        if (state.claims != null) state.claims = state.claims.Where(c => !(c.holder == w.attLeader && c.target == w.defLeader && (c.type == "claim" || c.type == "retribution") && cl.Count > 0)).ToList();
    }
    public static void claimsMonthly(World state) { using var __prof = Imperium.Core.Prof.S("claimsMonthly"); if (state.claims != null) state.claims = state.claims.Where(c => c.until > state.day && state.K(c.holder)?.alive == true && state.K(c.target)?.alive == true).ToList(); }
}
