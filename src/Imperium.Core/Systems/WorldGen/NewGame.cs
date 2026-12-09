namespace Imperium.Sim;

/// <summary>sim/newgame.js. Part 1: province value and realm neighbours (world generation comes later).</summary>
public static partial class NewGame
{
    public const double FAIR_START = 0.8;
    public static double provinceValue(Province p)
    {
        var t = TERRAIN[p.terrain];
        return (t.food.Value * 1.5 + t.wood.Value + t.stone.Value + t.iron.Value + t.housing.Value * 1.5) * Math.Sqrt(p.cells / 40) + (p.river ? 0.6 : 0) + (p.coastal ? 0.3 : 0) + (p.special != null ? 0.8 : 0);
    }
    public static bool bordering(World state, Kingdom a, Kingdom b) => neighborsOf(state, a).Contains(b.id);
    public static List<int> neighborsOf(World state, Kingdom k)
    {
        var c = state._ncache;
        if (c == null || c.day != state.day) c = state._ncache = new NeighborCache { day = state.day };
        if (c.n.TryGetValue(k.id, out var r) && r != null) return r;
        return c.n[k.id] = rawNeighbors(state, k);
    }
    static List<int> rawNeighbors(World state, Kingdom k)
    {
        var o = new List<int>(); var seen = new HashSet<int>();
        foreach (var pid in k.provinces) foreach (var n in state.provinces[pid].neighbors) { var ow = state.provinces[n.id].owner; if (ow != null && ow != k.id && seen.Add(ow.Value)) o.Add(ow.Value); }
        return o;
    }
}

public static partial class NewGame
{
    static readonly OMap<NumMap> CAMP_BASE = new()
    {
        ["raiders"] = NumMap.Of(("light_cavalry", 40.0), ("spearman", 60.0), ("archer", 30.0)),
        ["tribe"] = NumMap.Of(("militia", 120.0), ("spearman", 70.0), ("archer", 50.0)),
        ["slavers"] = NumMap.Of(("militia", 80.0), ("light_cavalry", 30.0), ("archer", 40.0)),
        ["horde"] = NumMap.Of(("light_cavalry", 110.0), ("archer", 60.0)),
    };
    public static NumMap campUnits(Camp camp, Rng rng, double mult)
    {
        double L = camp.level; var b = CAMP_BASE[camp.kind]; var u = new NumMap();
        foreach (var kv in b) u[kv.Key] = Round(kv.Value * L * (0.8 + 0.4 * rng.Next()) * mult);
        return u;
    }
}
