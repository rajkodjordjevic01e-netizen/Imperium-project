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
        foreach (var x in d.Diffs.Take(40)) Console.WriteLine("  " + x);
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
        Engine.Profile = new();
        double worst = 0; int worstDay = 0; var sw = Stopwatch.StartNew();
        for (int i = 0; i < days; i++)
        {
            long t0 = Stopwatch.GetTimestamp(); Engine.tick(w); double ms = Stopwatch.GetElapsedTime(t0).TotalMilliseconds;
            if (ms > worst) { worst = ms; worstDay = w.day; }
            if ((i + 1) % 3650 == 0) Console.WriteLine($"  day {w.day} (y{w.day / 365}): {sw.ElapsedMilliseconds / (double)(i + 1):F1} ms/day so far");
        }
        double total = sw.Elapsed.TotalMilliseconds;
        Console.WriteLine($"{days} days to {w.day} (y{w.day / 365}): {total / days:F2} ms/day, slowest {worst:F1} ms (day {worstDay})");
        foreach (var kv in Engine.Profile.OrderByDescending(kv => kv.Value)) Console.WriteLine($"  {kv.Key,-18} {kv.Value / days,8:F2} ms/day");
        Engine.Profile = null;
        if (outp != null) File.WriteAllText(outp, JsSave.ExportFile(w));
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
