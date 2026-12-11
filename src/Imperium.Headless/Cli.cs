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
            case "savebench": return SaveBench(args[1]);
            case "newgame": { var sw = Stopwatch.StartNew(); var w = NewGame.createGame(new NewGameOptions { seed = args[2], size = args[3], numAI = int.Parse(args[4]), preset = args.Length > 5 ? args[5] : "balanced", continents = args.Length > 6 ? int.Parse(args[6]) : 0, difficulty = args.Length > 7 ? args[7] : "normal", observer = true }); w.manualBattles = false; Console.WriteLine($"created in {sw.ElapsedMilliseconds} ms: {w.kingdoms.Count} realms, {w.provinces.Count} provinces"); SaveAny(args[1], w); return 0; }
            case "newgamep": { var o = System.Text.Json.JsonSerializer.Deserialize<NewGameOptions>(args[5], new System.Text.Json.JsonSerializerOptions { IncludeFields = true }); o.seed = args[2]; o.size = args[3]; o.numAI = int.Parse(args[4]); var w = NewGame.createGame(o); Console.WriteLine($"player realm {w.kingdoms[0].name}"); SaveAny(args[1], w); return 0; }
            case "geo": { var (m, pv, pr) = Generator.GenerateGeography(args[2], args[3], args[4], double.Parse(args[5]), args.Length > 6 ? int.Parse(args[6]) : Generator.GEN_VERSION); File.WriteAllText(args[1], System.Text.Json.JsonSerializer.Serialize(new { map = m, provinces = pv, preset = pr }, StateJson.Options)); return 0; }
            case "log2check": { int bad = 0, n = 0; foreach (var line in File.ReadLines(args[1])) { var p = line.Split(' '); double x = double.Parse(p[0], System.Globalization.CultureInfo.InvariantCulture), e = double.Parse(p[1], System.Globalization.CultureInfo.InvariantCulture); n++; if (BitConverter.DoubleToInt64Bits(Imperium.Core.JsMath.log2(x)) != BitConverter.DoubleToInt64Bits(e)) { if (bad++ < 5) Console.WriteLine($"{x:R}: js {e:R} cs {Imperium.Core.JsMath.log2(x):R} net {Math.Log2(x):R}"); } } Console.WriteLine($"log2: {bad} of {n} differ"); return bad == 0 ? 0 : 1; }
            case "flagsheet":
            {   // every division and symbol, 60x40 each, for eyeballing the flag rasterizer
                var fl = new List<Imperium.Sim.Flag>();
                foreach (var dv in Imperium.Data.Flags.DIVISION_IDS) fl.Add(new Imperium.Sim.Flag { colors = new() { "blue", "gold" }, div = dv, sym = "none", symColor = "white" });
                foreach (var sy in Imperium.Data.Flags.SYMBOL_IDS) fl.Add(new Imperium.Sim.Flag { colors = new() { "red", "white" }, div = "plain", sym = sy, symColor = "gold" });
                int cw = 60, ch = 40, cols = 8, rows = (fl.Count + cols - 1) / cols; var sheet = new byte[cols * (cw + 4) * rows * (ch + 4) * 4]; int SW = cols * (cw + 4);
                for (int i = 0; i < fl.Count; i++) { var im = Imperium.Client.FlagArt.Render(fl[i], cw, ch); int ox = (i % cols) * (cw + 4), oy = (i / cols) * (ch + 4); for (int y = 0; y < ch; y++) Array.Copy(im.Px, y * cw * 4, sheet, ((oy + y) * SW + ox) * 4, cw * 4); }
                File.WriteAllBytes(args[1], Imperium.Client.Png.Encode(SW, rows * (ch + 4), sheet)); return 0;
            }
            case "mapshot": { var w = LoadAny(args[1]); var sw = Stopwatch.StartNew(); var t = Imperium.Client.MapImages.BakeTerrain(w); double tb = sw.Elapsed.TotalMilliseconds; var v = Imperium.Client.DayView.Project(w, null, -1); var o = Imperium.Client.MapImages.Political(w, v); double to = sw.Elapsed.TotalMilliseconds - tb; var c = Imperium.Client.MapImages.Compose(t, o); File.WriteAllBytes(args[2], Imperium.Client.Png.Encode(c.W, c.H, c.Px)); Console.WriteLine($"terrain {tb:F0} ms, political {to:F0} ms, {c.W}x{c.H} -> {args[2]}; {v.Date}, focus {v.FocusName}"); return 0; }
            case "runahead": return RunAhead(args[1], int.Parse(args[2]), double.Parse(args[3], System.Globalization.CultureInfo.InvariantCulture), args.Length > 4 ? int.Parse(args[4]) : 3, args.Length > 5 ? args[5] : null);
            case "stab": { var w = LoadAny((args[1])); var k = w.kingdoms[int.Parse(args[2])]; foreach (var (l, v) in Economy.stabilityBreakdown(w, k)) Console.WriteLine($"{l}: {v}"); Console.WriteLine($"legit {k.legitimacy} stats {k.stats != null} happy {k.stats?.happiness}"); return 0; }
            case "bench": return Bench(args[1], int.Parse(args[2]), args.Length > 3 ? args[3] : null);
            case "journal": return JournalRun(args);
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
        var w = LoadAny((inp));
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
        SaveAny(outp, w);
        return 0;
    }
    /// <summary>A save path: binary 2.0 save (.imp or IMP2 header) or 1.4.7-format JSON.</summary>
    static World LoadAny(string path) { var b = File.ReadAllBytes(path); return BinSave.IsBinary(b) ? BinSave.Load(b) : JsSave.Import(System.Text.Encoding.UTF8.GetString(b)); }
    static void SaveAny(string path, World w) { if (path.EndsWith(".imp")) File.WriteAllBytes(path, BinSave.Save(w)); else File.WriteAllText(path, JsSave.ExportFile(w)); }
    /// <summary>G6 measurements: serialize/deserialize time and compressed size of a save.</summary>
    static int SaveBench(string inp)
    {
        var w = LoadAny((inp));
        if (Environment.GetEnvironmentVariable("IMP_MODE") == "normal") w.simMode = "normal";
        string j0 = JsSave.ExportBody(w);
        BinSave.Stats = new(); BinSave.Encode(w); BinSave.Stats = new(); BinSave.Encode(w); foreach (var kv in BinSave.Stats.OrderByDescending(x => x.Value.bytes).Take(12)) Console.WriteLine($"  {kv.Key}: {kv.Value.n} (x0.1 ms or count), {kv.Value.bytes / 1e6:F2} MB"); BinSave.Stats = null;
        for (int rep = 0; rep < 4; rep++)
        {
            var sw = Stopwatch.StartNew(); var raw = BinSave.Encode(w); double tE = sw.Elapsed.TotalMilliseconds;
            sw.Restart(); var bin = BinSave.Save(w); double tS = sw.Elapsed.TotalMilliseconds;
            sw.Restart(); var w2 = BinSave.Load(bin); double tL = sw.Elapsed.TotalMilliseconds;
            Console.WriteLine($"binary: raw {raw.Length / 1e6:F1} MB encode {tE:F0} ms; saved {bin.Length / 1e6:F2} MB in {tS:F0} ms; load {tL:F0} ms");
            if (rep == 0) { string j1 = JsSave.ExportBody(w2); Console.WriteLine(j1 == j0 ? "binary round trip == JSON: identical" : $"binary round trip differs from JSON ({j0.Length} vs {j1.Length} chars)"); if (j1 != j0) { File.WriteAllText("/tmp/rt_a.json", JsSave.ExportFile(w)); File.WriteAllText("/tmp/rt_b.json", JsSave.ExportFile(w2)); } }
        }
        for (int rep = 0; rep < 1; rep++)
        {
            var sw = Stopwatch.StartNew(); var bytes = System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(w, Imperium.Sim.StateJson.Options); double tSer = sw.Elapsed.TotalMilliseconds;
            foreach (var lvl in new[] { System.IO.Compression.CompressionLevel.Fastest, System.IO.Compression.CompressionLevel.Optimal })
            {
                sw.Restart(); var ms = new MemoryStream(); using (var bz = new System.IO.Compression.BrotliStream(ms, lvl, true)) bz.Write(bytes); double tC = sw.Elapsed.TotalMilliseconds;
                sw.Restart(); var outm = new MemoryStream(); using (var bz = new System.IO.Compression.BrotliStream(new MemoryStream(ms.ToArray()), System.IO.Compression.CompressionMode.Decompress)) bz.CopyTo(outm); double tD = sw.Elapsed.TotalMilliseconds;
                Console.WriteLine($"json {bytes.Length / 1e6:F1} MB ser {tSer:F0} ms; brotli {lvl}: {ms.Length / 1e6:F2} MB, compress {tC:F0} ms, decompress {tD:F0} ms");
            }
            sw.Restart(); var w2 = System.Text.Json.JsonSerializer.Deserialize<World>(bytes, Imperium.Sim.StateJson.Options); w2.AfterLoad(); Console.WriteLine($"deserialize+AfterLoad {sw.Elapsed.TotalMilliseconds:F0} ms");
        }
        return 0;
    }
    /// <summary>Run N full days with per-phase timing; optional output save.</summary>
    static int Bench(string inp, int days, string outp)
    {
        var w = LoadAny((inp));
        if (Environment.GetEnvironmentVariable("IMP_MODE") == "normal") w.simMode = "normal";
        Engine.Profile = new();
        if (Environment.GetEnvironmentVariable("IMP_GCLAT") != "0") System.Runtime.GCSettings.LatencyMode = System.Runtime.GCLatencyMode.SustainedLowLatency;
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
        if (outp != null) SaveAny(outp, w);
        return 0;
    }
    static int Micro(string inp)
    {
        var w = LoadAny((inp));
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

    /// <summary>runahead SAVE DAYS SPEED [LEAD] [CHECK]: play DAYS days with the sim on its own thread and a display clock
    /// taking SPEED days per second (1.4.7 speeds 1/3/8/20; 0 = as fast as possible). Reports how often and how long the
    /// display had to wait for a day (a visible stutter). CHECK=1 also runs the same days on one thread and compares.</summary>
    static int RunAhead(string savePath, int days, double speed, int lead, string check)
    {
        var w = LoadAny(savePath);
        if (Environment.GetEnvironmentVariable("IMP_MODE") == "normal") w.simMode = "normal";
        if (Environment.GetEnvironmentVariable("IMP_GCLAT") != "0") System.Runtime.GCSettings.LatencyMode = System.Runtime.GCLatencyMode.SustainedLowLatency;
        int day0 = w.day;
        using var r = new SimRunner<int>(w, x => x.day, lead);
        r.Running = true;
        Thread.Sleep(200); // let the runner fill its lead, as the game would while the map loads
        var sw = Stopwatch.StartNew();
        double tickSum = 0, tickLate = 0, interval = speed > 0 ? 1000.0 / speed : 0, next = 0, maxWait = 0, totalWait = 0; int late = 0, monthLate = 0;
        for (int i = 0; i < days; i++)
        {
            while (speed > 0 && sw.Elapsed.TotalMilliseconds < next) { double left = next - sw.Elapsed.TotalMilliseconds; if (left > 1) Thread.Sleep(1); else Thread.Yield(); }
            double want = sw.Elapsed.TotalMilliseconds;
            SimRunner<int>.Frame f;
            while (!r.TryTakeFrame(out f)) Thread.Sleep(1);
            double wait = sw.Elapsed.TotalMilliseconds - want; tickSum += f.TickMs; if (i >= 60) tickLate += f.TickMs;
            if (wait > 1) { late++; if (Imperium.Core.Util.isMonthStart(f.Day)) monthLate++; }
            if (wait > maxWait) maxWait = wait;
            totalWait += wait;
            next = Math.Max(next + interval, sw.Elapsed.TotalMilliseconds);
        }
        double wall = sw.Elapsed.TotalMilliseconds;
        r.Running = false;
        Console.WriteLine($"days {days} speed {(speed > 0 ? speed + "/s" : "max")} lead {lead}: wall {wall / 1000:F1} s ({wall / days:F2} ms/day shown)");
        Console.WriteLine($"display waits >1 ms: {late} (month starts {monthLate}); longest wait {maxWait:F1} ms; total wait {totalWait:F0} ms; slowest tick {r.MaxTickMs:F1} ms; tick avg {tickSum / days:F2} ms, after 60-day warm-up {tickLate / Math.Max(1, days - 60):F2} ms");
        if (check == "1")
        {
            var (a, endDay) = r.Invoke(x => (JsSave.ExportBody(x), x.day));
            var w2 = LoadAny(savePath);
            if (Environment.GetEnvironmentVariable("IMP_MODE") == "normal") w2.simMode = "normal";
            Engine.runDays(w2, endDay - day0);
            var b = JsSave.ExportBody(w2);
            Console.WriteLine(a == b ? $"CHECK identical to single-thread run (day {w2.day})" : "CHECK DIFFERS from single-thread run");
            if (a != b) return 1;
        }
        return 0;
    }

    /// <summary>journal DIR SEED YEARS [SIZE] [AI] [LABEL]: a whole campaign from day 0 (C# world gen), normal mode unless
    /// IMP_MODE=parity, with the Run Journal (1.4.7 tools/simulate.js + src/dev/journal). Ends with the save/load check.</summary>
    static int JournalRun(string[] a)
    {
        string root = a[1], seed = a[2]; int years = int.Parse(a[3]); string size = a.Length > 4 ? a[4] : "large"; int ai = a.Length > 5 ? int.Parse(a[5]) : 40; string label = a.Length > 6 ? a[6] : "";
        bool parity = Environment.GetEnvironmentVariable("IMP_MODE") == "parity";
        if (Environment.GetEnvironmentVariable("IMP_GCLAT") != "0") System.Runtime.GCSettings.LatencyMode = System.Runtime.GCLatencyMode.SustainedLowLatency;
        var meta = new System.Text.Json.Nodes.JsonObject { ["version"] = "2.0", ["seed"] = seed, ["years"] = years, ["size"] = size, ["ai"] = ai, ["preset"] = "balanced", ["mode"] = "observer", ["difficulty"] = "normal", ["continents"] = 0, ["label"] = label, ["simMode"] = parity ? "parity" : "normal" };
        var J = Imperium.Headless.Journal.RunJournal.Start(root, meta);
        Console.WriteLine($"journal: {J.dir}");
        var w = NewGame.createGame(new NewGameOptions { seed = seed, size = size, numAI = ai, preset = "balanced", observer = true }); w.manualBattles = false;
        if (!parity) w.simMode = "normal";
        w.journal = J;
        var sw = Stopwatch.StartNew();
        for (int d = w.day + 1; d <= years * 365; d++)
        {
            long t0 = Stopwatch.GetTimestamp(); Engine.tick(w); double ms = Stopwatch.GetElapsedTime(t0).TotalMilliseconds;
            J.Day(w, ms);
            if (w.day % 30 == 0) J.Month(w, DevTools.Invariants(w));
            if (w.day % 365 == 0)
            {
                var row = J.Year(w);
                if (J.curYear % 5 == 0) J.Flush();
                var wo = row["world"]!;
                Console.WriteLine($"year {J.curYear}: alive {wo["politics.realmsAlive"]}, wars {wo["war.activeWars"]}/{wo["war.warsTotal"]}, rebellions {wo["politics.rebellions"]}, pop {wo["population.worldPop"]}, {wo["engine.msPerDay"]} ms/day, slowest {wo["engine.slowestDay"]} ms; wall {sw.Elapsed.TotalMinutes:F1} min");
            }
        }
        var bytes = BinSave.Save(w); var copy = BinSave.Load(bytes);
        for (int i = 0; i < 60; i++) { Engine.tick(w); Engine.tick(copy); } // the journal still hears these 60 days, as in 1.4.7
        w.journal = null;
        string A = JsSave.ExportBody(w), B = JsSave.ExportBody(copy); bool det = A == B; var detDiffs = new List<string>();
        if (!det) { var d = JsonDiff.Compare(A, B, 0); detDiffs.AddRange(d.Diffs.Take(20).Select(x => x.ToString())); }
        string report = J.Finish(det, detDiffs, Math.Round(bytes.Length / 1024.0));
        Console.WriteLine(report.Split('\n').Take(6).Aggregate((x, y) => x + "\n" + y));
        Console.WriteLine($"journal report: {J.dir}/report.md");
        return 0;
    }
}
