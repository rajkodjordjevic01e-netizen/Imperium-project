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
