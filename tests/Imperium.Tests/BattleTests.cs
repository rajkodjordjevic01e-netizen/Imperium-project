using Imperium.Sim;
using Imperium.Battle;
using Imperium.Client;
using Imperium.Client.Screens;

namespace Imperium.Tests;

/// <summary>1.1 manual battles: the prompt reads without changing the game, a tactical battle fought to the end hands a
/// result back that the campaign applies, and the same seed gives the same battle. Needs IMPERIUM_LATE_SAVE; skipped otherwise.</summary>
public class BattleTests
{
    static World LateWorldWithPendingBattle()
    {
        var path = Environment.GetEnvironmentVariable("IMPERIUM_LATE_SAVE");
        if (string.IsNullOrEmpty(path) || !File.Exists(path)) return null;
        var w = JsSave.Import(File.ReadAllText(path));
        // the realm that leads the most active wars plays
        w.playerId = w.wars.Where(x => x.active).GroupBy(x => x.attLeader).OrderByDescending(g => g.Count()).First().Key;
        w.manualBattles = true;
        for (int i = 0; i < 1500 && w.pendingBattle == null; i++) Engine.tick(w);
        return w.pendingBattle != null ? w : null;
    }

    [Fact]
    public void ManualBattleResultIsAppliedToTheCampaign()
    {
        var w = LateWorldWithPendingBattle(); if (w == null) return;
        int day = w.day; Engine.tick(w); Assert.Equal(day, w.day);   // the campaign waits for the player's choice
        string before = JsSave.ExportBody(w);
        var c = new UiCtx { Me = w.playerId, ActImpl = (_, _) => { } };
        Assert.NotNull(BattlePrompts.Battle(w, c));
        var setup = BattlePrompts.MakeBattle(w);
        Assert.Equal(before, JsSave.ExportBody(w));                  // asking and setting up the field change nothing
        Assert.NotNull(setup.b);
        Tactical.RunToEnd(setup.b);
        Assert.True(setup.b.over);
        var result = Tactical.ToResult(setup.b);
        var res = ContextMenu.WithRng(w, rng => Armies.resolvePendingBattle(w, rng, result));
        Assert.NotNull(res);
        Assert.Null(w.pendingBattle);
        var rep = w.reports.Last(r => r.id == res.reportId);
        Assert.True(rep.manual);
        if (w.pendingPrisoners != null) Assert.NotNull(BattlePrompts.Prisoners(w, c));
        for (int i = 0; i < 30; i++) { if (w.pendingBattle != null) ContextMenu.WithRng(w, rng => Armies.resolvePendingBattle(w, rng, null)); Engine.tick(w); }
        Assert.True(w.day > day);
    }

    [Fact]
    public void SameSeedSameBattle()
    {
        var w = LateWorldWithPendingBattle(); if (w == null) return;
        var a = BattlePrompts.MakeBattle(w).b; var b = BattlePrompts.MakeBattle(w).b;
        Tactical.RunToEnd(a); Tactical.RunToEnd(b);
        Assert.Equal(a.winner, b.winner); Assert.Equal(a.t, b.t);
        Assert.Equal(a.blocks.Sum(x => x.men), b.blocks.Sum(x => x.men));
    }

    [Fact]
    public void ManualSeaBattleResultIsAppliedToTheCampaign()
    {
        var path = Environment.GetEnvironmentVariable("IMPERIUM_LATE_SAVE");
        if (string.IsNullOrEmpty(path) || !File.Exists(path)) return;
        var w = JsSave.Import(File.ReadAllText(path));
        w.playerId = w.fleets.Values().GroupBy(f => f.owner).Where(g => g.Key >= 0).OrderByDescending(g => g.Sum(f => Fleets.shipCount(f))).First().Key;
        ForgeSeaBattle(w);
        Assert.NotNull(w.pendingNaval);
        Console.WriteLine($"sea battle on day {w.day} for realm {w.playerId}");
        var c = new UiCtx { Me = w.playerId, ActImpl = (_, _) => { } };
        string before = JsSave.ExportBody(w);
        Assert.NotNull(BattlePrompts.Naval(w, c));
        var (b, me, _) = BattlePrompts.MakeNaval(w);
        Assert.Equal(before, JsSave.ExportBody(w));
        var r = Naval.RunToEnd(b);
        Assert.True(b.over);
        var res = ContextMenu.WithRng(w, rng => Fleets.resolvePendingNaval(w, rng, r));
        Assert.NotNull(res); Assert.True(res.manual); Assert.Null(w.pendingNaval);
        Assert.Equal(r.winner, res.winner);
    }

    /// <summary>The player's biggest fleet meets the biggest fleet of another realm where it lies (tests and screenshots).</summary>
    public static void ForgeSeaBattle(World w) => Imperium.Client.Screens.BattlePrompts.ForgeSeaBattle(w);
}

public class SettlementTests
{
    [Fact]
    public void SettlementSceneDrawsEveryKindOfProvince()
    {
        var path = Environment.GetEnvironmentVariable("IMPERIUM_LATE_SAVE");
        if (string.IsNullOrEmpty(path) || !File.Exists(path)) return;
        var w = JsSave.Import(File.ReadAllText(path)); w.playerId = 78;
        string before = JsSave.ExportBody(w);
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var cap = Imperium.Client.Settlement.Build(w, w.kingdoms[78].capital);
        File.WriteAllText("/tmp/settle.svg", cap.svg);
        Assert.NotEmpty(cap.hits);
        foreach (var p in w.provinces.Take(200)) Assert.StartsWith("<svg", Imperium.Client.Settlement.Build(w, p.id).svg);
        Assert.True(sw.ElapsedMilliseconds < 20000, $"took {sw.ElapsedMilliseconds} ms");
        Assert.Equal(before, JsSave.ExportBody(w));
    }
}
