using System.Diagnostics;
namespace Imperium.Core;

/// <summary>Opt-in scoped profiler (env IMP_PROF=1): `using var _ = Prof.S("name");` records inclusive and self time.</summary>
public static class Prof
{
    public static readonly bool On = System.Environment.GetEnvironmentVariable("IMP_PROF") == "1";
    public sealed class Row { public long incl, self, calls; }
    public static readonly Dictionary<string, Row> Rows = new();
    static readonly Stack<(string name, long start, long child)> stack = new();
    public readonly struct Scope : System.IDisposable
    {
        readonly bool live;
        public Scope(bool l) { live = l; }
        public void Dispose() { if (live) End(); }
    }
    public static Scope S(string name)
    {
        if (!On) return default;
        stack.Push((name, Stopwatch.GetTimestamp(), 0));
        return new Scope(true);
    }
    static void End()
    {
        var (name, start, child) = stack.Pop();
        long dt = Stopwatch.GetTimestamp() - start;
        if (!Rows.TryGetValue(name, out var r)) Rows[name] = r = new Row();
        bool rec = false; foreach (var f in stack) if (f.name == name) { rec = true; break; }
        if (!rec) r.incl += dt;
        r.self += dt - child; r.calls++;
        if (stack.Count > 0) { var p = stack.Pop(); stack.Push((p.name, p.start, p.child + dt)); }
    }
    public static void Report(int days)
    {
        if (!On) return;
        double f = 1000.0 / Stopwatch.Frequency / days;
        System.Console.WriteLine("  scope                         incl ms/d  self ms/d  calls/d");
        foreach (var kv in Rows.OrderByDescending(kv => kv.Value.incl))
            System.Console.WriteLine($"  {kv.Key,-28} {kv.Value.incl * f,9:F2} {kv.Value.self * f,10:F2} {kv.Value.calls / (double)days,8:F0}");
    }
}
