#nullable disable
using System.Globalization;
using System.Text.Json.Nodes;

namespace Imperium.Headless.Journal;

/// <summary>The one-page end report (report.js), same layout as 1.4.7 so runs of both read the same way.</summary>
public static class Report
{
    public sealed class Run
    {
        public JsonObject summary, health, tally; public List<JsonObject> yearly, events = new(); public Dictionary<string, string> metricErrors = new(); public JsonObject pars;
    }
    static readonly Dictionary<string, int> RANK = new() { ["green"] = 0, ["amber"] = 1, ["red"] = 2 };
    static readonly Dictionary<string, string> ICON = new() { ["green"] = "green", ["amber"] = "AMBER", ["red"] = "RED" };
    static string JsNum(double v) => v.ToString("R", CultureInfo.InvariantCulture);
    static double JsRound(double x) => Math.Floor(x + 0.5);
    static string F(JsonNode n)
    {
        if (n == null) return "-";
        if (RunJournal.D(n) is double d) return F(d);
        var s = n is JsonValue sv && sv.TryGetValue<string>(out var str) ? str : n.ToJsonString();
        return s == "" ? "-" : s;
    }
    static string F(double? n)
    {
        if (n == null) return "-"; double x = n.Value;
        return Math.Abs(x) >= 1e6 ? (x / 1e6).ToString("F2", CultureInfo.InvariantCulture) + "M" : Math.Abs(x) >= 1e4 ? JsNum(JsRound(x / 1e3)) + "k" : JsNum(JsRound(x * 10) / 10);
    }
    static double? Num(JsonNode n) => RunJournal.D(n);

