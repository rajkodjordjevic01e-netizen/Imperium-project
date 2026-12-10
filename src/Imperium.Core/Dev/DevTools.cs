using System.Text.Json;
using System.Text.Json.Nodes;
using Imperium.Data;

namespace Imperium.Sim;

/// <summary>
/// Developer-mode AI decision log (1.2 dev/log.js). Lives on World._dev, never saved, never read by the game:
/// AiCore.decide appends its quiet decisions here when the log is on, so parity is untouched.
/// </summary>
public sealed class DevLog
{
    public readonly List<DevLogEntry> log = new(); public int max = 20000;
    public void Add(DevLogEntry e) { lock (log) { log.Add(e); if (log.Count > max) log.RemoveRange(0, log.Count - max); } }
    public List<DevLogEntry> Of(int kid, int tail) { lock (log) return log.Where(e => e.k == kid).TakeLast(tail).ToList(); }
}
public sealed record DevLogEntry(int day, int k, string kind, string choice, string why);

public sealed partial class World
{
    [System.Text.Json.Serialization.JsonIgnore] public DevLog _dev;
    /// <summary>1.2: set once god tools were used on this save (shown in dev mode; never changes the game).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool devUsed;
}

/// <summary>
/// Port of 1.4.7 src/dev/devtools.js: machine-readable insight into a running world. Pure reads (run under ReadScope);
/// nothing here changes the game. Returns JSON trees rounded to 2 decimals.
/// </summary>
public static class DevTools
{
    public static DevLog EnableDevLog(World s, int max = 20000) => s._dev ??= new DevLog { max = max };

    static double R(double v) => double.IsFinite(v) ? Math.Round(v * 100) / 100 : v;
    static JsonNode N(object o) => o == null ? null : JsonSerializer.SerializeToNode(o, o.GetType(), StateJson.Options);
    static JsonNode Round(JsonNode n)
    {
        static JsonNode Leaf(JsonNode x) => x is JsonValue v && v.TryGetValue<double>(out var d) ? JsonValue.Create(R(d)) : null;
        switch (n)
        {
            case JsonObject o: foreach (var key in o.Select(kv => kv.Key).ToList()) { var x = o[key]; if (Leaf(x) is JsonNode r) o[key] = r; else Round(x); } return o;
            case JsonArray a: for (int i = 0; i < a.Count; i++) { var x = a[i]; if (Leaf(x) is JsonNode r) a[i] = r; else Round(x); } return a;
            default: return Leaf(n) ?? n;
        }
    }
    static double Median(IEnumerable<double> xs) { var a = xs.Where(double.IsFinite).OrderBy(x => x).ToList(); return a.Count > 0 ? a[a.Count >> 1] : 0; }
    static JsonObject Map(IEnumerable<(string k, double v)> kv) { var o = new JsonObject(); foreach (var (k, v) in kv) o[k] = v; return o; }
    static bool InWar(War w, int kid) => w.active && (w.att.Contains(kid) || w.def.Contains(kid));

    /// <summary>Every kingdom modifier with the sources that add up to it.</summary>
    public static JsonObject ModTrace(World state, Kingdom k)
    {
        var trace = new List<(string source, string key, double value)>(); var m = Modifiers.computeMods(state, k, trace); var o = new JsonObject();
        foreach (var t in trace)
        {
            if (o[t.key] is not JsonObject e) o[t.key] = e = new JsonObject { ["total"] = m[t.key], ["from"] = new JsonArray() };
            ((JsonArray)e["from"]).Add(new JsonArray(t.source, t.value));
        }
        double tot = m["adminCapTotal"], ac = m["adminCap"];
        o["adminCapTotal"] = new JsonObject { ["total"] = tot, ["from"] = new JsonArray(new JsonArray("base", 4), new JsonArray("adminCap", ac), new JsonArray("Palace and Town Halls", tot - 4 - ac)) };
        return o;
    }

