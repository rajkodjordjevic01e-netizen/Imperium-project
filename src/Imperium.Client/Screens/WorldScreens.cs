using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;

namespace Imperium.Client.Screens;

/// <summary>World hub (1.4.7 screens/world.js): rankings, chronicle, event log.</summary>
public static class WorldScreens
{
    public static void Register(Dictionary<string, ScreenDef> d)
    {
        d["rankings"] = new ScreenDef { Title = "World Rankings", Render = Rankings };
        d["history"] = new ScreenDef { Title = "World Chronicle", Render = History, Header = HistoryHeader };
        d["log"] = new ScreenDef { Title = "Event Log", Render = Log, Header = LogHeader, OnOpen = (c, _) => MarkRead(c, 50) };
    }

    static readonly (string key, string label)[] COLS = { ("score", "Score"), ("power", "Military power"), ("income", "Gold/month"), ("pop", "Population"), ("provinces", "Provinces"), ("tech", "Tech levels"), ("prestige", "Prestige"), ("vassals", "Vassals") };
    static double Val(VictoryRules.Row r, string k) => k switch
    {
        "power" => r.power, "income" => r.income * 30, "pop" => r.pop, "provinces" => r.provinces, "tech" => r.tech, "prestige" => r.prestige, "vassals" => r.vassals, _ => r.score,
    };

    static UNode Rankings(World s, UiCtx c, int _)
    {
        var all = VictoryRules.rankings(s);
        var rows = all.Where(r => Fog.knowsKingdom(s, r.id)).ToList(); // fog of war: only realms you have met
        string key = c.Val("rankKey", "score");
        rows = rows.OrderByDescending(r => Val(r, key)).ToList();
        var head = Th(T("#", "muted"), T("Realm", "muted"), COLS.Select(k => Btn(k.label + (key == k.key ? " ▼" : ""), () => { c.Vals["rankKey"] = k.key; c.Refresh(); }, "small" + (key == k.key ? " active" : ""))));
        var tbl = Table(head);
        int i = 0;
        foreach (var r in rows)
        {
            int id = r.id; i++;
            tbl.Kids.Add(Tr(() => c.OpenScreen("kingdom", id), T(Js.Str(i)), KChip(s, id), COLS.Select(k => T(Num(Val(r, k.key)), "right"))).Cl(id == s.playerId ? "me" : null));
        }
        var root = Col(T("Public rankings, as the chroniclers of the world estimate them. Score combines power, income, population, land, technology, prestige and vassals."
            + (all.Count > rows.Count ? $" {all.Count - rows.Count} realms you have not met are not listed." : ""), "small muted"), tbl);
        var ys = s.stats?.yearly;
        if (ys != null && ys.Count >= 2)
            root.Kids.Add(Row(Card(H4("Surviving realms by year"), Chart(ys.Select(y => (y.year, y.alive)))).W(420),
                              Card(H4("Active wars by year"), Chart(ys.Select(y => (y.year, y.activeWars)), "#c0503c")).W(420)));
        if (s.victory?.achieved?.Count > 0)
            root.Kids.Add(Card(H4("Victories"), s.victory.achieved.Select(v => T($"{Util.fmtDate(v.day)} — {C.VICTORIES[v.type]?.name ?? v.type}"))));
        return root;
    }

    static UNode HistoryHeader(World s, UiCtx c, int _)
    {
        string imp = c.Val("hist.imp", "2");
        return Row(Choice(new[] { ("3", "Major", (string)null), ("2", "Notable", null), ("1", "All", null) }, imp, v => { c.Vals["hist.imp"] = v; c.Refresh(); }),
            c.Me != null ? Check(c.Val("hist.mine") == "1", v => { c.Vals["hist.mine"] = v ? "1" : "0"; c.Refresh(); }, "My realm") : null,
            Input(c.Val("hist.q", ""), t => c.Vals["hist.q"] = t, "Search…", () => c.Refresh()));
    }

    static UNode History(World s, UiCtx c, int _)
    {
        double imp = double.Parse(c.Val("hist.imp", "2"));
        bool mine = c.Val("hist.mine") == "1";
        string q = (c.Val("hist.q", "") ?? "").ToLowerInvariant();
        var list = s.history.Where(e => e.imp >= imp && (!mine || (e.k?.Contains(s.playerId ?? -9) ?? false)) && (q.Length == 0 || e.text.ToLowerInvariant().Contains(q)))
            .TakeLast(600).Reverse().ToList();
        var root = Col();
        string year = null;
        foreach (var e in list)
        {
            var d = Util.fmtDate(e.day); var y = d.Split(' ').Last();
            if (y != year) { year = y; root.Kids.Add(H3("Year " + y)); }
            int? rep = e.x != null && e.x.Has("report") ? (int)e.x["report"] : null;
            int? war = e.x != null && e.x.Has("war") ? (int)e.x["war"] : null;
            var line = RowC("nowrap", T(d, "small muted").W(110), T($"[{e.type}]", "small muted"), T(e.text, "small" + (e.imp >= 3 ? " gold" : "")).Cl("grow"));
            root.Kids.Add(rep != null || war != null ? RowBtn(() => { if (rep != null) c.OpenScreen("report", rep.Value); else c.OpenScreen("war", war.Value); }, line.Kids.ToArray()) : line);
        }
        if (list.Count == 0) root.Kids.Add(T("Nothing recorded.", "muted"));
        return root;
    }

    static readonly (string id, string label, string color)[] KINDS = { ("all", "All", null), ("major", "Major", "#e06a4a"), ("warning", "Warnings", "#e0a040"), ("diplomacy", "Diplomacy", "#5b8fc4"), ("build", "Construction", "#6fa356"), ("research", "Research", "#6fa356") };

    static UNode LogHeader(World s, UiCtx c, int _)
    {
        string k = c.Val("logKind", "all");
        return Row(Choice(KINDS.Select(x => (x.id, x.label, (string)null)), k, v => { c.Vals["logKind"] = v; c.Refresh(); }),
            Btn("Mark all read", () => MarkRead(c, int.MaxValue), "small"));
    }

    /// <summary>Reading the log marks the newest messages read (a change to the game state, so it runs on the sim thread).</summary>
    static void MarkRead(UiCtx c, int newest) => c.Act("markRead", w => { int n = 0; for (int i = w.notes.Count - 1; i >= 0 && n < newest; i--, n++) w.notes[i].read = true; return (true, null); }, null);

    static UNode Log(World s, UiCtx c, int _)
    {
        string k = c.Val("logKind", "all");
        var list = s.notes.Where(n => k == "all" || n.kind == k).Reverse().Take(800).ToList();
        var root = Col();
        foreach (var n in list)
        {
            string col = KINDS.FirstOrDefault(x => x.id == n.kind).color ?? "#d4a94a";
            int? pid = n.data != null && n.data.Has("pid") ? (int)n.data["pid"] : null;
            var kids = new object[] { Swatch(col), T(Util.fmtDate(n.day), "small muted").W(110), T(n.text).Cl("grow") };
            var row = pid != null ? RowBtn(() => c.SelectProvince(pid.Value), kids) : RowC("nowrap card", kids);
            if (n.read) row.Cl("dim");
            root.Kids.Add(row);
        }
        if (list.Count == 0) root.Kids.Add(T("No messages.", "muted"));
        return root;
    }
}