    public static readonly (string label, string path)[] KEY_NUMBERS =
    {
        ("Realms alive", "politics.realmsAlive"), ("Largest realm, % of provinces", "politics.largestShare"), ("Wars (total)", "war.warsTotal"), ("Wars running", "war.activeWars"),
        ("Battles (total)", "war.battles"), ("Provinces changed owner (total)", "war.landChanges"), ("Free cities conquered (total)", "war.conquests"), ("Rebellions (total)", "politics.rebellions"), ("Realms fallen (total)", "politics.realmsFallen"),
        ("World population", "population.worldPop"), ("Median province pop", "population.provincePop"), ("Median happiness", "population.happiness"), ("Median stability", "politics.stability:med"),
        ("Median legitimacy", "politics.legitimacy:med"), ("Median honour", "politics.honour:med"), ("Median house loyalty", "nobles.houseLoyalty:med"),
        ("Median gold", "economy.gold:med"), ("Treasury, months of income (median)", "economy.treasuryMonths:med"), ("Income per month (median)", "economy.incomeMonth:med"),
        ("University 5, days of income (median)", "economy.univ5Days:med"), ("Corruption, % of income (median)", "economy.corruptionShare:med"), ("Coin factor (median)", "economy.coinFactor:med"), ("World coin", "economy.worldCoin"), ("Silver minted (total)", "economy.coinFlows.minted"), ("Coin paid in from abroad (total)", "economy.coinFlows.abroadIn"), ("Realms in debt %", "economy.debtShare"), ("Food stock, months (median)", "economy.foodMonths:med"),
        ("Food price", "economy.worldPrice.food"), ("Wood price", "economy.worldPrice.wood"), ("Stone price", "economy.worldPrice.stone"), ("Iron price", "economy.worldPrice.iron"),
        ("AI war aims met %", "ai.goalCompletion"), ("Tech tree, leader %", "research.treeShare:max"), ("Gunpowder realms", "research.gunpowderRealms"),
        ("Largest faith, % of provinces", "faith.largestFaithShare"), ("Living characters", "nobles.livingChars"), ("ms per day (that year)", "engine.msPerDay"),
    };
    public static readonly (string label, string path)[] NAVAL_NUMBERS =
    {
        ("Fleets afloat", "naval.fleetsAlive"), ("Realms with ships", "naval.realmsWithFleets"), ("Light / medium / heavy ships afloat", "naval.shipsAfloat.light|medium|heavy"),
        ("Light / medium / heavy ships launched (total)", "naval.built.light|medium|heavy"), ("Ships launched by the player (total)", "naval.built.player"), ("Harbour levels standing", "naval.harborLevels"),
        ("Sea battles (total)", "naval.battles.all"), ("Won by the attacker (total)", "naval.battles.attackerWon"), ("Player sea battles won / lost", "naval.battles.playerWon|playerLost"),
        ("Ships sunk (total)", "naval.sunk.ships"), ("Flagships sunk (total)", "naval.sunk.flagships"), ("Soldiers drowned (total)", "naval.sunk.drowned"),
        ("Landings / on enemy soil (total)", "naval.landings.landings|invasions"), ("Armies at sea now", "naval.embarkedNow"), ("Admirals appointed (total)", "naval.admirals.all"),
        ("Fleets with an admiral", "naval.admiralsNow"), ("AI fleet hunts (total)", "naval.hunts"), ("Median ships per realm", "naval.ships:med"),
        ("Blockaded port-days (total)", "naval.blockadeDays.all"), ("Port-days: player's ports / blockaded by the player", "naval.blockadeDays.player|byPlayer"), ("Blockades begun / AI blockade orders (total)", "naval.blockadeDays.begun|aiOrders"), ("Ports blockaded now", "naval.blockadedNow"),
        ("Disputed sea tiles now / settled tiles", "naval.waters.disputed|settled"), ("Water sales / tiles sold / by AI (total)", "naval.waters.sales|tiles|ai"),
    };
    public static readonly (string label, string path)[] CITY_NUMBERS =
    {
        ("City states standing / protected / vassals", "cities.now.alive|protected|vassal"), ("City trade deals now", "cities.now.trade"),
        ("Gifts / trade deals / guarantees (total)", "cities.acts.gifts|trade|guarantees"), ("Vassalized / annexed / conquered (total)", "cities.acts.vassalized|annexed|conquered"),
        ("Sieges of city states / defence wars (total)", "cities.acts.sieges|defenceWars"), ("Confederations (total)", "cities.confederations"),
        ("Realms per faith: Radiant / Covenant / Ancestors / Tide / Sun / Oak / Sky", "faith.realmsPerFaith.radiant|covenant|ancestors|tidewardens|burning_sun|thunder_oak|open_sky"),
    };
    public static readonly (string label, string path)[] CAMP_NUMBERS =
    {
        ("Camps made / reused (total)", "camps.made.made|reused"), ("Camps struck / destroyed (total)", "camps.made.broken|destroyed"), ("AI camp orders / player camps (total)", "camps.made.ai|player"),
        ("Soldiers regained in camp (total)", "camps.regenMen.all"), ("Armies in camp now", "camps.now"),
    };
    public static JsonNode ValueAt(JsonObject row, string p)
    {
        if (row == null) return null;
        var parts = p.Split(':'); string key = parts[0];
        if (parts.Length > 1) return (row["realm"]?[key] as JsonObject)?[parts[1]];
        var w = row["world"] as JsonObject;
        if (w != null && w.ContainsKey(key)) return w[key];
        int i = key.LastIndexOf('.'); return w?[key[..i]] is JsonObject o ? o[key[(i + 1)..]] : null;
    }
    static JsonObject RowAt(List<JsonObject> yearly, int y) => yearly.FirstOrDefault(r => RunJournal.I(r["year"]) == y);
    static Dictionary<string, double> FlatRow(JsonObject row)
    {
        var o = new Dictionary<string, double>();
        if (row == null) return o;
        foreach (var (k, v) in row["world"] as JsonObject ?? new())
        {
            if (k is "engine.heapMB" or "nobles.historyLen" or "engine.historyLen") continue;
            if (Num(v) is double d) o[k] = d;
            else if (v is JsonObject m) foreach (var (s, x) in m) if (Num(x) is double dx) o[$"{k}.{s}"] = dx;
        }
        foreach (var (k, v) in row["realm"] as JsonObject ?? new()) if (v is JsonObject m && Num(m["med"]) is double d) o[$"{k}:med"] = d;
        return o;
    }
    public static (int year, List<(string key, double from, double to, double rel)> shifts) BiggestShifts(Run a, Run b, int top = 5)
    {
        int y = Math.Min(a.yearly.Count > 0 ? RunJournal.I(a.yearly[^1]["year"]) : 0, b.yearly.Count > 0 ? RunJournal.I(b.yearly[^1]["year"]) : 0);
        var A = FlatRow(RowAt(a.yearly, y)); var B = FlatRow(RowAt(b.yearly, y));
        var outp = new List<(string, double, double, double)>();
        foreach (var (k, bv) in B) if (A.TryGetValue(k, out var av)) { double rel = Math.Abs(bv - av) / Math.Max(1, Math.Abs(av)); if (rel > 0.001) outp.Add((k, av, bv, rel)); }
        return (y, outp.OrderByDescending(x => x.Item4).Take(top).ToList());
    }
    static string Where(JsonNode x) { var s = x == null ? null : x is JsonValue v && v.TryGetValue<string>(out var t) ? t : x.ToJsonString(); return string.IsNullOrEmpty(s) ? "" : $" ({(s.Length > 70 ? s[..70] : s)})"; }
    static string FirstTxt(JsonObject h, string s) => h["first"]?[s] is JsonObject f ? $"y{f["year"]}: {F(f["value"])}{Where(f["where"])}" : "";
    static string BreachShare(JsonObject h) { var sm = h["samples"]; double g = Num(sm["green"]) ?? 0, a = Num(sm["amber"]) ?? 0, r = Num(sm["red"]) ?? 0, t = g + a + r; return t > 0 ? $"{JsRound(100 * (a + r) / t)}%" : "-"; }
    static string Worst(JsonObject health, string k) => (string)health?[k]?["worst"] ?? "green";