    /// <summary>Province: production chain, tax, workforce, happiness causes, strata, garrison, buildings.</summary>
    public static JsonNode ExplainProvince(World state, Province p)
    {
        var k = state.K(p.owner); bool cap = k != null && Economy.isCapital(state, p);
        var o = new JsonObject
        {
            ["id"] = p.id, ["name"] = p.name, ["terrain"] = p.terrain, ["climate"] = p.climate, ["river"] = p.river, ["coastal"] = p.coastal,
            ["owner"] = k?.name, ["controller"] = p.controller, ["capital"] = cap, ["pop"] = Math.Round(p.pop),
            ["nobles"] = Math.Round(Strata.nobles(p)), ["peasants"] = Math.Round(Strata.peasants(p)), ["nobleCap"] = Strata.nobleCap(p, cap),
            ["happiness"] = p.happiness, ["unrest"] = p.unrest, ["devastation"] = p.devastation,
        };
        if (k == null) { o["buildings"] = N(p.buildings); o["garrison"] = N(p.garrison); return Round(o); }
        var e = p.stats;   // the day's economy (provinceEconomy result); recomputing it here could seed worker plans
        if (e != null)
            o["economy"] = new JsonObject
            {
                ["labor"] = e.labor, ["jobs"] = e.jobs, ["employed"] = e.employed, ["unemployed"] = e.unemployed, ["workers"] = N(e.workers), ["prodPerDay"] = N(e.prod),
                ["taxPerDay"] = e.tax, ["taxLevel"] = e.taxLevel, ["happinessEfficiency"] = e.happyEff, ["riot"] = e.riot, ["rebellion"] = e.rebellion,
                ["overextensionPenalty"] = e.ox, ["housing"] = e.housing, ["foodUsePerDay"] = e.consumption?["food"] ?? 0,
            };
        o["happinessCauses"] = Map(Economy.happinessBreakdown(state, p, k));
        var b = new JsonObject();
        foreach (var kv in p.buildings) if (kv.Value != 0) b[kv.Key] = new JsonObject { ["level"] = kv.Value, ["max"] = C.BUILDINGS.ContainsKey(kv.Key) ? Buildings.maxLevelOf(kv.Key, cap) : 0, ["effectLevels"] = Economy.effLvl(p, kv.Key) };
        o["buildings"] = b;
        o["queue"] = new JsonArray((p.queue ?? new()).Select(q => (JsonNode)new JsonObject { ["b"] = q.b, ["level"] = q.level, ["daysLeft"] = q.left }).ToArray());
        o["garrison"] = new JsonObject { ["total"] = Combat.unitCount(p.garrison), ["free"] = N(FreeGarrison.freeGarrisonOf(k, p)), ["paid"] = N(FreeGarrison.paidGarrison(k, p)) };
        o["siege"] = p.siege != null ? new JsonObject { ["by"] = state.K(p.siege.by)?.name, ["since"] = p.siege.start } : null;
        return Round(o);
    }

    /// <summary>Developer-mode summary of a realm's mind (ai/explain.js mindSummary).</summary>
    public static JsonNode MindSummary(World state, Kingdom k)
    {
        var m = k.mind; if (m == null) return null;
        var plan = m.plan != null ? N(m.plan) as JsonObject : null; if (plan != null) plan["label"] = Ai.planLabel(state, m.plan);
        var raw = N(m) as JsonObject;
        JsonNode F(string f) => raw?[f]?.DeepClone();
        return new JsonObject
        {
            ["personality"] = new JsonObject { ["label"] = k.personality, ["tradition"] = N(k.tradition), ["weights"] = F("pers") },
            ["plan"] = plan, ["candidates"] = F("candidates") ?? new JsonArray(), ["knobs"] = F("knobs"), ["horizon"] = F("horizon"),
            ["money"] = new JsonObject { ["goldPrice"] = F("goldPrice"), ["rho"] = F("rho"), ["warChest"] = F("warChest"), ["armyTarget"] = F("armyTarget"), ["lastSpend"] = F("lastSpend") },
            ["homeFront"] = F("home"), ["stats"] = F("stats"), ["log"] = new JsonArray((m.log ?? new()).TakeLast(30).Select(x => N(x)).ToArray()),
        };
    }

