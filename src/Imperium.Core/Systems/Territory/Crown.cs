namespace Imperium.Sim;

/// <summary>territory/crown.js (1.4.2 Crown Lands). Part 1: yields and admin (the economy needs these).</summary>
public static partial class Crown
{
    static readonly CROWN_govs_T DEFAULT_GOV = new() { name = "Crown Lands", slots = 0 };
    public static CROWN_govs_T crownGov(Kingdom k) => CROWN.govs[k.government] ?? DEFAULT_GOV;
    public static string crownName(Kingdom k) => crownGov(k).name;
    public static bool isCrownLand(Kingdom k, Province p) => k != null && p.owner == k.id && p.id != k.capital && p.direct;
    public static List<Province> crownLands(World state, Kingdom k) { var r = new List<Province>(); foreach (var id in k.provinces) { var p = state.provinces[id]; if (isCrownLand(k, p)) r.Add(p); } return r; }
    public static double crownAdmin(World state, Kingdom k) => crownLands(state, k).Count * CROWN.adminPer * Or(crownGov(k).adminMult ?? 0, 1);
    public readonly struct Yield { public readonly double all, gold, tax; public Yield(double a, double g, double t) { all = a; gold = g; tax = t; } }
    public static Yield? crownYield(World state, Kingdom k, Province p)
    {
        if (!isCrownLand(k, p)) return null;
        var g = crownGov(k);
        return new Yield(1 + Or(g.yield ?? 0, 0), 1 + Or(g.market ?? 0, 0), 1 + Or(g.tax ?? 0, 0));
    }
}

