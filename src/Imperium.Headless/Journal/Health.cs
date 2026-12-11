#nullable disable
using System.Text.Json.Nodes;
using Imperium.Core;
using Imperium.Sim;

namespace Imperium.Headless.Journal;

/// <summary>Green / amber / red checks (health.js) against the 1.4.7 targets table (data/journal-targets.js), unchanged.</summary>
public static class Health
{
    public static readonly Dictionary<string, string> LABEL = new()
    {
        ["invariants"] = "Invariant violations", ["determinism"] = "Save/load gives an identical game", ["charsFromNothing"] = "Characters appearing from nothing",
        ["armyOverCap"] = "Armies over a size or count cap 60+ days (amber at 30)", ["landless"] = "Realm alive with no provinces, or fallen realm owning land",
        ["msPerDay"] = "Average ms per game day (whole run)", ["slowestDay"] = "Slowest single day (ms)",
        ["priceAtLimit"] = "A good at its world price cap or floor (years in a row)", ["debtShare"] = "Realms in debt (%) (shown only: debt is allowed)", ["treasuryMonths"] = "Median gold reserve (months of income)",
        ["corruptionShare"] = "Median corruption (% of gross income)", ["coinBooks"] = "Coin books off (% of world coin)", ["foodMonths"] = "Median food stock (months of use)",
        ["famineShare"] = "Provinces in famine (%)", ["popGrowth"] = "World population growth per year, 5-year average (%)",
        ["goalCompletion"] = "AI wars ended with aim met (%)", ["warGuard"] = "AI wars declared with the Home Front guard breached", ["noGoalShare"] = "AI realms with no goal for 5+ years (%)",
        ["warWithoutAim"] = "AI war declared without an aim", ["largestShare"] = "Largest realm's share of owned provinces (%)",
        ["realmsAlive"] = "Realms alive (scaled to the starting count; bands are for 41 at start)", ["quietYears"] = "Years with no war anywhere (flag only)", ["firstGunpowder"] = "First gunpowder realm (year)",
        ["vaultInCapital"] = "Federation vault in a capital (2.2.1: never)", ["cityProtectors"] = "City state with more than 2 protectors", ["legendaryNoStreak"] = "Legendary General without 5 straight wins",
    };
    static readonly Dictionary<string, int> RANK = new() { ["green"] = 0, ["amber"] = 1, ["red"] = 2, ["info"] = -1 };
    static string Up(double v, double amber, double red) => v >= red ? "red" : v >= amber ? "amber" : "green";
    static string Band(double v, double g0, double g1, double a0, double a1) => v >= g0 && v <= g1 ? "green" : v >= a0 && v <= a1 ? "amber" : "red";
    static object Rnd(object v) => v is double d && double.IsFinite(d) ? Math.Floor(d * 100 + 0.5) / 100 : v;

    public sealed class H
    {
        public string label, status = "green", worst = "green", where; public object value;
        public Dictionary<string, int> samples = new() { ["green"] = 0, ["amber"] = 0, ["red"] = 0 };
        public Dictionary<string, JsonObject> first = new();
        public JsonObject ToJson()
        {
            var f = new JsonObject(); foreach (var (k, v) in first) f[k] = v.DeepClone();
            return new JsonObject { ["label"] = label, ["status"] = status, ["worst"] = worst, ["value"] = RunJournal.Node(value, false), ["samples"] = new JsonObject { ["green"] = samples["green"], ["amber"] = samples["amber"], ["red"] = samples["red"] }, ["first"] = f, ["where"] = where };
        }
    }

    public static void Judge(RunJournal J, string id, string status, object value, string where = null)
    {
        if (!J.health.TryGetValue(id, out var h)) J.health[id] = h = new H { label = LABEL.GetValueOrDefault(id, id) };
        h.status = status; h.value = value; h.where = where;
        if (h.samples.ContainsKey(status)) h.samples[status]++;
        if (RANK[status] > RANK[h.worst]) h.worst = status;
        if ((status == "amber" || status == "red") && !h.first.ContainsKey(status))
        {
            h.first[status] = new JsonObject { ["year"] = J.curYear, ["day"] = J.curDay, ["value"] = RunJournal.Node(Rnd(value), false), ["where"] = where };
            J.flags.Add(new JsonObject { ["year"] = J.curYear, ["day"] = J.curDay, ["check"] = id, ["status"] = status, ["value"] = RunJournal.Node(Rnd(value), false), ["where"] = where });
        }
    }

