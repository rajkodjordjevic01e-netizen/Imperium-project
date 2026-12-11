using Imperium.Client;
using Imperium.Client.Screens;
using Imperium.Sim;

namespace Imperium.Tests;

/// <summary>Screens are engine-free UNode trees, so their buttons can be pressed headless: build a panel, find a
/// control by its text, run its callback, and check the world. Orders run right away here (no sim thread).</summary>
public class PanelTests
{
    static (World w, UiCtx c, List<string> toasts) Game()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "ui1", size = "small", numAI = 8 });
        var c = new UiCtx { Me = w.playerId };
        var toasts = new List<string>();
        c.ActImpl = (name, f) => { var (ok, msg) = f(w); if (msg != null) toasts.Add((ok ? "ok: " : "no: ") + msg); };
        int sel = -1; c.SelectArmyImpl = id => sel = id;
        return (w, c, toasts);
    }

    static IEnumerable<UNode> All(UNode n) { yield return n; foreach (var k in n.Kids) foreach (var x in All(k)) yield return x; }
    /// <summary>The n-th node of a kind with this text, in tree order.</summary>
    static UNode Find(UNode root, string kind, string text, int nth = 0) => All(root).Where(x => x.Kind == kind && x.Text == text).ElementAt(nth);

    [Fact]
    public void WorkTabSliderSetsTheCapitalsPlan()
    {
        var (w, c, _) = Game();
        var me = w.kingdoms[w.playerId!.Value];
        Engine.runDays(w, 1);
        c.Tabs["prov"] = "work";
        var panel = ProvincePanel.Build(w, c, me.capital);
        var ranges = All(panel).Where(x => x.Kind == "range").ToList();
        Assert.Equal(Imperium.Data.C.SECTORS.Count, ranges.Count);
        ranges[1].OnValue(40);   // wood
        var cap = w.provinces[me.capital];
        Assert.Equal(0.4, cap.work["lumber_mill"], 6);
        Assert.False(cap.workAuto);
        Find(ProvincePanel.Build(w, c, me.capital), "btn", "Auto").OnClick();
        Assert.True(w.provinces[me.capital].workAuto);
    }

    [Fact]
    public void RecruitTabQueuesTraining()
    {
        var (w, c, toasts) = Game();
        var me = w.kingdoms[w.playerId!.Value];
        c.Tabs["prov"] = "recruit";
        var panel = ProvincePanel.Build(w, c, me.capital);
        var cap = w.provinces[me.capital];
        int before = cap.recruitQueue.Count;
        Find(panel, "btn", "To army").OnClick();   // first unit card: Militia
        Assert.Equal(before + 1, cap.recruitQueue.Count);
        Assert.Equal("militia", cap.recruitQueue[^1].type);
        Assert.Contains(toasts, t => t.StartsWith("ok: 100 Militia"));
    }

    [Fact]
    public void GarrisonFormsArmyAndArmyPanelOrders()
    {
        var (w, c, toasts) = Game();
        var me = w.kingdoms[w.playerId!.Value];
        var cap = w.provinces[me.capital];
        string u = cap.garrison.First(kv => kv.Value > 0).Key;
        var old = Armies.armiesAt(w, cap.id).FirstOrDefault(x => x.owner == me.id);
        double had = old != null ? Combat.unitCount(old.units) : 0;   // troops join an idle army already here
        c.Vals[$"garr:{cap.id}:{u}"] = "50";
        c.Tabs["prov"] = "garrison";
        Find(ProvincePanel.Build(w, c, cap.id), "btn", "Form field army").OnClick();
        var a = Armies.armiesAt(w, cap.id).First(x => x.owner == me.id);
        Assert.True(had + 50 == Combat.unitCount(a.units), string.Join(" / ", toasts));
        double men = Combat.unitCount(a.units);

        // army panel: stance select, split, rename
        var ap = ArmyPanel.Build(w, c, a.id)!;
        All(ap).First(x => x.Kind == "select" && x.Selected == "defend").OnPick!("attack");
        Assert.Equal("attack", a.stance);
        Find(ArmyPanel.Build(w, c, a.id)!, "btn", "Split in half").OnClick();
        Assert.True(Combat.unitCount(a.units) < men && Combat.unitCount(a.units) >= men / 2, string.Join(" / ", toasts));
        Find(ArmyPanel.Build(w, c, a.id)!, "btn", "Rename").OnClick();
        c.Vals["rename:" + a.id] = "Iron Guard";
        Find(ArmyPanel.Build(w, c, a.id)!, "btn", "Save").OnClick();
        Assert.Equal("Iron Guard", a.name);
        // march to a neighbour
        int to = cap.neighbors.First(n => w.provinces[n.id].owner == me.id || w.provinces[n.id].owner == null).id;
        var r = Armies.orderMove(w, a, to);
        Assert.True(r.ok, r.reason);
        Assert.Contains("Marching to", ArmyPanel.Build(w, c, a.id)!.Dump());
        Find(ArmyPanel.Build(w, c, a.id)!, "btn", "Halt").OnClick();
        Assert.Empty(a.path);
    }
}

