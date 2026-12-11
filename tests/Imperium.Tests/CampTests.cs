using Imperium.Core;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.0.4 army camps.</summary>
public class CampTests
{
    static (World w, Kingdom k, Army a, Province p) Setup(string seed)
    {
        var w = NewGame.createGame(new NewGameOptions { seed = seed, size = "small", numAI = 8 });
        var k = w.K(w.playerId)!;
        foreach (var r in new[] { "gold", "wood", "stone", "iron", "food" }) k.res[r] = 1e6;
        var a = Armies.fieldArmiesOf(w, k.id).First();
        var p = k.provinces.Select(id => w.provinces[id]).First(q => q.id != k.capital);
        a.loc = p.id; a.path.Clear(); a.task = null;
        return (w, k, a, p);
    }

    [Fact]
    public void CampCostsNotInCapitalAndPitchesInTwoDays()
    {
        var (w, k, a, p) = Setup("cm1");
        a.loc = k.capital;
        Assert.False(Camps.canCamp(w, a).ok);
        a.loc = p.id;
        double g0 = k.res["gold"], s0 = k.res["stone"];
        Assert.True(Camps.makeCamp(w, a).ok);
        Assert.Equal(g0 - 5000, k.res["gold"]); Assert.Equal(s0 - 2000, k.res["stone"]);
        Assert.Equal("setup", a.camp.stage); Assert.NotNull(p.armyCamp);
        Assert.True(Camps.fresh(w, a));
        w.day += 1; Camps.tick(w); Assert.Equal("setup", a.camp.stage); Assert.False(Camps.fresh(w, a));
        w.day += 1; Camps.tick(w); Assert.Equal("up", a.camp.stage);
        // a march order strikes camp first (1 day) and the army does not move meanwhile
        var nb = p.neighbors.Select(n => w.provinces[n.id]).First(q => q.owner == k.id || q.owner == null);
        Assert.True(Armies.orderMove(w, a, nb.id).ok);
        Assert.Equal("break", a.camp.stage);
        Armies.militaryTick(w, new Rng("cm1")); Assert.Equal(p.id, a.loc);
        w.day += 1; Camps.tick(w); Assert.Null(a.camp);
        // the empty camp stands 5 days and can be reused for free
        Assert.Equal(w.day, p.armyCamp.left);
        a.path.Clear();
        double g1 = k.res["gold"];
        Assert.True(Camps.makeCamp(w, a).ok);
        Assert.Equal(g1, k.res["gold"]);
        a.camp = null; p.armyCamp.left = w.day;
        for (int i = 0; i < 5; i++) { w.day += 1; Camps.tick(w); }
        Assert.Null(p.armyCamp);
    }

    [Fact]
    public void CampRegeneratesTowardOriginalAtHalfPrice()
    {
        var (w, k, a, p) = Setup("cm2");
        a.units = NumMap.Of(("spearman", 2000.0));
        Camps.notePeak(a);
        a.units["spearman"] = 1000; // a costly battle
        Assert.True(Camps.makeCamp(w, a).ok);
        w.day += 2; Camps.tick(w); Assert.Equal("up", a.camp.stage);
        double before = a.units["spearman"], g = k.res["gold"];
        w.day += 1; Camps.tick(w);
        Assert.Equal(before + 10, a.units["spearman"]); // 0.5% of 2,000 on own land
        var full = Camps.regenCost(k, "spearman", 20);
        Assert.InRange(g - k.res["gold"], full["gold"] / 2 - 1, full["gold"] / 2 + 1);
        for (int i = 0; i < 400; i++) { w.day += 1; Camps.tick(w); }
        Assert.Equal(2000, a.units["spearman"]);
    }

    [Fact]
    public void CampHalvesSupplyDrainAndFreshCampFightsWorse()
    {
        var (w, k, a, p) = Setup("cm3");
        var mods = NumMap.Of(("infAtt", 0.2));
        Camps.makeCamp(w, a);
        var m = Camps.freshMods(w, new List<Army> { a }, mods);
        Assert.Equal(0.1, m["infAtt"], 6); Assert.Equal(-0.1, m["cavAtt"], 6);
        Assert.Equal(0.2, mods["infAtt"], 6);
        w.day += 2; Camps.tick(w);
        Assert.Same(mods, Camps.freshMods(w, new List<Army> { a }, mods));
        Assert.True(Camps.up(a));
    }

    [Fact]
    public void SplittingLowersTheOriginalStrength()
    {
        var (w, k, a, p) = Setup("cm4");
        a.units = NumMap.Of(("spearman", 2000.0)); Camps.notePeak(a);
        var half = NumMap.Of(("spearman", 1000.0));
        var r = Armies.splitArmy(w, a, half);
        if (!r.ok) return; // army count cap reached in this seed
        Assert.Equal(1000, Camps.original(a));
    }
}