    public static void Monthly(World s, RunJournal J, Ctx c, List<DevTools.Violation> inv)
    {
        var real = inv.Where(x => x.check != "army-size-cap" && x.check != "army-count-cap" && x.check != "dead-owns-land" && x.check != "alive-owns-land" && x.check != "char-persistence").ToList();
        J.invariants += real.Count;
        foreach (var x in real) if (J.invSamples.Count < 50) J.invSamples.Add($"y{J.curYear} d{s.day}: {x.check}: {x.msg}");
        Judge(J, "invariants", J.invariants >= 1 ? "red" : "green", J.invariants, real.Count > 0 ? $"{real[0].check}: {real[0].msg}" : null);
        J.armyOverCap = J.over60.Count; // 2.0.1: over a cap is allowed while attrition works; 30+ days amber, 60+ days red
        Judge(J, "armyOverCap", J.over60.Count > 0 ? "red" : J.over30.Count > 0 ? "amber" : "green", (double)J.over60.Count, J.over60.Count > 0 ? J.overWhere60 : J.overWhere30);
        var land = inv.Where(x => x.check == "dead-owns-land" || x.check == "alive-owns-land").ToList(); J.landless += land.Count;
        Judge(J, "landless", J.landless >= 1 ? "red" : "green", J.landless, land.FirstOrDefault()?.msg);
        double fromNothing = s.stats?.counts?.Get("char_from_nothing", 0) ?? 0;
        Judge(J, "charsFromNothing", fromNothing >= 1 ? "red" : "green", fromNothing);

        var debtors = c.alive.Where(k => k.res["gold"] < 0).ToList();
        double debt = 100.0 * debtors.Count / Math.Max(1, c.alive.Count);
        Judge(J, "debtShare", "green", debt,   // 2.0.1 (Rajko): debt is allowed; shown, never flagged
 debtors.Count > 0 ? string.Join(", ", debtors.Take(3).Select(k => k.name)) : null);
        var fam = c.owned.Where(p => p.famine > 0).ToList();
        double famine = 100.0 * fam.Count / Math.Max(1, c.owned.Count);
        Judge(J, "famineShare", Up(famine, 5, 15), famine, fam.Count > 0 ? $"{fam.Count} provinces, e.g. {string.Join(", ", fam.Take(3).Select(p => p.name))}" : null);

        foreach (var w in s.wars)
        {
            if (!J.seenWars.Add(w.id)) continue;
            var L = w.attLeader >= 0 && w.attLeader < s.kingdoms.Count ? s.kingdoms[w.attLeader] : null;
            if (w.goal is "civil_war" or "independence" or "private" || L == null || L.isPlayer) continue;
            if (w.cb?.type is CityStates.DEFEND_CB or Influence.RFI_CB) continue; // 2.2.3: city-state wars carry their aim in the casus belli
            if (!(w.aiGoal != null && w.aiGoal.Count > 0)) { J.noAim++; J.noAimWars.Add($"{w.name ?? "war"} (y{J.curYear})"); }
        }
        Judge(J, "warWithoutAim", J.noAim >= 1 ? "red" : "green", J.noAim, J.noAimWars.FirstOrDefault());

        // 2.2.3 rule checks for 2.x features
        var caps = new HashSet<int>(c.alive.Select(k => k.capital));
        var vc = (s.federations ?? new()).Where(f => f.vault?.pid is int v && caps.Contains(v)).ToList();
        if (Vaults.on(s)) Judge(J, "vaultInCapital", vc.Count > 0 ? (J.vaultCapMonths++ >= 1 ? "red" : "amber") : "green", (double)vc.Count, vc.FirstOrDefault()?.name);
        if (vc.Count == 0) J.vaultCapMonths = 0;
        var cp = CityStates.all(s).Where(p => p.cityState.protectors.Count > 2).ToList();
        Judge(J, "cityProtectors", cp.Count > 0 ? "red" : "green", (double)cp.Count, cp.FirstOrDefault()?.cityState.name);
        var bad = new List<string>(); foreach (var (_, ch) in s.chars) if (ch.alive && ch.traits != null && ch.traits.Contains(LegendaryGeneral.TRAIT) && ch.winStreak < LegendaryGeneral.STREAK) bad.Add(ch.name);
        Judge(J, "legendaryNoStreak", bad.Count > 0 ? "red" : "green", (double)bad.Count, bad.FirstOrDefault());

        int stale = 0, n = 0; var staleNames = new List<string>();
        foreach (var k in c.alive)
        {
            if (k.mind == null || k.isPlayer) continue; n++;
            if (k.mind.plan != null || !J.lastGoal.ContainsKey(k.id)) J.lastGoal[k.id] = s.day;
            if (s.day - J.lastGoal[k.id] >= 5 * 365) { stale++; staleNames.Add(k.name); }
        }
        double ng = 100.0 * stale / Math.Max(1, n);
        Judge(J, "noGoalShare", Up(ng, 10, 25), ng, staleNames.Count > 0 ? string.Join(", ", staleNames.Take(3)) : null);

        Kingdom big = null; foreach (var k in c.alive) if (big == null || k.provinces.Count > big.provinces.Count) big = k;
        double share = big != null ? 100.0 * big.provinces.Count / Math.Max(1, c.owned.Count) : 0;
        Judge(J, "largestShare", Up(share, 25, 40), share, big?.name);
        double alive = c.alive.Count, scale = (RunJournal.D(J.meta["ai"]) is double ai ? ai + 1 : 41) / 41;
        Judge(J, "realmsAlive", alive < 8 * scale ? "red" : alive < 15 * scale ? "amber" : "green", alive);
    }