    /// <summary>Kingdom: treasury flows, every modifier with its sources, stability causes, research, military, diplomacy, AI log.</summary>
    public static JsonNode ExplainKingdom(World state, Kingdom k, int logTail = 30)
    {
        var s = k.stats ?? new KingdomStats(); var caps = Armies.armyCaps(state, k);
        var armies = state.armies.Select(kv => kv.Value).Where(a => a.owner == k.id).ToList();
        double Mo(double v) => (double.IsFinite(v) ? v : 0) * 30;
        var prod = new JsonObject(); if (s.prod != null) foreach (var kv in s.prod) prod[kv.Key] = Mo(kv.Value);
        var rates = Research.researchRates(state, k);
        var o = new JsonObject
        {
            ["id"] = k.id, ["name"] = k.name, ["alive"] = k.alive, ["personality"] = k.personality, ["government"] = k.government, ["religion"] = k.religion, ["culture"] = k.culture,
            ["capital"] = k.capital >= 0 && k.capital < state.provinces.Count ? state.provinces[k.capital].name : null, ["provinces"] = k.provinces.Count, ["pop"] = s.pop,
            ["res"] = N(k.res), ["storage"] = k.storage,
            ["treasuryMonthly"] = new JsonObject
            {
                ["production"] = prod, ["tax"] = Mo(s.tax), ["armyGold"] = Mo(s.armyUpkeep?["gold"] ?? 0), ["garrisonGold"] = Mo(s.garrisonGold), ["fieldGold"] = Mo(s.fieldGold),
                ["fleetGold"] = Mo(s.fleetUpkeep), ["maintenance"] = Mo(s.maintenance), ["foodUse"] = Mo(s.foodUse), ["armyFood"] = Mo(s.armyUpkeep?["food"] ?? 0),
                ["tradeIncomeLastMonth"] = k.lastTradeIncome, ["treasuryMonthsOfIncome"] = k.res["gold"] / Math.Max(1, (s.prod?["gold"] ?? 0) * 30),
            },
            ["stability"] = new JsonObject { ["value"] = k.stability, ["causes"] = Map(Economy.stabilityBreakdown(state, k)) },
            ["legitimacy"] = k.legitimacy, ["prestige"] = k.prestige, ["honor"] = k.honor, ["warExhaustion"] = k.warExhaustion,
            ["overextension"] = Economy.overextension(state, k), ["modifiers"] = ModTrace(state, k),
            ["research"] = new JsonObject { ["rates"] = new JsonObject { ["civil"] = rates.civil, ["military"] = rates.military }, ["current"] = N(k.research), ["techs"] = N(k.techs) },
            ["military"] = new JsonObject
            {
                ["caps"] = new JsonObject { ["size"] = caps.size, ["count"] = caps.count },
                ["armies"] = new JsonArray(armies.Select(a => (JsonNode)new JsonObject
                {
                    ["id"] = a.id, ["at"] = state.provinces[a.loc].name, ["men"] = Combat.unitCount(a.units), ["units"] = N(a.units), ["morale"] = a.morale, ["supply"] = a.supply,
                    ["overCap"] = Combat.unitCount(a.units) > caps.size,
                }).ToArray()),
                ["soldiers"] = s.soldiers, ["garrison"] = s.garrison, ["power"] = Actions.militaryPower(state, k.id),
            },
            ["diplomacy"] = new JsonObject
            {
                ["wars"] = new JsonArray(state.wars.Where(w => InWar(w, k.id)).Select(w => (JsonNode)w.name).ToArray()),
                ["allies"] = Treaties.alliesOf(state, k.id).Count, ["vassals"] = Treaties.vassalsOf(state, k.id).Count,
            },
            ["recentActivity"] = new JsonArray((k.activity ?? new()).TakeLast(10).Select(x => N(x)).ToArray()),
            ["mind"] = MindSummary(state, k),
            ["aiLog"] = state._dev != null ? N(state._dev.Of(k.id, logTail)) : "enable with Ctrl+Shift+D",
        };
        return Round(o);
    }

