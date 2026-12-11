using System.Text.Json;
using Imperium.Client;
using Imperium.Client.Screens;
using Imperium.Sim;
using Xunit;
using Xunit.Abstractions;

namespace Imperium.Tests;

/// <summary>Serbian: the 1.4.7 dictionary and lookup ported (Cyrillic, Latin derived), and every string the 2.0 screens
/// show has a translation.</summary>
public class I18nTests
{
    readonly ITestOutputHelper log;
    public I18nTests(ITestOutputHelper log) { this.log = log; }

    static IEnumerable<UNode> All(UNode n) { if (n == null) yield break; yield return n; foreach (var k in n.Kids) if (k != null) foreach (var x in All(k)) yield return x; }
    static void Strings(UNode root, HashSet<string> o)
    {
        foreach (var n in All(root))
        {
            if (n.Kind is "svg" or "input") continue;
            Add(o, n.Text); Add(o, n.Tip); try { Add(o, n.TipFn?.Invoke()); } catch { }
            if (n.TipNode != null) try { Strings(n.TipNode(), o); } catch { }
            if (n.Options != null) foreach (var (_, l, t) in n.Options) { Add(o, l); Add(o, t); }
            if (n.Fmt != null) Add(o, n.Fmt(n.Value));
        }
    }
    static void Menu(IEnumerable<MenuItem> items, HashSet<string> o)
    {
        foreach (var m in items) { Add(o, m.Label); Add(o, m.Right); Add(o, m.Why); Add(o, m.Tip); if (m.Sub != null) Menu(m.Sub, o); if (m.Node != null) Strings(m.Node, o); }
    }
    static void Add(HashSet<string> o, string s) { if (s == null) return; foreach (var line in s.Split('\n')) { var t = line.Trim(); if (t.Any(char.IsLetter)) o.Add(t); } }

    /// <summary>Every UI string of a late game and a new one, seen from a few realms' seats.</summary>
    public static HashSet<string> Corpus(World w, int?[] seats)
    {
        var o = new HashSet<string>();
        foreach (var me in seats)
        {
            w.playerId = me;
            var c = new UiCtx { Me = me, ActImpl = (_, _) => { } };
            foreach (var id in Hubs.Screens.Keys) { if (id == "dev") continue; try { Strings(Hubs.Build(w, c, id, -1), o); Strings(Hubs.BuildHeader(w, c, id, -1), o); } catch { } }
            foreach (var k in w.kingdoms.Where(k => k.id >= 0).Take(12)) Strings(Hubs.Build(w, c, "kingdom", k.id), o);
            foreach (var x in w.wars.TakeLast(10)) Strings(Hubs.Build(w, c, "war", x.id), o);
            foreach (var f in w.federations) Strings(Hubs.Build(w, c, "federation", f.id), o);
            Strings(TopBarModel.Build(w, c, -1), o);
            if (me is int mk)
            {
                var K = w.kingdoms[mk];
                foreach (var pid in K.provinces.Take(3).Append(w.provinces.First(p => p.owner != mk && p.owner != null).id).Append(w.provinces.First(p => p.owner == null).id))
                {
                    foreach (var tab in new[] { "overview", "build", "work", "recruit", "garrison", "ships" }) { c.Tabs["prov"] = tab; try { Strings(ProvincePanel.Build(w, c, pid), o); } catch { } }
                    try { var mm = ContextMenu.Build(w, c, pid); Add(o, mm.Title); Add(o, mm.Sub); Menu(mm.Items, o); } catch { }
                }
                foreach (var a in w.armies.Values().Where(a => a.owner == mk).Take(3)) foreach (var tab in new[] { "overview", "recruit", "units", "general" }) { c.Tabs["army"] = tab; try { Strings(ArmyPanel.Build(w, c, a.id), o); } catch { } }
                if (w.fleets != null) foreach (var f in w.fleets.Values().Where(f => f.owner == mk).Take(2)) Strings(FleetPanel.Build(w, c, f.id), o);
            }
        }
        foreach (var n in w.notes.TakeLast(400)) Add(o, n.text);
        w.playerId = null;
        return o;
    }

    /// <summary>Generated names (places, realms, people, houses, armies, culture names and rank titles) are never translated.</summary>
    public static HashSet<string> Names(World w)
    {
        var o = new HashSet<string>();
        void A(string x) { if (!string.IsNullOrWhiteSpace(x)) o.Add(x.Trim()); }
        foreach (var p in w.provinces) A(p.name);
        foreach (var k in w.kingdoms) { A(k.name); A(k.@short); }
        foreach (var c in w.chars.Values()) { A(c.name); A(c.dynasty); }
        if (w.houses != null) foreach (var (_, h) in w.houses) A(h.name);
        foreach (var a in w.armies.Values()) A(a.name);
        if (w.fleets != null) foreach (var f in w.fleets.Values()) A(f.name);
        foreach (var f in w.federations) A(f.name);
        foreach (var k in w.kingdoms) if (k.spyRoster != null) foreach (var sp in k.spyRoster) A(sp.name);
        if (w.tribes != null) foreach (var t in w.tribes) A(t.name);
        foreach (var (_, cu) in Imperium.Data.C.CULTURES) { A(cu.name); foreach (var r in cu.ranks) { A(r[1] as string); A(r[2] as string); } }
        return o;
    }
    static readonly System.Text.RegularExpressions.Regex KNum = new(@"\d[\d.,]*[kM]\b");
    /// <summary>Strings that still need Serbian: unknown to the dictionary once names and numbers are taken out.</summary>
    public static List<string> Untranslated(IEnumerable<string> corpus, HashSet<string> names)
    {
        var byLen = names.Where(n => n.Length > 1).OrderByDescending(n => n.Length).ToList();
        var o = new List<string>();
        foreach (var s in corpus)
        {
            if (I18n.Has(s)) continue;
            var t = KNum.Replace(s, "");
            foreach (var n in byLen) if (t.Contains(n)) t = t.Replace(n, " ");
            if (!System.Text.RegularExpressions.Regex.IsMatch(t, "[A-Za-z]{2}")) continue;
            o.Add(s);
        }
        return o;
    }