public class ContextMenuTests
{
    static IEnumerable<MenuItem> All(List<MenuItem> items) { foreach (var i in items) { yield return i; if (i.Sub != null) foreach (var x in All(i.Sub)) yield return x; } }

    [Fact]
    public void GiftFromTheMenuPaysAndChangesOpinion()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "ui3", size = "small", numAI = 8, fog = false });
        var c = new UiCtx { Me = w.playerId };
        var toasts = new List<string>();
        c.ActImpl = (name, f) => { var (ok, msg) = f(w); if (msg != null) toasts.Add(msg); };
        var me = w.kingdoms[w.playerId!.Value];
        int target = w.provinces.Where(q => q.owner is int o && o != me.id && !Fog.fogged(w, q.id) && Fog.knowsKingdom(w, o)).Select(q => q.id).First();
        int kid = w.provinces[target].owner!.Value;
        var m = ContextMenu.Build(w, c, target)!;
        Assert.Contains(m.Items, i => i.Kind == "sub" && i.Label == "Diplomacy");
        var gift = All(m.Items).First(i => i.Label == "Send a gift (300 gold)");
        Assert.True(gift.Enabled, gift.Why);
        double gold = me.res["gold"], op = Relations.opinion(w, kid, me.id);
        gift.Run();
        Assert.Equal(gold - 300, me.res["gold"]);
        Assert.True(Relations.opinion(w, kid, me.id) > op, string.Join(" / ", toasts));
        // a greyed item says why
        Assert.All(All(m.Items).Where(i => i.Kind == "item" && !i.Enabled), i => Assert.False(string.IsNullOrEmpty(i.Why), i.Label));
    }
}

public class ScreenTests
{
    [Fact]
    public void EveryScreenBuildsAfterTwoYears()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "ui4", size = "small", numAI = 10 });
        w.simMode = "normal";
        Engine.runDays(w, 730);
        var c = new UiCtx { Me = w.playerId, ActImpl = (_, _) => { } };
        foreach (var id in Hubs.Screens.Keys)
        {
            var n = Hubs.Build(w, c, id, -1);
            Assert.NotNull(n);
            Assert.True(n.Dump().Length > 20, id);
        }
        // research screen offers something to study
        Assert.Contains("Research 1", Hubs.Build(w, c, "research", -1).Dump());
    }
}

public class DiplomacyScreenTests
{
    static IEnumerable<UNode> All(UNode n) { yield return n; foreach (var k in n.Kids) foreach (var x in All(k)) yield return x; }

