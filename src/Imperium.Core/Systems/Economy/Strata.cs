namespace Imperium.Sim;

/// <summary>economy/strata.js: nobles and peasants per province.</summary>
public static class Strata
{
    public static bool isNobleUnit(string type) => UNITS[type]?.stratum == "noble";
    static double lv(Province p, string b) => (p.buildings?[b] ?? 0) * Buildings.levelScale(b);
    public static double nobleCap(Province p, bool isCap = false)
    {
        double c = STRATA.nobleBase + (isCap ? STRATA.nobleCapitalBase : 0);
        foreach (var kv in STRATA.nobleCapPer) c += lv(p, kv.Key) * kv.Value;
        return c;
    }
    public static double nobles(Province p)
    {
        if (ReadScope.On)
        {   // screens read without the lazy fill-in: filling it at another moment than the sim would change the game
            double n = double.IsNaN(p.nobles) || double.IsInfinity(p.nobles) ? Math.Min(Round(p.pop * STRATA.startShare), nobleCap(p, true)) : p.nobles;
            return Math.Min(n, p.pop);
        }
        if (double.IsNaN(p.nobles) || double.IsInfinity(p.nobles)) p.nobles = Math.Min(Round(p.pop * STRATA.startShare), nobleCap(p, true));
        if (p.nobles > p.pop) p.nobles = p.pop;
        return p.nobles;
    }
    public static double peasants(Province p) => Math.Max(0, p.pop - nobles(p));
    public static double recruitPool(Province p, string type)
    {
        if (isNobleUnit(type)) return Math.Max(0, Math.Floor((nobles(p) - STRATA.keepNobles) * (p.levy ?? 1)));
        double W = peasants(p) * 0.6;
        double busy = 0; if (p.workers != null) foreach (var kv in p.workers) busy += kv.Value;
        busy = Math.Min(W, busy);
        return Math.Max(0, Math.Floor(Math.Min(peasants(p) - STRATA.keepPeasants, (W - busy) + busy * 0.25)));
    }
    public static double strataTaxMult(Province p) => p.pop > 0 ? 1 + (STRATA.taxMult - 1) * nobles(p) / p.pop : 1;
    public static double courtLevels(Province p) { double L = 0; foreach (var b in STRATA.courtBuildings) L += lv(p, b); return L; }
    public static double landLevels(Province p) { double L = 0; foreach (var b in STRATA.landBuildings) L += lv(p, b); return L; }
    public static double nobleBonus(Province p) => courtLevels(p) * STRATA.courtGrowth;
    public static double peasantBonus(Province p) => landLevels(p) * STRATA.landGrowth;
    public static double nobleTick(Province p, double birthRate, double deathRate, double otherLoss, bool isCap, double growthMod = 0)
    {
        double n = nobles(p), cap = nobleCap(p, isCap);
        double d = n * (birthRate * STRATA.birthMult * (1 + growthMod) - deathRate * STRATA.deathMult + nobleBonus(p) / 30);
        if (n < Math.Min(cap, p.pop * STRATA.startShare)) d += 0.2;
        if (otherLoss < 0 && p.pop > 0) d += otherLoss * (n / p.pop) * 0.5;
        double next = n + d;
        if (next > cap) next = Math.Max(cap, n - (n - cap) * 0.01);
        p.nobles = Math.Max(0, Math.Min(p.pop, next));
        return peasants(p) * peasantBonus(p) / 30;
    }
}