    static double? Num(JsonNode n) => RunJournal.D(n);

    public static void Yearly(World s, RunJournal J, Ctx c, JsonObject row)
    {
        var world = row["world"].AsObject(); var realm = row["realm"].AsObject();
        double? Med(string k) => realm[k] is JsonObject o ? Num(o["med"]) : null;
        var pb = world["economy.priceBand"] as JsonObject ?? new JsonObject();
        int worstStreak = 0; string worstGood = null; var atLimit = new List<string>();
        foreach (var (g, xn) in pb)
        {
            var x = Num(xn); if (x == null) continue;
            string at = x >= 0.98 ? "cap" : x <= 0.02 ? "floor" : null;
            var st = J.streaks.GetValueOrDefault(g, (0, null));
            st.n = at != null && at == st.at ? st.n + 1 : at != null ? 1 : 0; st.at = at; J.streaks[g] = st;
            if (st.n > worstStreak) { worstStreak = st.n; worstGood = $"{g} at its {at}"; }
            if (st.n > 0) atLimit.Add($"{g} {at} {st.n}y");
        }
        if (atLimit.Count > 1) worstGood = string.Join(", ", atLimit);
        Judge(J, "priceAtLimit", worstStreak >= 5 ? "red" : worstStreak >= 2 ? "amber" : "green", (double)worstStreak, worstGood);

        if (Med("economy.treasuryMonths") is double tm) Judge(J, "treasuryMonths", Band(tm, 2, 12, 0.5, 24), tm);
        if (Med("economy.corruptionShare") is double cs) Judge(J, "corruptionShare", cs >= 25 ? "red" : cs >= 10 ? "amber" : "green", cs);
        if (Num(world["economy.coinBooksError"]) is double cb) Judge(J, "coinBooks", Math.Abs(cb) >= 1 ? "red" : Math.Abs(cb) >= 0.1 ? "amber" : "green", cb);
        if (Med("economy.foodMonths") is double fm) Judge(J, "foodMonths", fm < 0.25 ? "red" : fm >= 1 && fm <= 12 ? "green" : "amber", fm);

        var pops = J.yearly.Select(r => Num(r["world"]["population.worldPop"]) ?? 0).ToList();
        if (pops.Count >= 6)
        {
            double a = pops[^6], b = pops[^1];
            double g = a > 0 ? 100 * (Math.Pow(b / a, 1.0 / 5) - 1) : 0;
            Judge(J, "popGrowth", Band(g, 0, 3, -2, 5), g);
        }
        if (world["ai.goalOutcomes"] is JsonObject go && (Num(go["done"]) ?? 0) + (Num(go["failed"]) ?? 0) >= 20)
        {
            double pc = Num(world["ai.goalCompletion"]) ?? 0;
            Judge(J, "goalCompletion", pc >= 50 && pc <= 100 ? "green" : pc >= 30 ? "amber" : "red", pc);
        }
        if (Num(world["ai.guardBreachDeclared"]) is double gb) Judge(J, "warGuard", gb >= 1 ? "red" : "green", gb);
        J.quiet = (Num(world["war.activeWars"]) ?? 0) > 0 ? 0 : J.quiet + 1;
        Judge(J, "quietYears", J.quiet >= 20 ? "amber" : "green", (double)J.quiet);
        if ((Num(world["research.gunpowderRealms"]) ?? 0) > 0 && J.firstGunpowder == null)
        {
            int y = RunJournal.I(row["year"]); J.firstGunpowder = y;
            var who = c.alive.FirstOrDefault(k => (k.techs?.Get("gunpowder", 0) ?? 0) > 0);
            Judge(J, "firstGunpowder", y >= 90 ? "green" : y >= 70 ? "amber" : "red", (double)y, who?.name);
        }
        double slow = Num(world["engine.slowestDay"]) ?? 0;
        Judge(J, "slowestDay", Up(slow, 150, 400), slow, $"day {J.slowDay}");
    }

    public static void End(RunJournal J, double avgMsPerDay, bool deterministic, List<string> detDiffs)
    {
        Judge(J, "msPerDay", Up(avgMsPerDay, 25, 40), avgMsPerDay);
        Judge(J, "determinism", deterministic ? "green" : "red", deterministic ? "yes" : "no", deterministic ? null : string.Join("; ", (detDiffs ?? new()).Take(3)));
        if (J.firstGunpowder == null) Judge(J, "firstGunpowder", "green", "none");
    }
}
