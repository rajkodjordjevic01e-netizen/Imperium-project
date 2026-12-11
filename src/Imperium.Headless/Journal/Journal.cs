#nullable disable
using System.Diagnostics;
using System.Globalization;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Imperium.Core;
using Imperium.Sim;

namespace Imperium.Headless.Journal;

/// <summary>Run Journal for 2.0 (port of 1.4.7 src/dev/journal): parameters at the start, a yearly row of every metric
/// (realm metrics as min / median / max), a per-realm table every 10 years, notable events, green / amber / red health
/// checks, and at the end a one-page report compared with the previous run on the same world settings. Files and their
/// layout are the 1.4.7 ones, so 1.4.7 and 2.0 runs sit in the same journal folder and compare directly.</summary>
public sealed class RunJournal : IJournalHook
{
    public const int MAX_EVENTS = 30000;
    public static readonly HashSet<string> NOTABLE = new() { "war", "peace", "conquest", "fall", "eliminated", "rebellion", "independence", "coalition", "treaty_broken",
        "government", "transfer", "annexation", "victory", "assassination", "capital", "private_war", "federation", "colony", "intervention", "nobles", "crown", "regency", "inheritance" };
    public const string TARGETS_STATUS = "proposed";

    public int run; public string id, root, dir, prev, paramsHash; public int paramCount; public JsonObject meta;
    public int curYear, curDay, slowDay;
    public List<JsonObject> yearly = new(); public JsonArray decades = new(); public List<JsonObject> events = new();
    public SortedDictionary<string, double> eventCounts = new(StringComparer.Ordinal); public int eventsDropped;
    public Dictionary<string, Health.H> health = new(); public JsonArray flags = new();
    public double invariants, armyOverCap, landless, noAim, landChanges; public List<string> invSamples = new(), noAimWars = new();
    public HashSet<int> seenWars = new(); public Dictionary<int, double> lastGoal = new(); public Dictionary<string, (int n, string at)> streaks = new();
    public int? firstGunpowder; public int quiet; public int vaultCapMonths; public int?[] owners;
    public double yearMs, yearMax; public int yearDays, yearMaxDay; public double totalMs; public int days;
    public Dictionary<string, string> metricErrors = new();
    readonly Stopwatch wall = Stopwatch.StartNew();

    public static double? D(JsonNode n) { if (n is not JsonValue v) return null; if (v.TryGetValue<double>(out var d)) return d; if (v.TryGetValue<int>(out var i)) return i; if (v.TryGetValue<long>(out var l)) return l; if (v.TryGetValue<System.Text.Json.JsonElement>(out var e) && e.ValueKind == System.Text.Json.JsonValueKind.Number) return e.GetDouble(); return null; }
    public static int I(JsonNode n) => (int)(D(n) ?? 0);
    static double R2(double v) => double.IsFinite(v) ? Math.Floor(v * 100 + 0.5) / 100 : v;
    static JsonObject ReadJson(string f) { try { return JsonNode.Parse(File.ReadAllText(f)) as JsonObject; } catch { return null; } }
    static readonly JsonSerializerOptions Pretty = new() { WriteIndented = true };

    /// <summary>JSON value of a metric result; numbers rounded to 2 decimals (r2) one level deep, as journal.js does.</summary>
    public static JsonNode Node(object v, bool round = true)
    {
        switch (v)
        {
            case null: return null;
            case double d: return double.IsFinite(d) ? JsonValue.Create(round ? R2(d) : d) : null;
            case int i: return JsonValue.Create(i);
            case string s: return JsonValue.Create(s);
            case Dictionary<string, double?> m: { var o = new JsonObject(); foreach (var kv in m) o[kv.Key] = kv.Value == null ? null : Node(kv.Value.Value, round); return o; }
            case Dictionary<string, object> m: { var o = new JsonObject(); foreach (var kv in m) o[kv.Key] = Node(kv.Value, false); return o; }
            case List<double> l when round: { var o = new JsonObject(); for (int i = 0; i < l.Count; i++) o[i.ToString()] = Node(l[i]); return o; } // JS r2 turns a list into an index-keyed object
            case List<double> l: { var a = new JsonArray(); foreach (var x in l) a.Add(Node(x, false)); return a; }
            default: return JsonValue.Create(v.ToString());
        }
    }

