namespace Imperium.Sim;

/// <summary>2.0.3 recruit into an army (approved by Rajko 2026-12-10). Units are raised at the nearest province that can
/// train them, then march to the army as a visible column ("Reinforcements for ...") that enemies can intercept. Cost
/// +3% per day of travel (cap +30%). They join at 80% morale (morale recovers about 1 a day in supply). In enemy land the
/// army needs a supply path: a chain of provinces held by the realm or its allies back to its own land. AI uses the same rules.
/// The column is an army with task "reinforce" (target = army id); it does not count against the field-army cap.</summary>
public static class Reinforce
{
    public const double PER_DAY = 0.03, CAP = 0.30, MORALE = 0.8; public const int SEARCH = 10;
    public static bool isColumn(Army a) => a?.task?.type == "reinforce";
    public static string destOf(Army a) => "army:" + a.id;
    public static int? targetOfDest(string dest) => dest != null && dest.StartsWith("army:") && int.TryParse(dest[5..], out var id) ? id : null;

    /// <summary>A supply path: the army stands in land held by the realm or an ally, or such land links it to the realm's own provinces.</summary>
    public static bool hasSupplyPath(World s, Army a)
    {
        var allies = Treaties.alliesOf(s, a.owner);
        bool friendly(Province p) => p.controller is int c && (c == a.owner || allies.Contains(c));
        var start = s.provinces[a.loc]; if (friendly(start)) return true;
        var seen = new HashSet<int> { a.loc }; var q = new Queue<int>(); q.Enqueue(a.loc);
        while (q.Count > 0)
        {
            var p = s.provinces[q.Dequeue()];
            foreach (var n in p.neighbors)
            {
                if (!seen.Add(n.id)) continue; var np = s.provinces[n.id];
                if (!friendly(np)) continue;
                if (np.owner == a.owner && np.controller == a.owner) return true;
                q.Enqueue(n.id);
            }
        }
        return false;
    }

    public sealed class Plan : Res { public Province from; public double trainDays, travelDays, mult; public NumMap cost; public List<int> path; }

    static double travelDays(World s, Kingdom k, List<int> path, int from, string type)
    {
        double cost = 0; int at = from; foreach (var n in path) { cost += Armies.edgeCost(s, at, n); at = n; }
        double speed = UNITS[type].speed * (1 + Or(k.mods.Get("speed", 0), 0));
        return Math.Ceiling(cost / Math.Max(0.5, speed));
    }
    static double incoming(World s, Army a)
    {
        double n = 0;
        foreach (var x in s.armies.Values()) if (isColumn(x) && x.task.target == a.id) n += Combat.unitCount(x.units);
        foreach (var pid in s.K(a.owner)?.provinces ?? new List<int>()) foreach (var q in s.provinces[pid].recruitQueue) if (targetOfDest(q.dest) == a.id) n += q.count;
        return n;
    }

    /// <summary>Where and at what price count men of this type would be raised for army a (the quickest province to reach it).</summary>
    public static Plan plan(World s, Kingdom k, Army a, string type, double count)
    {
        Plan no(string why) => new Plan { ok = false, reason = why };
        if (a == null || a.owner != k.id || a.fed != null || a.warband != null || isColumn(a)) return no("Only your own armies can take recruits.");
        if (a.embarked != null) return no("The army is at sea.");
        count = Math.Floor(count); if (count <= 0) return no("Choose how many to recruit.");
        var d = UNITS[type]; if (d == null || d.noRecruit) return no("This unit cannot be recruited.");
        double room = Armies.armyCaps(s, k).size - Combat.unitCount(a.units) - incoming(s, a);
        if (count > room) return no($"The army has room for {Str(Math.Max(0, room))} more men (including those already on the way).");
        if (!hasSupplyPath(s, a)) return no("No supply path: the army stands in enemy land cut off from your provinces and your allies'.");
        var P = s.provinces; var at = P[a.loc];
        var cands = k.provinces.Select(id => P[id]).Where(p => p.controller == k.id).OrderBy(p => Hypot(p.cx - at.cx, p.cy - at.cy)).ThenBy(p => p.id).ToList();
        Plan best = null; string firstWhy = null; int tried = 0;
        foreach (var p in cands)
        {
            var c = Armies.canRecruit(s, k, p, type, count, new List<int> { p.id });
            if (!c.ok && c.reason != "Not enough resources.") { firstWhy ??= c.reason; continue; }
            var path = p.id == a.loc ? new List<int>() : Armies.findPath(s, k.id, p.id, a.loc);
            if (path == null) { firstWhy ??= $"No road from {p.name} to the army."; continue; }
            double tdays = travelDays(s, k, path, p.id, type), mult = 1 + Math.Min(CAP, PER_DAY * tdays);
            var cost = scaleRes(c.cost ?? NumMap.Of(), mult);
            var pl = new Plan { ok = true, from = p, trainDays = c.days, travelDays = tdays, mult = mult, cost = cost, path = path };
            if (best == null || pl.trainDays + pl.travelDays < best.trainDays + best.travelDays) best = pl;
            if (++tried >= SEARCH) break;
        }
        if (best == null) return no(firstWhy ?? "No province of yours can train these troops.");
        if (!hasRes(k.res, best.cost)) return new Plan { ok = false, reason = "Not enough resources.", from = best.from, trainDays = best.trainDays, travelDays = best.travelDays, mult = best.mult, cost = best.cost };
        return best;
    }

