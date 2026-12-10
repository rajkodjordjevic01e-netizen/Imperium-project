using System.Text.Json;
using System.Text.Json.Nodes;
using Imperium.Core;

namespace Imperium.Sim;

/// <summary>
/// Reads and writes 1.4.7 save files (JSON wrapper with a JSON body string). Used to bring 1.4.7 games into 2.0 and,
/// in reverse, to compare a 2.0 world with the 1.4.7 reference field by field (parity).
/// </summary>
public static class JsSave
{
    public const int JsSaveVersion = 16;

    /// <summary>Accepts a 1.4.7 save file, a simulate.js checkpoint ({save: ...}) or a bare state body.</summary>
    public static World Import(string text)
    {
        var root = JsonNode.Parse(text, documentOptions: new JsonDocumentOptions { MaxDepth = 512 });
        string body;
        if (root is JsonObject o && o.ContainsKey("save")) root = JsonNode.Parse(o["save"]!.GetValue<string>(), documentOptions: new JsonDocumentOptions { MaxDepth = 512 });
        if (root is JsonObject w && w["format"]?.GetValue<string>() == "imperium-save")
        {
            body = w["body"]!.GetValue<string>();
            uint sum = Rng.HashString(body);
            if (w["checksum"] != null && (uint)w["checksum"]!.GetValue<double>() != sum) throw new InvalidDataException("Save file is corrupted (checksum mismatch).");
        }
        else body = root!.ToJsonString();
        var world = JsonSerializer.Deserialize<World>(body, StateJson.Options);
        if (world.version < JsSaveVersion) throw new InvalidDataException($"Save version {world.version} is older than 1.4.7 ({JsSaveVersion}). Load and save it once in 1.4.7 first.");
        world.AfterLoad();
        return world;
    }

    /// <summary>The world as a 1.4.7 state body (JSON), for parity comparison and export.</summary>
    public static string ExportBody(World w)
    {
        if (Cadence.Normal(w)) return JsonSerializer.Serialize(w, StateJson.Options);
        // parity mode writes exactly what 1.4.7 writes: no PEACE_STATS
        var keep = new ProvinceStats[w.provinces.Count];
        for (int i = 0; i < keep.Length; i++) { keep[i] = w.provinces[i].peaceStats; w.provinces[i].peaceStats = null; }
        try { return JsonSerializer.Serialize(w, StateJson.Options); }
        finally { for (int i = 0; i < keep.Length; i++) w.provinces[i].peaceStats = keep[i]; }
    }

    public static string ExportFile(World w)
    {
        string body = ExportBody(w);
        var wrap = new JsonObject { ["format"] = "imperium-save", ["version"] = w.version, ["checksum"] = Rng.HashString(body), ["savedAt"] = 0, ["day"] = w.day, ["body"] = body };
        return wrap.ToJsonString();
    }
}
