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
            DayView.Project(a, null, -1);
            foreach (var tab in new[] { "overview", "build", "recruit", "garrison" }) { c.Tabs["prov"] = tab; ProvincePanel.Build(a, c, (d * 7) % a.provinces.Count); ProvincePanel.Build(a, c, a.kingdoms[a.playerId!.Value].capital); }
            foreach (var x in a.armies.Values().Take(5)) ArmyPanel.Build(a, c, x.id);
            var me = a.kingdoms[a.playerId!.Value];
            ContextMenu.Build(a, c, me.capital);
            ContextMenu.Build(a, c, (d * 13) % a.provinces.Count);
            foreach (var q in me.provinces) foreach (var n in a.provinces[q].neighbors) if (a.provinces[n.id].owner is int o && o != me.id) { ContextMenu.Build(a, c, n.id); break; }
            if (d % 10 == 0) foreach (var id in Hubs.Screens.Keys) { Hubs.BuildHeader(a, c, id, -1); Hubs.Build(a, c, id, -1); }
        }
        Assert.Equal(JsSave.ExportBody(b), JsSave.ExportBody(a));
    }
}