/// <summary>territory/crown.js. Part 2: slots, taking and releasing crown land, monthly.</summary>
public static partial class Crown
{
    public static List<(string, double)> crownSlotRows(World state, Kingdom k)
    {
        double pal = k.capital >= 0 && k.capital < state.provinces.Count ? state.provinces[k.capital].buildings?["palace"] ?? 0 : 0, cen = k.techs?["centralization"] ?? 0, bur = k.techs?["bureaucracy"] ?? 0; var g = crownGov(k);
        int rk = (int)Ranks.rankOf(k);
        var rows = new List<(string, double)> { ("Base", CROWN.@base), ("Palace levels", CROWN.palace.Count(x => pal >= x)), ("Realm rank", rk >= 0 && rk < CROWN.rank.Count ? Or(CROWN.rank[rk], 0) : 0),
            ("Centralization", CROWN.centralization.Count(x => cen >= x)), (g.name, Or(g.slots, 0)) };
        if (g.bureaucracy != null) rows.Add(("Bureaucracy", g.bureaucracy.Count(x => bur >= x)));
        return rows;
    }
    public static double crownSlots(World state, Kingdom k) { double s = 0; foreach (var (_, v) in crownSlotRows(state, k)) s += v; return Math.Max(0, s); }
    public sealed class Price { public double? gold, piety; }
    public static Price crownPrice(World state, Kingdom k, Province p)
    {
        double gold = Round(Autonomy.provinceGoldMonth(p) * CROWN.incomeMonths);
        return crownGov(k).pietyCost ? new Price { piety = Round(gold / 5) } : new Price { gold = gold };
    }
    public sealed class TakeRes : Res { public Price price; }
    public static Res canTakeCrown(World state, Kingdom k, Province p)
    {
        if (p.owner != k.id || p.controller != k.id) return Res.No("You must hold this province.");
        if (p.id == k.capital || p.direct) return Res.No("Already ruled by the crown.");
        if (k.tribal && string.IsNullOrEmpty(crownGov(k).name)) return Res.No("Not available.");
        double used = crownLands(state, k).Count, slots = crownSlots(state, k);
        if (used >= slots) return Res.No($"All {Str(slots)} {crownName(k)} slots are used.");
        bool near = p.neighbors.Any(n => !n.sea && (n.id == k.capital || isCrownLand(k, state.provinces[n.id])));
        if (!near) return Res.No($"{crownName(k)} must border the capital or other crown land.");
        var g = crownGov(k);
        if (g.tradeOnly && !p.coastal && !(p.buildings?["roads"] > 0)) return Res.No("Only coastal provinces or provinces with roads can be Signoria holdings.");
        if (g.councilVote && !string.IsNullOrEmpty(p.baron))
        {
            var seated = Houses.housesOf(state, k).Where(h => h.seat).ToList();
            if (seated.Count > 0 && seated.Count(h => h.loyalty >= 50 && h.id != p.baron) * 2 < seated.Count) return Res.No("The council will not vote to take land from a house (needs half the councillors loyal).");
        }
        var price = crownPrice(state, k, p);
        if (price.gold is double pg && pg != 0 && k.res["gold"] < pg) return Res.No($"Costs {Str(pg)} gold (a year of the province's income).");
        if (price.piety is double pp && pp != 0 && k.piety < pp) return Res.No($"Costs {Str(pp)} piety.");
        return new TakeRes { ok = true, price = price };
    }
    public static Res takeCrown(World state, Kingdom k, Province p)
    {
        var c0 = canTakeCrown(state, k, p); if (!c0.ok) return c0; var c = (TakeRes)c0;
        if (c.price.gold is double pg && pg != 0) k.res["gold"] -= pg; if (c.price.piety is double pp && pp != 0) k.piety -= pp;
        var h = Houses.houseOf(state, p.baron); double mult = Or(crownGov(k).takeMult ?? 0, 1);
        if (h != null)
        {
            Houses.addGrievance(state, h, CROWN.takeGrievance * mult, $"lost {p.name} to the crown");
            foreach (var o in Houses.housesOf(state, k)) if (o != h) Houses.addGrievance(state, o, CROWN.othersGrievance * mult, $"the crown seized {p.name}");
        }
        p.baron = null; p.direct = true;
        History.chronicle(state, "crown", $"{p.name} became part of the {crownName(k)} of {k.name}.", new[] { k.id }, 1);
        return Res.Ok($"{p.name} is now {crownName(k)}.");
    }
    public static Res releaseCrown(World state, Kingdom k, Province p, string hid)
    {
        if (!isCrownLand(k, p)) return Res.No("Not crown land.");
        var h = Houses.houseOf(state, hid) ?? Houses.housesOf(state, k).Where(x => !x.imprisoned).OrderBy(a => a.loyalty).FirstOrDefault();
        if (h == null) { p.direct = false; return Res.Ok($"{p.name} passes to a crown governor."); }
        var r = Houses.grantProvince(state, k, p, h.id); if (!r.ok) return r;
        Houses.addGift(state, h, CROWN.grantLoyalty, $"granted {p.name} from the crown");
        return Res.Ok($"{p.name} granted to {h.name}.");
    }
    public static void crownMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("crownMonthly");
        foreach (var k in state.kingdoms)
        {
            if (!k.alive) continue;
            var lands = crownLands(state, k); double slots = crownSlots(state, k); var g = crownGov(k);
            if (lands.Count > slots && rng.Chance(Math.Min(1, (lands.Count - slots) / 12 * 3)))
            {
                var p = lands.OrderBy(a => a.pop).First(); var r = releaseCrown(state, k, p, null);
                if (r.ok) History.chronicle(state, "crown", $"{p.name} was returned from the {crownName(k)}: {r.msg}", new[] { k.id }, 0);
            }
            if (Or(g.resentShare ?? 0, 0) != 0 && lands.Count + 1 > k.provinces.Count * g.resentShare.Value) foreach (var h in Houses.housesOf(state, k)) Houses.addGrievance(state, h, 1, "the crown domain is too large");
            if (Or(g.piety ?? 0, 0) != 0 && lands.Count > 0) k.piety = k.piety + g.piety.Value * lands.Count;
        }
    }
}