    /// <summary>World aggregates of devtools.js snapshot() (the per-realm rows are left to the Run Journal).</summary>
    public static JsonNode WorldSnapshot(World state)
    {
        var alive = state.kingdoms.Where(k => k.alive).ToList();
        var rows = alive.Select(k =>
        {
            var s = k.stats ?? new KingdomStats();
            return (gold: k.res["gold"], income: (s.prod?["gold"] ?? 0) * 30, pop: s.pop, soldiers: s.soldiers, happy: Math.Round(s.happiness), stab: Math.Round(k.stability), gp: k.techs["gunpowder"]);
        }).ToList();
        var byFaith = new SortedDictionary<string, int>(); var byGroup = new SortedDictionary<string, int>();
        foreach (var p in state.provinces)
        {
            if (!string.IsNullOrEmpty(p.religion)) byFaith[p.religion] = byFaith.GetValueOrDefault(p.religion) + 1;
            if (!string.IsNullOrEmpty(p.culture)) { var g = Cultures.groupOf(p.culture); byGroup[g] = byGroup.GetValueOrDefault(g) + 1; }
        }
        var prices = new JsonObject(); if (state.market?.goods != null) foreach (var kv in state.market.goods) prices[kv.Key] = kv.Value.price;
        var o = new JsonObject
        {
            ["day"] = state.day, ["year"] = state.day / 365, ["devToolsUsed"] = state.devUsed,
            ["alive"] = alive.Count, ["pop"] = Math.Round(rows.Sum(x => x.pop)), ["gold"] = Math.Round(rows.Sum(x => x.gold)), ["soldiers"] = rows.Sum(x => x.soldiers),
            ["medianGold"] = Math.Round(Median(rows.Select(x => x.gold))), ["medianIncome"] = Median(rows.Select(x => x.income)),
            ["medianTreasuryMonths"] = Median(rows.Select(x => x.gold / Math.Max(1, x.income))), ["medianHappy"] = Median(rows.Select(x => x.happy)), ["medianStab"] = Median(rows.Select(x => x.stab)),
            ["activeWars"] = state.wars.Count(w => w.active), ["holyWarsTotal"] = state.wars.Count(w => w.holy), ["nobleRevolts"] = state.nobleRevolts,
            ["foundedFaiths"] = state.customFaiths?.Count ?? 0, ["leagues"] = state.leagues?.Sum(kv => kv.Value.members.Count) ?? 0,
            ["provincesByFaith"] = Map(byFaith.Select(kv => (kv.Key, (double)kv.Value))), ["cultureGroupsByProvince"] = Map(byGroup.Select(kv => (kv.Key, (double)kv.Value))),
            ["prices"] = prices, ["armies"] = state.armies.Count, ["fleets"] = state.fleets?.Count ?? 0, ["gunpowderRealms"] = rows.Count(x => x.gp > 0),
        };
        return Round(o);
    }

