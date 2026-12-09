namespace Imperium.Sim;

/// <summary>economy/festival.js (1.2.1): a month of gross gold income for +10 happiness everywhere for a year.</summary>
public static class Festival
{
    public const double happiness = 10, days = DPY, minCost = 500;
    public static double festivalCost(Kingdom k) => Math.Max(minCost, Round(Or(k.stats?.prod?["gold"] ?? 0, 0) * 30));
    public static bool festivalActive(World state, Kingdom k) { if (k.modifiers != null) foreach (var m in k.modifiers) if (m.id == "festival" && m.until > state.day) return true; return false; }
    public static (bool ok, string reason, double cost) canHoldFestival(World state, Kingdom k)
    {
        if (festivalActive(state, k)) return (false, "A festival is already under way (one at a time, lasting a year).", 0);
        double c = festivalCost(k);
        if (k.res["gold"] < c) return (false, $"Needs {Str(c)} gold (one month of income).", c);
        return (true, null, c);
    }
    public static (bool ok, string reason, double cost) holdFestival(World state, Kingdom k)
    {
        var r = canHoldFestival(state, k); if (!r.ok) return r;
        k.res["gold"] -= r.cost;
        k.modifiers = (k.modifiers ?? new List<KingdomsModifiers>()).Where(m => m.id != "festival").ToList();
        k.modifiers.Add(new KingdomsModifiers { id = "festival", name = "Royal festival", mods = NumMap.Of(("happiness", happiness)), until = state.day + days });
        k.modsDirty = true;
        History.chronicle(state, "festival", $"{k.name} proclaimed a year of royal festivals.", new[] { k.id }, 1);
        return r;
    }
}
