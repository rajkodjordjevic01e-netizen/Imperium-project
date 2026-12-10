namespace Imperium.Sim;

/// <summary>military/freegarrison.js: training buildings keep 150 men per level of their best unit for free.</summary>
public static class FreeGarrison
{
    public const double FREE_PER_LEVEL = 150;
    static double lv(Province p, string b) => p.buildings?[b] ?? 0;
    static readonly string[] BLDS = { "barracks", "archery_range", "stables", "siege_workshop", "arsenal" };
    static readonly Dictionary<string, string[]> CANDS = BLDS.ToDictionary(b => b, b => UNIT_IDS.Where(u => !UNITS[u].noRecruit && Units.trainBuildingOf(u) == b).ToArray());
    static string bestFor(Kingdom k, Province p, string bld)
    {
        string best = null;
        foreach (var u in CANDS[bld])
        {
            var d = UNITS[u];
            bool bad = false;
            if (d.req?.b != null) foreach (var kv in d.req.b) if (lv(p, kv.Key) < kv.Value) { bad = true; break; }
            if (bad) continue;
            if (d.req?.t != null) foreach (var kv in d.req.t) if ((k?.techs?[kv.Key] ?? 0) < kv.Value) { bad = true; break; }
            if (bad) continue;
            if (best == null || d.tier > UNITS[best].tier || (d.tier == UNITS[best].tier && d.att + d.def > UNITS[best].att + UNITS[best].def)) best = u;
        }
        return best;
    }
    public static NumMap freeGarrisonOf(Kingdom k, Province p)
    {
        var o = new NumMap();
        foreach (var bld in BLDS)
        {
            double L = lv(p, bld) * Buildings.levelScale(bld); if (L == 0 || double.IsNaN(L)) continue;
            string u = bld == "arsenal" ? "handgunner" : bestFor(k, p, bld); if (u == null) continue;
            double n = bld == "siege_workshop" ? Math.Floor(FREE_PER_LEVEL * L / Math.Max(1, UNITS[u].pop)) : FREE_PER_LEVEL * L;
            o[u] = o[u] + n;
        }
        return o;
    }
    /// <summary>Memoised on the province: a pure function of its buildings, garrison and the realm's techs. Callers must not modify the result.</summary>
    public static NumMap paidGarrison(Kingdom k, Province p)
    {
        var m = p._paidMemo;
        if (m != null && m.k == k && m.b == p.buildings && m.bv == (p.buildings?.Version ?? 0) && m.g == p.garrison && m.gv == (p.garrison?.Version ?? 0) && m.t == k?.techs && m.tv == (k?.techs?.Version ?? 0)) return m.r;
        var r = paidGarrisonRaw(k, p);
        p._paidMemo = new Province.PaidMemo { k = k, b = p.buildings, bv = p.buildings?.Version ?? 0, g = p.garrison, gv = p.garrison?.Version ?? 0, t = k?.techs, tv = k?.techs?.Version ?? 0, r = r };
        return r;
    }
    static NumMap paidGarrisonRaw(Kingdom k, Province p)
    {
        var free = freeGarrisonOf(k, p); var o = new NumMap();
        if (p.garrison != null) foreach (var kv in p.garrison) { double n = Or(kv.Value, 0) - free[kv.Key]; if (n > 0) o[kv.Key] = n; }
        return o;
    }
    public static void refillFreeGarrisons(World state, bool full = false)
    { using var __prof = Imperium.Core.Prof.S("refillFreeGarrisons");
        foreach (var p in state.provinces)
        {
            if (p.owner == null || p.controller != p.owner || p.siege != null) continue;
            var k = state.kingdoms[p.owner.Value]; var free = freeGarrisonOf(k, p);
            foreach (var kv in free)
            {
                double have = Or(p.garrison[kv.Key], 0); if (have >= kv.Value) continue;
                p.garrison[kv.Key] = have + (full ? kv.Value - have : Math.Min(kv.Value - have, Math.Ceiling(kv.Value * 0.1)));
            }
        }
    }
}
