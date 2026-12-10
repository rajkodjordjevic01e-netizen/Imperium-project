using System.Text.Json;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;

namespace Imperium.Client.Screens;

/// <summary>
/// 1.4.7 ui/devpanel.js: developer mode (Ctrl+Shift+D). A thin window on Core/Dev/DevTools: the selected province, its realm,
/// world aggregates and the invariant checks as JSON. Read-only except the god tools, which mark the save "dev tools used".
/// </summary>
public static class DevScreen
{
    public static void Register(Dictionary<string, ScreenDef> d) =>
        d["dev"] = new ScreenDef { Title = "Developer mode", Render = Render };

    static readonly JsonSerializerOptions Pretty = new() { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>arg = the selected province (or -1: the player's capital).</summary>
    static UNode Render(World s, UiCtx c, int arg)
    {
        DevTools.EnableDevLog(s, 5000);   // not saved, not read by the game: only collects the AI's quiet decisions from now on
        var me = s.K(s.playerId);
        int pid = arg >= 0 && arg < s.provinces.Count ? arg : me?.capital ?? 0;
        var p = s.provinces[pid];
        var k = s.K(p.owner) ?? me ?? s.kingdoms.FirstOrDefault(x => x.alive);
        string tab = c.Tab("dev", "province");
        object data = tab switch
        {
            "realm" => k != null ? DevTools.ExplainKingdom(s, k) : null,
            "world" => DevTools.WorldSnapshot(s),
            "invariants" => DevTools.Invariants(s),
            _ => DevTools.ExplainProvince(s, p),
        };
        string json = data == null ? "null" : JsonSerializer.Serialize(data, data.GetType(), Pretty);
        if (data is List<DevTools.Violation> v && v.Count == 0) json = "[]  (no violations: the world is consistent)";
        // a Label renders slowly past a few thousand lines; the full text is still copied
        var lines = json.Split('\n'); string shown = lines.Length > 2500 ? string.Join('\n', lines.Take(2500)) + $"\n… {lines.Length - 2500} more lines (Copy JSON has all)" : json;

        void God(World w, Action<World> f) { f(w); w.devUsed = true; var m = w.K(w.playerId); if (m != null) Economy.recomputeKingdom(w, m); }
        var tools = RowC("wrap");
        if (me != null)
        {
            tools.Kids.Add(Btn("+10,000 gold", () => c.Act("dev", w => { God(w, x => x.K(x.playerId).res["gold"] += 10000); return (true, null); }, "+10,000 gold (dev)."), "small"));
            tools.Kids.Add(Btn("+5,000 of each good", () => c.Act("dev", w => { God(w, x => { foreach (var r in new[] { "food", "wood", "stone", "iron" }) x.K(x.playerId).res[r] += 5000; }); return (true, null); }, "+5,000 of each good (dev)."), "small"));
        }
        bool fogOff = s.settings?.fog == false;
        tools.Kids.Add(Btn(fogOff ? "Fog of war on" : "Reveal map", () => c.Act("dev", w => { God(w, x => x.settings.fog = x.settings.fog == false ? null : false); return (true, null); }, fogOff ? "Fog of war on." : "Map revealed."), "small"));
        tools.Kids.Add(Btn("Copy JSON", () => { c.ClipboardImpl?.Invoke(json); c.Toasts.Enqueue((true, "JSON copied.")); }, "small"));

        return Col(
            T($"Province {p.name} · realm {k?.name ?? "-"} · day {s.day}{(s.devUsed ? " · dev tools used on this save" : "")}. Select a province on the map, then reopen with Ctrl+Shift+D.", "small muted"),
            Tabs(c, "dev", new[] { ("province", "Province"), ("realm", "Realm"), ("world", "World"), ("invariants", "Invariants") }),
            tools,
            Card(T(shown, "mono small")));
    }
}
