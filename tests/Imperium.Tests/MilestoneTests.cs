using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.0.1: the agreed wood/iron milestones in Forestry, Mining, Smithing and Architecture.</summary>
public class MilestoneTests
{
    static (World w, Kingdom k, Province p) Setup()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "ms1", size = "small", numAI = 8, observer = true, genVersion = 3 });
        var k = w.kingdoms.First(x => x.alive); var p = w.provinces[k.capital];
        return (w, k, p);
    }
    static void Techs(World w, Kingdom k, params (string t, double l)[] ts) { foreach (var (t, l) in ts) k.techs[t] = l; k.mods = Modifiers.computeMods(w, k); }

    [Fact]
    public void CrowdingMilestonesRaiseOutputOfBusyMinesAndCamps()
    {
        var (w, k, p) = Setup();
        Techs(w, k, ("forestry", 4), ("mining", 4));
        double wood0 = Workforce.sectorOutput(p, "lumber_mill", 3000, k), iron0 = Workforce.sectorOutput(p, "iron_mine", 3000, k);
        double firstWood0 = Workforce.marginalOf(p, "lumber_mill", 0, k);
        Techs(w, k, ("forestry", 5), ("mining", 5));
        Assert.True(Workforce.sectorOutput(p, "lumber_mill", 3000, k) > wood0);
        Assert.True(Workforce.sectorOutput(p, "iron_mine", 3000, k) > iron0);
        Assert.Equal(firstWood0, Workforce.marginalOf(p, "lumber_mill", 0, k), 9); // the first worker makes the same: only crowding eases
    }

    [Fact]
    public void SmithingAndArchitectureChangeBuildingCosts()
    {
        var (w, k, p) = Setup();
        Techs(w, k, ("smithing", 4), ("architecture", 4));
        var c0 = Construction.buildCost(k, "iron_mine", 3);
        Techs(w, k, ("smithing", 5), ("architecture", 5));
        var c1 = Construction.buildCost(k, "iron_mine", 3);
        if (c0.Get("iron", 0) > 0) Assert.True(c1["iron"] < c0["iron"]);
        Assert.True(c1["wood"] < c0["wood"]);
        Assert.True(c1.Get("stone", 0) > c0.Get("stone", 0));
    }

    [Fact]
    public void BlastFurnacesBurnWood()
    {
        var (w, k, p) = Setup();
        Techs(w, k, ("mining", 8));
        Assert.Equal(0.10, Milestones.charcoal(k), 9);
        k.res["wood"] = 0; k.res["iron"] = 0;
        var s = Economy.recomputeKingdom(w, k);
        Assert.True(s.prod["iron"] > 0);
    }
}