    public static Run LoadRun(string dir)
    {
        var yearly = File.ReadAllLines(Path.Combine(dir, "yearly.jsonl")).Where(l => l.Length > 0).Select(l => JsonNode.Parse(l).AsObject()).ToList();
        JsonObject Read(string f) { try { return JsonNode.Parse(File.ReadAllText(Path.Combine(dir, f))) as JsonObject; } catch { return new JsonObject(); } }
        var h = Read("health.json");
        return new Run { summary = Read("summary.json"), yearly = yearly, health = h["health"] as JsonObject ?? new(), tally = h["tally"] as JsonObject ?? new(), pars = Read("params.json")["params"] as JsonObject ?? new() };
    }

    public static string Build(Run cur, Run prev, string paramsFile, string targetsStatus)
    {
        var S = cur.summary; var M = S["meta"].AsObject(); var L = new List<string>();
        var red = S["red"].AsArray().Select(x => (string)x).ToList(); var amber = S["amber"].AsArray().Select(x => (string)x).ToList();
        L.Add($"# Run {S["run"]}: IMPERIUM {M["version"]}, seed {M["seed"]}, {M["years"]} years"); L.Add("");
        string label = (string)M["label"]; L.Add($"{M["size"]}, {M["preset"]}, {M["ai"]} AI, {M["mode"]}, difficulty {M["difficulty"]}{(string.IsNullOrEmpty(label) ? "" : $". Label: {label}")}. Parameters: {S["paramsHash"]}. Took {F(S["wallMinutes"])} min."); L.Add("");
        L.Add($"**Verdict: {S["verdict"]}.** {red.Count} red, {amber.Count} amber{(red.Count > 0 ? $" (red: {string.Join(", ", red)})" : "")}{(amber.Count > 0 ? $" (amber: {string.Join(", ", amber)})" : "")}.{(targetsStatus != "approved" ? $" Targets are **{targetsStatus}**, not yet approved." : "")}"); L.Add("");
        L.Add("## Health checks"); L.Add("");
        L.Add("Worst = worst status ever reached. Breach = share of samples spent amber or red. Monthly checks sample 12 times a year."); L.Add("");
        L.Add("| Check | Worst | Now | Value now | Breach | First amber | First red |"); L.Add("|---|---|---|---|---|---|---|");
        foreach (var (_, hn) in cur.health.OrderByDescending(kv => RANK[(string)kv.Value["worst"]]))
        { var h = hn.AsObject(); L.Add($"| {h["label"]} | {ICON[(string)h["worst"]]} | {ICON[(string)h["status"]]} | {F(h["value"])} | {BreachShare(h)} | {FirstTxt(h, "amber")} | {FirstTxt(h, "red")} |"); }
        var inv = cur.tally["invSamples"]?.AsArray().Select(x => (string)x).ToList() ?? new();
        if (inv.Count > 0) { L.Add(""); L.Add("Invariant samples: " + string.Join("; ", inv.Take(5))); }
        if (cur.metricErrors.Count > 0) { L.Add(""); L.Add($"Metric errors ({cur.metricErrors.Count}): " + string.Join("; ", cur.metricErrors.Take(5).Select(kv => $"{kv.Key}: {kv.Value}"))); }
        L.Add("");
        L.Add(prev != null ? $"## Biggest shifts against run {prev.summary["run"]} ({prev.summary["meta"]?["version"]}, seed {prev.summary["meta"]?["seed"]})" : "## Biggest shifts"); L.Add("");
        if (prev == null) L.Add("No earlier finished run to compare with: this run is the baseline.");
        else
        {
            var (year, shifts) = BiggestShifts(prev, cur);
            L.Add($"At year {year}, the latest year both runs reached. Previous verdict {prev.summary["verdict"]} ({prev.summary["red"]?.AsArray().Count ?? 0} red, {prev.summary["amber"]?.AsArray().Count ?? 0} amber).");
            L.Add(""); L.Add("| Metric | Before | Now | Change |"); L.Add("|---|---|---|---|");
            foreach (var s in shifts) L.Add($"| {s.key} | {F(s.from)} | {F(s.to)} | {(s.to >= s.from ? "+" : "")}{JsRound(100 * (s.to - s.from) / Math.Max(1, Math.Abs(s.from)))}% |");
            var newly = cur.health.Where(kv => RANK[(string)kv.Value["worst"]] > RANK[Worst(prev.health, kv.Key)]).Select(kv => $"{kv.Key} {Worst(prev.health, kv.Key)} -> {kv.Value["worst"]}").ToList();
            var fixedL = prev.health.Where(kv => RANK[(string)kv.Value["worst"]] > RANK[Worst(cur.health, kv.Key)]).Select(kv => $"{kv.Key} {kv.Value["worst"]} -> {Worst(cur.health, kv.Key)}").ToList();
            L.Add(""); L.Add($"Checks worse than before: {(newly.Count > 0 ? string.Join(", ", newly) : "none")}. Better: {(fixedL.Count > 0 ? string.Join(", ", fixedL) : "none")}.");
        }
        L.Add(""); L.Add("## Changed parameters"); L.Add("");
        var curPars = (JsonNode.Parse(File.ReadAllText(paramsFile)) as JsonObject)?["params"] as JsonObject ?? new();
        if (prev == null) L.Add("No earlier run: full dump in params.json.");
        else if (prev.pars.Count > 0 && prev.pars.Select(kv => kv.Key).Take(50).All(k => !k.StartsWith("C."))) L.Add($"The previous run is the 1.4.7 JavaScript game: its parameters are named by JS module, so the lists are not compared. 2.0 dump: {curPars.Count} numbers in params.json.");
        else
        {
            var keys = new SortedSet<string>(prev.pars.Select(kv => kv.Key).Concat(curPars.Select(kv => kv.Key)), StringComparer.Ordinal);
            var diff = keys.Where(k => prev.pars[k]?.ToJsonString() != curPars[k]?.ToJsonString()).ToList();
            if (diff.Count == 0) L.Add("None: same balance numbers as the previous run.");
            else { L.Add($"{diff.Count} changed{(diff.Count > 30 ? " (first 30; all in params.json)" : "")}:"); L.Add(""); foreach (var k in diff.Take(30)) L.Add($"- {k}: {prev.pars[k]?.ToJsonString() ?? "(new)"} -> {curPars[k]?.ToJsonString() ?? "(removed)"}"); }
        }
        L.Add(""); L.Add("## Key numbers"); L.Add("");
        int last = cur.yearly.Count > 0 ? RunJournal.I(cur.yearly[^1]["year"]) : 0;
        var steps = new[] { 10, 25, 50, 75, 100, 125, 150, 200 }.Where(y => y < last).ToList(); steps.Add(last);
        L.Add($"| Metric | {string.Join(" | ", steps.Select(y => "y" + y))} |"); L.Add($"|---|{string.Join("|", steps.Select(_ => "---"))}|");
        foreach (var (label2, p) in KEY_NUMBERS) L.Add($"| {label2} | {string.Join(" | ", steps.Select(y => F(ValueAt(RowAt(cur.yearly, y), p))))} |");
        L.Add(""); L.Add("## Naval activity"); L.Add("");
        L.Add($"| Metric | {string.Join(" | ", steps.Select(y => "y" + y))} |"); L.Add($"|---|{string.Join("|", steps.Select(_ => "---"))}|");
        string Multi(JsonObject row, string p) { int bar = p.IndexOf('|'); if (bar < 0) return F(ValueAt(row, p)); int dot = p.LastIndexOf('.', bar); string b = p[..dot]; return string.Join(" / ", p[(dot + 1)..].Split('|').Select(x => F(ValueAt(row, b + "." + x)))); }
        foreach (var (label2, p) in NAVAL_NUMBERS) L.Add($"| {label2} | {string.Join(" | ", steps.Select(y => Multi(RowAt(cur.yearly, y), p)))} |");
        L.Add(""); L.Add("A port is blockaded while a hostile fleet lies in it (2.0.4); one port blockaded for one day is one port-day.");
        L.Add(""); L.Add("## Army camps"); L.Add("");
        L.Add($"| Metric | {string.Join(" | ", steps.Select(y => "y" + y))} |"); L.Add($"|---|{string.Join("|", steps.Select(_ => "---"))}|");
        foreach (var (label2, p) in CAMP_NUMBERS) L.Add($"| {label2} | {string.Join(" | ", steps.Select(y => Multi(RowAt(cur.yearly, y), p)))} |");
        L.Add(""); L.Add("## City states, confederation, faith"); L.Add("");
        L.Add($"| Metric | {string.Join(" | ", steps.Select(y => "y" + y))} |"); L.Add($"|---|{string.Join("|", steps.Select(_ => "---"))}|");
        foreach (var (label3, p) in CITY_NUMBERS) L.Add($"| {label3} | {string.Join(" | ", steps.Select(y => Multi(RowAt(cur.yearly, y), p)))} |");
        L.Add(""); L.Add("## Events"); L.Add("");
        string Per(string type) { var n = new List<string>(); for (int a = 0; a < last; a += 25) n.Add(cur.events.Count(e => (string)e["type"] == type && RunJournal.I(e["y"]) >= a && RunJournal.I(e["y"]) < a + 25).ToString()); return string.Join(" / ", n); }
        L.Add($"Per 25-year period: wars {Per("war")}; rebellions {Per("rebellion")}; realms fallen {Per("fall")}; treaties broken {Per("treaty_broken")}.");
        var aims = cur.events.Where(e => (string)e["type"] == "war").GroupBy(e => (string)e["aim"] ?? (string)e["goal"] ?? "none").Select(g => (g.Key, g.Count())).OrderByDescending(x => x.Item2).ToList();
        L.Add(""); L.Add($"Wars by aim or goal: {(aims.Count > 0 ? string.Join(", ", aims.Select(x => $"{x.Key} {x.Item2}")) : "none")}.");
        var ec = S["eventCounts"].AsObject().Select(kv => (kv.Key, (RunJournal.D(kv.Value) ?? 0))).OrderByDescending(x => x.Item2).Take(14);
        L.Add(""); L.Add($"All chronicle entries: {string.Join(", ", ec.Select(x => $"{x.Key} {x.Item2}"))}. Kept in events.jsonl: {S["eventsKept"]}{(RunJournal.I(S["eventsDropped"]) > 0 ? $" ({S["eventsDropped"]} dropped over the limit)" : "")}.");
        L.Add("");
        L.Add("Files: params.json, yearly.jsonl, decades.json, events.jsonl, health.json, summary.json. Compare any two runs: `node tools/journal-compare.mjs <dir> <runA> <runB>` (works for 1.4.7 and 2.0 runs alike).");
        return string.Join("\n", L) + "\n";
    }
}
