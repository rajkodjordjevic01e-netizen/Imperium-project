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
