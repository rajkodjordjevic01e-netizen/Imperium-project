namespace Imperium.Sim;

/// <summary>
/// 2.0.4 army camps (Rajko). "Make camp" costs 5,000 gold, 1,500 wood, 2,000 stone and 1,000 iron; anywhere on land except the
/// realm's own capital, enemy land included. Pitching takes 2 days, breaking 1; a camped army cannot march. In camp, supply falls
/// half as fast and the army refills toward its original strength by 0.5% of it a day at half the recruit price (full rate on own
/// or allied land or with a supply path, half rate deep in enemy land). An army caught on its first camp day fights at -10%.
/// A camp left empty stands 5 more days (any army of the realm may reuse it for free), then it is gone.
/// </summary>
public static class Camps
{
    public static readonly NumMap COST = NumMap.Of(("gold", 5000.0), ("wood", 1500.0), ("stone", 2000.0), ("iron", 1000.0));
    public const double SETUP_DAYS = 2, BREAK_DAYS = 1, LINGER_DAYS = 5, SUPPLY_DRAIN = 0.5, REGEN = 0.005, PRICE = 0.5, ENEMY_RATE = 0.5, FRESH_PENALTY = 0.10;

    public static bool camped(Army a) => a?.camp != null;
    /// <summary>The first day after the order: the camp is half pitched and the army fights at -10%.</summary>
    public static bool fresh(World s, Army a) => a?.camp != null && a.camp.stage == "setup" && s.day - a.camp.since < 1;
    public static bool up(Army a) => a?.camp?.stage == "up";
    /// <summary>Strength the army regenerates toward: its largest size per unit type (lowered when troops are split off or dismissed).</summary>
    public static double original(Army a) { double n = 0; if (a.peak != null) foreach (var kv in a.peak) n += kv.Value; return Math.Max(n, Combat.unitCount(a.units)); }
    public static void notePeak(Army a)
    {
        a.peak ??= new NumMap();
        foreach (var kv in a.units) if (kv.Value > a.peak[kv.Key]) a.peak[kv.Key] = kv.Value;
    }
    /// <summary>After troops leave the army on purpose (split, dismiss, cap attrition) the lost share is no longer "original".</summary>
    public static void lowerPeak(Army a) { if (a?.peak == null) return; foreach (var t in a.peak.Keys()) a.peak[t] = Math.Min(a.peak[t], Or(a.units[t], 0)); }

    public static bool freeCampAt(World s, Kingdom k, Province p) => p.armyCamp != null && p.armyCamp.owner == k.id;
    public static Res canCamp(World s, Army a)
    {
        var k = s.K(a.owner);
        if (k == null) return Res.No("Only a realm's armies make camp.");
        if (a.camp != null) return Res.No("The army is already in camp.");
        if (Armies.isFedArmy(a)) return Res.No("The Federation Army does not make camp.");
        if (Reinforce.isColumn(a)) return Res.No("Reinforcements on the march cannot make camp.");
        if (a.embarked != null) return Res.No("The army is at sea.");
        if (a.path.Count > 0) return Res.No("Halt the army first.");
        var p = s.provinces[a.loc];
        if (p.id == k.capital) return Res.No("Camps cannot be made in your capital.");
        if (freeCampAt(s, k, p)) return Res.Ok();
        if (k.res["gold"] < 0) return Res.No("The treasury is in debt.");
        if (!hasRes(k.res, COST)) return Res.No("Not enough resources (5,000 gold, 1,500 wood, 2,000 stone, 1,000 iron).");
        return Res.Ok();
    }
    public static Res makeCamp(World s, Army a)
    {
        var c = canCamp(s, a); if (!c.ok) return c;
        var k = s.K(a.owner); var p = s.provinces[a.loc];
        if (freeCampAt(s, k, p)) { p.armyCamp.left = null; History.bump(s, "camps.reused", 1, k); }
        else { payRes(k.res, COST); p.armyCamp = new ProvinceCamp { owner = k.id, built = s.day }; History.bump(s, "camps.made", 1, k); }
        notePeak(a);
        a.camp = new ArmyCamp { pid = p.id, stage = "setup", since = s.day };
        a.task = a.siegeOf != null ? a.task : null;
        return Res.Ok();
    }
    public static Res breakCamp(World s, Army a)
    {
        if (a.camp == null) return Res.No("The army is not in camp.");
        if (a.camp.stage == "break") return Res.Ok();
        a.camp.stage = "break"; a.camp.since = s.day;
        History.bump(s, "camps.broken", 1, s.K(a.owner));
        return Res.Ok();
    }
    static void leave(World s, Army a)
    {
        var p = a.camp.pid >= 0 && a.camp.pid < s.provinces.Count ? s.provinces[a.camp.pid] : null; a.camp = null;
        if (p?.armyCamp == null) return;
        if (!Armies.armiesAt(s, p.id).Any(b => b.camp?.pid == p.id && b.owner == p.armyCamp.owner)) p.armyCamp.left ??= s.day;
    }
    /// <summary>Overrun: the army was beaten out of its camp, which burns at once.</summary>
    public static void overrun(World s, Army a)
    {
        if (a.camp == null) return;
        var p = s.provinces[a.camp.pid]; a.camp = null;
        if (p.armyCamp != null && !Armies.armiesAt(s, p.id).Any(b => b.camp?.pid == p.id)) { p.armyCamp = null; History.bump(s, "camps.destroyed"); }
    }