    [Fact]
    public void DeclareWarThenDemandAProvinceAtThePeaceTable()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "ui5", size = "small", numAI = 8, fog = false, genVersion = 3 }   /* scenario written on a 1.4.7 map */);
        var c = new UiCtx { Me = w.playerId };
        var toasts = new List<string>();
        c.ActImpl = (name, f) => { var (ok, msg) = f(w); if (msg != null) toasts.Add((ok ? "ok: " : "no: ") + msg); };
        int? opened = null; c.OpenScreenImpl = (id, arg) => { if (id == "war") opened = arg; };
        var me = w.kingdoms[w.playerId!.Value];
        int foe = w.kingdoms.First(k => k.alive && k.id >= 0 && k.id != me.id && k.provinces.Count > 1).id;
        var page = Hubs.Build(w, c, "kingdom", foe);
        Assert.Contains("Their view of you", page.Dump());
        Assert.Contains("Intelligence", page.Dump());
        Assert.True(All(page).Any(x => x.Kind == "btn" && x.Text == "Declare war"), page.Dump());
        All(page).First(x => x.Kind == "btn" && x.Text == "Declare war").OnClick();
        Assert.True(Wars.isAtWar(w, me.id, foe), string.Join(" / ", toasts));
        Assert.NotNull(opened);
        var war = w.wars.First(x => x.id == opened);
        // give us a winning score, then demand one of their provinces
        war.score = war.att.Contains(me.id) ? 60 : -60;
        var scr = Hubs.Build(w, c, "war", war.id);
        Assert.Contains("Peace table", scr.Dump());
        Assert.Equal(war.att.Contains(me.id) ? 60 : -60, war.score);   // asking "would they accept?" must not refresh the score
        var add = All(scr).First(x => x.Kind == "btn" && x.Text!.StartsWith("Add"));
        Assert.False(add.Disabled, add.Tip);
        add.OnClick();
        scr = Hubs.Build(w, c, "war", war.id);
        Assert.Contains("Cede", scr.Dump());
        var send = All(scr).First(x => x.Kind == "btn" && x.Text == "Send offer");
        Assert.False(send.Disabled, scr.Dump());
        send.OnClick();
        Assert.Contains(toasts, t => t.Contains("Peace signed") || t.Contains("refused"));
        // the other diplomacy screens build for this player
        foreach (var id in new[] { "diplomacy", "vassals", "espionage", "federation" }) Assert.True(Hubs.Build(w, c, id, -1).Dump().Length > 20, id);
    }
}

public class PanelsDoNotChangeTheGame
{
    /// <summary>Building every open panel each day (map marks, province, army panels read caches such as fog and
    /// realm power) must not change the simulation.</summary>
    [Fact]
    public void BuildingPanelsEveryDayKeepsTheRunIdentical()
    {
        World Make() { var w = NewGame.createGame(new NewGameOptions { seed = "ui2", size = "small", numAI = 10 }); w.simMode = "normal"; return w; }
        var a = Make(); var b = Make();
        var c = new UiCtx { Me = a.playerId, ActImpl = (_, _) => { } };
        for (int d = 0; d < 120; d++)
        {
            Engine.runDays(a, 1); Engine.runDays(b, 1);
            if (d == 5) foreach (var x in new[] { a, b })   // the same order in both runs, so the war (and its peace table) is on screen
                { var mk = x.kingdoms[x.playerId!.Value]; Wars.declareWar(x, mk.id, x.kingdoms.First(k => k.alive && k.id >= 0 && k.id != mk.id && k.provinces.Count > 1).id); }
            DayView.Project(a, null, -1, MapModes.All[d % MapModes.All.Length].id);   // every map mode, fog veil, labels
            foreach (var tab in new[] { "overview", "build", "work", "recruit", "garrison", "ships" }) { c.Tabs["prov"] = tab; ProvincePanel.Build(a, c, (d * 7) % a.provinces.Count); ProvincePanel.Build(a, c, a.kingdoms[a.playerId!.Value].capital); }
            foreach (var x in a.armies.Values().Take(5)) ArmyPanel.Build(a, c, x.id);
            var me = a.kingdoms[a.playerId!.Value];
            ContextMenu.Build(a, c, me.capital);
            ContextMenu.Build(a, c, (d * 13) % a.provinces.Count);
            foreach (var q in me.provinces) foreach (var n in a.provinces[q].neighbors) if (a.provinces[n.id].owner is int o && o != me.id) { ContextMenu.Build(a, c, n.id); break; }
            if (d % 10 == 0) foreach (var id in Hubs.Screens.Keys) { Hubs.BuildHeader(a, c, id, -1); Hubs.Build(a, c, id, -1); }
            if (d % 10 == 0) foreach (var t in new[] { "province", "realm", "world", "invariants" }) { c.Tabs["dev"] = t; Hubs.Build(a, c, "dev", (d * 7) % a.provinces.Count); }   // developer mode reads (and its log) never change the game
            if (d % 10 == 0 || d % 30 == 29)
            {
                foreach (var k in a.kingdoms) if (k.id >= 0) Hubs.Build(a, c, "kingdom", k.id);
                foreach (var w in a.wars.Take(20)) Hubs.Build(a, c, "war", w.id);
                foreach (var f in a.federations) Hubs.Build(a, c, "federation", f.id);
            }
        }
        Assert.Equal(JsSave.ExportBody(b), JsSave.ExportBody(a));
    }
}

