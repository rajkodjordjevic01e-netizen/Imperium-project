using System.Diagnostics;
using Imperium.Parity;
using Imperium.Sim;

namespace Imperium.Headless;

public static class Cli
{
    public static int Run(string[] args)
    {
        if (args.Length == 0) { Console.WriteLine("commands: roundtrip <save>"); return 1; }
        switch (args[0])
        {
            case "roundtrip": return RoundTrip(args[1]);
            case "step": return Step(args[1], args[2], args[3], args.Length > 4 ? int.Parse(args[4]) : 1);
            case "micro": return Micro(args[1]);
            case "stab": { var w = JsSave.Import(File.ReadAllText(args[1])); var k = w.kingdoms[int.Parse(args[2])]; foreach (var (l, v) in Economy.stabilityBreakdown(w, k)) Console.WriteLine($"{l}: {v}"); Console.WriteLine($"legit {k.legitimacy} stats {k.stats != null} happy {k.stats?.happiness}"); return 0; }
            case "bench": return Bench(args[1], int.Parse(args[2]), args.Length > 3 ? args[3] : null);
            case "diff": return Diff(args[1], args[2], args.Length > 3 ? int.Parse(args[3]) : 40);
            default: Console.WriteLine("unknown command " + args[0]); return 1;
        }
    }
    static int RoundTrip(string file)
    {
        var sw = Stopwatch.StartNew();
        string text = File.ReadAllText(file);
        var w = JsSave.Import(text);
        Console.WriteLine($"imported day {w.day}: {w.provinces.Count} provinces, {w.kingdoms.Count} kingdoms, {w.chars.Count} characters in {sw.ElapsedMilliseconds} ms");
        sw.Restart();
        string body = JsSave.ExportBody(w);
        Console.WriteLine($"exported {body.Length / 1e6:F1} MB in {sw.ElapsedMilliseconds} ms");
        string orig = ExtractBody(text);
        var d = JsonDiff.Compare(orig, body);
        Console.WriteLine($"differences: {d.Count}");
        foreach (var x in d.Diffs.Take(d.MaxReport)) Console.WriteLine("  " + x);
        return d.Count == 0 ? 0 : 2;
    }
    /// <summary>Advance a save (mode econ = economy phase only, as tools/js-bridge/step.mjs) and write it.</summary>
    static int Step(string inp, string outp, string mode, int days)
    {
        var w = JsSave.Import(File.ReadAllText(inp));
        var sw = Stopwatch.StartNew();
        for (int i = 0; i < days; i++)
        {
            if (mode == "day") { Engine.tick(w); continue; }
            if (mode != "econ") throw new NotSupportedException("mode " + mode);
            var rng = Imperium.Core.Rng.FromState(w.rngState);
            w.day++;
            foreach (var k in w.kingdoms)
            {
                if (!k.alive) continue;
                Economy.economyTick(w, k, rng);
                Construction.constructionTick(w, k);
                Research.researchTick(w, k);
                Economy.stabilityTick(w, k);
                foreach (var pid in k.provinces) Economy.populationTick(w, w.provinces[pid], k, rng);
            }
            Coin.coinTickEnd(w); if (w.day % 365 == 0) Coin.coinYearly(w);
            Market.marketTick(w);
            w.rngState = rng.s;
        }
        Console.WriteLine($"stepped {days} day(s) to {w.day} in {sw.ElapsedMilliseconds} ms");
        File.WriteAllText(outp, JsSave.ExportFile(w));
        return 0;
    }
    /// <summary>Run N full days with per-phase timing; optional output save.</summary>
    static int Bench(string inp, int days, string outp)
    {
        var w = JsSave.Import(File.ReadAllText(inp));
        if (Environment.GetEnvironmentVariable("IMP_MODE") == "normal") w.simMode = "normal";
        Engine.Profile = new();
        if (Environment.GetEnvironmentVariable("IMP_GCLAT") == "1") System.Runtime.GCSettings.LatencyMode = System.Runtime.GCLatencyMode.SustainedLowLatency;
        GC.Collect(); int g0 = GC.CollectionCount(0), g1 = GC.CollectionCount(1), g2 = GC.CollectionCount(2); long al0 = GC.GetTotalAllocatedBytes(); var gp0 = GC.GetTotalPauseDuration();
        double worst = 0, first = 0; int worstDay = 0; string worstParts = ""; var sw = Stopwatch.StartNew();
        int mDays = 0; double mMs = 0, oMs = 0; var mSelf = new Dictionary<string, double>(); var mPhase = new Dictionary<string, double>(); var mCalls = new Dictionary<string, double>(); var aCalls = new Dictionary<string, double>(); var dayMs = new List<double>();
        for (int i = 0; i < days; i++)
        {
            var before = new Dictionary<string, double>(Engine.Profile);
            var pbefore = Imperium.Core.Prof.On ? Imperium.Core.Prof.Rows.ToDictionary(kv => kv.Key, kv => kv.Value.self) : null; var cbefore = Imperium.Core.Prof.On ? Imperium.Core.Prof.Rows.ToDictionary(kv => kv.Key, kv => kv.Value.calls) : null;
            long t0 = Stopwatch.GetTimestamp(); Engine.tick(w); double ms = Stopwatch.GetElapsedTime(t0).TotalMilliseconds;
            if (i >= 60)
            {
                dayMs.Add(ms);
                if (Imperium.Core.Util.isMonthStart(w.day))
                {
                    mDays++; mMs += ms;
                    foreach (var kv in Engine.Profile) mPhase[kv.Key] = mPhase.GetValueOrDefault(kv.Key) + kv.Value - before.GetValueOrDefault(kv.Key);
                    if (pbefore != null) foreach (var kv in Imperium.Core.Prof.Rows) mSelf[kv.Key] = mSelf.GetValueOrDefault(kv.Key) + (kv.Value.self - pbefore.GetValueOrDefault(kv.Key)) * 1000.0 / Stopwatch.Frequency;
                }
                else oMs += ms;
                if (cbefore != null) foreach (var kv in Imperium.Core.Prof.Rows) { double dc = kv.Value.calls - cbefore.GetValueOrDefault(kv.Key); if (Imperium.Core.Util.isMonthStart(w.day)) mCalls[kv.Key] = mCalls.GetValueOrDefault(kv.Key) + dc; else aCalls[kv.Key] = aCalls.GetValueOrDefault(kv.Key) + dc; }
            }
            if (i < 60) { if (ms > first) first = ms; } else if (ms > worst) { worst = ms; worstDay = w.day; worstParts = string.Join(", ", Engine.Profile.Select(kv => (kv.Key, kv.Value - before.GetValueOrDefault(kv.Key))).Where(x => x.Item2 > 1).OrderByDescending(x => x.Item2).Select(x => $"{x.Key} {x.Item2:F0}"));
                if (pbefore != null) worstParts += "\n  slowest day self ms: " + string.Join(", ", Imperium.Core.Prof.Rows.Select(kv => (kv.Key, (kv.Value.self - pbefore.GetValueOrDefault(kv.Key)) * 1000.0 / Stopwatch.Frequency)).Where(x => x.Item2 > 0.5).OrderByDescending(x => x.Item2).Select(x => $"{x.Key} {x.Item2:F1}")); }
            if ((i + 1) % 3650 == 0) Console.WriteLine($"  day {w.day} (y{w.day / 365}): {sw.ElapsedMilliseconds / (double)(i + 1):F1} ms/day so far");
        }
        double total = sw.Elapsed.TotalMilliseconds;
        Console.WriteLine($"{days} days to {w.day} (y{w.day / 365}): {total / days:F2} ms/day, slowest {worst:F1} ms (day {worstDay}; after 60-day warm-up; warm-up slowest {first:F0} ms)");
        Console.WriteLine($"  slowest day: {worstParts}");
        if (mDays > 0)
        {
            dayMs.Sort(); double P(double q) => dayMs[Math.Min(dayMs.Count - 1, (int)(q * dayMs.Count))];
            Console.WriteLine($"  day ms p50/p90/p99/max: {P(.5):F1}/{P(.9):F1}/{P(.99):F1}/{dayMs[^1]:F1}; month-start days {mDays}: avg {mMs / mDays:F1} ms, other days avg {oMs / Math.Max(1, dayMs.Count - mDays):F1} ms");
            Console.WriteLine("  month-start phases avg: " + string.Join(", ", mPhase.Where(x => x.Value / mDays > 0.5).OrderByDescending(x => x.Value).Select(x => $"{x.Key} {x.Value / mDays:F1}")));
            if (mCalls.Count > 0) Console.WriteLine("  calls month-start vs other day: " + string.Join(", ", new[] { "review", "exchequer", "partners", "planFood", "warValue", "exposure", "campaign", "organiseArmies", "diplomacyOptions", "strategy" }.Select(n => $"{n} {mCalls.GetValueOrDefault(n) / mDays:F1}/{aCalls.GetValueOrDefault(n) / Math.Max(1, dayMs.Count - mDays):F1}")));
            if (mSelf.Count > 0) Console.WriteLine("  month-start self avg: " + string.Join(", ", mSelf.Where(x => x.Value / mDays > 0.4).OrderByDescending(x => x.Value).Select(x => $"{x.Key} {x.Value / mDays:F1}")));
        }
        Console.WriteLine($"  GC gen0/1/2: {GC.CollectionCount(0) - g0}/{GC.CollectionCount(1) - g1}/{GC.CollectionCount(2) - g2}, allocated {(GC.GetTotalAllocatedBytes() - al0) / 1e6 / days:F1} MB/day, pause {(GC.GetTotalPauseDuration() - gp0).TotalMilliseconds / days:F2} ms/day, heap {GC.GetGCMemoryInfo().HeapSizeBytes / 1e6:F0} MB, last pauses {string.Join(" ", new[] { GCKind.Ephemeral, GCKind.FullBlocking, GCKind.Background }.Select(kd => { var g = GC.GetGCMemoryInfo(kd); return $"{kd}:gen{g.Generation}:{g.PauseDurations[0].TotalMilliseconds:F0}+{g.PauseDurations[1].TotalMilliseconds:F0}ms/promoted {g.PromotedBytes / 1e6:F0}MB"; }))}");
        foreach (var kv in Engine.Profile.OrderByDescending(kv => kv.Value)) Console.WriteLine($"  {kv.Key,-18} {kv.Value / days,8:F2} ms/day");
        Engine.Profile = null; Imperium.Core.Prof.Report(days);
        if (outp != null) File.WriteAllText(outp, JsSave.ExportFile(w));
        return 0;
    }
    static int Micro(string inp)
    {
        var w = JsSave.Import(File.ReadAllText(inp));
        var ps = w.provinces.Where(p => p.owner != null).ToList();
        for (int rep = 0; rep < 3; rep++)
        {
            var sw = Stopwatch.StartNew(); double x = 0; int n = 0;
            for (int i = 0; i < 200; i++) foreach (var p in ps) { x += FreeGarrison.paidGarrison(w.kingdoms[p.owner.Value], p).Count; n++; }
            Console.WriteLine($"paidGarrison {sw.Elapsed.TotalMilliseconds * 1e6 / n:F0} ns/call ({n} calls) {x}");
            sw.Restart(); n = 0;
            for (int i = 0; i < 200; i++) foreach (var p in ps) { x += Economy.provinceEconomy(w, p, w.kingdoms[p.owner.Value]).value; n++; }
            Console.WriteLine($"provinceEconomy {sw.Elapsed.TotalMilliseconds * 1e6 / n:F0} ns/call ({n} calls)");
            sw.Restart(); n = 0;
            var rng = Imperium.Core.Rng.FromState(w.rngState);
            for (int i = 0; i < 5; i++) { Lifecycle.lifecycleMonthly(w, rng); n++; }
            Console.WriteLine($"lifecycleMonthly {sw.Elapsed.TotalMilliseconds / n:F2} ms/call");
            sw.Restart(); n = 0;
            for (int i = 0; i < 200; i++) { w._chx = null; x += Chars.charIndex(w).all.Count; n++; }
            Console.WriteLine($"charIndex {sw.Elapsed.TotalMilliseconds * 1e6 / n:F0} ns/call");
            sw.Restart(); n = 0;
            for (int i = 0; i < 2000000; i++) { var m = new Imperium.Core.NumMap(); m["a"] = 1; m["b"] = 2; x += m.Count; n++; }
            Console.WriteLine($"numMap {sw.Elapsed.TotalMilliseconds * 1e6 / n:F0} ns/call");
        }
        return 0;
    }
    static int Diff(string a, string b, int show)
    {
        var tolS = Environment.GetEnvironmentVariable("DIFFTOL"); var d = JsonDiff.Compare(ExtractBody(File.ReadAllText(a)), ExtractBody(File.ReadAllText(b)), tolS != null ? double.Parse(tolS, System.Globalization.CultureInfo.InvariantCulture) : 1e-9);
        Console.WriteLine($"differences: {d.Count}");
        foreach (var x in d.Diffs.Take(show)) Console.WriteLine("  " + x);
        return d.Count == 0 ? 0 : 2;
    }
    public static string ExtractBody(string text)
    {
        var root = System.Text.Json.Nodes.JsonNode.Parse(text, documentOptions: new System.Text.Json.JsonDocumentOptions { MaxDepth = 512 });
        if (root is System.Text.Json.Nodes.JsonObject o && o.ContainsKey("save")) root = System.Text.Json.Nodes.JsonNode.Parse(o["save"]!.GetValue<string>(), documentOptions: new System.Text.Json.JsonDocumentOptions { MaxDepth = 512 });
        if (root is System.Text.Json.Nodes.JsonObject w && w.ContainsKey("body")) return w["body"]!.GetValue<string>();
        return root!.ToJsonString();
    }
}
