namespace Imperium.Sim;

/// <summary>economy/construction.js: queues per province, prerequisites, purchase of missing materials, hurry.</summary>
public static class Construction
{
    public const int MAX_QUEUE = 4;
    public sealed class Plan { public bool ok; public NumMap buy; public double gold; }
    public sealed class Check { public bool ok; public string reason; public NumMap cost; public double days, level; public Plan buy; public double removed; public double gold; }

    public static double maxLevel(World state, Province p, string b) => Buildings.maxLevelOf(b, Economy.isCapital(state, p));
    public static double plannedLevel(Province p, string b) { double n = 0; foreach (var q in p.queue) if (q.b == b) n++; return Economy.lvl(p, b) + n; }
    public static NumMap buildCost(Kingdom k, string b, double level)
    {
        var d = BUILDINGS[b]; double cg = Or(CULTURE_GROUPS[Cultures.groupOf(k.culture)]?.buildCost?[b] ?? 0, 0);
        var c = scaleRes(d.cost, JsMath.pow(d.growth, level - 1) * Math.Max(0.5, 1 + Or(k.mods["buildCost"], 0) + cg));
        if (c["gold"] != 0 && !double.IsNaN(c["gold"])) c["gold"] = Round(c["gold"] * k.matIndexOr1() * Coin.priceLevel(k));
        Milestones.adjustCost(k, c, true);
        return c;
    }
    public static Plan purchasePlan(Kingdom k, NumMap cost)
    {
        var buy = new NumMap(); double gold = 0;
        foreach (var kv in cost)
        {
            if (kv.Key == "gold") continue;
            double miss = Or(kv.Value, 0) - Or(k.res[kv.Key], 0);
            if (miss > 0) { buy[kv.Key] = Math.Ceiling(miss); double pr = k.rp != null && k.rp.Has(kv.Key) ? k.rp[kv.Key] : Market.basePrice.Has(kv.Key) ? Market.basePrice[kv.Key] : 1; gold += Math.Ceiling(miss) * pr * 1.1; }
        }
        gold = Math.Ceiling(gold);
        return new Plan { ok = k.res["gold"] >= Or(cost["gold"], 0) + gold, buy = buy, gold = gold };
    }
    public static double buildDays(World state, Kingdom k, Province p, string b, double level)
    {
        var d = BUILDINGS[b]; var gov = Economy.governorOf(state, p);
        double gm = 0; if (gov != null) foreach (var t in gov.traits) gm += Or(TRAITS[t]?.governor?["buildTime"] ?? 0, 0);
        return Math.Max(2, Round(d.days * JsMath.pow(Or(d.timeGrowth, 1.12), level - 1) * Math.Max(0.3, 1 + Or(k.mods["buildTime"], 0) + gm)));
    }
    public static Check canBuild(World state, Kingdom k, Province p, string b)
    {
        var d = BUILDINGS[b];
        if (d == null) return new Check { ok = false, reason = "Unknown building." };
        double level = plannedLevel(p, b) + 1;
        var cost = buildCost(k, b, level); double days = buildDays(state, k, p, b, level);
        Check r(string reason) => new Check { ok = false, reason = reason, cost = cost, days = days, level = level };
        if (p.owner != k.id) return r("You do not own this province.");
        if (p.controller != k.id) return r("The province is occupied by an enemy.");
        if (level > maxLevel(state, p, b)) return r(level > d.max && !Economy.isCapital(state, p) ? $"Level {Str(d.max)} is the limit outside the capital." : $"Maximum level ({Str(maxLevel(state, p, b))}) reached.");
        if (d.capitalOnly && !Economy.isCapital(state, p)) return r("Can only be built in the capital.");
        if (d.coastal && !p.coastal) return r("Requires a coastal province.");
        { var g = CROWN.govs[k.government]; if (g?.maxBuilding is double mb && mb != 0 && p.direct && p.id != k.capital && level > mb) return r($"{g.name}: no building above level {Str(mb)}."); }
        if (p.queue.Count >= MAX_QUEUE) return r($"Construction queue is full ({MAX_QUEUE}).");
        if (d.req != null) foreach (var kv in d.req) if (plannedLevel(p, kv.Key) < kv.Value) return r($"Requires {BUILDINGS[kv.Key].name} level {Str(kv.Value)}.");
        if (d.reqTech != null) foreach (var kv in d.reqTech) if (Or(k.techs[kv.Key], 0) < kv.Value) return r($"Requires the {kv.Key} technology level {Str(kv.Value)}.");
        if (p.happiness < 10 && p.unrest > 50) return r("The province is in open rebellion.");
        if (k.res["gold"] < 0) return r("The treasury is in debt: construction is suspended.");
        if (!hasRes(k.res, cost)) { var pl = purchasePlan(k, cost); if (!pl.ok) return r("Not enough resources."); return new Check { ok = true, cost = cost, days = days, level = level, buy = pl }; }
        return new Check { ok = true, cost = cost, days = days, level = level };
    }
    public static Check queueBuilding(World state, Kingdom k, Province p, string b, bool steward = false)
    {
        if (!steward && k.isPlayer && !k.autoManage && Autonomy.isAutonomous(k, p)) return new Check { ok = false, reason = Autonomy.managedReason(state, p) };
        var c = canBuild(state, k, p, b);
        if (!c.ok) return c;
        if (c.buy != null) { foreach (var kv in c.buy.buy) k.res[kv.Key] += kv.Value; k.res["gold"] -= c.buy.gold; if (k.ledger != null) k.ledger["imports"] = Or(k.ledger["imports"], 0) + c.buy.gold; }
        payRes(k.res, c.cost);
        p.queue.Add(new ProvincesQueue { b = b, level = c.level, days = c.days, left = c.days, cost = c.cost });
        return c;
    }
    public static Check cancelBuilding(World state, Kingdom k, Province p, int index)
    {
        if (k.isPlayer && !k.autoManage && Autonomy.isAutonomous(k, p)) return new Check { ok = false, reason = Autonomy.managedReason(state, p) };
        var q = index >= 0 && index < p.queue.Count ? p.queue[index] : null; if (q == null || p.owner != k.id) return new Check { ok = false, reason = "Nothing to cancel." };
        var removed = new List<ProvincesQueue>(); for (int i = 0; i < p.queue.Count; i++) if (i == index || (i > index && p.queue[i].b == q.b)) removed.Add(p.queue[i]);
        foreach (var x in removed)
        {
            double f = ReferenceEquals(x, p.queue[0]) && x.left < x.days ? 0.6 : 1; addRes(k.res, x.cost, f);
            if (x.baron != 0 && !double.IsNaN(x.baron)) { p.purse = Or(p.purse, 0) + x.baron * f; Coin.toPeople(state, k, -x.baron * f); }
        }
        p.queue = p.queue.Where(x => !removed.Contains(x)).ToList();
        return new Check { ok = true, removed = removed.Count };
    }
    static readonly NumMap VALUE = NumMap.Of(("gold", 1), ("wood", 0.7), ("stone", 0.9), ("iron", 1.4), ("food", 0.5));
    public static double hurryCost(World state, Kingdom k, Province p)
    {
        var q = p.queue.Count > 0 ? p.queue[0] : null; if (q == null) return 0;
        double v = 0; foreach (var kv in q.cost) v += Or(kv.Value, 0) * VALUE.Get(kv.Key, 1);
        return Math.Ceiling(v * 1.5 * Math.Max(0, q.left) / Math.Max(1, q.days)) + 50;
    }
    public static Check hurryConstruction(World state, Kingdom k, Province p)
    {
        if (k.isPlayer && !k.autoManage && Autonomy.isAutonomous(k, p)) return new Check { ok = false, reason = Autonomy.managedReason(state, p) };
        var q = p.queue.Count > 0 ? p.queue[0] : null; if (q == null || p.owner != k.id || p.controller != k.id) return new Check { ok = false, reason = "Nothing is being built." };
        double c = hurryCost(state, k, p);
        if (k.res["gold"] < c) return new Check { ok = false, reason = $"Hurrying costs {Str(c)} gold." };
        k.res["gold"] -= c; q.left = 0.01;
        return new Check { ok = true, gold = c };
    }
    public readonly record struct Done(int pid, string b, double level);
    public static List<Done> constructionTick(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("constructionTick");
        var done = new List<Done>();
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid];
            if (p.queue.Count == 0 || p.controller != k.id) continue;
            if (p.happiness < 10 && p.unrest > 50) continue;
            var q = p.queue[0];
            q.left -= 1 + Workforce.constructionBonus();
            if (q.left <= 0)
            {
                p.queue.RemoveAt(0);
                p.buildings[q.b] = q.level;
                if (q.level > BUILDINGS[q.b].max) k.prestige = Or(k.prestige, 0) + CAP_PRESTIGE;
                if (q.b == "fortress") p.wallHp = 0;
                if (q.b == "harbor") History.bump(state, "naval.harborLevels", 1, k);
                done.Add(new Done(pid, q.b, q.level));
            }
        }
        return done;
    }
}