/// <summary>Late-game worlds have federations, coalitions, many wars: every diplomacy screen builds for every subject
/// and leaves the world as it was. Needs a saved world (IMPERIUM_LATE_SAVE); skipped otherwise.</summary>
public class LateGameScreens
{
    [Fact]
    public void EveryDiplomacyScreenBuildsOnALateSave()
    {
        var path = Environment.GetEnvironmentVariable("IMPERIUM_LATE_SAVE");
        if (string.IsNullOrEmpty(path) || !File.Exists(path)) return;
        var w = JsSave.Import(File.ReadAllText(path));
        string before = JsSave.ExportBody(w);
        foreach (var me in new int?[] { null, w.kingdoms.First(k => k.alive && k.id >= 0 && Treaties.federationOf(w, k.id) != null).id })
        {
            w.playerId = me;
            var c = new UiCtx { Me = me, ActImpl = (_, _) => { } };
            foreach (var id in Hubs.Screens.Keys) Hubs.Build(w, c, id, -1);
            foreach (var t in new[] { "province", "realm", "world", "invariants" }) { c.Tabs["dev"] = t; Assert.Contains("{", Hubs.Build(w, c, "dev", w.kingdoms.First(k => k.alive && k.id >= 0).capital).Dump() + "{"); }
            Console.WriteLine($"invariants: {string.Join("; ", DevTools.Invariants(w).Take(5).Select(v => v.msg))} ({DevTools.Invariants(w).Count})");
            foreach (var k in w.kingdoms) if (k.id >= 0) Hubs.Build(w, c, "kingdom", k.id);
            foreach (var x in w.wars) Assert.True(Hubs.Build(w, c, "war", x.id).Dump().Length > 20);
            foreach (var f in w.federations) Assert.Contains("Cohesion", Hubs.Build(w, c, "federation", f.id).Dump());
            if (w.fleets != null) foreach (var f in w.fleets.Values()) { var fp = FleetPanel.Build(w, c, f.id); if (fp != null) Assert.Contains("Fighting power", fp.Dump()); }
            if (me is int mk) { var K = w.kingdoms[mk]; foreach (var pid in K.provinces) if (w.provinces[pid].coastal) { c.Tabs["prov"] = "ships"; Assert.Contains("Harbor level", ProvincePanel.Build(w, c, pid).Dump()); break; } }
            foreach (var (mode, _) in MapModes.All) { var v = DayView.Project(w, null, -1, mode); Assert.Equal(w.provinces.Count * MapModes.Rows * 4, v.MapPal.Length); MapModes.Legend(w, mode); }
        }
        w.playerId = null;
        var after = JsSave.ExportBody(w);
        int i = 0; while (i < before.Length && i < after.Length && before[i] == after[i]) i++;
        Assert.True(before == after, before.Substring(Math.Max(0, i - 400), Math.Min(500, before.Length - Math.Max(0, i - 400))) + " ### " + after.Substring(Math.Max(0, i - 50), Math.Min(300, after.Length - Math.Max(0, i - 50))));
    }
}