    public static RunJournal Start(string root, JsonObject meta)
    {
        Directory.CreateDirectory(root);
        var index = ReadJson(Path.Combine(root, "index.json")) ?? new JsonObject { ["runs"] = new JsonArray() };
        var runs = index["runs"].AsArray();
        int run = runs.Select(r => I(r["run"])).DefaultIfEmpty(0).Max() + 1;
        string id = $"run-{run:000}_{meta["version"]}_{meta["seed"]}_{meta["years"]}y";
        string dir = Path.Combine(root, id); Directory.CreateDirectory(dir);
        var (pars, hash) = Params.Collect();
        File.WriteAllText(Path.Combine(dir, "params.json"), new JsonObject { ["meta"] = meta.DeepClone(), ["hash"] = hash, ["count"] = pars.Count, ["modules"] = 1, ["params"] = pars }.ToJsonString());
        var done = runs.Where(r => r["finished"] != null).ToList();
        var same = done.Where(r => (string)r["size"] == (string)meta["size"] && D(r["ai"]) == D(meta["ai"]) && (string)r["preset"] == (string)meta["preset"]).ToList();
        var prev = (same.Count > 0 ? same : done).LastOrDefault();
        runs.Add(new JsonObject { ["run"] = run, ["id"] = id, ["version"] = meta["version"]?.DeepClone(), ["seed"] = meta["seed"]?.DeepClone(), ["years"] = meta["years"]?.DeepClone(), ["size"] = meta["size"]?.DeepClone(), ["ai"] = meta["ai"]?.DeepClone(), ["preset"] = meta["preset"]?.DeepClone(), ["mode"] = meta["mode"]?.DeepClone(), ["label"] = meta["label"]?.DeepClone(), ["paramsHash"] = hash, ["started"] = DateTime.UtcNow.ToString("o"), ["finished"] = null, ["verdict"] = null });
        File.WriteAllText(Path.Combine(root, "index.json"), index.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        return new RunJournal { run = run, id = id, root = root, dir = dir, meta = meta, paramsHash = hash, paramCount = pars.Count, prev = (string)prev?["id"] };
    }

    /// <summary>Chronicle hook (journal.js attachJournal).</summary>
    public void Event(World s, HistoryEntry e)
    {
        eventCounts[e.type] = eventCounts.GetValueOrDefault(e.type) + 1;
        if (!NOTABLE.Contains(e.type)) return;
        if (events.Count >= MAX_EVENTS) { eventsDropped++; return; }
        var realms = new JsonArray(); foreach (var kid in e.k ?? new()) { var n = kid >= 0 && kid < s.kingdoms.Count ? s.kingdoms[kid]?.name : null; if (n != null) realms.Add(n); }
        var origins = new JsonArray(); foreach (var kid in e.k ?? new()) { var K = kid >= 0 && kid < s.kingdoms.Count ? s.kingdoms[kid] : null; if (K?.name != null) origins.Add(Metrics.Origin(K)); }
        var row = new JsonObject { ["y"] = (int)Math.Floor(s.day / 365.0), ["d"] = s.day, ["type"] = e.type, ["text"] = e.text, ["realms"] = realms, ["origins"] = origins };
        if (e.type == "war" && s.wars.Count > 0) { var w = s.wars[^1]; if (w.start == s.day) { row["goal"] = w.goal; row["cb"] = w.cb?.type; string aim = null; w.aiGoal?.TryGetValue(w.attLeader, out aim); row["aim"] = aim; } }
        events.Add(row);
    }

    public void Day(World s, double ms)
    {
        yearMs += ms; yearDays++; totalMs += ms; days++;
        if (ms > yearMax) { yearMax = ms; yearMaxDay = s.day; }
        curDay = s.day; curYear = s.day / 365;
        TrackOverCap(s);
    }
    // 2.0.1 (Rajko): an army may be over its cap while attrition shrinks it (target: within 30 days). Over 30 days = amber,
    // over 60 days = red. Tracked daily: armies over the size cap (key = army id) and realms over the army-count cap (key = -1 - realm id).
    public readonly Dictionary<int, int> overSince = new(); public readonly HashSet<int> over30 = new(), over60 = new(); public string overWhere30, overWhere60;
    void TrackOverCap(World s)
    {
        var seen = new HashSet<int>();
        void mark(int key, string what)
        {
            seen.Add(key); if (!overSince.TryGetValue(key, out int since)) { overSince[key] = s.day; return; }
            int d = s.day - since;
            if (d >= 30 && over30.Add(key)) overWhere30 ??= $"{what} for 30 days";
            if (d >= 60 && over60.Add(key)) overWhere60 ??= $"{what} for 60 days";
        }
        foreach (var a in s.armies.Values())
        {
            if (a.warband != null || a.owner < 0 || a.raid) continue;
            if (s.K(a.owner)?.confederationGraceUntil is double g0 && s.day < g0) continue; // 2.2.5: confederation grace
            double cap = Armies.sizeCapOf(s, a), men = Armies.soldiersOf(a);
            if (men > cap) mark(a.id, $"{(a.fed != null ? "Federation Army of " : "")}{s.K(a.owner)?.name} army {a.id} {men} men, cap {cap}");
        }
        foreach (var k in s.kingdoms)
        {
            if (k == null || !k.alive) continue;
            int n = Armies.fieldArmiesOf(s, k.id).Count; double cap = Armies.armyCaps(s, k).count;
            if (k.confederationGraceUntil is double g && s.day < g) continue; // 2.2.5: a confederation's 90-day grace is not a breach
            if (n > cap) mark(-1 - k.id, $"{k.name} has {n} armies, cap {cap}");
        }
        if (overSince.Count > seen.Count) foreach (var key in overSince.Keys.ToList()) if (!seen.Contains(key)) overSince.Remove(key);
    }

    public void Month(World s, List<DevTools.Violation> inv)
    {
        owners ??= s.provinces.Select(p => p.owner).ToArray();
        int n = 0; foreach (var p in s.provinces) if (owners[p.id] != p.owner) { n++; owners[p.id] = p.owner; }
        landChanges += n;
        Health.Monthly(s, this, new Ctx(s), inv);
    }

    public JsonObject Year(World s)
    {
        var c = new Ctx(s) { landChanges = landChanges, yearMsPerDay = yearMs / Math.Max(1, yearDays), yearMaxMs = yearMax };
        slowDay = yearMaxDay;
        var world = new JsonObject(); var realm = new JsonObject();
        var row = new JsonObject { ["year"] = curYear, ["day"] = s.day, ["world"] = world, ["realm"] = realm };
        var realmVals = new List<(string key, List<object> vals)>(); bool decade = curYear % 10 == 0;
        foreach (var m in Metrics.All)
        {
            try
            {
                if (!m.realm) world[m.Key] = Node(m.world(s, c));
                else
                {
                    var vals = c.alive.Select(k => m.perRealm(s, k, c)).ToList(); realmVals.Add((m.Key, vals));
                    var ok = vals.OfType<double>().Where(double.IsFinite).ToList();
                    realm[m.Key] = ok.Count > 0 ? new JsonObject { ["min"] = R2(ok.Min()), ["med"] = R2(Ctx.Median(ok).Value), ["max"] = R2(ok.Max()) } : null;
                }
            }
            catch (Exception ex) { world[m.Key] = null; metricErrors[m.Key] = (ex.GetType().Name + ": " + ex.Message)[..Math.Min(160, ex.GetType().Name.Length + 2 + ex.Message.Length)]; }
        }
        yearly.Add(row);
        if (decade)
        {
            var rs = new JsonArray();
            for (int i = 0; i < c.alive.Count; i++)
            {
                var k = c.alive[i];
                var o = new JsonObject { ["id"] = k.id, ["name"] = k.name, ["pers"] = k.personality, ["gov"] = k.government };
                foreach (var (key, vals) in realmVals) o[key[(key.IndexOf('.') + 1)..]] = Node(vals[i]);
                rs.Add(o);
            }
            decades.Add(new JsonObject { ["year"] = curYear, ["realms"] = rs });
        }
        Health.Yearly(s, this, c, row);
        yearMs = 0; yearDays = 0; yearMax = 0;
        return row;
    }

    public void Flush()
    {
        void W(string f, string x) => File.WriteAllText(Path.Combine(dir, f), x);
        W("yearly.jsonl", string.Join("\n", yearly.Select(r => r.ToJsonString())) + "\n");
        W("decades.json", decades.ToJsonString());
        W("events.jsonl", string.Join("\n", events.Select(r => r.ToJsonString())) + "\n");
        W("health.json", new JsonObject { ["targetsStatus"] = TARGETS_STATUS, ["health"] = HealthJson(), ["flags"] = flags.DeepClone(), ["tally"] = TallyJson(), ["metricErrors"] = JsonSerializer.SerializeToNode(metricErrors) }.ToJsonString(Pretty));
    }
    JsonObject HealthJson() { var o = new JsonObject(); foreach (var (k, h) in health) o[k] = h.ToJson(); return o; }
    JsonObject TallyJson() => new() { ["invariants"] = invariants, ["invSamples"] = JsonSerializer.SerializeToNode(invSamples), ["armyOverCap"] = armyOverCap, ["landless"] = landless, ["noAim"] = noAim, ["noAimWars"] = JsonSerializer.SerializeToNode(noAimWars), ["landChanges"] = landChanges };

    public string Finish(bool deterministic, List<string> detDiffs, double? saveKB, JsonObject extra = null)
    {
        double avg = totalMs / Math.Max(1, days);
        Health.End(this, R2(avg), deterministic, detDiffs);
        var red = health.Where(kv => kv.Value.worst == "red").Select(kv => kv.Key).ToList();
        var amber = health.Where(kv => kv.Value.worst == "amber").Select(kv => kv.Key).ToList();
        string verdict = red.Count > 0 ? "FAIL" : amber.Count > 0 ? "WATCH" : "PASS";
        var ec = new JsonObject(); foreach (var (k, v) in eventCounts) ec[k] = v;
        var summary = new JsonObject { ["run"] = run, ["id"] = id, ["meta"] = meta.DeepClone(), ["paramsHash"] = paramsHash, ["verdict"] = verdict, ["red"] = JsonSerializer.SerializeToNode(red), ["amber"] = JsonSerializer.SerializeToNode(amber),
            ["avgMsPerDay"] = R2(avg), ["saveKB"] = saveKB, ["deterministic"] = deterministic, ["wallMinutes"] = R2(wall.Elapsed.TotalMinutes), ["eventCounts"] = ec, ["eventsKept"] = events.Count, ["eventsDropped"] = eventsDropped, ["finalYear"] = curYear, ["extra"] = extra ?? new JsonObject() };
        Flush();
        File.WriteAllText(Path.Combine(dir, "summary.json"), summary.ToJsonString(Pretty));
        var prevRun = prev != null && File.Exists(Path.Combine(root, prev, "summary.json")) ? Report.LoadRun(Path.Combine(root, prev)) : null;
        var cur = new Report.Run { summary = summary, yearly = yearly, health = HealthJson(), tally = TallyJson(), events = events, metricErrors = metricErrors };
        string report = Report.Build(cur, prevRun, Path.Combine(dir, "params.json"), TARGETS_STATUS);
        File.WriteAllText(Path.Combine(dir, "report.md"), report);
        var index = ReadJson(Path.Combine(root, "index.json")) ?? new JsonObject { ["runs"] = new JsonArray() };
        var entry = index["runs"].AsArray().FirstOrDefault(r => (string)r["id"] == id) as JsonObject;
        if (entry != null) { entry["finished"] = DateTime.UtcNow.ToString("o"); entry["verdict"] = verdict; entry["red"] = red.Count; entry["amber"] = amber.Count; }
        File.WriteAllText(Path.Combine(root, "index.json"), index.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        return report;
    }
}

/// <summary>Every balance number in force (params.js): each public static readonly field of the data constants, numeric and
/// true/false leaves as flat paths such as "C.MARKET.minPrice". Names, texts and functions are skipped.</summary>
public static class Params
{
    public static (JsonObject pars, string hash) Collect()
    {
        var flat = new SortedDictionary<string, JsonNode>(StringComparer.Ordinal);
        foreach (var f in typeof(Imperium.Data.C).GetFields(BindingFlags.Public | BindingFlags.Static))
            if (f.Name.All(ch => char.IsUpper(ch) || char.IsDigit(ch) || ch == '_')) Flatten(f.GetValue(null), "C." + f.Name, flat, 0);
        var o = new JsonObject(); foreach (var (k, v) in flat) o[k] = v;
        string s = o.ToJsonString(); uint h = 2166136261; foreach (char ch in s) { h ^= ch; h *= 16777619; }
        return (o, h.ToString("x8"));
    }
    static void Flatten(object v, string key, SortedDictionary<string, JsonNode> out_, int depth)
    {
        if (depth > 6 || v == null) return;
        switch (v)
        {
            case double d: out_[key] = double.IsFinite(d) ? JsonValue.Create(d) : JsonValue.Create(d.ToString(CultureInfo.InvariantCulture)); return;
            case int i: out_[key] = i; return;
            case bool b: out_[key] = b; return;
            case string: return;
            case NumMap nm: foreach (var kv in nm) Flatten(kv.Value, $"{key}.{kv.Key}", out_, depth + 1); return;
        }
        var t = v.GetType();
        if (t.IsPrimitive || t.IsEnum || v is Delegate) return;
        if (v is System.Collections.IDictionary dict) { foreach (System.Collections.DictionaryEntry e in dict) Flatten(e.Value, $"{key}.{e.Key}", out_, depth + 1); return; }
        if (v is System.Collections.IEnumerable en)
        {
            int i = 0;
            foreach (var x in en)
            {
                if (x == null) { i++; continue; }
                var xt = x.GetType();
                if (xt.IsGenericType && xt.GetGenericTypeDefinition() == typeof(KeyValuePair<,>)) Flatten(xt.GetProperty("Value").GetValue(x), $"{key}.{xt.GetProperty("Key").GetValue(x)}", out_, depth + 1);
                else Flatten(x, $"{key}[{i}]", out_, depth + 1);
                i++;
            }
            return;
        }
        foreach (var f in t.GetFields(BindingFlags.Public | BindingFlags.Instance)) Flatten(f.GetValue(v), $"{key}.{f.Name}", out_, depth + 1);
    }
}