    public sealed record Violation(int day, string check, string msg);
    /// <summary>Structural and cross-system checks (devtools.js invariants). Empty list = healthy. Read-only: unlike 1.4.7 it does not
    /// remember which "from nothing" characters it already reported, so a caller that wants deltas passes <paramref name="fromNothingSeen"/>.</summary>
    public static List<Violation> Invariants(World s, double fromNothingSeen = 0)
    {
        var bad = new List<Violation>(); void V(string check, string msg) => bad.Add(new(s.day, check, msg));
        { double n = s.stats?.counts?["char_from_nothing"] ?? 0; if (n > fromNothingSeen) V("char-persistence", $"{n - fromNothingSeen} character(s) created without parents after world creation"); }
        foreach (var k in s.kingdoms)
        {
            foreach (var r in C.RESOURCES) if (!double.IsFinite(k.res[r])) V("finite-resources", $"{k.name} {r} is {k.res[r]}");
            if (!k.alive) { if (k.provinces.Count > 0) V("dead-owns-land", $"fallen {k.name} still owns provinces"); continue; }
            if (k.provinces.Count == 0) V("alive-owns-land", $"living {k.name} owns nothing");
            if (!k.provinces.Contains(k.capital)) V("capital-owned", $"{k.name} capital not owned");
            foreach (var pid in k.provinces) if (s.provinces[pid].owner != k.id) V("ownership-sync", $"{k.name} lists province {pid} owned by {s.provinces[pid].owner}");
            foreach (var r in new[] { "food", "wood", "stone", "iron" }) if (k.res[r] < -1) V("non-negative-goods", $"{k.name} negative {r} {k.res[r]}");
            if (!(k.stability >= 0 && k.stability <= 100)) V("stability-range", $"{k.name} stability {k.stability}");
            var caps = Armies.armyCaps(s, k); int n = s.armies.Count(kv => kv.Value.owner == k.id && kv.Value.fed == null && kv.Value.warband == null);
            if (n > caps.count + 1) V("army-count-cap", $"{k.name} has {n} armies, cap {caps.count}");
        }
        foreach (var p in s.provinces)
        {
            if (!(p.pop >= 0) || !double.IsFinite(p.pop)) V("pop-finite", $"province {p.name} pop {p.pop}");
            if (p.owner != null && s.K(p.owner)?.provinces.Contains(p.id) != true) V("ownership-sync", $"province {p.name} owner {p.owner} does not list it");
            if (p.garrison != null) foreach (var kv in p.garrison) if (!(kv.Value >= 0)) V("garrison-count", $"province {p.name} garrison {kv.Key}={kv.Value}");
            if (!double.IsNaN(p.nobles) && (!(p.nobles >= 0) || p.nobles > p.pop + 1)) V("strata", $"province {p.name} nobles {p.nobles} pop {p.pop}");
            bool cap = s.K(p.owner)?.capital == p.id;
            foreach (var kv in p.buildings) if (C.BUILDINGS.ContainsKey(kv.Key) && kv.Value > Buildings.maxLevelOf(kv.Key, true)) V("level-cap", $"province {p.name} {kv.Key} level {kv.Value}");
            foreach (var q in p.queue ?? new()) if (!C.BUILDINGS.ContainsKey(q.b) || q.level > Buildings.maxLevelOf(q.b, cap)) V("queue-valid", $"province {p.name} queued {q.b} {q.level}");
        }
        foreach (var (id, a) in s.armies)
        {
            if (a.loc < 0 || a.loc >= s.provinces.Count) V("army-location", $"army {id} at invalid location");
            if (a.units != null) foreach (var kv in a.units) if (!(kv.Value >= 0)) V("army-units", $"army {id} {kv.Key}={kv.Value}");
            var K = s.K(a.owner);
            if (a.owner >= 0 && K?.alive != true) V("army-owner-alive", $"army {id} owned by fallen realm");
            else if (a.owner >= 0) { var cap = Armies.sizeCapOf(s, a); if (Combat.unitCount(a.units) > cap + 1) V("army-size-cap", $"{(a.fed != null ? "Federation Army of " : "")}{K.name} army {id} {Combat.unitCount(a.units)} men, cap {cap}"); }
        }
        foreach (var w in s.wars) if (w.active) foreach (var kid in w.att.Concat(w.def)) if (s.K(kid)?.alive != true) V("war-participants", $"war {w.name} has fallen participant {kid}");
        return bad;
    }
}