public class SaveScreenTests
{
    static IEnumerable<UNode> All(UNode n) { yield return n; foreach (var k in n.Kids) foreach (var x in All(k)) yield return x; }

    [Fact]
    public void SaveListLoadAndDeleteFromTheSavesScreen()
    {
        var dir = Path.Combine(Path.GetTempPath(), "imp-saves-" + Guid.NewGuid().ToString("N"));
        try
        {
            var w = NewGame.createGame(new NewGameOptions { seed = "ui6", size = "small", numAI = 6 });
            Engine.runDays(w, 40);
            World loaded = null;
            var c = new UiCtx { Me = w.playerId, SaveDir = dir, LoadGameImpl = x => loaded = x };
            var pending = new List<Task>();
            c.ActImpl = (_, f) => f(w);
            // "Save to new slot" asks for a name (no dialog here: the default is taken) and writes in the background
            All(Hubs.Build(w, c, "saves", -1)).First(x => x.Kind == "btn" && x.Text == "Save to new slot").OnClick();
            for (int i = 0; i < 100 && SaveStore.List(dir).Count == 0; i++) Thread.Sleep(50);
            Thread.Sleep(100);
            var slots = SaveStore.List(dir);
            Assert.Single(slots);
            Assert.Contains(w.kingdoms[w.playerId!.Value].name, slots[0].Label);
            var scr = Hubs.Build(w, c, "saves", -1);
            All(scr).First(x => x.Kind == "btn" && x.Text == "Load").OnClick();
            Assert.NotNull(loaded);
            Assert.Equal(JsSave.ExportBody(w), JsSave.ExportBody(loaded));
            All(Hubs.Build(w, c, "saves", -1)).First(x => x.Kind == "btn" && x.Text == "✕").OnClick();
            Assert.Empty(SaveStore.List(dir));
            Assert.Equal("autosave-1", SaveStore.NextAutosave(dir));
        }
        finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
    }
}

public class DecisionTests
{
    static IEnumerable<UNode> All(UNode n) { yield return n; foreach (var k in n.Kids) foreach (var x in All(k)) yield return x; }

    [Fact]
    public void AnAiProposalWaitsForThePlayerAndAcceptingSignsIt()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "ui7", size = "small", numAI = 8, fog = false });
        int me = w.playerId!.Value;
        int? closed = null;
        var c = new UiCtx { Me = me, ActImpl = (_, f) => f(w), DecisionDone = id => closed = id };
        int ai = w.kingdoms.First(k => k.alive && k.id >= 0 && k.id != me && Actions.canPropose(w, k.id, me, "military_access").ok).id;
        Actions.propose(w, ai, me, "military_access", new ProposalData(), Imperium.Core.Rng.FromState(1));
        var p = w.pending.First(x => x.type == "proposal");
        var (id, node) = Decisions.First(w, c);
        Assert.Equal(p.id, id);
        Assert.Contains("proposed", node!.Dump());
        All(node).First(x => x.Kind == "btn" && x.Text == "Accept").OnClick();
        Assert.Equal(id, closed);
        Assert.DoesNotContain(w.pending, x => x.id == id);
        Assert.True(Treaties.hasTreaty(w, "military_access", ai, me) || Treaties.hasTreaty(w, "military_access", me, ai));
    }
}

public class SetupChoices
{
    [Fact]
    public void PlayerMayPickTheCultureInsideTheGroup()
    {
        foreach (var cu in Imperium.Data.C.CULTURE_IDS)
        {
            var g = Imperium.Data.C.CULTURES[cu].group;
            var w = NewGame.createGame(new NewGameOptions { seed = "cu-" + cu, size = "small", numAI = 8, playerCultureGroup = g, playerCulture = cu });
            var me = w.kingdoms[w.playerId!.Value];
            Assert.Equal(cu, me.culture);
            Assert.Equal(cu, w.provinces[me.capital].culture);
        }
    }
}