    /// <summary>Pay, draw the men from the chosen province and start their training there; they march out when trained.</summary>
    public static Plan recruit(World s, Kingdom k, Army a, string type, double count)
    {
        var pl = plan(s, k, a, type, count); if (!pl.ok) return pl;
        var p = pl.from; var c = Armies.canRecruit(s, k, p, type, count, new List<int> { p.id }); if (!c.ok) return new Plan { ok = false, reason = c.reason };
        payRes(k.res, pl.cost);
        if (UNITS[type].pietyCost is double pc && pc != 0) k.piety -= pc * Math.Floor(count);
        foreach (var kv in c.plan)
        {
            var q = s.provinces[kv.Key]; double n = kv.Value; q.pop -= n; if (Strata.isNobleUnit(type)) q.nobles = Strata.nobles(q) - n;
            q.happiness = Math.Max(0, q.happiness - Math.Min(5, n / Math.Max(1, q.pop) * 100 * 0.3));
        }
        p.recruitQueue.Add(new ProvincesRecruitQueue { type = type, count = Math.Floor(count), left = c.days, days = c.days, dest = destOf(a), cost = pl.cost, pop = c.popNeed, from = c.plan });
        return pl;
    }

    /// <summary>Training done: the men leave as a column bound for the army (or stay in the garrison if it is gone).</summary>
    public static void muster(World s, Kingdom k, Province p, ProvincesRecruitQueue q)
    {
        var a = targetOfDest(q.dest) is int id ? s.armies[id] : null;
        if (a == null || a.owner != k.id) { p.garrison[q.type] = Or(p.garrison[q.type], 0) + q.count; return; }
        var col = Armies.createArmy(s, k, p.id, NumMap.Of((q.type, q.count)), $"Reinforcements for {a.name}");
        col.morale = MORALE * (100 + Or(k.mods.Get("morale", 0), 0)); col.stance = "defend";
        col.task = new ArmiesTask { type = "reinforce", target = a.id };
        col.path = Armies.findPath(s, k.id, p.id, a.loc) ?? new List<int>();
        History.bump(s, "reinforce.columns", 1, k);
    }

    /// <summary>Daily: columns follow their army and join it on arrival.</summary>
    public static void columnsTick(World s)
    {
        foreach (var col in s.armies.Values())
        {
            if (!isColumn(col) || col.embarked != null || col.inBattle) continue;
            var a = s.armies[col.task.target];
            if (a == null || a.owner != col.owner || a.embarked != null) { col.task = null; col.name = col.name.Replace("Reinforcements for ", "Reinforcements of "); continue; }   // the army is gone: the column becomes an army of its own
            if (col.loc == a.loc)
            {
                double room = Armies.armyCaps(s, s.K(col.owner)).size - Combat.unitCount(a.units), men = Combat.unitCount(col.units);
                double take = Math.Max(0, Math.Min(room, men)); if (take <= 0) { col.task = null; continue; }
                double share = take / Math.Max(1, men), mA = Combat.unitCount(a.units);
                foreach (var t in col.units.Keys()) { double n = Math.Floor(col.units[t] * share); if (n <= 0) continue; a.units[t] = Or(a.units[t], 0) + n; col.units[t] -= n; }
                a.morale = (a.morale * mA + col.morale * take) / Math.Max(1, mA + take);
                History.bump(s, "reinforce.joined", take, s.K(col.owner));
                if (Combat.unitCount(col.units) <= 0) { Armies.releaseGeneral(s, col); s.armies.Remove(col.id); } else col.task = null;
                continue;
            }
            int dest = col.path.Count > 0 ? col.path[^1] : col.loc;
            if (dest != a.loc && (col.path.Count == 0 || (s.day + col.id) % 3 == 0)) { var np = Armies.findPath(s, col.owner, col.loc, a.loc) ?? new List<int>(); if (np.Count == 0 || col.path.Count == 0 || np[0] != col.path[0]) col.progress = 0; col.path = np; }
        }
    }
}
