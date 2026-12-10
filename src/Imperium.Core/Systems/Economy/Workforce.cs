namespace Imperium.Sim;

/// <summary>economy/workforce.js (1.4.4 "Land, Labour, Market"): sliders, smooth diminishing returns per sector.</summary>
public static class Workforce
{
    static readonly NumMap FARM_T = NumMap.Of(("plains", 1.5), ("fertile", 1.6), ("steppe", 1.0), ("forest", 0.8), ("hills", 0.9), ("mountains", 0.6), ("taiga", 0.6), ("tundra", 0.5), ("desert", 0.5));
    static readonly NumMap WOOD_T = NumMap.Of(("forest", 1.75), ("taiga", 1.5), ("plains", 0.9), ("fertile", 0.9), ("hills", 1.0), ("mountains", 0.9), ("steppe", 0.5), ("tundra", 0.5), ("desert", 0.25));
    static readonly NumMap STONE_T = NumMap.Of(("hills", 1.75), ("mountains", 1.75), ("desert", 1.15), ("tundra", 1.0), ("plains", 0.9), ("fertile", 0.8), ("forest", 1.0), ("taiga", 1.0), ("steppe", 0.9));
    static readonly NumMap IRON_T = NumMap.Of(("mountains", 1.75), ("hills", 1.25), ("tundra", 1.05), ("taiga", 1.0), ("forest", 0.9), ("desert", 0.9), ("steppe", 0.9), ("plains", 0.8), ("fertile", 0.7));
    static double T(NumMap m, string t) => m.Has(t) ? m[t] : 1;

    public static double sectorMult(Province p, string s, Kingdom k = null)
    {
        string t = p.terrain;
        if (s == "farm")
        {
            double baseV;
            if (t == "desert" && k != null) { var cg = CULTURE_GROUPS[Cultures.groupOf(k.culture)]; double df = cg?.desertFarm ?? 0; baseV = Or(df, FARM_T[t]); }
            else baseV = T(FARM_T, t);
            return Math.Max(baseV, p.river ? 1.5 : 0);
        }
        if (s == "lumber_mill") return T(WOOD_T, t);
        if (s == "quarry") return T(STONE_T, t);
        if (s == "iron_mine") return T(IRON_T, t);
        if (s == "market") return (p.river || p.buildings["roads"] > 0) ? 1.25 : 1;
        return 1;
    }
    public static double workforceOf(Province p) => Math.Floor(Strata.peasants(p) * WORK["share"]);
    static double size(Province p) => Math.Sqrt(Or(p.cells, 44) / 44);
    public static double crowdOf(Province p, string s, Kingdom k = null)
    {
        var b = p.buildings;
        if (s == "market") return Math.Max(50, p.pop * ECO2.marketCrowd * (1 + b["roads"] * ECO2.roadsCrowd));
        double c = ECO2.crowd[s] * size(p);
        if (s == "farm") c *= 1 + b["farm"] * ECO2.farmCrowdPerLevel + (p.coastal ? b["harbor"] * ECO2.harborCrowdPerLevel : 0);
        else c *= 1 + b[SECTOR_BUILDING[s]] * ECO2.workCrowdPerLevel;
        return k != null ? c * Milestones.crowdMult(k, s) : c;
    }
    public static double rateOf(Province p, string s, Kingdom k = null) => ECO2.rate[s] * sectorMult(p, s, k) * (1 + p.buildings[SECTOR_BUILDING[s]] * ECO2.levelBonus) * Milestones.yieldMult(k, p, s);
    public static double sectorOutput(Province p, string s, double n, Kingdom k = null) { double C = crowdOf(p, s, k); return rateOf(p, s, k) * C * (1 - JsMath.exp(-Math.Max(0, n) / C)); }
    public static double marginalOf(Province p, string s, double n, Kingdom k = null) => rateOf(p, s, k) * JsMath.exp(-Math.Max(0, n) / crowdOf(p, s, k));