    /// <summary>Daily, after the armies moved and fought.</summary>
    public static void tick(World s)
    {
        foreach (var a in s.armies.Values())
        {
            if (a.owner < 0) continue;
            notePeak(a);
            if (a.camp == null) continue;
            if (a.loc != a.camp.pid || a.embarked != null) { leave(s, a); continue; }
            double days = s.day - a.camp.since;
            if (a.camp.stage == "setup" && days >= SETUP_DAYS) a.camp.stage = "up";
            else if (a.camp.stage == "break" && days >= BREAK_DAYS) { leave(s, a); continue; }
            if (a.camp.stage == "up") regenerate(s, a);
        }
        foreach (var p in s.provinces)
        {
            var c = p.armyCamp; if (c == null) continue;
            var K = s.K(c.owner);
            bool manned = Armies.armiesAt(s, p.id).Any(b => b.camp?.pid == p.id);
            if (!manned) c.left ??= s.day;
            bool razed = !manned && Armies.armiesAt(s, p.id).Any(b => Armies.hostile(s, c.owner, b.owner));
            if (K?.alive != true || razed || (c.left is double l && s.day - l >= LINGER_DAYS)) { p.armyCamp = null; History.bump(s, "camps.destroyed", 1, K); }
        }
    }

    public static double rate(World s, Army a)
    {
        var p = s.provinces[a.loc];
        bool own = p.controller is int c && (c == a.owner || Treaties.alliesOf(s, a.owner).Contains(c));
        return own || Reinforce.hasSupplyPath(s, a) ? 1 : ENEMY_RATE;
    }
    /// <summary>Half-price cost of n men of a type (recruit price, coin price level and iron milestones applied).</summary>
    public static NumMap regenCost(Kingdom k, string type, double n)
    {
        var cost = scaleRes(UNITS[type].cost, n * PRICE * Math.Max(0.5, 1 + Or(k.mods.Get("recruitCost", 0), 0)));
        if (cost["gold"] != 0 && !double.IsNaN(cost["gold"])) cost["gold"] *= Coin.priceLevel(k);
        Milestones.adjustCost(k, cost, false);
        return cost;
    }
    static void regenerate(World s, Army a)
    {
        var k = s.K(a.owner); if (k == null || a.peak == null) return;
        double now = Combat.unitCount(a.units), orig = original(a);
        double room = Math.Min(orig, Armies.armyCaps(s, k).size) - now; if (room < 1) return;
        double budget = Math.Min(room, Math.Max(1, Math.Floor(orig * REGEN * rate(s, a))));
        var missing = new List<(string t, double m)>(); double totM = 0;
        foreach (var kv in a.peak) { double m = kv.Value - Or(a.units[kv.Key], 0); if (m >= 1 && UNITS.ContainsKey(kv.Key) && !UNITS[kv.Key].noRecruit && !UNITS[kv.Key].holy) { missing.Add((kv.Key, m)); totM += m; } }
        if (totM <= 0) return;
        double added = 0;
        foreach (var (t, m) in missing)
        {
            double n = Math.Min(m, Math.Max(1, Math.Floor(budget * m / totM))); if (added + n > budget) n = budget - added; if (n < 1) continue;
            var cost = regenCost(k, t, n); if (!hasRes(k.res, cost)) continue;
            var plan = Armies.drawPlan(s, k, s.provinces[k.capital], t, n * UNITS[t].pop, k.provinces); if (plan == null) continue;
            payRes(k.res, cost);
            foreach (var kv in plan) { var q = s.provinces[kv.Key]; q.pop -= kv.Value; if (Strata.isNobleUnit(t)) q.nobles = Strata.nobles(q) - kv.Value; }
            a.units[t] = Or(a.units[t], 0) + n; added += n;
        }
        if (added > 0) History.bump(s, "camps.regenMen", added, k);
    }

    /// <summary>-10% for a side whose armies were caught on their first camp day (auto-resolve; the manual battlefield shows the camp).</summary>
    public static NumMap freshMods(World s, List<Army> side, NumMap mods)
    {
        if (side == null || !side.Any(a => fresh(s, a))) return mods;
        var m = mods.Clone();
        foreach (var key in new[] { "infAtt", "cavAtt", "rangedAtt", "unitHp" }) m[key] = Or(m[key], 0) - FRESH_PENALTY;
        return m;
    }
}

public sealed class ArmyCamp { public int pid; public string stage; public double since; }
public sealed class ProvinceCamp { public int owner; public double built; public double? left; }
public sealed partial class Army
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public ArmyCamp camp;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public NumMap peak;
}
public sealed partial class Province
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public ProvinceCamp armyCamp;
}
