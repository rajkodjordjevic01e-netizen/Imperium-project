namespace Imperium.Sim;

/// <summary>culture/ranks.js: realm ranks, coronations, falls.</summary>
public static partial class Ranks
{
    static RANK_RULES_T RR => RANK_RULES;
    public static double rankOf(Kingdom k) => k.rank ?? Cultures.rankBySize(k.culture, k.provinces?.Count ?? 0);
    public static string rulerTitleOf(World state, Kingdom k) => Cultures.cultureTitle(k.culture, rankOf(k));
    public static string rankedName(Kingdom k, double? rank = null) => $"{Cultures.rankRealm(k.culture, rank ?? rankOf(k))} of {k.@short}";
    public static void initRank(World state, Kingdom k)
    {
        k.rank = Cultures.rankBySize(k.culture, k.provinces?.Count ?? 0);
        k.rankDynasty = k.dynasty; k.crownDue = null; k.rankLowSince = null;
        if (!k.nameFixed && !string.IsNullOrEmpty(k.@short)) k.name = rankedName(k);
    }
    static double monthlyGold(Kingdom k) => Math.Max(0, (k.stats?.prod?.Get("gold", 0) ?? 0) * 30);
    public static double crownGold(Kingdom k, int target) => target <= 0 ? 0 : Math.Max(RR.crownGoldMin, Round(monthlyGold(k) * RR.crownGoldMonths[target]));
    public sealed class Pending { public string kind; public int target; }
    public static Pending pendingCrown(World state, Kingdom k)
    {
        var R = Cultures.ranksOf(k.culture); int r = (int)rankOf(k);
        if (k.crownDue != null && r > 0) return new Pending { kind = "confirm", target = r };
        if (r + 1 < R.Count && (k.provinces?.Count ?? 0) >= R[r + 1].min) return new Pending { kind = "rise", target = r + 1 };
        return null;
    }
    public sealed class CrownRes : Res { public string kind; public int target; public double prestige, gold; }
    public static CrownRes canCrown(World state, Kingdom k)
    {
        var pc = pendingCrown(state, k); if (pc == null) return new CrownRes { ok = false, reason = "No new rank is within reach." };
        double prestige = RR.crownPrestige[pc.target], gold = crownGold(k, pc.target);
        CrownRes B(bool ok, string reason = null) => new CrownRes { ok = ok, reason = reason, kind = pc.kind, target = pc.target, prestige = prestige, gold = gold };
        if (pc.kind == "rise")
        {
            if (k.stability < RR.stability) return B(false, $"Needs stability {Str(RR.stability)} (now {Str(Round(k.stability))}).");
            if ((k.legitimacy) < RR.legitimacy) return B(false, $"Needs legitimacy {Str(RR.legitimacy)} (now {Str(Round(k.legitimacy))}).");
        }
        if (k.prestige < prestige) return B(false, $"Needs {Str(prestige)} prestige.");
        if (k.res["gold"] < gold) return B(false, $"Needs {Str(gold)} gold.");
        return B(true);
    }
    static void setRank(World state, Kingdom k, int rank, string text, double imp)
    {
        k.rank = rank;
        if (!k.nameFixed && !string.IsNullOrEmpty(k.@short)) k.name = rankedName(k, rank);
        History.chronicle(state, "title", text, new[] { k.id }, imp);
    }
    public static Res crown(World state, Kingdom k)
    {
        var c = canCrown(state, k); if (!c.ok) return c;
        k.prestige = k.prestige - c.prestige; k.res["gold"] -= c.gold;
        k.legitimacy = Math.Min(100, k.legitimacy + RR.coronationLegit); k.lastCoronation = state.day;
        var ruler = state.chars?[k.rulerId]?.name ?? "The ruler"; var oldName = k.name;
        if (c.kind == "rise") setRank(state, k, c.target, $"{ruler} was crowned {Cultures.cultureTitle(k.culture, c.target)}; {oldName} is now the {Cultures.rankRealm(k.culture, c.target)} of {k.@short}.", 1);
        else
        {
            k.crownDue = null; k.rankDynasty = k.dynasty;
            History.chronicle(state, "title", $"{ruler} of the new line was crowned {Cultures.cultureTitle(k.culture, rankOf(k))} of {k.@short}.", new[] { k.id }, 2);
        }
        return Res.Ok($"Crowned {Cultures.cultureTitle(k.culture, rankOf(k))}: +{Str(RR.coronationLegit)} legitimacy.");
    }
    static void fall(World state, Kingdom k, string why)
    {
        int r = (int)rankOf(k); if (r <= 0) return;
        k.legitimacy = Math.Max(0, k.legitimacy - RR.fallLegit);
        k.rankLowSince = null; k.crownDue = null; k.rankDynasty = k.dynasty;
        setRank(state, k, r - 1, $"{k.name} fell to the rank of {Cultures.rankRealm(k.culture, r - 1)} ({why}); its ruler is now {Cultures.cultureTitle(k.culture, r - 1)}.", 1);
    }
    public static void ranksMonthly(World state)
    { using var __prof = Imperium.Core.Prof.S("ranksMonthly");
        foreach (var k in state.kingdoms)
        {
            if (!k.alive || k.provinces == null || k.provinces.Count == 0) continue;
            if (k.rank == null) initRank(state, k);
            var R = Cultures.ranksOf(k.culture); int r = (int)rankOf(k);
            if (k.capitalLost) { k.capitalLost = false; if (r > 0) { fall(state, k, "its capital was lost"); continue; } }
            if (r > 0 && k.provinces.Count < R[r].min * RR.fallShare)
            {
                if (k.rankLowSince == null) k.rankLowSince = state.day;
                else if (state.day - k.rankLowSince.Value >= RR.fallYears * DAYS_PER_YEAR) { fall(state, k, "too small to hold its crown"); continue; }
            }
            else k.rankLowSince = null;
            if (k.rankDynasty != k.dynasty)
            {
                k.rankDynasty = k.dynasty;
                if (r > 0) k.crownDue = state.day + RR.usurperYears * DAYS_PER_YEAR;
            }
            if (k.crownDue != null && state.day > k.crownDue.Value) { fall(state, k, "the new dynasty was never crowned"); continue; }
        }
    }
}