    const double MAX_FOOD = 0.75;
    public static double foodTarget(Kingdom k)
    {
        double eat = (k?.stats?.foodUse ?? 0) + (k?.stats?.armyUpkeep?["food"] ?? 0);
        double resFood = k?.res?["food"] ?? 0;
        double days = eat > 0 ? resFood / eat : 90;
        var F = ECO2.foodTarget;
        bool full = days > 120 || (k != null && k.storage > 0 && resFood >= k.storage * 0.75) || (k?.rp != null && k.rp.Has("food") && k.rp["food"] < BASE_PRICE["food"] * 0.7);
        if ((k != null && k.foodPriority) || days < 30) return F["high"];
        if (full) return F["full"];
        if (k?.mind != null && k.mind.atWar && days < 90) return F["high"];
        if (k?.mind?.foodTarget is double ft && ft != 0 && !double.IsNaN(ft)) return Math.Min(F["high"], ft);
        return F["normal"];
    }
    public static void planFood(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("planFood");
        var ps = new List<Province>(); foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.controller == k.id) ps.Add(p); }
        double need = ((k.stats?.foodUse ?? 0) + (k.stats?.armyUpkeep?["food"] ?? 0)) * foodTarget(k);
        double fm = 1 + (k.mods?["food"] ?? 0);
        // Same greedy fill as JS, on arrays; each province's marginal value is recomputed only when its share changes.
        int np = ps.Count; var W = new double[np]; var sh = new double[np]; var marg = new double[np];
        for (int i = 0; i < np; i++) { W[i] = Math.Max(1, workforceOf(ps[i])); sh[i] = 0; marg[i] = double.NaN; }
        double food = 0;
        for (int guard = 0; food < need && guard < 4000; guard++)
        {
            int bi = -1; double bv = 0;
            for (int i = 0; i < np; i++)
            {
                if (sh[i] >= MAX_FOOD) continue;
                if (double.IsNaN(marg[i])) marg[i] = marginalOf(ps[i], "farm", sh[i] * W[i], k);
                double v = marg[i]; if (v > bv) { bv = v; bi = i; }
            }
            if (bi < 0) break;
            var best = ps[bi]; double w = W[bi], sh0 = sh[bi], add = Math.Min(0.025, MAX_FOOD - sh0);
            food += (sectorOutput(best, "farm", (sh0 + add) * w, k) - sectorOutput(best, "farm", sh0 * w, k)) * fm;
            sh[bi] = sh0 + add; marg[bi] = double.NaN;
        }
        var share = new IdMap<double>(); for (int i = 0; i < np; i++) share[ps[i].id] = sh[i];
        k.farmPlan = share;
    }
    public static NumMap autoShares(Province p, Kingdom k, double? idleOpt = null, NumMap weights = null)
    {
        double W = Math.Max(1, workforceOf(p));
        double idle = idleOpt ?? 0.08;
        var shares = new NumMap(); foreach (var s in SECTORS) shares[s] = 0;
        double left = 1 - idle;
        double farm;
        if (k?.farmPlan != null && k.farmPlan.TryGetValue(p.id, out var fp)) farm = fp;
        else
        {
            double armyPerHead = k?.stats != null && k.stats.pop > 0 ? (k.stats.armyUpkeep?["food"] ?? 0) / k.stats.pop : 0;
            double need = p.pop * (ECO2.food + armyPerHead) * foodTarget(k);
            double A = rateOf(p, "farm", k) * crowdOf(p, "farm") * (1 + (k?.mods?["food"] ?? 0)), Cc = crowdOf(p, "farm");
            farm = need >= A * 0.98 ? MAX_FOOD : -Cc * JsMath.log(1 - need / A) / W;
        }
        shares["farm"] = Js.Min(left, Js.Min(MAX_FOOD, Js.Max(0, farm))); left -= shares["farm"];
        double price(string g) => g == "gold" ? 1 : (k?.rp != null && k.rp.Has(g) ? k.rp[g] : BASE_PRICE[g]);
        const double step = 0.025;
        // Same greedy fill as JS; a sector's value is recomputed only after its own share changed.
        int ns = SECTORS.Count; var val = new double[ns]; var fresh = new bool[ns];
        for (int guard = 0; left > 1e-6 && guard < 60; guard++)
        {
            string best = null; double bv = -1; int bi = -1;
            for (int i = 0; i < ns; i++)
            {
                var s = SECTORS[i];
                if (s == "farm" && k?.farmPlan != null) continue;
                if (!fresh[i]) { val[i] = (marginalOf(p, s, shares[s] * W, k) * price(SECTOR_GOOD[s]) + (s == "iron_mine" ? Coin.silverMarginal(p, shares[s] * W) : 0)) * (weights != null && weights.Has(s) ? weights[s] : 1); fresh[i] = true; }
                double v = val[i];
                if (v > bv) { bv = v; best = s; bi = i; }
            }
            double add = Math.Min(left, step); shares[best] = shares[best] + add; left -= add;
            if (bi >= 0) fresh[bi] = false;
        }
        foreach (var s in SECTORS) shares[s] = Round(shares[s] * 1000) / 1000;
        return shares;
    }
    public static void ensureWork(Province p, Kingdom k)
    {
        if (p.work == null || p.work.Has("harbor") || p.work.Has("construction")) { p.work = autoShares(p, k); p.workAuto = true; }
        if (p.workers == null || p.workers.Has("harbor") || p.workers.Has("construction")) { double W = workforceOf(p); p.workers = new NumMap(); foreach (var s in SECTORS) p.workers[s] = p.work[s] * W; }
    }
    public static (bool ok, string reason) setShare(Province p, string sector, double value)
    {
        if (!p.direct) return (false, "Only the capital is managed directly; this province's manager staffs the jobs by its focus.");
        ensureWork(p, null);
        p.workAuto = false;
        value = Clamp(value, 0, 1);
        p.work[sector] = value;
        double sum = 0; foreach (var s in SECTORS) if (s != sector) sum += p.work[s];
        if (sum + value > 1 && sum > 0) foreach (var s in SECTORS) if (s != sector) p.work[s] = p.work[s] * (1 - value) / sum;
        return (true, null);
    }
    public static void workforceTick(Province p, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("workforceTick");
        ensureWork(p, k);
        double W = workforceOf(p);
        double total = 0;
        foreach (var s in SECTORS)
        {
            double target = p.work[s] * W;
            double cur = p.workers[s];
            p.workers[s] = cur + (target - cur) * WORK["move"];
            total += p.workers[s];
        }
        if (total > W && total > 0) foreach (var s in SECTORS) p.workers[s] = p.workers[s] * (W / total);
    }
    public static void autoWorkMonthly(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("autoWorkMonthly");
        planFood(state, k);
        double? prefIdle = null;
        if (aiControlled(k) && k.mind?.work != null && k.mind.work.Has("idle")) prefIdle = k.mind.work["idle"];
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid];
            bool managed = !p.direct;
            if (managed) { var f = (p.focus != null ? FOCUS[p.focus] : null) ?? FOCUS["economy"]; p.work = autoShares(p, k, prefIdle, f.work?.weights); p.workAuto = true; continue; }
            if (p.work == null || p.workAuto || !k.isPlayer) { p.work = autoShares(p, k, prefIdle); p.workAuto = k.isPlayer ? true : p.workAuto; }
        }
    }
    public static double constructionBonus() => 0;
}
