namespace Imperium.Sim;

/// <summary>territory/expansion.js: annexing free cities, colonies, releasing vassals, independent cities.</summary>
public static partial class Expansion
{
    public static bool bordersProvince(World state, Kingdom k, Province p) => p.neighbors.Any(n => state.provinces[n.id].owner == k.id);
    static double buildingValue(Province p)
    {
        double v = 0;
        foreach (var kv in p.buildings)
        {
            var d = BUILDINGS[kv.Key]; if (d == null) continue;
            for (int i = 1; i <= kv.Value; i++) foreach (var r in d.cost) v += r.Value * JsMath.pow(d.growth, i - 1);
        }
        return v;
    }
    public static NumMap annexCost(World state, Kingdom k, Province p)
    {
        double v = buildingValue(p) * 1.5 + p.pop * 0.25;
        double near = bordersProvince(state, k, p) ? 1 : 1.5;
        return NumMap.Of(("gold", Round(v * near * Math.Max(0.6, 1 - Or(k.mods.Get("acceptance", 0), 0) / 100))));
    }
    public sealed class CostRes : Res { public NumMap cost; public double days; public int src; }
    public static CostRes canAnnex(World state, Kingdom k, Province p)
    {
        var cost = annexCost(state, k, p);
        CostRes r(string reason) => new CostRes { ok = false, reason = reason, cost = cost };
        if (p.type != "independent" || p.owner != null) return r("Only free cities can be annexed peacefully.");
        if (p.cityState != null) return r("A city state joins only as a vassal of five years (right-click it).");
        if (p.siege != null) return r("The city is under siege.");
        bool reach = bordersProvince(state, k, p) || p.neighbors.Any(n => state.provinces[n.id].neighbors.Any(m => state.provinces[m.id].owner == k.id));
        if (!reach) return r("The city must be within two provinces of your borders.");
        if (k.provinces.Count >= k.mods["adminCapTotal"] + 6) return r("Your administration is stretched too far (research Centralization or build Town Halls).");
        if (k.res["gold"] < cost["gold"]) return r($"Requires {Str(cost["gold"])} gold.");
        return new CostRes { ok = true, cost = cost };
    }
    public static CostRes annex(World state, Kingdom k, Province p)
    {
        var c = canAnnex(state, k, p); if (!c.ok) return c;
        payRes(k.res, c.cost);
        Wars.transferProvince(state, p, k.id, "annexation");
        p.city = null; p.happiness = 70; p.conqueredDay = state.day - 600;
        History.chronicle(state, "annexation", $"{k.name} peacefully annexed the free city of {p.name}.", new[] { k.id }, 2);
        return c;
    }
    public static double colonyCount(World state, Kingdom k) => k.provinces.Count(pid => state.provinces[pid].colony) + state.colonyMissions.Count(m => m.owner == k.id);
    public static NumMap colonyCost(World state, Kingdom k, Province p) => NumMap.Of(("gold", 600 + 150 * colonyCount(state, k)), ("food", 500.0), ("wood", 400.0), ("stone", 150.0));
    public static CostRes canColonize(World state, Kingdom k, Province p, int? from = null)
    {
        var cost = colonyCost(state, k, p);
        CostRes r(string reason) => new CostRes { ok = false, reason = reason, cost = cost };
        if (p.type != "wild" || p.owner != null) return r("Only unclaimed wilderness can be colonised.");
        double col = Or(k.techs["colonization"], 0);
        if (col <= colonyCount(state, k))
        {
            if (col == 0) return r("Requires the Colonization technology.");
            return r($"Colony limit reached ({Str(col)}). Research more Colonization.");
        }
        if (state.colonyMissions.Any(m => m.target == p.id)) return r("A colony is already being founded there.");
        var src = from != null ? state.provinces[from.Value] : state.provinces[k.capital];
        if (src.owner != k.id) return r("Colonists must leave from your own province.");
        if (src.pop < 3000) return r("The source province needs at least 3,000 people.");
        double range = 60 * (1 + Or(k.mods.Get("colonyRange", 0), 0));
        double d = Economy.distance(state, src, p);
        if (d > range) return r($"Too far ({Str(Round(d))} > {Str(Round(range))} leagues). Research Colonization.");
        var path = Armies.findPath(state, k.id, src.id, p.id, new Armies.PathOpts { sea = k.provinces.Any(pid => state.provinces[pid].buildings["harbor"] > 0) });
        if (path == null) return r("No route for the colonists (overseas colonies need a Harbor).");
        if (!hasRes(k.res, cost)) return r("Not enough resources.");
        return new CostRes { ok = true, cost = cost, days = Math.Max(10, Round(d * 1.5)), src = src.id };
    }
    public static CostRes colonize(World state, Kingdom k, Province p, int? from = null)
    {
        var c = canColonize(state, k, p, from); if (!c.ok) return c;
        payRes(k.res, c.cost);
        state.provinces[c.src].pop -= 1500;
        state.colonyMissions.Add(new ColonyMission { id = state.nextId++, owner = k.id, target = p.id, arrive = state.day + c.days, settlers = 1500 });
        return c;
    }
    public static void colonyTick(World state)
    {
        foreach (var m in state.colonyMissions.ToList())
        {
            if (state.day < m.arrive) continue;
            state.colonyMissions = state.colonyMissions.Where(x => x != m).ToList();
            var p = state.provinces[m.target]; var k = state.kingdoms[m.owner];
            if (!k.alive) continue;
            if (p.owner != null || p.type != "wild")
            {
                History.chronicle(state, "colony", $"{k.name}'s settlers found {p.name} already taken and returned home.", new[] { k.id }, 1);
                state.provinces[k.capital].pop += m.settlers * 0.8;
                continue;
            }
            Wars.transferProvince(state, p, k.id, "colonization");
            p.colony = true; p.pop += m.settlers; p.happiness = 65; p.conqueredDay = state.day - 9999; p.coreOf = new List<int> { k.id };
            var nb = new NumMap(); foreach (var b in new[] { "farm", "lumber_mill", "houses", "fortress" }) nb[b] = p.buildings.Has(b) ? p.buildings[b] : 1;
            foreach (var kv in p.buildings) nb[kv.Key] = kv.Value;
            p.buildings = nb;
            p.religion = k.religion;
            History.chronicle(state, "colony", $"{k.name} founded a colony at {p.name}.", new[] { k.id }, 2);
        }
    }
    public static Res canAnnexVassal(World state, Kingdom k, int vid) => Subjects.canIntegrate(state, k, vid);
    public static Res annexVassal(World state, Kingdom k, int vid) => Subjects.startIntegration(state, k, vid);
    public static Res releaseVassal(World state, Kingdom k, int vid)
    {
        var t = state.treaties.FirstOrDefault(x => x.type == "vassal" && x.a == k.id && x.b == vid);
        if (t == null) return Res.No("Not your vassal.");
        Treaties.removeTreaty(state, t); state.kingdoms[vid].overlord = null;
        History.chronicle(state, "vassal", $"{k.name} released {state.kingdoms[vid].name} from vassalage.", new[] { k.id, vid }, 2);
        return Res.Ok();
    }
    public static void independentsMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("independentsMonthly");
        foreach (var p in state.provinces)
        {
            if (p.type == "independent" && p.city != null && p.cityState == null)
            {
                p.pop = Math.Min(p.pop * 1.003, 30000);
                double L = p.city["level"];
                if (p.siege == null)
                {
                    p.garrison["militia"] = Math.Min(p.garrison["militia"] + 5 * L, 80 * L);
                    p.garrison["spearman"] = Math.Min(p.garrison["spearman"] + 3 * L, 60 * L);
                    p.garrison["archer"] = Math.Min(p.garrison["archer"] + 2 * L, 40 * L);
                }
                if (rng.Chance(1.0 / 72) && L < 10)
                {
                    p.city["level"] = ++L;
                    p.buildings["fortress"] = Math.Min(8, p.buildings["fortress"] + (rng.Chance(0.5) ? 1 : 0));
                    p.buildings["farm"] = Math.Max(p.buildings["farm"], Buildings.convertOldLevel("farm", 1 + L, false));
                    p.buildings["houses"] = Math.Max(p.buildings["houses"], Buildings.convertOldLevel("houses", 1 + L, false));
                }
            }
            else if (p.type == "wild") p.pop = Math.Min(p.pop * 1.002, 2500);
        }
    }
}
