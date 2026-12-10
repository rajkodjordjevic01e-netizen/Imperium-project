using System.Text.Json;
using Imperium.Core;
using Imperium.Sim;

namespace Imperium.Client;

/// <summary>
/// Saved games as files: NAME.imp (2.0 binary save) with NAME.meta (label, realm, date) beside it. 1.4.7 saves
/// (exported .json) dropped into the folder are listed too and load through the importer. Writes are atomic: the
/// world is encoded on the sim thread (a consistent moment between days), then compressed and written to a temporary
/// file in the background and moved over the old one, so a failed save never destroys the previous one.
/// </summary>
public static class SaveStore
{
    public sealed record Slot(string Path, string Name, string Label, string Realm, string Date, DateTime SavedAt, long Size, bool Legacy);
    sealed class Meta { public string label { get; set; } public string realm { get; set; } public string date { get; set; } public DateTime savedAt { get; set; } }

    public static List<Slot> List(string dir)
    {
        var r = new List<Slot>();
        if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return r;
        foreach (var f in Directory.GetFiles(dir, "*.imp"))
        {
            var name = System.IO.Path.GetFileNameWithoutExtension(f); Meta m = null;
            try { var mp = System.IO.Path.ChangeExtension(f, ".meta"); if (File.Exists(mp)) m = JsonSerializer.Deserialize<Meta>(File.ReadAllText(mp)); } catch { }
            var fi = new FileInfo(f);
            r.Add(new Slot(f, name, m?.label ?? name, m?.realm ?? "", m?.date ?? "", m?.savedAt ?? fi.LastWriteTimeUtc, fi.Length, false));
        }
        foreach (var f in Directory.GetFiles(dir, "*.json"))
        {
            var fi = new FileInfo(f);
            r.Add(new Slot(f, System.IO.Path.GetFileNameWithoutExtension(f), System.IO.Path.GetFileName(f), "1.4.7 save", "", fi.LastWriteTimeUtc, fi.Length, true));
        }
        return r.OrderByDescending(x => x.SavedAt).ToList();
    }

    /// <summary>Call on the sim thread. Returns at once; the file is written in the background.</summary>
    public static Task Save(World w, string dir, string name, string label)
    {
        Directory.CreateDirectory(dir);
        var raw = BinSave.Encode(w);
        var k = w.K(w.playerId);
        var meta = new Meta { label = label, realm = k?.name ?? "Observer", date = Util.fmtDate(w.day), savedAt = DateTime.UtcNow };
        string path = System.IO.Path.Combine(dir, name + ".imp");
        return Task.Run(() =>
        {
            var tmp = path + ".tmp";
            File.WriteAllBytes(tmp, BinSave.Compress(raw));
            File.Move(tmp, path, true);
            File.WriteAllText(System.IO.Path.ChangeExtension(path, ".meta"), JsonSerializer.Serialize(meta));
        });
    }

    public static World Load(string path)
    {
        var bytes = File.ReadAllBytes(path);
        return BinSave.IsBinary(bytes) ? BinSave.Load(bytes) : JsSave.Import(System.Text.Encoding.UTF8.GetString(bytes));
    }

    public static void Delete(string path)
    {
        File.Delete(path);
        var mp = System.IO.Path.ChangeExtension(path, ".meta"); if (File.Exists(mp)) File.Delete(mp);
    }

    /// <summary>The autosave slot to write next: three rotate, the oldest is replaced.</summary>
    public static string NextAutosave(string dir)
    {
        string best = "autosave-1"; DateTime oldest = DateTime.MaxValue;
        for (int i = 1; i <= 3; i++)
        {
            var p = System.IO.Path.Combine(dir, $"autosave-{i}.imp");
            if (!File.Exists(p)) return $"autosave-{i}";
            var t = File.GetLastWriteTimeUtc(p); if (t < oldest) { oldest = t; best = $"autosave-{i}"; }
        }
        return best;
    }
}