    [Fact]
    public void LatinIsDerivedFromCyrillic()
    {
        Assert.Equal("Ljubljana NJEGOŠ Džak đak", I18n.ToLatin("Љубљана ЊЕГОШ Џак ђак"));
        Assert.True(I18n.Count > 3700);
        var keep = I18n.Lang;
        try
        {
            I18n.Lang = "sr-Cyrl"; var cyr = I18n.T("Barracks");
            Assert.NotEqual("Barracks", cyr);
            I18n.Lang = "sr-Latn"; Assert.Equal(I18n.ToLatin(cyr), I18n.T("Barracks"));
            Assert.Equal(I18n.T("Barracks") + " 3", I18n.T("Barracks 3"));
        }
        finally { I18n.Lang = keep; }
    }

    /// <summary>Rajko's rule since the 1.4.x translation pass: no string on screen without Serbian. Every screen, panel
    /// and menu of a young campaign is built and each string looked up; generated names are left out.</summary>
    [Fact]
    public void EveryScreenStringHasSerbian()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "tr2", size = "small", numAI = 10 });
        Engine.runDays(w, 240);
        var keep = I18n.Lang; I18n.Lang = "sr-Cyrl";   // as in game: text the client cuts short is translated before the cut
        HashSet<string> corpus; try { corpus = Corpus(w, new int?[] { w.playerId, null }); } finally { I18n.Lang = keep; }
        var todo = Untranslated(corpus, Names(w))
            .Where(x => !System.Text.RegularExpressions.Regex.IsMatch(x, @"^\[[a-z_]+\]$|^▲|^(English|Srpski|tr2)$")).ToList();
        Assert.True(todo.Count == 0, $"{todo.Count} strings without Serbian:\n" + string.Join("\n", todo.Take(40)));
    }

    /// <summary>IMPERIUM_I18N_CORPUS=dir: writes corpus.json (UI strings) and cs.json (C# Serbian) for tools/i18n/compare.mjs.</summary>
    [Fact]
    public void DumpCorpus()
    {
        var dir = Environment.GetEnvironmentVariable("IMPERIUM_I18N_CORPUS"); var path = Environment.GetEnvironmentVariable("IMPERIUM_LATE_SAVE");
        if (dir == null || path == null || !File.Exists(path)) return;
        var w = JsSave.Import(File.ReadAllText(path));
        var seats = new int?[] { null }.Concat(w.kingdoms.Where(k => k.alive && k.id >= 0).OrderByDescending(k => k.provinces.Count).Take(3).Select(k => (int?)k.id)).ToArray();
        var corpus = Corpus(w, seats);
        var w0 = NewGame.createGame(new NewGameOptions { seed = "tr1", size = "medium", numAI = 20 });
        Engine.runDays(w0, 200);
        corpus.UnionWith(Corpus(w0, new int?[] { w0.playerId }));
        var list = corpus.OrderBy(x => x, StringComparer.Ordinal).ToList();
        File.WriteAllText(Path.Combine(dir, "corpus.json"), JsonSerializer.Serialize(list));
        var keep = I18n.Lang; I18n.Lang = "sr-Cyrl";
        try { File.WriteAllText(Path.Combine(dir, "cs.json"), JsonSerializer.Serialize(list.Select(I18n.T).ToList(), new JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping })); }
        finally { I18n.Lang = keep; }
        var names = Names(w); names.UnionWith(Names(w0));
        var todo = Untranslated(list, names);
        File.WriteAllText(Path.Combine(dir, "todo.json"), JsonSerializer.Serialize(todo, new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
        log.WriteLine($"{list.Count} strings, {list.Count(s => !I18n.Has(s))} without Serbian, {todo.Count} once names are left out");
        var lp = Path.Combine(dir, "lits.json");   // string literals of the client and the Godot scripts (tools: lits.py)
        if (File.Exists(lp))
        {
            var lits = JsonSerializer.Deserialize<List<string>>(File.ReadAllText(lp))!;
            var lt = lits.Where(x => !(x.Contains("{0}") ? I18n.Known(x) : I18n.Has(x))).ToList();
            File.WriteAllText(Path.Combine(dir, "lits-todo.json"), JsonSerializer.Serialize(lt, new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
            log.WriteLine($"{lits.Count} literals, {lt.Count} without Serbian");
        }
    }
}
