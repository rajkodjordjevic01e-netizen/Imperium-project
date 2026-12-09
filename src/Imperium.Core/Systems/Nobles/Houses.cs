namespace Imperium.Sim;

/// <summary>nobles/houses.js. Part 1: index, lookups, crown share, legitimacy effects.</summary>
public static partial class Houses
{
    static HouseIndex houseIndex(World state)
    {
        var x = state._hx;
        if (x == null || x.day != state.day || !ReferenceEquals(x.houses, state.houses))
        {
            x = state._hx = new HouseIndex { day = state.day, houses = state.houses };
            if (state.houses != null) foreach (var kv in state.houses)
            {
                var h = kv.Value; if (h.gone) continue;
                if (!x.byK.TryGetValue(h.kingdomId, out var a)) x.byK[h.kingdomId] = a = new List<House>();
                a.Add(h);
            }
        }
        return x;
    }
    public static List<House> housesOf(World state, Kingdom k)
    {
        var r = new List<House>();
        if (houseIndex(state).byK.TryGetValue(k.id, out var a)) foreach (var h in a) if (h.kingdomId == k.id && !h.gone) r.Add(h);
        return r;
    }
    public static House houseOf(World state, string id) => id != null ? state.houses?[id] : null;
    public static bool isLoyal(House h) => h.loyalty >= HOUSES.loyal;
    public static bool isDisloyal(House h) => h.loyalty < HOUSES.disloyal;
    public static bool commonwealthReady(World state, Kingdom k)
    {
        int n = 0; foreach (var h in housesOf(state, k)) if (isLoyal(h) && h.loyalSince != null && state.day - h.loyalSince.Value >= COMMONWEALTH["loyalDays"]) n++;
        return n >= COMMONWEALTH["loyalHouses"];
    }
    public static Character headOf(World state, House h) => state.chars[h.headId];
    public static double crownShare(World state, Province p)
    {
        if (p.baron == null || p.direct) return 1;
        var h = houseOf(state, p.baron); if (h == null) return 1;
        double skim = BARONS["skimMax"] * Clamp((HOUSES.loyal - h.loyalty) / (HOUSES.loyal - 10), 0, 1);
        return 1 - BARONS["withheld"] - skim;
    }
    public static void nobleMods(World state, Kingdom k, Modifiers.Put put)
    {
        foreach (var h in housesOf(state, k)) if (h.seat && !h.imprisoned) { var b = COUNCIL.bonus[h.specialty]; if (b != null) foreach (var kv in b) put($"council: {h.name}", kv.Key, kv.Value); }
        var e = legitimacyEffects(k); if (e.tax != 0) put("legitimacy 80+", "tax", e.tax);
    }
    public readonly record struct LegitFx(double stability, double tax, string label);
    public static LegitFx legitimacyEffects(Kingdom k)
    {
        double L = k.legitimacy; // always set since 1.3 (k.legitimacy ?? 60)
        if (L >= LEGIT["high"]) return new(2, 0.05, "Unquestioned crown");
        if (L < LEGIT["low"]) return new(L < LEGIT["crisis"] ? -4 : -2, 0, L < LEGIT["crisis"] ? "Crown in crisis" : "Doubted crown");
        return new(0, 0, "");
    }
}

public static partial class Houses
{
    public sealed class LoyaltyIn
    {
        public double @base = 50, attitude, powerShare, fairShare, gifts, grievances;
        public bool cultureMatch = true, faithMatch = true;
        public List<(string, double)> extra = new();
    }
    public sealed class Loyalty
    {
        public double value; public List<(string, double)> parts;
        public List<List<object>> Parts() => parts.Select(p => new List<object> { p.Item1, p.Item2 }).ToList();
    }
    static bool Truthy(double x) => x != 0 && !double.IsNaN(x);
    /// <summary>The shared 1.3 loyalty formula (houses, vassals).</summary>
    public static Loyalty loyaltyFormula(LoyaltyIn o)
    {
        var parts = new List<(string, double)> { ("Base", o.@base) };
        if (Truthy(o.attitude)) parts.Add(("Attitude", o.attitude));
        double pr = o.powerShare > o.fairShare ? -Math.Min(25, (o.powerShare - o.fairShare) * 80) : 0; if (Truthy(pr)) parts.Add(("Too powerful to obey", pr));
        parts.Add(o.cultureMatch ? ("Same culture", 5) : ("Different culture", -10));
        parts.Add(o.faithMatch ? ("Same faith", 5) : ("Different faith", -10));
        if (Truthy(o.gifts)) parts.Add(("Gifts and favours", o.gifts));
        if (Truthy(o.grievances)) parts.Add(("Grievances", o.grievances));
        foreach (var e in o.extra) if (Truthy(e.Item2)) parts.Add(e);
        double s = 0; foreach (var p in parts) s += p.Item2;
        return new Loyalty { value = Clamp(Round(s), 0, 100), parts = parts };
    }
}
