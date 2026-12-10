using Imperium.Sim;

namespace Imperium.Client.Screens;

/// <summary>A full-window screen (1.4.7 screens/index.js entry): title, body and optional header controls. Built on
/// the sim thread like panels; arg is the subject (realm id, war id...) or -1.</summary>
public sealed class ScreenDef
{
    public string Title;
    public Func<World, UiCtx, int, UNode> Render;
    public Func<World, UiCtx, int, UNode> Header;
    public Func<World, int, string> TitleFor;   // optional: title that depends on the subject
    public Action<UiCtx, int> OnOpen;           // optional: UI thread, when the screen opens
}

public sealed record Hub(string Id, string Label, string Key, (string id, string label)[] Tabs, bool NeedsRealm);

/// <summary>1.4.7 hubs.js: screens grouped into hubs (left bar), an open screen shows its hub's other screens as tabs.</summary>
public static class Hubs
{
    public static readonly Hub[] All =
    {
        new("realm", "Realm", "K", new[] { ("realm", "Overview"), ("cultures", "Cultures"), ("economy", "Economy"), ("build", "Construction"), ("research", "Research"), ("market", "Market") }, true),
        new("military", "Military", "M", new[] { ("military", "Armies & fleets"), ("battles", "Battles") }, true),
        new("diplomacy", "Diplomacy", "D", new[] { ("diplomacy", "Relations"), ("vassals", "Vassals & leagues"), ("federation", "Federation"), ("espionage", "Espionage") }, false),
        new("court", "Court", "Y", new[] { ("ledger", "Realm ledger"), ("nobles", "Noble houses"), ("dynasty", "Dynasty & court"), ("government", "Government & faith") }, true),
        new("world", "World", "L", new[] { ("rankings", "Rankings"), ("history", "Chronicle"), ("log", "Event log") }, false),
    };
    /// <summary>Screens opened from elsewhere that still belong to a hub (shown with that hub's tabs).</summary>
    static readonly Dictionary<string, string> EXTRA = new() { ["kingdom"] = "diplomacy", ["war"] = "diplomacy", ["report"] = "military" };
    /// <summary>Screens an observer (no realm) may open.</summary>
    static readonly HashSet<string> OBSERVER_OK = new() { "diplomacy", "rankings", "history", "log", "battles", "report", "kingdom", "war", "saves", "settings", "help", "federation", "dev" };

    public static Hub HubOf(string screen)
    {
        foreach (var h in All) if (h.Tabs.Any(t => t.id == screen)) return h;
        return EXTRA.TryGetValue(screen, out var id) ? All.First(h => h.Id == id) : null;
    }
    public static (string id, string label)[] TabsFor(Hub h, bool hasRealm) => h.Tabs.Where(t => hasRealm || OBSERVER_OK.Contains(t.id)).ToArray();

    /// <summary>Every screen built so far (the rest show a "not yet" note).</summary>
    public static readonly Dictionary<string, ScreenDef> Screens = new();
    static Hubs()
    {
        WorldScreens.Register(Screens);
        RealmScreens.Register(Screens);
        MilitaryScreens.Register(Screens);
        DiplomacyScreens.Register(Screens);
        CourtScreens.Register(Screens);
        SystemScreens.Register(Screens);
        DevScreen.Register(Screens);
    }

    public static UNode Build(World s, UiCtx c, string id, int arg)
    {
        using var _ro = Imperium.Core.ReadScope.Enter();
        if (!Screens.TryGetValue(id, out var d)) return U.Col(U.T("This screen is not in the 2.0 preview yet.", "muted"));
        return d.Render(s, c, arg);
    }

    public static UNode BuildHeader(World s, UiCtx c, string id, int arg)
    {
        using var _ro = Imperium.Core.ReadScope.Enter();
        return Screens.TryGetValue(id, out var d) && d.Header != null ? d.Header(s, c, arg) : null;
    }

    public static string TitleOf(World s, string id, int arg) =>
        Screens.TryGetValue(id, out var d) ? (d.TitleFor != null ? d.TitleFor(s, arg) : d.Title) : All.SelectMany(h => h.Tabs).FirstOrDefault(t => t.id == id).label ?? id;
}
