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
    public static string ExtractBody(string text)
    {
        var root = System.Text.Json.Nodes.JsonNode.Parse(text, documentOptions: new System.Text.Json.JsonDocumentOptions { MaxDepth = 512 });
        if (root is System.Text.Json.Nodes.JsonObject o && o.ContainsKey("save")) root = System.Text.Json.Nodes.JsonNode.Parse(o["save"]!.GetValue<string>(), documentOptions: new System.Text.Json.JsonDocumentOptions { MaxDepth = 512 });
        if (root is System.Text.Json.Nodes.JsonObject w && w.ContainsKey("body")) return w["body"]!.GetValue<string>();
        return root!.ToJsonString();
    }
}
