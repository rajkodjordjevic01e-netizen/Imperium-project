using System.Text.Json;

namespace Imperium.Parity;

/// <summary>
/// Compares two JSON documents (a 1.4.7 state and a 2.0 state) the way parity is judged: numbers equal within a
/// relative tolerance; a missing key equals null, 0, false, "" or an empty collection (JS undefined vs a C# default).
/// </summary>
public sealed class JsonDiff
{
    public double RelTol = 1e-9, AbsTol = 1e-9;
    public int MaxReport = 200;
    public readonly List<string> Diffs = new();
    public int Count;
    public Func<string, bool> Ignore = _ => false;

    public static JsonDiff Compare(string a, string b, double relTol = 1e-9, Func<string, bool> ignore = null)
    {
        using var da = JsonDocument.Parse(a, new JsonDocumentOptions { MaxDepth = 512 });
        using var db = JsonDocument.Parse(b, new JsonDocumentOptions { MaxDepth = 512 });
        var d = new JsonDiff { RelTol = relTol, AbsTol = relTol == 0 ? 0 : 1e-9 }; if (ignore != null) d.Ignore = ignore;
        if (int.TryParse(Environment.GetEnvironmentVariable("DIFFMAX"), out var mx)) d.MaxReport = mx;
        d.Walk(da.RootElement, db.RootElement, "$");
        return d;
    }
    void Add(string path, string msg) { Count++; if (Diffs.Count < MaxReport) Diffs.Add(path + ": " + msg); }
    static bool IsEmptyish(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.Null or JsonValueKind.Undefined or JsonValueKind.False => true,
        JsonValueKind.Number => e.GetDouble() == 0,
        JsonValueKind.String => e.GetString().Length == 0,
        JsonValueKind.Array => e.GetArrayLength() == 0,
        JsonValueKind.Object => !e.EnumerateObject().Any(),
        _ => false,
    };
    static string Short(JsonElement e) { var s = e.GetRawText(); return s.Length > 80 ? s[..80] + "..." : s; }
    void Walk(JsonElement a, JsonElement b, string path)
    {
        if (Ignore(path)) return;
        if (a.ValueKind == JsonValueKind.Number && b.ValueKind == JsonValueKind.Number)
        {
            double x = a.GetDouble(), y = b.GetDouble();
            if (x == y) return;
            double diff = Math.Abs(x - y);
            if (diff <= AbsTol || diff <= RelTol * Math.Max(Math.Abs(x), Math.Abs(y))) return;
            Add(path, $"{x:R} vs {y:R}"); return;
        }
        if (a.ValueKind != b.ValueKind)
        {
            if (IsEmptyish(a) && IsEmptyish(b)) return;
            // JS true/false vs C# number 1/0 never happens in typed fields; report
            Add(path, $"{a.ValueKind} {Short(a)} vs {b.ValueKind} {Short(b)}"); return;
        }
        switch (a.ValueKind)
        {
            case JsonValueKind.Object:
            {
                var bk = new Dictionary<string, JsonElement>();
                foreach (var p in b.EnumerateObject()) bk[p.Name] = p.Value;
                foreach (var p in a.EnumerateObject())
                {
                    if (bk.Remove(p.Name, out var bv)) Walk(p.Value, bv, path + "." + p.Name);
                    else if (!IsEmptyish(p.Value) && !Ignore(path + "." + p.Name)) Add(path + "." + p.Name, "only in A: " + Short(p.Value));
                }
                foreach (var kv in bk) if (!IsEmptyish(kv.Value) && !Ignore(path + "." + kv.Key)) Add(path + "." + kv.Key, "only in B: " + Short(kv.Value));
                return;
            }
            case JsonValueKind.Array:
            {
                int n = a.GetArrayLength(), m = b.GetArrayLength();
                if (n != m) Add(path, $"length {n} vs {m}");
                for (int i = 0; i < Math.Min(n, m); i++) Walk(a[i], b[i], path + "[" + i + "]");
                return;
            }
            case JsonValueKind.String:
                if (a.GetString() != b.GetString()) Add(path, $"{Short(a)} vs {Short(b)}");
                return;
            default:
                if (a.ValueKind != b.ValueKind) Add(path, $"{Short(a)} vs {Short(b)}");
                return;
        }
    }
}
